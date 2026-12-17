# =============================================================================
# aviary -- test_listener_feeder_looks.py
#
# The feeder scene's species table (issue #727): an answer is written only
# when it is whole and valid (every region the model has and no other,
# six-digit hex, a true/false crest, a plausible length) and is otherwise
# refused entire; the scene's size comes from the real length, gently; a
# plain run colours only species with no look or a prototype one; a
# hand-corrected look survives every run, --refresh included; and the file
# is written in a stable, diffable shape. No test reaches Wikipedia or the
# gateway.
# =============================================================================

import base64
import datetime
import json
import sqlite3

import pytest

from listener import feeder_looks, species_profile

CARDINAL = "Cardinalis cardinalis"
JAY = "Cyanocitta cristata"
CROW = "Corvus brachyrhynchos"


@pytest.fixture(autouse=True)
def no_wikipedia(monkeypatch):
    """No test may reach Wikipedia, including by forgetting to inject."""
    def refuse(url):
        raise AssertionError(f"test tried to fetch {url}")
    monkeypatch.setattr(species_profile, "get_json", refuse)
    monkeypatch.setattr(species_profile, "get_bytes", refuse)


def answer(**over):
    body = {"colors": {name: "#c4202b" for name in feeder_looks.REGION_NAMES},
            "crest": True, "length_cm": 22}
    body.update(over)
    return body


class Writer:
    """A stand-in gateway: hands back a canned reply and records calls."""
    model = "anthropic/claude-opus-5.5"

    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    def complete(self, system, prompt, *a, **kw):
        self.calls.append((system, prompt))
        return self.reply


def entry(sci, source, common="A bird"):
    return {"species_sci": sci, "species_common": common, "source": source,
            "colors": {"back": "#112233"}, "crest": False, "size": 1.0}


# --- The validator ------------------------------------------------------------

def test_a_whole_answer_becomes_a_look():
    look, reasons = feeder_looks.check_look(answer())
    assert reasons == []
    assert set(look) == {"colors", "crest", "size"}
    assert tuple(look["colors"]) == feeder_looks.REGION_NAMES
    assert look["crest"] is True
    assert look["size"] == feeder_looks.scene_size(22)


def test_colours_are_stored_lower_case():
    colors = {name: "#C4202B" for name in feeder_looks.REGION_NAMES}
    look, _ = feeder_looks.check_look(answer(colors=colors))
    assert set(look["colors"].values()) == {"#c4202b"}


def test_an_unknown_region_refuses_the_whole_answer():
    colors = {name: "#c4202b" for name in feeder_looks.REGION_NAMES}
    colors["eyebrow"] = "#ffffff"
    look, reasons = feeder_looks.check_look(answer(colors=colors))
    assert look is None
    assert any("eyebrow" in r for r in reasons)


def test_a_missing_region_refuses_the_whole_answer():
    colors = {name: "#c4202b" for name in feeder_looks.REGION_NAMES
              if name != "tailtip"}
    look, reasons = feeder_looks.check_look(answer(colors=colors))
    assert look is None
    assert reasons == ["no colour for tailtip"]


@pytest.mark.parametrize("bad", ["red", "#c42", "c4202b", "#c4202bff",
                                 "#gg0000", 12, None])
def test_a_bad_colour_refuses_the_whole_answer(bad):
    colors = {name: "#c4202b" for name in feeder_looks.REGION_NAMES}
    colors["beak"] = bad
    look, reasons = feeder_looks.check_look(answer(colors=colors))
    assert look is None
    assert len(reasons) == 1 and "beak" in reasons[0]


@pytest.mark.parametrize("crest", ["yes", 1, None])
def test_crest_must_be_true_or_false(crest):
    look, reasons = feeder_looks.check_look(answer(crest=crest))
    assert look is None
    assert reasons == ["crest is not true or false"]


@pytest.mark.parametrize("length", [0.22, 2, 220, 2200, "22", None, True,
                                    float("nan")])
def test_a_length_out_of_range_refuses_the_whole_answer(length):
    look, reasons = feeder_looks.check_look(answer(length_cm=length))
    assert look is None
    assert len(reasons) == 1 and "length_cm" in reasons[0]


def test_every_reason_is_reported_at_once():
    look, reasons = feeder_looks.check_look({"colors": {"back": "blue"}})
    assert look is None
    assert len(reasons) == len(feeder_looks.REGION_NAMES) + 2


def test_parse_reply_takes_a_fenced_or_chatty_answer_and_refuses_prose():
    body = json.dumps(answer())
    assert feeder_looks.parse_reply(body) == answer()
    assert feeder_looks.parse_reply(f"```json\n{body}\n```") == answer()
    assert feeder_looks.parse_reply(f"Here it is:\n{body}") == answer()
    assert feeder_looks.parse_reply("A red bird with a crest.") is None
    assert feeder_looks.parse_reply("[1, 2]") is None
    assert feeder_looks.parse_reply(None) is None


# --- Size ---------------------------------------------------------------------

def test_scene_size_is_gentle_and_clamped():
    assert feeder_looks.scene_size(15) == 1.0
    assert feeder_looks.scene_size(13) < 1.0 < feeder_looks.scene_size(28)
    assert feeder_looks.scene_size(9) == feeder_looks.MIN_SIZE
    assert feeder_looks.scene_size(120) == feeder_looks.MAX_SIZE
    sizes = [feeder_looks.scene_size(cm) for cm in range(6, 200)]
    assert sizes == sorted(sizes)


# --- The prompt ---------------------------------------------------------------

def test_the_prompt_names_every_region_and_where_it_is():
    prompt = feeder_looks.build_prompt("Northern Cardinal", CARDINAL, "Red.")
    for name, where in feeder_looks.REGIONS:
        assert f"- {name}: {where}" in prompt
    assert "Northern Cardinal (Cardinalis cardinalis)" in prompt
    assert "Red." in prompt


def test_the_portrait_rides_as_an_image_block_before_the_words():
    content = feeder_looks.build_content("Blue Jay", JAY, "Blue.", b"\xff\xd8jpg")
    assert [b["type"] for b in content] == ["image", "text"]
    assert content[0]["source"]["media_type"] == "image/jpeg"
    assert base64.b64decode(content[0]["source"]["data"]) == b"\xff\xd8jpg"
    assert isinstance(feeder_looks.build_content("Blue Jay", JAY, "Blue."), str)


def test_a_long_description_is_cut_at_a_paragraph():
    text = ("word " * 900).strip() + "\n\n" + ("tail " * 900).strip()
    cut = feeder_looks.trim_description(text)
    assert len(cut) <= feeder_looks.MAX_DESCRIPTION_CHARS
    assert cut.endswith("word")


# --- The per-species function -------------------------------------------------

def test_look_for_writes_a_generated_entry():
    writer = Writer(json.dumps(answer()))
    got, reasons = feeder_looks.look_for(
        CARDINAL, "Northern Cardinal", writer, "Red.", b"jpg",
        today=datetime.date(2026, 12, 17))
    assert reasons == []
    assert got["species_sci"] == CARDINAL
    assert got["species_common"] == "Northern Cardinal"
    assert got["source"] == "generated"
    assert got["model"] == Writer.model
    assert got["generated"] == "2026-12-17"
    assert got["from"] == "portrait and description"
    assert got["crest"] is True and got["colors"]["back"] == "#c4202b"
    assert writer.calls[0][0] == feeder_looks.SYSTEM


def test_look_for_says_when_it_had_no_portrait():
    got, _ = feeder_looks.look_for(CARDINAL, "Northern Cardinal",
                                   Writer(json.dumps(answer())), "Red.", None)
    assert got["from"] == "description only"


def test_an_invalid_answer_writes_nothing():
    got, reasons = feeder_looks.look_for(
        CARDINAL, "Northern Cardinal",
        Writer(json.dumps(answer(crest="yes"))), "Red.", None)
    assert got is None and reasons == ["crest is not true or false"]


def test_no_answer_is_transient_not_a_refusal():
    got, reasons = feeder_looks.look_for(CARDINAL, "Northern Cardinal",
                                         Writer(None), "Red.", None)
    assert got is None and reasons == []


# --- The worklist -------------------------------------------------------------

UNION = [(CARDINAL, "Northern Cardinal"), (JAY, "Blue Jay"),
         (CROW, "American Crow")]


def test_a_plain_run_colours_the_missing_and_the_prototypes():
    table = {"version": 1, "species": [entry(CARDINAL, "generated"),
                                       entry(JAY, "prototype")]}
    work, refused = feeder_looks.todo(UNION, table)
    assert work == [(JAY, "Blue Jay"), (CROW, "American Crow")]
    assert refused == []


def test_a_hand_correction_survives_a_plain_run():
    table = {"version": 1, "species": [entry(CARDINAL, "hand")]}
    work, _ = feeder_looks.todo(UNION, table)
    assert CARDINAL not in [sci for sci, _ in work]


def test_refresh_redoes_one_generated_look():
    table = {"version": 1, "species": [entry(CARDINAL, "generated")]}
    assert feeder_looks.todo(UNION, table, refresh=CARDINAL) == (
        [(CARDINAL, "Northern Cardinal")], [])


def test_a_hand_correction_survives_refresh_unless_forced():
    table = {"version": 1, "species": [entry(CARDINAL, "hand")]}
    assert feeder_looks.todo(UNION, table, refresh=CARDINAL) == (
        [], [(CARDINAL, "Northern Cardinal")])
    assert feeder_looks.todo(UNION, table, refresh=CARDINAL, force=True) == (
        [(CARDINAL, "Northern Cardinal")], [])


def test_refresh_knows_a_species_only_the_table_names():
    table = {"version": 1, "species": [entry("Pica pica", "generated",
                                             "Eurasian Magpie")]}
    assert feeder_looks.todo(UNION, table, refresh="Pica pica") == (
        [("Pica pica", "Eurasian Magpie")], [])


# --- The file -----------------------------------------------------------------

def test_the_table_is_written_sorted_and_stable(tmp_path):
    table = feeder_looks.empty_table()
    feeder_looks.put_entry(table, entry(JAY, "generated"))
    feeder_looks.put_entry(table, {**entry(CARDINAL, "hand"),
                                   "colors": {"leg": "#000001",
                                              "back": "#000002"}})
    feeder_looks.put_entry(table, entry(JAY, "hand"))      # replaces
    path = str(tmp_path / "looks.json")
    feeder_looks.write_table(path, table)
    text = open(path, encoding="utf-8").read()
    assert text.endswith("}\n")
    back = feeder_looks.load_table(path)
    assert [e["species_sci"] for e in back["species"]] == [CARDINAL, JAY]
    assert back["species"][1]["source"] == "hand"
    # Regions in the model's order whatever order they arrived in.
    assert list(back["species"][0]["colors"]) == ["back", "leg"]
    assert feeder_looks.dump_table(back) == text


def test_the_shipped_table_is_valid_and_in_the_tools_own_shape():
    table = feeder_looks.load_table(feeder_looks.SHIPPED_TABLE)
    assert table["species"], "the shipped table is empty"
    text = open(feeder_looks.SHIPPED_TABLE, encoding="utf-8").read()
    assert feeder_looks.dump_table(table) == text
    for e in table["species"]:
        assert e["source"] in feeder_looks.SOURCES
        assert set(e["colors"]) <= set(feeder_looks.REGION_NAMES)
        assert isinstance(e["crest"], bool)
        assert feeder_looks.MIN_SIZE <= e["size"] <= feeder_looks.MAX_SIZE
        if e["source"] == "generated":
            assert tuple(e["colors"]) == feeder_looks.REGION_NAMES


# --- What the model is shown --------------------------------------------------

def shelf(tmp_path, image_file="Cardinalis_cardinalis.jpg"):
    db = str(tmp_path / "earl.db")
    conn = sqlite3.connect(db)
    conn.executescript(species_profile.SCHEMA)
    conn.execute(
        "INSERT INTO species_profile (species_sci, description, image_file,"
        " fetched_ts) VALUES (?, ?, ?, 1)", (CARDINAL, "A red bird.", image_file))
    conn.commit()
    conn.close()
    media = tmp_path / "clips"
    (media / species_profile.SPECIES_DIR).mkdir(parents=True)
    return db, media


def test_the_shelf_gives_the_description_and_prefers_the_thumb(tmp_path):
    db, media = shelf(tmp_path)
    folder = media / species_profile.SPECIES_DIR
    (folder / "Cardinalis_cardinalis.jpg").write_bytes(b"full")
    assert feeder_looks.shelf_profile(db, str(media), CARDINAL) == (
        "A red bird.", b"full")
    (folder / "Cardinalis_cardinalis-thumb.jpg").write_bytes(b"thumb")
    assert feeder_looks.shelf_profile(db, str(media), CARDINAL) == (
        "A red bird.", b"thumb")


def test_the_shelf_is_honest_about_what_it_lacks(tmp_path):
    db, media = shelf(tmp_path)
    assert feeder_looks.shelf_profile(db, str(media), CARDINAL) == (
        "A red bird.", None)
    assert feeder_looks.shelf_profile(db, str(media), JAY) == (None, None)
    assert feeder_looks.shelf_profile(str(tmp_path / "none.db"), str(media),
                                      CARDINAL) == (None, None)


def test_the_store_is_opened_read_only(tmp_path):
    db, media = shelf(tmp_path)
    before = open(db, "rb").read()
    feeder_looks.shelf_profile(db, str(media), CARDINAL)
    assert open(db, "rb").read() == before


def test_a_bird_with_no_row_is_read_from_wikipedia_in_memory():
    page = {"query": {"pages": [{
        "title": "Blue jay", "extract": "The blue jay is blue.",
        "thumbnail": {"source": "https://example.org/jay.jpg",
                      "width": 900, "height": 600},
        "pageimage": "Jay.jpg"}]}}
    got = feeder_looks.wikipedia_profile(
        JAY, fetch_json=lambda url: page, fetch_bytes=lambda url: b"jay")
    assert got == ("The blue jay is blue.", b"jay")
