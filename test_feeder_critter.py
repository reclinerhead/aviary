# The feeder scene's squirrel (#826): the numbers the model is built from
# (tools/blender/critter.py) and the model the web app ships
# (web/public/models/squirrel.glb). What is held together here is the
# script, the file, and the part names the stage turns: a renamed part or
# a new colour without a rebuild fails.
#
# Nothing here needs Blender: the script's numbers import without it, and a
# .glb's description is plain JSON behind a twelve-byte header.

import importlib.util
import json
import os
import re
import struct

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "tools", "blender", "critter.py")
MODELS = os.path.join(HERE, "web", "public", "models")

spec = importlib.util.spec_from_file_location("feeder_critter", SCRIPT)
cr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cr)


def model_json(kind):
    with open(os.path.join(MODELS, f"{kind}.glb"), "rb") as f:
        data = f.read()
    magic, _version, _length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    size, chunk = struct.unpack("<I4s", data[12:20])
    assert chunk == b"JSON"
    return json.loads(data[20:20 + size])


def stage_parts():
    """The part names web/lib/feederCritter.test.ts and the stage look up."""
    with open(os.path.join(HERE, "web", "components", "feederStage.ts"), encoding="utf-8") as f:
        text = f.read()
    block = text[text.index("critterVisit("):text.index("get critterVisiting")]
    return set(re.findall(r'part\("(\w+)"\)', block))


@pytest.mark.parametrize("kind", sorted(cr.KINDS))
def test_each_animal_stands_on_the_ground(kind):
    k = cr.KINDS[kind]
    # Every lofted shape closes to a point at both ends.
    for shape in (k["body"], k["head"]):
        assert shape[0][2:] == (0, 0) and shape[-1][2:] == (0, 0)
    # The belly clears the ground, and the legs reach it from inside the body.
    belly = min(k["hip"] + z - rz for _y, z, _rx, rz in k["body"] if rz)
    assert 0 < belly < k["hip"]
    assert 0 < k["hip"] + k["shoulder"][2] < k["hip"]
    assert 0 < k["hip"] + k["haunch"][2] < k["hip"]
    # Small against a turkey (gamebird.py: about 1.3 tall), big against a
    # songbird: a squirrel is about 0.3 tall on all fours, half a unit long.
    assert 0.2 < cr.tall(kind) * k["scale"] < 0.45
    assert 0.35 < cr.length(kind) * k["scale"] < 0.7


def test_the_colours_are_plain_srgb():
    for name, colour in cr.COLOURS.items():
        assert re.fullmatch(r"#[0-9a-f]{6}", colour), name
        assert all(0 <= c <= 1 for c in cr.srgb_to_linear(colour))


def test_the_stage_turns_the_scripts_parts():
    assert stage_parts() <= set(cr.PARTS)
    assert stage_parts() == set(cr.PARTS) - {"critter"}


@pytest.mark.parametrize("kind", sorted(cr.KINDS))
def test_the_committed_model_has_the_scripts_parts_and_colours(kind):
    model = model_json(kind)
    nodes = {n["name"] for n in model["nodes"]}
    for part in cr.PARTS:
        assert part in nodes, part
    materials = {m["name"] for m in model["materials"]}
    assert materials == set(cr.COLOURS)
    # The colours in the file are the script's.
    for m in model["materials"]:
        want = cr.srgb_to_linear(cr.COLOURS[m["name"]])
        got = m["pbrMetallicRoughness"]["baseColorFactor"][:3]
        assert got == pytest.approx(want, abs=1e-4), m["name"]
