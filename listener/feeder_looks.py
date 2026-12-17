# =============================================================================
# aviary -- listener/feeder_looks.py
#
# How each species is coloured in the feeder scene (issue #727). The scene
# (#725, web/components/feederStage.ts) draws every bird with one songbird
# model whose regions are named materials (tools/blender/bird.py), so a
# species is a colour per region, a crest or none, and a size. This pass
# writes that table: for each bird it shows a Claude model the species'
# portrait and description and asks for the colours, region by region.
#
#   python -m listener.feeder_looks --out ~/feeder-looks.json
#   python -m listener.feeder_looks --out ~/feeder-looks.json \
#       --refresh "Cardinalis cardinalis"
#
# The table is a JSON file in the repo (web/data/feeder-looks.json) that
# web/lib/feederSpecies.ts reads; it reaches the stations with the nightly
# promote like any code. A species with no entry is the plain brown bird,
# so a new arrival never breaks the scene.
#
# A LOOK BELONGS TO THE SPECIES, NOT THE YARD -- the fun-fact pool's rule
# (listener/fun_facts.py, #422), and the same shape: written ONCE, on
# orchid (the only box with a gateway key, and the one with the portrait
# shelf), and shipped. Three boxes each asking a model would arrive at
# three slightly different cardinals.
#
# HAND-RUN, NEVER A TICK. Nothing in the enrichment loop imports this file.
# The output is a PR: run it on orchid with --out somewhere OUTSIDE the
# deploy checkout (an uncommitted edit there aborts autodeploy's pull
# silently), copy the file home, look at every bird in the scene
# (/aviary/feeder?cast=1), and open a PR.
#
# READ ONLY. The pass opens earl.db read-only and reads the portrait shelf;
# it writes nothing but --out. A species with no profile row on this box (a
# station's bird the house has never heard) gets its description and
# portrait straight from Wikipedia, in memory.
#
# NOTHING INVALID IS EVER WRITTEN. check_look() takes the model's answer
# apart before anything is stored: every region the model has and no other,
# six-digit hex colours, a true or false crest, a plausible body length. An
# answer that fails is reported and skipped whole -- never half a bird.
#
# SIZE IS THE TOOL'S, NOT THE MODEL'S. The model reports the bird's real
# length in centimetres, which it knows; scene_size() turns that into the
# gentle scale the scene uses (a true crow beside a true chickadee would
# not fit one feeder).
#
# ONE LOOK PER SPECIES: the adult in its most recognizable plumage -- the
# breeding male where the sexes or the seasons differ (the red cardinal,
# the yellow goldfinch). Carrying more than one look and choosing by date
# is a later question (#727's open list).
#
# WHERE AN ENTRY CAME FROM decides whether a run may replace it:
#   "prototype"  written from memory for #725's prototype; a plain run
#                replaces it with a generated one
#   "generated"  this pass wrote it; a plain run leaves it, --refresh
#                rewrites it
#   "hand"       a person corrected it (edit the colours in the JSON and
#                set source to "hand"); NO run touches it, --refresh
#                included, unless --force says so
#
# Config (env, the units' names):
#   AI_GATEWAY_API_KEY, MERLE_GATEWAY_MODEL   the writer (gateway_client.py)
#   MERLE_EARL_DB, MERLE_EARL_CLIPS           the life list and the shelf
#   MERLE_STATIONS                            name=url pairs (#342)
# =============================================================================

import argparse
import base64
import datetime
import json
import math
import os
import pathlib
import re
import sqlite3
import time

from listener import fun_facts, species_profile
from gateway_client import Gateway, gateway_config

TABLE_VERSION = 1
# The shipped table, relative to the repo root.
SHIPPED_TABLE = os.path.join("web", "data", "feeder-looks.json")

# The model's regions and where each one is ON THE MODEL. The names are the
# contract with tools/blender/bird.py's MATERIALS and feederSpecies.ts's
# REGIONS; the words are what the model is told, so its answer lines up
# with the model's boundaries rather than with anatomy in general.
REGIONS = (
    ("back", "the upper body from the nape to the rump"),
    ("breast", "the upper front of the body, below the throat"),
    ("belly", "the lower underside, back to under the tail"),
    ("crown", "the top and back of the head"),
    ("cheek", "the side of the head, around and below the eye"),
    ("throat", "the chin and throat, directly under the beak"),
    ("eye", "the eye itself"),
    ("beak", "the whole beak"),
    ("crest", "the pointed tuft on the head (drawn only when crest is "
              "true; otherwise give the crown's colour)"),
    ("wing", "the inner half of the folded wing: shoulder and coverts"),
    ("wingtip", "the outer half of the wing: the long flight feathers"),
    ("tail", "the tail from its base to near the end"),
    ("tailtip", "the band at the very end of the tail"),
    ("leg", "the legs and feet"),
)
REGION_NAMES = tuple(name for name, _ in REGIONS)

SOURCES = ("prototype", "generated", "hand")

# A songbird at the feeder is 9 cm (a hummingbird) to about 50 (a crow);
# the wider bounds only refuse nonsense (a length in metres, or in mm).
MIN_LENGTH_CM = 6.0
MAX_LENGTH_CM = 200.0
# The scene's scale: a 15 cm sparrow is 1, each doubling of real length
# adds SIZE_PER_DOUBLING, and the ends are clamped so every bird fits one
# feeder beside every other.
SPARROW_CM = 15.0
SIZE_PER_DOUBLING = 0.3
MIN_SIZE = 0.8
MAX_SIZE = 1.45

# The description the model sees: the lead of the article is where the
# plumage is; bounded so one bird stays a fraction of a cent of text.
MAX_DESCRIPTION_CHARS = 6000

_HEX = re.compile(r"^#[0-9a-f]{6}$")
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.I)

SYSTEM = """\
You choose flat colours for a small, stylized 3D songbird so that it reads \
at a glance as one particular species. The model is low-poly and friendly, \
not a field-guide plate: one flat colour per region, nothing finer.

You are given the species' name, a description, and usually a photograph. \
Colour the ADULT in its most recognizable plumage: the breeding male where \
the sexes or the seasons differ. Trust the photograph for the exact shades \
when it shows that plumage; if it shows a female, a juvenile or a winter \
bird, go by the description and what you know of the species instead.

The model cannot draw markings finer than a region (wing bars, streaks, \
spots, an eye stripe). Give each region the colour that covers most of it, \
and use neighbouring regions to carry a bird's signature contrast: a black \
cap is the crown, a white cheek is the cheek, a bib is the throat.

Colours are the bird's own in soft daylight, as six-digit hex. Avoid pure \
black and pure white: use a near-black like #1c1b1e and a soft white like \
#f3f1ea, which light better.

Answer with ONE JSON object and nothing else:
{"colors": {"<region>": "#rrggbb", ...}, "crest": true|false, \
"length_cm": <the species' typical body length, beak tip to tail tip>}

"colors" must have every region listed in the request, and no others. \
"crest" is true only for a bird with an obvious pointed crest (a blue jay, \
a cardinal, a titmouse, a waxwing)."""


# --- The prompt ---------------------------------------------------------------

def trim_description(text, limit=MAX_DESCRIPTION_CHARS):
    """The description, cut at a paragraph end at or under the limit."""
    text = (text or "").strip()
    if len(text) <= limit:
        return text
    cut = text.rfind("\n", 0, limit)
    return text[:cut if cut > limit // 2 else limit].rstrip()


def build_prompt(common, sci, description):
    regions = "\n".join(f"- {name}: {where}" for name, where in REGIONS)
    about = trim_description(description) or "(no description on the shelf)"
    return (f"Species: {common or sci} ({sci})\n\n"
            f"Regions of the model:\n{regions}\n\n"
            f"Description:\n{about}\n")


def build_content(common, sci, description, portrait=None):
    """The user message: the portrait (when there is one) then the words.
    A plain string when there is no picture, a block list when there is --
    both are what the Messages API takes as `content`."""
    prompt = build_prompt(common, sci, description)
    if not portrait:
        return prompt
    return [
        {"type": "image", "source": {
            "type": "base64", "media_type": "image/jpeg",
            "data": base64.b64encode(portrait).decode("ascii")}},
        {"type": "text", "text": prompt},
    ]


# --- The validator ------------------------------------------------------------

def parse_reply(text):
    """The answer's JSON object, or None when it isn't one."""
    if not text:
        return None
    body = _FENCE.sub("", text.strip()).strip()
    start, end = body.find("{"), body.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        obj = json.loads(body[start:end + 1])
    except ValueError:
        return None
    return obj if isinstance(obj, dict) else None


def scene_size(length_cm):
    """A real body length -> the scene's gentle scale, two decimals."""
    size = 1 + SIZE_PER_DOUBLING * math.log2(length_cm / SPARROW_CM)
    return round(min(MAX_SIZE, max(MIN_SIZE, size)), 2)


def check_look(obj):
    """(look, reasons). `look` is the table's shape -- {"colors", "crest",
    "size"} -- when the answer is whole and valid, else None with every
    reason it was refused. Nothing is repaired: a bad answer is skipped."""
    reasons = []
    if not isinstance(obj, dict):
        return None, ["the answer is not a JSON object"]
    colors = obj.get("colors")
    if not isinstance(colors, dict):
        reasons.append("no colors object")
        colors = {}
    for name in colors:
        if name not in REGION_NAMES:
            reasons.append(f"unknown region {name!r}")
    clean = {}
    for name in REGION_NAMES:
        value = colors.get(name)
        if value is None:
            reasons.append(f"no colour for {name}")
            continue
        value = value.strip().lower() if isinstance(value, str) else value
        if not isinstance(value, str) or not _HEX.match(value):
            reasons.append(f"{name} is not a six-digit hex colour "
                           f"({colors.get(name)!r})")
            continue
        clean[name] = value
    crest = obj.get("crest")
    if not isinstance(crest, bool):
        reasons.append("crest is not true or false")
    length = obj.get("length_cm")
    if (isinstance(length, bool) or not isinstance(length, (int, float))
            or not math.isfinite(length)):
        reasons.append("length_cm is not a number")
    elif not MIN_LENGTH_CM <= length <= MAX_LENGTH_CM:
        reasons.append(f"length_cm {length} is outside "
                       f"{MIN_LENGTH_CM:g} to {MAX_LENGTH_CM:g}")
    if reasons:
        return None, reasons
    return {"colors": clean, "crest": crest, "size": scene_size(length)}, []


# --- The table ----------------------------------------------------------------

def empty_table():
    return {"version": TABLE_VERSION, "species": []}


def entry_for(table, sci):
    return next((e for e in table["species"]
                 if e.get("species_sci") == sci), None)


def todo(union, table, refresh=None, force=False):
    """(work, refused). A plain run writes every species with no entry or
    only a prototype one. --refresh names one species whatever the table
    holds -- EXCEPT a hand-corrected entry, which no run replaces without
    --force; that species comes back in `refused` so the CLI can say so."""
    if refresh:
        held = entry_for(table, refresh)
        common = dict(union).get(refresh) or (held or {}).get("species_common")
        if held and held.get("source") == "hand" and not force:
            return [], [(refresh, common)]
        return [(refresh, common)], []
    keep = {e.get("species_sci") for e in table["species"]
            if e.get("source") != "prototype"}
    return [(sci, common) for sci, common in union if sci not in keep], []


def put_entry(table, entry):
    """Insert or replace one species' entry, keeping the file sorted."""
    rest = [e for e in table["species"]
            if e.get("species_sci") != entry["species_sci"]]
    table["species"] = sorted(rest + [entry], key=lambda e: e["species_sci"])
    return table


def dump_table(table):
    """Stable text so a PR diff reads bird by bird: sorted species, one
    region per line in the model's order, trailing newline."""
    species = []
    for e in sorted(table["species"], key=lambda e: e["species_sci"]):
        colors = e.get("colors") or {}
        species.append({**e, "colors": {
            name: colors[name] for name in REGION_NAMES if name in colors}})
    body = {"version": table.get("version", TABLE_VERSION), "species": species}
    return json.dumps(body, indent=2, ensure_ascii=False) + "\n"


def load_table(path):
    if not path or not os.path.exists(path):
        return empty_table()
    with open(path, encoding="utf-8") as f:
        table = json.load(f)
    table.setdefault("version", TABLE_VERSION)
    table.setdefault("species", [])
    return table


def write_table(path, table):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(dump_table(table))
    os.replace(tmp, path)


# --- What the model is shown --------------------------------------------------

def shelf_profile(db, media_dir, sci):
    """(description, portrait bytes) from this box's species_profile row
    and portrait shelf, each None when missing. The store is opened
    read-only; the tile-sized sibling is preferred (640 px is plenty to
    read colours from, and a fraction of the full portrait's tokens)."""
    if not db or not os.path.exists(db):
        return None, None
    conn = sqlite3.connect(
        pathlib.Path(db).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        row = conn.execute(
            "SELECT description, image_file FROM species_profile"
            " WHERE species_sci = ?", (sci,)).fetchone()
    except sqlite3.Error:
        row = None
    finally:
        conn.close()
    if not row:
        return None, None
    description, image_file = row
    portrait = None
    if image_file:
        shelf = os.path.join(media_dir, species_profile.SPECIES_DIR)
        for name in (species_profile.thumb_name(image_file), image_file):
            try:
                with open(os.path.join(shelf, name), "rb") as f:
                    portrait = f.read()
                break
            except OSError:
                continue
    return description, portrait


def wikipedia_profile(sci, *, fetch_json=None, fetch_bytes=None):
    """(description, portrait bytes) straight from Wikipedia, held in
    memory: for a station's bird this box has no row for."""
    fetch_json = fetch_json or species_profile.get_json
    fetch_bytes = fetch_bytes or species_profile.get_bytes
    summary = species_profile.parse_summary(
        fetch_json(species_profile.summary_url(sci)))
    portrait = None
    if summary["image_url"]:
        try:
            portrait = fetch_bytes(summary["image_url"])
        except Exception as e:
            print(f"[looks] {sci}: portrait not fetched ({e})", flush=True)
    return summary["description"], portrait


# --- The per-species function -------------------------------------------------

def look_for(sci, common, writer, description, portrait, *, today=None):
    """(entry, reasons). `entry` is the species' table entry, or None with
    the reasons the answer was refused; (None, []) when the writer gave no
    answer at all (transient: the next run retries either way, because
    nothing is recorded for a species without a valid look)."""
    reply = writer.complete(
        SYSTEM, build_content(common, sci, description, portrait))
    if reply is None:
        return None, []
    look, reasons = check_look(parse_reply(reply))
    if look is None:
        return None, reasons
    stamp = (today or datetime.date.today()).isoformat()
    return ({"species_sci": sci, "species_common": common or sci,
             "source": "generated", "model": getattr(writer, "model", None),
             "generated": stamp,
             "from": "portrait and description" if portrait
                     else "description only",
             **look}, [])


# --- The CLI ------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(
        description="Colour the feeder scene's birds from their portraits "
                    "and descriptions (#727)")
    ap.add_argument("--out", help="where the table is written; resumed from "
                    "when it exists (never orchid's deploy checkout)")
    ap.add_argument("--table", default=SHIPPED_TABLE,
                    help="the shipped table a fresh --out starts from "
                         f"(default {SHIPPED_TABLE})")
    ap.add_argument("--refresh", metavar="SPECIES_SCI",
                    help="redo one species' look")
    ap.add_argument("--force", action="store_true",
                    help="with --refresh: replace even a hand-corrected look")
    ap.add_argument("--species", metavar="SPECIES_SCI", action="append",
                    default=[], help="add a species by hand (repeatable)")
    ap.add_argument("--limit", type=int, default=0,
                    help="stop after this many species (a trial run)")
    ap.add_argument("--dry-run", action="store_true",
                    help="print the looks, write nothing")
    args = ap.parse_args()
    if not args.out and not args.dry_run:
        ap.error("--out is required (e.g. --out ~/feeder-looks.json)")

    config = gateway_config()
    if config is None:
        raise SystemExit("[looks] no AI_GATEWAY_API_KEY -- nothing written")
    writer = Gateway(*config)

    out = os.path.expanduser(args.out) if args.out else None
    start = out if out and os.path.exists(out) else args.table
    table = load_table(start)
    print(f"[looks] starting from {start} ({len(table['species'])} species)",
          flush=True)

    db = species_profile.db_path()
    media_dir = species_profile.clips_dir()
    house = fun_facts.house_life_list(db)
    stations = []
    raw = (os.environ.get("MERLE_STATIONS") or "").strip()
    if raw:
        from flyway.liveness import parse_stations
        for name, url in parse_stations(raw):
            try:
                rows = fun_facts.station_roster(url)
            except Exception as e:
                print(f"[looks] {name}: roster unreachable ({e}) -- its "
                      "birds wait for the next run", flush=True)
                continue
            print(f"[looks] {name}: {len(rows)} species", flush=True)
            stations.append(rows)
    union = fun_facts.species_union(house, stations, args.species)
    work, refused = todo(union, table, args.refresh, args.force)
    for sci, common in refused:
        print(f"[looks] {common or sci}: hand-corrected -- left alone "
              "(--force to replace it)", flush=True)
    if args.limit:
        work = work[:args.limit]
    print(f"[looks] house {len(house)} species, {len(union)} in all; "
          f"{len(work)} to colour with {writer.model}", flush=True)

    counts = {"written": 0, "refused": 0, "retry": 0}
    for i, (sci, common) in enumerate(work):
        name = common or sci
        try:
            description, portrait = shelf_profile(db, media_dir, sci)
            if not description and not portrait:
                if i:
                    time.sleep(species_profile.THROTTLE_S)
                description, portrait = wikipedia_profile(sci)
            entry, reasons = look_for(sci, common, writer, description,
                                      portrait)
        except Exception as e:
            print(f"[looks] {name}: FAILED ({e}) -- retried next run",
                  flush=True)
            counts["retry"] += 1
            continue
        if entry is None and not reasons:
            print(f"[looks] {name}: no answer -- retried next run", flush=True)
            counts["retry"] += 1
            continue
        if entry is None:
            print(f"[looks] {name}: REFUSED, nothing written "
                  f"[{'; '.join(reasons)}]", flush=True)
            counts["refused"] += 1
            continue
        c = entry["colors"]
        print(f"[looks] {name}: back {c['back']} breast {c['breast']} "
              f"crown {c['crown']} wing {c['wing']}"
              f"{' crest' if entry['crest'] else ''} size {entry['size']} "
              f"({entry['from']})", flush=True)
        counts["written"] += 1
        if not args.dry_run:
            put_entry(table, entry)
            write_table(out, table)    # after every bird: a crash loses one
    print(f"[looks] done: {counts['written']} coloured, {counts['refused']} "
          f"refused, {counts['retry']} to retry"
          + ("" if args.dry_run else f"; table at {out}"), flush=True)


if __name__ == "__main__":
    main()
