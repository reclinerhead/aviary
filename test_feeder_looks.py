# =============================================================================
# aviary -- test_feeder_looks.py
#
# The feeder-looks desk tool (#727), its pure halves. What is pinned: the
# region list is the model's (bird.py's MATERIALS) and the scene's
# (feederSpecies.ts's REGIONS); a reply is taken whole or not at all; the
# worklist is "no look yet"; a hand-corrected entry survives every kind of
# run; and the committed table itself passes the validator. The model call
# and the look of the results are desk-checked.
# =============================================================================

import datetime
import json
import os
import re

import gateway_client as gw
from tools import feeder_looks as fl

HERE = os.path.dirname(os.path.abspath(__file__))


def good_reply(**over):
    body = {"plumage": "adult male, breeding", "crest": True, "size": 1.25,
            "colors": {name: "#3F6FD0" for name in fl.REGION_NAMES},
            "marks": {}}
    body.update(over)
    return body


class FakeWriter:
    model = "anthropic/test"

    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    def complete(self, system, prompt, images=None):
        self.calls.append((system, prompt, images))
        return self.reply


# --- The contract -------------------------------------------------------------

def test_the_regions_are_the_models_and_the_scenes():
    with open(os.path.join(HERE, "tools", "blender", "bird.py"),
              encoding="utf-8") as f:
        block = re.search(r"^MATERIALS = \{(.*?)^\}", f.read(), re.S | re.M)
    materials = re.findall(r'^\s+"(\w+)":', block.group(1), re.M)
    # Two materials are not a species' choice: the glint is the eye's
    # highlight, a fixed white, and the wing feathers' pale edging is
    # worked out by the scene from the wing colour.
    assert [m for m in materials if m not in ("glint", "wingedge")] == list(
        fl.REGION_NAMES)
    with open(os.path.join(HERE, "web", "lib", "feederSpecies.ts"),
              encoding="utf-8") as f:
        block = re.search(r"export const REGIONS = \[(.*?)\] as const",
                          f.read(), re.S)
    assert re.findall(r'"(\w+)"', block.group(1)) == list(fl.REGION_NAMES)


def test_the_marks_are_the_models_and_the_scenes():
    with open(os.path.join(HERE, "tools", "blender", "bird.py"),
              encoding="utf-8") as f:
        block = re.search(r"^MARKS = \{(.*?)^\}", f.read(), re.S | re.M)
    assert re.findall(r'^\s+"(\w+)":', block.group(1), re.M) == list(
        fl.MARK_NAMES)
    with open(os.path.join(HERE, "web", "lib", "feederSpecies.ts"),
              encoding="utf-8") as f:
        block = re.search(r"export const MARKS = \[(.*?)\] as const",
                          f.read(), re.S)
    assert re.findall(r'"(\w+)"', block.group(1)) == list(fl.MARK_NAMES)
    # A mark is never also a region: one name, one place in an entry.
    assert not set(fl.MARK_NAMES) & set(fl.REGION_NAMES)


def test_the_shipped_model_carries_every_mark_and_region():
    """The committed songbird.glb is the script's: a mark the table names
    and the file lacks would be a bird silently missing its stripe."""
    import struct
    with open(os.path.join(HERE, "web", "public", "models", "songbird.glb"),
              "rb") as f:
        data = f.read()
    size = struct.unpack("<I", data[12:16])[0]
    names = {m["name"] for m in json.loads(data[20:20 + size])["materials"]}
    assert names == (set(fl.REGION_NAMES) | {"glint", "wingedge"}
                     | {"mark_" + name for name in fl.MARK_NAMES})


def test_the_prompt_places_every_mark_on_the_model():
    for name, where in fl.MARKS:
        assert f"- {name}: {where}" in fl.SYSTEM
    assert '"marks": {' in fl.SYSTEM and str(fl.MAX_MARKS) in fl.SYSTEM


def test_the_prompt_places_every_region_on_the_model():
    for name, where in fl.REGIONS:
        assert f"- {name}: {where}" in fl.SYSTEM
        assert f'"{name}": "#rrggbb"' in fl.SYSTEM
    assert str(fl.SIZE_MIN) in fl.SYSTEM and str(fl.SIZE_MAX) in fl.SYSTEM


def test_the_prompt_names_the_bird_and_carries_the_description():
    p = fl.build_prompt("Blue Jay", "Cyanocitta cristata", "A blue bird.",
                        True)
    assert "Blue Jay (Cyanocitta cristata)" in p and "A blue bird." in p
    assert "portrait" in p
    p = fl.build_prompt(None, "Cyanocitta cristata", "A blue bird.", False)
    assert "Cyanocitta cristata (Cyanocitta cristata)" in p
    assert "portrait" not in p
    assert "go by the portrait" in fl.build_prompt("Jay", "C. c.", "", True)


def test_a_long_description_is_cut_at_a_sentence():
    text = "One sentence here. " * 400
    cut = fl.trim_description(text)
    assert len(cut) <= fl.MAX_DESCRIPTION_CHARS and cut.endswith(".")
    assert fl.trim_description("  short  ") == "short"
    assert fl.trim_description(None) == ""


# --- Reply validation ---------------------------------------------------------

def test_a_good_reply_becomes_a_look():
    look, problems = fl.check_look(good_reply())
    assert problems == []
    assert look["crest"] is True and look["size"] == 1.25
    assert look["plumage"] == "adult male, breeding"
    assert set(look["colors"]) == set(fl.REGION_NAMES)
    assert look["colors"]["back"] == "#3f6fd0"       # lowercased


def test_a_reply_parses_out_of_a_fence_or_prose():
    fenced = "```json\n" + json.dumps(good_reply()) + "\n```"
    assert fl.parse_reply(fenced) == good_reply()
    assert fl.parse_reply("Here it is: " + json.dumps(good_reply())) == \
        good_reply()
    assert fl.parse_reply("no json here") is None
    assert fl.parse_reply("{not json}") is None
    assert fl.parse_reply("[1, 2]") is None
    assert fl.parse_reply(None) is None


def test_marks_are_kept_in_the_models_order_and_lowercased():
    look, problems = fl.check_look(good_reply(
        marks={"wingspots": "#F3F1EA", "eyestripe": "#1c1b1e"}),
        need_marks=True)
    assert problems == []
    assert list(look["marks"].items()) == [("eyestripe", "#1c1b1e"),
                                           ("wingspots", "#f3f1ea")]
    assert fl.check_look(good_reply(), need_marks=True)[0]["marks"] == {}


def test_a_bad_mark_fails_the_whole_reply():
    look, problems = fl.check_look(good_reply(marks={"monocle": "#ffffff"}))
    assert look is None and problems == ["unknown mark 'monocle'"]
    look, problems = fl.check_look(good_reply(marks={"nape": "red"}))
    assert look is None and problems[0].startswith("mark nape is not")
    look, problems = fl.check_look(good_reply(marks=["nape"]))
    assert look is None and problems == ["marks is not an object"]
    many = {name: "#ffffff" for name in fl.MARK_NAMES[:fl.MAX_MARKS + 1]}
    look, problems = fl.check_look(good_reply(marks=many))
    assert look is None and "more than" in problems[0]


def test_a_reply_must_say_its_marks_and_an_old_entry_need_not():
    body = good_reply()
    del body["marks"]
    look, problems = fl.check_look(body)
    assert problems == [] and "marks" not in look
    look, problems = fl.check_look(body, need_marks=True)
    assert look is None and problems == ["no marks object"]


def test_an_unknown_region_fails_the_whole_reply():
    body = good_reply()
    body["colors"]["wingbar"] = "#ffffff"
    look, problems = fl.check_look(body)
    assert look is None and problems == ["unknown region 'wingbar'"]


def test_a_missing_region_fails_the_whole_reply():
    body = good_reply()
    del body["colors"]["leg"]
    look, problems = fl.check_look(body)
    assert look is None and problems == ["no colour for leg"]


def test_a_bad_colour_fails_the_whole_reply():
    for bad in ("blue", "#fff", "#12345g", "3f6fd0", 123, ""):
        body = good_reply()
        body["colors"]["back"] = bad
        look, problems = fl.check_look(body)
        assert look is None, bad
        assert len(problems) == 1 and problems[0].startswith("back is not")


def test_a_size_out_of_range_fails_the_whole_reply():
    for bad in (0.5, 2.0, "1.2", None, True):
        look, problems = fl.check_look(good_reply(size=bad))
        assert look is None and len(problems) == 1, bad
    assert fl.check_look(good_reply(size=fl.SIZE_MIN))[0] is not None
    assert fl.check_look(good_reply(size=fl.SIZE_MAX))[0] is not None
    assert fl.check_look(good_reply(size=1))[0]["size"] == 1.0


def test_a_crest_that_is_not_a_boolean_fails_the_whole_reply():
    for bad in ("yes", 1, None):
        look, problems = fl.check_look(good_reply(crest=bad))
        assert look is None and len(problems) == 1


def test_every_problem_is_reported_at_once():
    body = good_reply(size=9, crest="no")
    body["colors"]["back"] = "navy"
    look, problems = fl.check_look(body)
    assert look is None and len(problems) == 3
    assert fl.check_look(None) == (None, ["the answer is not a JSON object"])
    assert fl.check_look({"crest": True, "size": 1})[1] == \
        ["no colors object"]


def test_the_plumage_note_is_optional_and_bounded():
    assert fl.check_look(good_reply(plumage=None))[0]["plumage"] is None
    long = fl.check_look(good_reply(plumage="x " * 200))[0]["plumage"]
    assert len(long) <= fl.MAX_PLUMAGE_CHARS


# --- The per-species function -------------------------------------------------

def test_look_for_shows_the_model_the_portrait_and_writes_an_entry():
    writer = FakeWriter(json.dumps(good_reply()))
    entry, problems = fl.look_for(
        "Cyanocitta cristata", "Blue Jay",
        {"description": "A blue bird.", "image": b"jpeg"}, writer,
        today=datetime.date(2026, 12, 17))
    assert problems == []
    assert writer.calls[0][0] == fl.SYSTEM
    assert writer.calls[0][2] == [("image/jpeg", b"jpeg")]
    assert list(entry) == ["species_sci", "species_common", "source", "model",
                           "generated", "basis", "plumage", "crest", "size",
                           "colors", "marks"]
    assert entry["marks"] == {}
    assert entry["source"] == "generated" and entry["model"] == "anthropic/test"
    assert entry["generated"] == "2026-12-17"
    assert entry["basis"] == "portrait+description"
    assert list(entry["colors"]) == list(fl.REGION_NAMES)


def test_look_for_can_go_by_the_description_alone():
    writer = FakeWriter(json.dumps(good_reply()))
    entry, _ = fl.look_for("C c", "Jay", {"description": "Blue.",
                                          "image": b"jpeg"}, writer,
                           portrait=False)
    assert writer.calls[0][2] is None and entry["basis"] == "description"
    entry, _ = fl.look_for("C c", "Jay", {"description": None,
                                          "image": b"jpeg"}, writer)
    assert entry["basis"] == "portrait"


def test_look_for_refuses_an_invalid_reply_and_a_silent_model():
    bad = good_reply(size=7)
    entry, problems = fl.look_for("C c", "Jay", {"description": "Blue."},
                                  FakeWriter(json.dumps(bad)))
    assert entry is None and "size 7" in problems[0]
    entry, problems = fl.look_for("C c", "Jay", {"description": "Blue."},
                                  FakeWriter(None))
    assert entry is None and problems == ["no answer from the model"]
    entry, problems = fl.look_for("C c", "Jay", {"description": "Blue."},
                                  FakeWriter("I cannot say."))
    assert entry is None and problems == ["the answer is not a JSON object"]


def test_look_for_asks_nothing_with_nothing_to_go_by():
    writer = FakeWriter(json.dumps(good_reply()))
    entry, problems = fl.look_for("C c", "Jay", {"description": None,
                                                 "image": None}, writer)
    assert entry is None and writer.calls == []
    assert problems == ["no description and no portrait to go by"]


# --- The worklist and the table -----------------------------------------------

def entry(sci, source="generated", back="#111111"):
    look, _ = fl.check_look(good_reply())
    e = fl.make_entry(sci, sci.upper(), look, model="m", basis="description",
                      today=datetime.date(2026, 12, 17))
    e["source"] = source
    e["colors"]["back"] = back
    return e


def test_the_worklist_is_species_with_no_look_yet():
    table = {"version": 1, "species": [entry("A a")]}
    union = [("A a", "Aa"), ("B b", "Bb"), ("C c", None)]
    assert fl.todo(union, table) == [("B b", "Bb"), ("C c", None)]
    assert fl.todo(union, fl.empty_table()) == union


def test_refresh_names_one_species_whatever_the_table_holds():
    table = {"version": 1, "species": [entry("A a")]}
    assert fl.todo([("A a", "Aa")], table, refresh="A a") == [("A a", "Aa")]
    # Not on any life list any more: the table's own name is used.
    assert fl.todo([], table, refresh="A a") == [("A a", "A A")]


def test_refresh_takes_several_species_once_each():
    table = {"version": 1, "species": [entry("A a"), entry("B b"),
                                       entry("H h", source="hand")]}
    assert fl.todo([("B b", "Bb")], table,
                   refresh=["B b", "A a", "B b", "H h"]) == \
        [("B b", "Bb"), ("A a", "A A")]


def test_a_marks_run_redoes_generated_looks_older_than_the_marks():
    old = entry("A a")
    del old["marks"]
    hand = entry("H h", source="hand")
    del hand["marks"]
    table = {"version": 1, "species": [old, entry("B b"), hand]}
    union = [("A a", "Aa"), ("B b", "Bb"), ("N n", "Nn")]
    assert fl.todo(union, table) == [("N n", "Nn")]
    assert fl.todo(union, table, marks=True) == [("N n", "Nn"), ("A a", "Aa")]


def test_a_hand_corrected_entry_survives_a_plain_run_and_a_refresh():
    hand = entry("A a", source="hand", back="#abcdef")
    table = {"version": 1, "species": [hand, entry("B b")]}
    union = [("A a", "Aa"), ("B b", "Bb")]
    assert fl.hand_locked(table, "A a") and not fl.hand_locked(table, "B b")
    assert fl.todo(union, table) == []
    assert fl.todo(union, table, refresh="A a") == []
    # And the second fence: even handed a fresh entry, the table keeps the
    # correction byte for byte.
    before = json.dumps(hand, sort_keys=True)
    fl.put_entry(table, entry("A a", back="#000000"))
    kept = next(e for e in table["species"] if e["species_sci"] == "A a")
    assert json.dumps(kept, sort_keys=True) == before
    # A generated entry is replaced.
    fl.put_entry(table, entry("B b", back="#222222"))
    assert [e["colors"]["back"] for e in table["species"]] == \
        ["#abcdef", "#222222"]


def test_the_table_is_written_sorted_and_reads_back(tmp_path):
    table = fl.empty_table()
    fl.put_entry(table, entry("Z z"))
    fl.put_entry(table, entry("A a"))
    path = str(tmp_path / "feeder-looks.json")
    fl.write_table(path, table)
    with open(path, encoding="utf-8") as f:
        text = f.read()
    assert text.endswith("\n") and text == fl.dump_table(table)
    back = fl.load_table(path)
    assert [e["species_sci"] for e in back["species"]] == ["A a", "Z z"]
    assert fl.load_table(str(tmp_path / "missing.json")) == fl.empty_table()


def test_a_station_only_species_comes_from_wikipedia_and_writes_nothing(
        tmp_path):
    asked = []

    def fetch_json(url):
        asked.append(url)
        return {"query": {"pages": [{
            "extract": "A grey bird of the north.",
            "thumbnail": {"source": "https://example.org/x.jpg",
                          "width": 9, "height": 9},
            "pageimage": "x.jpg"}]}}

    subject = fl.subject_for("Perisoreus canadensis",
                             str(tmp_path / "no-earl.db"), str(tmp_path),
                             fetch_json=fetch_json,
                             fetch_bytes=lambda url: b"jpeg:" + url.encode())
    assert subject["description"] == "A grey bird of the north."
    assert subject["image"] == b"jpeg:https://example.org/x.jpg"
    assert len(asked) == 1 and os.listdir(tmp_path) == []


def test_a_house_species_comes_off_the_shelf_thumb_first(tmp_path):
    from listener import species_profile
    db = str(tmp_path / "earl.db")
    conn = species_profile.connect(db)
    conn.execute("INSERT INTO species_profile (species_sci, description,"
                 " image_file, fetched_ts) VALUES (?,?,?,?)",
                 ("Cyanocitta cristata", "A blue bird.",
                  "Cyanocitta_cristata.jpg", 1))
    conn.commit()
    conn.close()
    shelf = tmp_path / "clips" / species_profile.SPECIES_DIR
    shelf.mkdir(parents=True)
    (shelf / "Cyanocitta_cristata.jpg").write_bytes(b"full")

    def no_fetch(url):
        raise AssertionError("the house has this bird; nothing is fetched")

    media = str(tmp_path / "clips")
    got = fl.subject_for("Cyanocitta cristata", db, media,
                         fetch_json=no_fetch, fetch_bytes=no_fetch)
    assert got == {"description": "A blue bird.", "image": b"full"}
    (shelf / "Cyanocitta_cristata-thumb.jpg").write_bytes(b"thumb")
    got = fl.subject_for("Cyanocitta cristata", db, media,
                         fetch_json=no_fetch, fetch_bytes=no_fetch)
    assert got["image"] == b"thumb"


# --- The gateway's image input ------------------------------------------------

def test_an_image_rides_ahead_of_the_prompt_and_text_only_is_unchanged():
    body = gw.gateway_payload("voice", "prompt", "m",
                              images=[("image/jpeg", b"\xff\xd8")])
    assert set(body) == {"model", "max_tokens", "system", "messages"}
    assert body["messages"] == [{"role": "user", "content": [
        {"type": "image", "source": {"type": "base64",
                                     "media_type": "image/jpeg",
                                     "data": "/9g="}},
        {"type": "text", "text": "prompt"}]}]
    for none in (None, []):
        assert gw.gateway_payload("voice", "prompt", "m", images=none) == \
            gw.gateway_payload("voice", "prompt", "m")
    assert gw.gateway_payload("voice", "prompt", "m")["messages"] == \
        [{"role": "user", "content": "prompt"}]


# --- The committed table ------------------------------------------------------

def test_the_shipped_table_passes_the_validator():
    table = fl.load_table(os.path.join(HERE, fl.SHIPPED_LOOKS))
    assert table["version"] == fl.LOOKS_VERSION
    names = [e["species_sci"] for e in table["species"]]
    assert names == sorted(names) and len(names) == len(set(names))
    assert fl.dump_table(table) == open(
        os.path.join(HERE, fl.SHIPPED_LOOKS), encoding="utf-8").read()
    for e in table["species"]:
        look, problems = fl.check_look(e)
        assert problems == [], (e["species_sci"], problems)
        assert e["source"] in (fl.SOURCE_GENERATED, fl.SOURCE_HAND)
        assert e["species_common"]


# --- Notes and reference photos (#810, #814) ----------------------------------

NOTES_DDL = (
    "CREATE TABLE feeder_notes (id INTEGER PRIMARY KEY, species_sci TEXT,"
    " species_common TEXT, kind TEXT, text TEXT, station TEXT, ts INTEGER,"
    " status TEXT, fixed_ts INTEGER, fixed_ref TEXT);"
    "CREATE TABLE feeder_note_photos (id INTEGER PRIMARY KEY, note_id INTEGER,"
    " ts INTEGER, width INTEGER, height INTEGER, photo BLOB, thumb BLOB);")


def notes_db(tmp_path, photos=True):
    import sqlite3
    path = str(tmp_path / "quiz.db")
    conn = sqlite3.connect(path)
    conn.executescript(NOTES_DDL if photos else NOTES_DDL.split(";")[0])
    rows = [
        (1, "Cardinalis cardinalis", "Northern Cardinal", "looks",
         "Crest\n taller", "orchid", 10, "open"),
        (2, "Cardinalis cardinalis", "Northern Cardinal", "moves",
         "Hop more", "orchid", 11, "open"),
        (3, "Cardinalis cardinalis", "Northern Cardinal", "looks",
         "Old note", "kestrel", 5, "fixed"),
        (4, "Sitta carolinensis", "White-breasted Nuthatch", "looks",
         "Black cap", "birdhouse", 12, "open"),
    ]
    conn.executemany(
        "INSERT INTO feeder_notes (id, species_sci, species_common, kind, text,"
        " station, ts, status) VALUES (?,?,?,?,?,?,?,?)", rows)
    if photos:
        conn.executemany(
            "INSERT INTO feeder_note_photos (id, note_id, ts, width, height,"
            " photo, thumb) VALUES (?,?,0,1,1,?,?)",
            [(1, 1, b"\xff\xd8\xffA", b"t"), (2, 2, b"\xff\xd8\xffB", b"t"),
             (3, 3, b"\xff\xd8\xffC", b"t"), (4, 1, b"\xff\xd8\xffD", b"t")])
    conn.commit()
    conn.close()
    return path


def test_open_notes_are_the_open_looks_notes_with_their_photos(tmp_path):
    notes = fl.open_notes(notes_db(tmp_path))
    assert list(notes) == ["Cardinalis cardinalis", "Sitta carolinensis"]
    card = notes["Cardinalis cardinalis"]
    assert card["common"] == "Northern Cardinal"
    assert card["notes"] == ["Crest taller"]          # no moves, no fixed
    assert card["photos"] == [b"\xff\xd8\xffA", b"\xff\xd8\xffD"]
    assert notes["Sitta carolinensis"]["photos"] == []


def test_open_notes_reads_a_store_from_before_photos_and_no_store(tmp_path):
    notes = fl.open_notes(notes_db(tmp_path, photos=False))
    assert notes["Cardinalis cardinalis"]["photos"] == []
    assert fl.open_notes(str(tmp_path / "none.db")) == {}
    assert fl.open_notes("") == {}


def test_note_photo_files_names_every_open_notes_photo(tmp_path):
    files = fl.note_photo_files(notes_db(tmp_path))
    assert [name for name, _ in files] == [
        "cardinalis-cardinalis-note1-1.jpg",
        "cardinalis-cardinalis-note2-2.jpg",
        "cardinalis-cardinalis-note1-4.jpg",
    ]


def test_look_for_shows_the_notes_and_the_photos_after_the_portrait():
    writer = FakeWriter(json.dumps(good_reply()))
    entry, problems = fl.look_for(
        "Cardinalis cardinalis", "Northern Cardinal",
        {"description": "A red bird.", "image": b"portrait"}, writer,
        notes=["Crest taller"], references=[b"ref1", b"ref2"])
    assert problems == []
    _, prompt, images = writer.calls[0]
    assert images == [("image/jpeg", b"portrait"), ("image/jpeg", b"ref1"),
                      ("image/jpeg", b"ref2")]
    assert "The next 2 are reference photos" in prompt
    assert "- Crest taller" in prompt
    assert entry["basis"] == "portrait+description+notes+photos"


def test_a_prompt_without_notes_is_unchanged():
    assert fl.build_prompt("Jay", "C c", "Blue.", True) == (
        "Bird: Jay (C c)\n\nThe image is this species' portrait.\n\n"
        "Description:\n<<<\nBlue.\n>>>")


def test_the_year_mask_adds_only_species_with_no_look_yet(tmp_path):
    mask = tmp_path / "year-mask.json"
    mask.write_text(json.dumps({"species": [
        {"species_sci": "A a", "species_common": "Aa", "geo": 0.5, "weeks": 9},
        {"species_sci": "M m", "species_common": "Mm", "geo": 0.04, "weeks": 1},
        {"species_sci": " ", "species_common": "nobody"},
        {"species_sci": "N n", "species_common": ""},
    ]}))
    masked = fl.mask_species(str(mask))
    assert masked == [("A a", "Aa"), ("M m", "Mm"), ("N n", None)]
    table = {"version": 1, "species": [entry("A a")]}
    union = fl.species_union([("A a", "Aa")], [masked], [])
    assert fl.todo(union, table) == [("M m", "Mm"), ("N n", None)]


def test_shared_songbird_has_plumage_uvs_and_articulated_wings():
    with open(os.path.join(HERE, "web", "public", "models", "songbird.glb"), "rb") as f:
        assert f.read(4) == b"glTF"
        f.seek(12)
        length = int.from_bytes(f.read(4), "little")
        assert f.read(4) == b"JSON"
        model = json.loads(f.read(length))

    nodes = {node["name"]: node for node in model["nodes"]}
    for side in ("L", "R"):
        arm = nodes[f"wing_{side}_1"]
        assert nodes[f"wing_{side}_2"] in [model["nodes"][i] for i in arm["children"]]
    primitives = [p for mesh in model["meshes"] for p in mesh["primitives"]]
    # Optional #801 mark meshes are hidden on the painted Blue Jay.
    primitives = [p for p in primitives if not model["materials"][p["material"]]["name"].startswith("mark_")]
    for primitive in primitives:
        material = model["materials"][primitive["material"]]["name"]
        if material not in ("beak", "eye", "glint", "leg", "crest"):
            assert "TEXCOORD_0" in primitive["attributes"], material
    # Keep the mobile feeder within the original number of draw groups.
    assert len(primitives) <= 25
    assert sum(model["accessors"][p["indices"]]["count"] for p in primitives) <= 4000 * 3
