# The feeder scene's flying birds (#803): the numbers the six models are
# built from (tools/blender/flier.py) and the models the web app ships
# (web/public/models/flier-*.glb). What is held together here is the
# script, the files, and the songbird's regions that the looks table
# colours: a new material or a renamed part without a rebuild fails.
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
SCRIPT = os.path.join(HERE, "tools", "blender", "flier.py")
MODELS = os.path.join(HERE, "web", "public", "models")

spec = importlib.util.spec_from_file_location("feeder_flier", SCRIPT)
fl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fl)


def model_json(kind):
    with open(os.path.join(MODELS, f"flier-{kind}.glb"), "rb") as f:
        data = f.read()
    magic, _version, _length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    size, chunk = struct.unpack("<I4s", data[12:20])
    assert chunk == b"JSON"
    return json.loads(data[20:20 + size])


def songbird_regions():
    with open(os.path.join(HERE, "tools", "blender", "bird.py"), encoding="utf-8") as f:
        block = re.search(r"^MATERIALS = \{(.*?)^\}", f.read(), re.S | re.M)
    return set(re.findall(r'"(\w+)":', block.group(1)))


def web_shapes():
    with open(os.path.join(HERE, "web", "lib", "feederSpecies.ts"), encoding="utf-8") as f:
        line = re.search(r"export const FLY_SHAPES[^=]*= \[(.*?)\]", f.read(), re.S)
    return set(re.findall(r'"(\w+)"', line.group(1)))


def test_the_shapes_are_the_web_apps():
    assert set(fl.KINDS) == web_shapes()


def test_the_materials_are_the_songbirds_regions_and_the_fixed_ones():
    # The looks table colours a flier by the same names as any other bird,
    # less the crest a bird in the air never shows.
    regions = songbird_regions() - {"glint", "wingedge", "crest"}
    assert set(fl.MATERIALS) - set(fl.FIXED) == regions
    for name in fl.FIXED:
        assert name in fl.MATERIALS


@pytest.mark.parametrize("kind", sorted(fl.KINDS))
def test_each_shape_is_a_wingspan_across(kind):
    # The scene scales each species to its own span from one unit.
    assert fl.span(kind) == pytest.approx(1.0, abs=0.08)


@pytest.mark.parametrize("kind", sorted(fl.KINDS))
def test_every_hull_closes_to_a_point(kind):
    k = fl.KINDS[kind]
    assert k["body"][0][2:] == (0, 0) and k["body"][-1][2:] == (0, 0)
    # The neck runs out from inside the body to the head.
    if k["neck"]:
        assert k["neck"][0][0] > k["body"][0][0]
        assert k["neck"][-1][0] < k["body"][0][0] or kind == "heron"


@pytest.mark.parametrize("kind", sorted(fl.KINDS))
def test_the_committed_model_has_the_scripts_parts_and_materials(kind):
    model = model_json(kind)
    nodes = {n["name"] for n in model["nodes"]}
    for part in fl.PARTS:
        assert part in nodes, part
    materials = {m["name"] for m in model["materials"]}
    assert materials <= set(fl.MATERIALS)
    assert ("neck" in materials) == (fl.KINDS[kind]["neck"] is not None)
    assert ("leg" in materials) == (fl.KINDS[kind]["legs"] is not None)


@pytest.mark.parametrize("kind", sorted(fl.KINDS))
def test_the_committed_model_is_built_from_these_numbers(kind):
    model = model_json(kind)
    at = {n["name"]: n.get("translation", [0, 0, 0]) for n in model["nodes"]}
    k = fl.KINDS[kind]
    # Exported Y up and facing +Z: Blender's (x, y, z) is the file's (x, z, -y).
    x, y, z = k["shoulder"]
    assert at["wing_L_1"][0] == pytest.approx(x, abs=1e-5)
    assert at["wing_L_1"][1] == pytest.approx(z, abs=1e-5)
    assert at["wing_L_1"][2] == pytest.approx(-y, abs=1e-5)
    assert at["wing_R_1"][0] == pytest.approx(-x, abs=1e-5)
    assert at["wing_L_2"][0] == pytest.approx(max(px for px, _ in k["arm"]), abs=1e-5)
    assert at["head"][2] == pytest.approx(-k["head_at"][1], abs=1e-5)
