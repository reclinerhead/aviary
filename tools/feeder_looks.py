# =============================================================================
# aviary -- tools/feeder_looks.py
#
# How each species wears the feeder scene's one songbird (issue #727). The
# scene (#725) draws every bird with one model whose regions are named
# materials; a species is a flat colour per region, a size and whether the
# crest shows. This tool is the one translation step between what the bird
# record already holds for a species -- a Wikipedia description and a
# portrait, both from listener/species_profile.py -- and that row: it shows a
# Claude model the portrait and the description, asks for the look, checks
# the answer, and writes it to a JSON file that is committed
# (web/data/feeder-looks.json) and read by web/lib/feederSpecies.ts.
#
#   python -m tools.feeder_looks --out ~/feeder-looks.json     # what's missing
#   python -m tools.feeder_looks --out ~/feeder-looks.json \
#       --refresh "Cardinalis cardinalis"                      # redo one
#   python -m tools.feeder_looks --out ~/feeder-looks.json --marks
#                                   # and every look older than the marks
#
# HAND-RUN, NEVER A TICK, the fun-fact pool's shape (listener/fun_facts.py):
# nothing on a box imports this file and no deploy step calls a model. It
# runs where the bird record, the portrait shelf and the gateway key are,
# which today is orchid, and its output is a PR. `--out` is REQUIRED (bar
# --dry-run) and never the deploy checkout's copy: an uncommitted edit in
# orchid's checkout aborts autodeploy's pull silently. The run starts from
# --out when it exists (a resumed run) and from the shipped table otherwise.
#
# COMMITTED, NOT LIVE. A look belongs to the species, not the yard, so it is
# written once and shipped: reviewable in a PR, identical on every box, free
# at runtime. A species with no entry is the plain brown bird, so a new
# arrival never breaks the scene; it just waits for the next run.
#
# READ ONLY. earl.db is opened mode=ro and the shelf is only read. A species
# a station has heard and the house has not has no row or portrait here, so
# its description and portrait come straight from Wikipedia, in memory, by
# the profile pass's own two functions; nothing is written for it either.
#
# A WRONG ANSWER IS NOT HALF-WRITTEN. check_look() takes the reply whole or
# not at all: exactly the model's regions, each a six-digit hex colour, a
# crest that is true or false, a size inside the scene's clamp. A reply that
# fails is reported and the species is left for the next run.
#
# MARKS (#801). A flat colour per region cannot say "striped head" or
# "spotted wing", and those are often the whole bird. So the model also
# carries a fixed set of marks (MARKS below: an eye stripe, a nape patch,
# wing spots...), each hidden unless a species gives it a colour, and the
# prompt asks which of them this bird shows. An entry's "marks" is that
# answer, {} for a bird with none. An entry written before marks existed
# has no "marks" key at all, which is how `--marks` finds the ones still
# to be looked at again.
#
# A HAND CORRECTION SURVIVES. Every entry says where it came from:
# "source": "generated" (with the model and the date) or "hand". Change a
# colour by hand, set "source": "hand", and no run -- not a plain one, not
# --refresh -- rewrites that species again. To hand it back to the tool, set
# the source back to "generated" (or delete the entry).
#
# ONE LOOK PER SPECIES (the issue's open question, decided here for now):
# the adult male in breeding plumage, the bird of the field-guide cover.
# Where the sexes or the seasons differ the prompt says which to draw, and
# the entry's "plumage" records what the model drew. A second look chosen
# by date or sex would be a new field beside this one, not a change to it.
#
# NOTES (#810, #814). People watching the feeder leave "what's not quite
# right?" notes on a bird's card, some with up to three reference photos;
# the web app keeps them in its own store, quiz.db. `--notes` reads the open
# Looks notes read-only and hands each one's words and photos to the model
# beside the portrait, so a touch-up pass redoes only the birds with notes:
#
#   python -m tools.feeder_looks --notes --model google/gemini-4-carbon \
#       --out ~/feeder-looks.json [--refresh SPECIES_SCI ...]
#
# Without --refresh it takes every species with an open Looks note (a
# hand-corrected one is reported and left). The notes page's "Copy for a
# touch-up pass" writes that line with the songbirds named. Notes are never
# marked fixed from here: that is the notes page's, once the PR merges.
# `--note-photos DIR` writes every open note's photos to DIR as files, for a
# pass on a bird with a model of its own (code work, not this tool).
#
# AHEAD OF THE BIRD (#829). `--mask FILE` adds every species in the year's
# mask (listener/region_prior.py --year-mask) to the union, so a migrant
# or a bird only a station has heard is dressed before it first lands. It
# only ADDS names: a species already in the table is skipped as always, so
# the run pays for the new ones alone.
#
#   python -m tools.feeder_looks --mask ~/year-mask.json \
#       --model google/gemini-4-carbon --out ~/feeder-looks.json
#
# Config (env, the units' names):
#   AI_GATEWAY_API_KEY, MERLE_GATEWAY_MODEL   the model (gateway_client.py)
#   MERLE_EARL_DB, MERLE_EARL_CLIPS           the house life list, the shelf
#   MERLE_STATIONS                            name=url pairs; each station's
#                                             roster is <url>/roster
#   MERLE_QUIZ_DB                             the notes (--notes, --note-photos)
# =============================================================================

import argparse
import datetime
import json
import os
import pathlib
import re
import sqlite3
import time

from gateway_client import Gateway, gateway_config
from listener import species_profile
from listener.fun_facts import house_life_list, species_union, station_roster

LOOKS_VERSION = 1
# The shipped table, relative to the repo root.
SHIPPED_LOOKS = os.path.join("web", "data", "feeder-looks.json")

# The model's regions, in the order the table is written: the contract with
# tools/blender/bird.py's MATERIALS and web/lib/feederSpecies.ts's REGIONS
# (test_feeder_looks.py reads both files and holds the three together). Each
# carries the one line the prompt gives the model, which describes where the
# region is ON THE MODEL, not in anatomy: bird.py cuts the body in three and
# the head in three, and a colour lands where the model puts it.
REGIONS = (
    ("back", "the whole upper half of the body, from the nape to the rump"),
    ("breast", "the lower front of the body: chest and upper belly"),
    ("belly", "the lower rear of the body: lower belly, flanks and under "
              "the tail"),
    ("crown", "the top of the head, above the eye"),
    ("cheek", "the sides of the head from the eye down, the face around "
              "the eye, and the back of the head below the crown"),
    ("throat", "the chin and throat: the lower front of the head, under "
               "the beak"),
    ("eye", "the eye itself, a small bead"),
    ("beak", "the whole beak, both halves"),
    ("crest", "a pointed tuft swept back from the crown, drawn only when "
              "crest is true; give it a colour either way"),
    ("wing", "the inner half of each wing; on the perched bird this is the "
             "folded wing along its side"),
    ("wingtip", "the outer half of each wing: the flight feathers, which "
                "reach toward the tail on the perched bird"),
    ("tail", "the tail, except its end"),
    ("tailtip", "the last quarter of the tail"),
    ("leg", "the legs and feet"),
)
REGION_NAMES = tuple(name for name, _ in REGIONS)

# The model's marks, in the order the table is written: the contract with
# tools/blender/bird.py's MARKS and web/lib/feederSpecies.ts's MARKS (the
# same test holds these three together). Each carries the line the prompt
# gives the model: where the mark lies ON THE MODEL and what it paints
# over, then the birds it is for.
MARKS = (
    ("eyestripe", "a stripe along the side of the head from the base of "
                  "the beak through the eye to the ear, about as wide as "
                  "the eye; it lies where crown meets cheek (a nuthatch's "
                  "or a chipping sparrow's eye line, a waxwing's mask, a "
                  "woodpecker's black ear stripe)"),
    ("eyebrow", "a stripe just above the eyestripe's place, from in front "
                "of the eye back to the nape, painted over the lower edge "
                "of the crown (a supercilium)"),
    ("moustache", "a stripe from the base of the beak down and back along "
                  "the lower edge of the cheek, between cheek and throat "
                  "(a malar stripe)"),
    ("eyering", "a narrow ring around the eye"),
    ("crownstripe", "a stripe along the middle of the crown from the "
                    "forehead to the back of the head (a white-crowned "
                    "sparrow's middle stripe, a kinglet's crown patch)"),
    ("forehead", "the front of the crown, from the beak back to just "
                 "behind the eye (a goldfinch's black forehead, a "
                 "redpoll's red one)"),
    ("frontlet", "a small patch just above the root of the beak, between "
                 "the beak and the forehead, not reaching back to the eye "
                 "(a tufted titmouse's black spot); use it instead of "
                 "`forehead` when the colour does not cover the front of "
                 "the crown"),
    ("nape", "a patch on the back of the head, below the crown's rear "
             "(a male downy woodpecker's red spot)"),
    ("bib", "a patch on the upper chest just under the throat, painted "
            "over the breast (a house sparrow's bib, a flicker's or a "
            "meadowlark's chest crescent)"),
    ("backstripe", "a broad stripe down the middle of the back, between "
                   "the folded wings (a downy woodpecker's white back)"),
    ("backbars", "narrow bars across the back from shoulders to rump (a "
                 "red-bellied woodpecker's or a flicker's barred back); "
                 "give the bars' colour and make `back` the colour "
                 "between them"),
    ("rump", "the rear of the back, just ahead of the tail (a flicker's "
             "white rump, a yellow-rumped warbler's)"),
    ("flanks", "the sides of the breast and belly below the folded wing, "
               "leaving the middle of the underside as it is (a towhee's "
               "rufous sides)"),
    ("streaks", "short lengthwise streaks all over the breast and belly "
                "(a song sparrow, a female finch, a pine siskin)"),
    ("spots", "round spots all over the breast and belly (a thrush, a "
              "flicker, a winter starling)"),
    ("wingbars", "two short bars across the folded wing near the "
                 "shoulder (a goldfinch, a chaffinch, many warblers and "
                 "vireos)"),
    ("wingspots", "rows of small spots across the flight feathers, over "
                  "`wing` and `wingtip` (a downy or hairy woodpecker's "
                  "white-spotted black wing)"),
    ("wingpatch", "a solid patch at the shoulder of the wing (a "
                  "red-winged blackbird's epaulet, a white shoulder "
                  "patch)"),
    ("tailsides", "the outer tail feathers, one stripe down each side of "
                  "the tail (a junco's or a mockingbird's white outer "
                  "tail)"),
)
MARK_NAMES = tuple(name for name, _ in MARKS)
# A bird is a few marks, not all of them; past this the reply is refused.
MAX_MARKS = 8

# The scene's size clamp. Sizes are kept gentle on purpose: a true crow
# beside a true chickadee would not fit one feeder.
SIZE_MIN, SIZE_MAX = 0.8, 1.5
# The description the model reads. The lead of a bird article is plumage
# and range; the longest on the shelf is about this long.
MAX_DESCRIPTION_CHARS = 3000
MAX_PLUMAGE_CHARS = 80

SOURCE_GENERATED = "generated"
SOURCE_HAND = "hand"

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.MULTILINE)

SYSTEM = (
    "You are colouring a low-poly 3D songbird so that it reads, at a "
    "glance, as one particular species. Every species is drawn with the "
    "same model. Its surface is divided into named regions and each region "
    "takes ONE flat colour: no gradients. Over the regions the model "
    "carries a fixed set of optional marks (a stripe, a patch, a set of "
    "spots), each in one fixed place and each ONE flat colour; a mark is "
    "drawn only if you name it. You choose the colour of each region, "
    "which marks show and their colours, whether the crest shows, and the "
    "bird's size.\n\n"
    "The regions, as they are on the model:\n"
    + "\n".join(f"- {name}: {where}" for name, where in REGIONS) + "\n\n"
    "The marks, as they are on the model:\n"
    + "\n".join(f"- {name}: {where}" for name, where in MARKS) + "\n\n"
    "How to choose:\n"
    "- Draw the adult male in breeding plumage, the bird of a field-guide "
    "cover. If the portrait shows a female, a juvenile or winter plumage, "
    "use it for shape and for what it does show, and take the adult "
    "male's colours from the description.\n"
    "- Give each region the colour a person would name for that part of "
    "the bird, as it looks in daylight. Where a region is patterned, give "
    "the colour that dominates it from a few steps away, unless a smaller "
    "feature is what makes the bird recognizable, such as a red cap or a "
    "white tail tip.\n"
    "- Then add the marks that a birder would name when telling this "
    "species from its neighbours, and only those: look at the portrait "
    "for where each one lies and what colour it is. A mark paints over "
    "the regions under it, so choose the region colours for what shows "
    "around the mark. For example a male downy woodpecker has a black "
    "crown, white cheek and black wing, with a white eyebrow, a black "
    "eyestripe, a black moustache, a red nape, a white backstripe and "
    "white wingspots. Do not use a mark in a colour close to the region "
    "it lies on, do not use a mark for a pattern too faint to see from a "
    "few steps away, and do not force a mark onto a feature it does not "
    f"fit. Most birds need between none and four; never more than "
    f"{MAX_MARKS}. A bird with no such feature gets an empty marks "
    "object.\n"
    "- Whites are a soft off-white near #f3f1ea and blacks a soft "
    "near-black near #1c1b1e, so the model's facets still show.\n"
    "- crest is true only for a bird with a real, visible crest, such as "
    "a jay, a cardinal, a titmouse or a waxwing.\n"
    f"- size is relative to a House Sparrow at 1.0 and stays between "
    f"{SIZE_MIN} and {SIZE_MAX}, compressed so that every bird fits one "
    "feeder: a chickadee or a goldfinch is 0.85, a robin 1.2, a jay or a "
    f"dove 1.25, a crow 1.45, and anything larger than a crow is "
    f"{SIZE_MAX}.\n\n"
    "Answer with one JSON object and nothing else:\n"
    '{"plumage": "<what you drew, a few words, e.g. adult male, breeding>", '
    '"crest": true or false, "size": <number>, "colors": {'
    + ", ".join(f'"{name}": "#rrggbb"' for name in REGION_NAMES) + "}, "
    '"marks": {"<a mark\'s name>": "#rrggbb", ...}}\n'
    "colors holds every region. marks holds only the marks that show, "
    "by the names above, and may be empty."
)


# --- Pure shaping (test_feeder_looks.py) --------------------------------------

def trim_description(text, limit=MAX_DESCRIPTION_CHARS):
    """The description the model reads, cut at a line or sentence end."""
    body = (text or "").strip()
    if len(body) <= limit:
        return body
    cut = max(body.rfind("\n", 0, limit), body.rfind(". ", 0, limit) + 1)
    return body[:cut if cut > 0 else limit].rstrip()


def build_prompt(common, sci, description, has_portrait, notes=(),
                 references=0):
    """The one message the model gets beside the portrait. `notes` are
    what people watching the feeder said is not quite right about the
    bird as drawn now; `references` is how many reference photos follow
    the portrait among the images."""
    lines = [f"Bird: {common or sci} ({sci})", ""]
    if has_portrait and references:
        lines += [f"The first image is this species' portrait. The next "
                  f"{references} {'is a reference photo' if references == 1 else 'are reference photos'} "
                  "chosen by someone who watches this bird: trust "
                  "them for detail (they may show only part of the bird, "
                  "such as the head).", ""]
    elif has_portrait:
        lines += ["The image is this species' portrait.", ""]
    elif references:
        lines += [f"The {'image is a reference photo' if references == 1 else 'images are reference photos'} "
                  "chosen by someone who watches this bird (they may show "
                  "only part of it).", ""]
    if notes:
        lines += ["People watching the feeder say this about the bird as it "
                  "is drawn now. Fix these, within the regions and marks "
                  "you have, and keep what they do not mention:"]
        lines += [f"- {n}" for n in notes] + [""]
    if description:
        lines += ["Description:", "<<<", description, ">>>"]
    else:
        lines += ["There is no written description; go by the "
                  + ("portrait." if has_portrait or not references
                     else "photos.")]
    return "\n".join(lines)


def parse_reply(text):
    """The model's JSON as a dict, or None when the answer isn't one."""
    raw = _FENCE.sub("", (text or "").strip())
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        body = json.loads(raw[start:end + 1])
    except ValueError:
        return None
    return body if isinstance(body, dict) else None


def check_marks(marks):
    """(clean, problems) for a marks object: known names, six-digit hex
    colours, no more than MAX_MARKS; written in the model's order."""
    if not isinstance(marks, dict):
        return {}, ["marks is not an object"]
    problems, clean = [], {}
    for name, value in marks.items():
        if name not in MARK_NAMES:
            problems.append(f"unknown mark {name!r}")
        elif not isinstance(value, str) or not _HEX.match(value.strip()):
            problems.append(f"mark {name} is not a six-digit hex colour "
                            f"({value!r})")
        else:
            clean[name] = value.strip().lower()
    if len(marks) > MAX_MARKS:
        problems.append(f"{len(marks)} marks is more than {MAX_MARKS}")
    return {name: clean[name] for name in MARK_NAMES if name in clean}, problems


def check_look(body, need_marks=False):
    """(look, problems). The reply is taken whole or not at all: `look` is
    {plumage, crest, size, colors[, marks]} when `problems` is empty and
    None otherwise, so nothing half-valid can reach the table.

    `marks` is checked whenever it is there. `need_marks` is for a model's
    reply, which must say (an empty object is an answer); an entry written
    before marks existed has none and is still a good entry."""
    if not isinstance(body, dict):
        return None, ["the answer is not a JSON object"]
    problems = []
    marks = None
    if "marks" in body:
        marks, wrong = check_marks(body["marks"])
        problems.extend(wrong)
    elif need_marks:
        problems.append("no marks object")
    colors = body.get("colors")
    clean = {}
    if not isinstance(colors, dict):
        problems.append("no colors object")
    else:
        for name in colors:
            if name not in REGION_NAMES:
                problems.append(f"unknown region {name!r}")
        for name in REGION_NAMES:
            value = colors.get(name)
            if value is None:
                problems.append(f"no colour for {name}")
            elif not isinstance(value, str) or not _HEX.match(value.strip()):
                problems.append(f"{name} is not a six-digit hex colour "
                                f"({value!r})")
            else:
                clean[name] = value.strip().lower()
    crest = body.get("crest")
    if not isinstance(crest, bool):
        problems.append(f"crest is not true or false ({crest!r})")
    size = body.get("size")
    if isinstance(size, bool) or not isinstance(size, (int, float)):
        problems.append(f"size is not a number ({size!r})")
    elif not SIZE_MIN <= size <= SIZE_MAX:
        problems.append(f"size {size} is outside {SIZE_MIN} to {SIZE_MAX}")
    if problems:
        return None, problems
    plumage = body.get("plumage")
    plumage = (" ".join(plumage.split())[:MAX_PLUMAGE_CHARS]
               if isinstance(plumage, str) else "")
    look = {"plumage": plumage or None, "crest": crest,
            "size": round(float(size), 2), "colors": clean}
    if marks is not None:
        look["marks"] = marks
    return look, []


def make_entry(sci, common, look, *, model, basis, today=None):
    """A generated table entry, keys in the order the file is written."""
    stamp = (today or datetime.date.today()).isoformat()
    entry = {"species_sci": sci, "species_common": common or sci,
             "source": SOURCE_GENERATED, "model": model, "generated": stamp,
             "basis": basis, "plumage": look["plumage"],
             "crest": look["crest"], "size": look["size"],
             "colors": {name: look["colors"][name] for name in REGION_NAMES}}
    if "marks" in look:
        entry["marks"] = dict(look["marks"])
    return entry


def empty_table():
    return {"version": LOOKS_VERSION, "species": []}


def hand_locked(table, sci):
    """True when this species' entry was corrected by hand: no run writes
    it again, --refresh included."""
    return any(e.get("species_sci") == sci and e.get("source") == SOURCE_HAND
               for e in table["species"])


def todo(union, table, refresh=None, marks=False):
    """The species a run asks the model about: --refresh names one or
    several (whatever the table holds); otherwise every species with no
    entry yet, and with `marks` also every generated entry written before
    the model had marks (no "marks" key). A hand-corrected entry is never
    on the list."""
    if refresh:
        names = [refresh] if isinstance(refresh, str) else list(refresh)
        work = []
        for sci in names:
            if hand_locked(table, sci) or sci in [s for s, _ in work]:
                continue
            common = dict(union).get(sci) or next(
                (e.get("species_common") for e in table["species"]
                 if e.get("species_sci") == sci), None)
            work.append((sci, common))
        return work
    have = {e.get("species_sci") for e in table["species"]}
    work = [(sci, common) for sci, common in union if sci not in have]
    if marks:
        named = dict(union)
        work += [(e["species_sci"],
                  named.get(e["species_sci"]) or e.get("species_common"))
                 for e in table["species"]
                 if e.get("source") != SOURCE_HAND and "marks" not in e]
    return work


def put_entry(table, entry):
    """Insert or replace one species' entry, keeping the file sorted. A
    hand-corrected entry is left exactly as it is: the second fence, behind
    todo(), so no caller can overwrite one by mistake."""
    if hand_locked(table, entry["species_sci"]):
        return table
    rest = [e for e in table["species"]
            if e.get("species_sci") != entry["species_sci"]]
    table["species"] = sorted(rest + [entry], key=lambda e: e["species_sci"])
    return table


def dump_table(table):
    """Stable text so a PR diff reads bird by bird: sorted species, one
    region per line, real Unicode, trailing newline."""
    body = {"version": table.get("version", LOOKS_VERSION),
            "species": sorted(table["species"],
                              key=lambda e: e["species_sci"])}
    return json.dumps(body, indent=2, ensure_ascii=False) + "\n"


# --- The per-species function -------------------------------------------------

def look_for(sci, common, subject, writer, *, portrait=True, today=None,
             notes=(), references=()):
    """One species' entry from its description and portrait.
    Returns (entry, problems): an entry and no problems, or None and what
    was wrong. `subject` is {description, image} as subject_for() gives it;
    `portrait=False` asks from the description alone. `notes` (texts) and
    `references` (JPEG bytes) come from the feeder's open notes (#810,
    #814); the photos ride after the portrait."""
    description = trim_description(subject.get("description"))
    image = subject.get("image") if portrait else None
    references = list(references)
    if not description and not image and not references:
        return None, ["no description and no portrait to go by"]
    images = ([("image/jpeg", image)] if image else []) + [
        ("image/jpeg", r) for r in references]
    reply = writer.complete(
        SYSTEM, build_prompt(common, sci, description, bool(image),
                             notes=list(notes), references=len(references)),
        images=images or None)
    if reply is None:
        return None, ["no answer from the model"]
    look, problems = check_look(parse_reply(reply), need_marks=True)
    if look is None:
        return None, problems
    basis = "+".join(p for p, on in (("portrait", image),
                                     ("description", description),
                                     ("notes", notes),
                                     ("photos", references)) if on)
    return (make_entry(sci, common, look, model=getattr(writer, "model", None),
                       basis=basis, today=today), [])


# --- The wire -----------------------------------------------------------------

def house_profile(path, sci):
    """(description, image_file) from the house's species_profile, read
    only; (None, None) when the store or the row is missing."""
    if not path or not os.path.exists(path):
        return None, None
    conn = sqlite3.connect(
        pathlib.Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        row = conn.execute(
            "SELECT description, image_file FROM species_profile"
            " WHERE species_sci = ?", (sci,)).fetchone()
    except sqlite3.Error:
        return None, None
    finally:
        conn.close()
    return (row[0], row[1]) if row else (None, None)


def shelf_portrait(media_dir, image_file):
    """The portrait's bytes off the shelf: the tile-sized sibling when it
    exists (640 px is plenty to name colours by, at a fraction of the
    tokens), else the full file, else None."""
    if not image_file:
        return None
    shelf = os.path.join(media_dir, species_profile.SPECIES_DIR)
    for name in (species_profile.thumb_name(image_file), image_file):
        try:
            with open(os.path.join(shelf, name), "rb") as f:
                return f.read()
        except OSError:
            continue
    return None


def subject_for(sci, db, media_dir, *, fetch_json=species_profile.get_json,
                fetch_bytes=species_profile.get_bytes):
    """{description, image} for one species: from the house's record when it
    has the bird, else from Wikipedia in memory (a species only a station
    has heard). Nothing is written either way."""
    description, image_file = house_profile(db, sci)
    image = shelf_portrait(media_dir, image_file)
    if description or image:
        return {"description": description, "image": image}
    summary = species_profile.parse_summary(
        fetch_json(species_profile.summary_url(sci)))
    image = fetch_bytes(summary["image_url"]) if summary["image_url"] else None
    return {"description": summary["description"], "image": image}


def open_notes(path):
    """{species_sci: {"common", "notes": [text], "photos": [bytes]}} for
    every open Looks note in the web app's store, read only; {} when the
    store or its tables are missing."""
    if not path or not os.path.exists(path):
        return {}
    conn = sqlite3.connect(
        pathlib.Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        rows = conn.execute(
            "SELECT id, species_sci, species_common, text FROM feeder_notes"
            " WHERE status = 'open' AND kind = 'looks' ORDER BY ts, id"
        ).fetchall()
        try:
            photos = conn.execute(
                "SELECT p.note_id, p.photo FROM feeder_note_photos p"
                " JOIN feeder_notes n ON n.id = p.note_id"
                " WHERE n.status = 'open' AND n.kind = 'looks'"
                " ORDER BY p.id").fetchall()
        except sqlite3.Error:      # a store from before photos (#814)
            photos = []
    except sqlite3.Error:
        return {}
    finally:
        conn.close()
    by_note = {}
    for note_id, photo in photos:
        by_note.setdefault(note_id, []).append(bytes(photo))
    out = {}
    for note_id, sci, common, text in rows:
        s = out.setdefault(sci, {"common": common, "notes": [], "photos": []})
        s["notes"].append(" ".join(text.split()))
        s["photos"] += by_note.get(note_id, [])
    return out


def note_photo_files(path):
    """[(file name, bytes)] for every photo on an open note, any kind:
    <genus-species>-note<id>-<photo id>.jpg."""
    if not path or not os.path.exists(path):
        return []
    conn = sqlite3.connect(
        pathlib.Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        rows = conn.execute(
            "SELECT n.species_sci, n.id, p.id, p.photo"
            " FROM feeder_note_photos p JOIN feeder_notes n"
            " ON n.id = p.note_id WHERE n.status = 'open'"
            " ORDER BY n.species_sci, p.id").fetchall()
    except sqlite3.Error:
        return []
    finally:
        conn.close()
    return [(f"{re.sub(r'[^a-z0-9]+', '-', sci.lower()).strip('-')}"
             f"-note{note}-{photo}.jpg", bytes(data))
            for sci, note, photo, data in rows]


def mask_species(path):
    """The year's mask file -> [(sci, common)], in the file's order. A row
    without a scientific name is skipped."""
    with open(os.path.expanduser(path)) as f:
        rows = json.load(f).get("species", [])
    return [(r["species_sci"].strip(), (r.get("species_common") or "").strip()
             or None)
            for r in rows if (r.get("species_sci") or "").strip()]


def load_table(path):
    if not path or not os.path.exists(path):
        return empty_table()
    with open(path, encoding="utf-8") as f:
        table = json.load(f)
    table.setdefault("version", LOOKS_VERSION)
    table.setdefault("species", [])
    return table


def write_table(path, table):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(dump_table(table))
    os.replace(tmp, path)


# --- The CLI ------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(
        description="Write the feeder scene's species looks from each "
                    "bird's portrait and description (#727)")
    ap.add_argument("--out", help="where the table is written; resumed from "
                    "when it exists (never orchid's deploy checkout)")
    ap.add_argument("--looks", default=SHIPPED_LOOKS,
                    help="the shipped table a fresh --out starts from "
                         f"(default {SHIPPED_LOOKS})")
    ap.add_argument("--refresh", metavar="SPECIES_SCI", action="append",
                    default=[], help="redo one species' look (repeatable)")
    ap.add_argument("--marks", action="store_true",
                    help="also redo every generated look written before "
                         "the model had marks (#801)")
    ap.add_argument("--species", metavar="SPECIES_SCI", action="append",
                    default=[], help="add a species by hand (repeatable)")
    ap.add_argument("--mask", metavar="FILE",
                    help="also dress every species in this year's-mask file "
                         "(listener.region_prior --year-mask), #829")
    ap.add_argument("--limit", type=int, default=0,
                    help="stop after this many species (a trial run)")
    ap.add_argument("--no-portrait", action="store_true",
                    help="ask from the description alone (to measure what "
                         "the portrait adds)")
    ap.add_argument("--notes", action="store_true",
                    help="redo the species with open Looks notes, showing "
                         "the model each note and its photos (#810, #814)")
    ap.add_argument("--note-photos", metavar="DIR",
                    help="write every open note's photos to DIR and stop")
    ap.add_argument("--model", help="the gateway model for this run "
                    "(default MERLE_GATEWAY_MODEL)")
    ap.add_argument("--dry-run", action="store_true",
                    help="print the looks, write nothing")
    args = ap.parse_args()
    quiz_db = (os.environ.get("MERLE_QUIZ_DB") or "").strip()
    if args.note_photos:
        files = note_photo_files(quiz_db)
        folder = os.path.expanduser(args.note_photos)
        os.makedirs(folder, exist_ok=True)
        for name, data in files:
            with open(os.path.join(folder, name), "wb") as f:
                f.write(data)
        print(f"[looks] {len(files)} note photos written to {folder}")
        return
    if not args.out and not args.dry_run:
        ap.error("--out is required (e.g. --out ~/feeder-looks.json)")

    config = gateway_config()
    if config is None:
        raise SystemExit("[looks] no AI_GATEWAY_API_KEY -- nothing written")
    writer = Gateway(config[0], args.model or config[1])

    out = os.path.expanduser(args.out) if args.out else None
    start = out if out and os.path.exists(out) else args.looks
    table = load_table(start)
    print(f"[looks] starting from {start} ({len(table['species'])} species)",
          flush=True)

    db, media_dir = species_profile.db_path(), species_profile.clips_dir()
    house = house_life_list(db)
    stations = []
    raw = (os.environ.get("MERLE_STATIONS") or "").strip()
    if raw:
        from flyway.liveness import parse_stations
        for name, url in parse_stations(raw):
            try:
                rows = station_roster(url)
            except Exception as e:
                print(f"[looks] {name}: roster unreachable ({e}) -- its "
                      "birds wait for the next run", flush=True)
                continue
            print(f"[looks] {name}: {len(rows)} species", flush=True)
            stations.append(rows)
    if args.mask:
        masked = mask_species(args.mask)
        print(f"[looks] year mask: {len(masked)} species", flush=True)
        stations.append(masked)
    union = species_union(house, stations, args.species)
    notes = {}
    if args.notes:
        if not quiz_db:
            raise SystemExit("[looks] --notes needs MERLE_QUIZ_DB (aviary-web's)")
        notes = open_notes(quiz_db)
        print(f"[looks] {len(notes)} species with open Looks notes, "
              f"{sum(len(n['photos']) for n in notes.values())} photos",
              flush=True)
        if not args.refresh:
            for sci in notes:
                if hand_locked(table, sci):
                    print(f"[looks] {notes[sci]['common']}: corrected by "
                          "hand -- its notes are for a hand fix", flush=True)
                else:
                    args.refresh.append(sci)
            if not args.refresh:
                print("[looks] nothing to redo", flush=True)
                return
        # A species only the notes know still has a name.
        union = list(union) + [(sci, n["common"]) for sci, n in notes.items()
                               if sci not in dict(union)]
    for sci in args.refresh:
        if hand_locked(table, sci):
            raise SystemExit(f"[looks] {sci} was corrected by hand "
                             '("source": "hand") -- left alone. Set its '
                             'source to "generated" to hand it back to the '
                             "tool.")
    work = todo(union, table, args.refresh, marks=args.marks)
    if args.limit:
        work = work[:args.limit]
    print(f"[looks] house {len(house)} species, {len(union)} in all; "
          f"{len(work)} to dress with {writer.model}", flush=True)

    counts = {"written": 0, "skipped": 0}
    for i, (sci, common) in enumerate(work):
        if i:
            time.sleep(species_profile.THROTTLE_S)
        name = common or sci
        try:
            subject = subject_for(sci, db, media_dir)
            noted = notes.get(sci) or {}
            entry, problems = look_for(sci, common, subject, writer,
                                       portrait=not args.no_portrait,
                                       notes=noted.get("notes", ()),
                                       references=noted.get("photos", ()))
        except Exception as e:
            entry, problems = None, [f"FAILED ({e})"]
        if entry is None:
            print(f"[looks] {name}: skipped -- {'; '.join(problems)}",
                  flush=True)
            counts["skipped"] += 1
            continue
        c = entry["colors"]
        print(f"[looks] {name}: {entry['plumage'] or 'no plumage note'}; "
              f"size {entry['size']}{', crest' if entry['crest'] else ''}; "
              f"back {c['back']} breast {c['breast']} crown {c['crown']} "
              f"wing {c['wing']}; marks "
              f"{', '.join(entry.get('marks') or {}) or 'none'} "
              f"({entry['basis']})", flush=True)
        counts["written"] += 1
        if not args.dry_run:
            put_entry(table, entry)
            write_table(out, table)    # after every bird: a crash loses one
    print(f"[looks] done: {counts['written']} dressed, {counts['skipped']} "
          "skipped (they wait for the next run)"
          + ("" if args.dry_run else f"; table at {out}"), flush=True)


if __name__ == "__main__":
    main()
