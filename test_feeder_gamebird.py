# The feeder scene's ground birds (#794): the numbers the two models are
# built from (tools/blender/gamebird.py) and the models the web app ships
# (turkey, pheasant, duck). What is held together here
# is the script, the files, and the songbird's regions that the looks table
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
SCRIPT = os.path.join(HERE, "tools", "blender", "gamebird.py")
MODELS = os.path.join(HERE, "web", "public", "models")

spec = importlib.util.spec_from_file_location("feeder_gamebird", SCRIPT)
gb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gb)


def model_file(kind):
    with open(os.path.join(MODELS, f"{kind}.glb"), "rb") as f:
        data = f.read()
    magic, _version, _length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    size, chunk = struct.unpack("<I4s", data[12:20])
    assert chunk == b"JSON"
    return json.loads(data[20:20 + size]), data[28 + size:]


def model_json(kind):
    return model_file(kind)[0]


def songbird_regions():
    with open(os.path.join(HERE, "tools", "blender", "bird.py"), encoding="utf-8") as f:
        block = re.search(r"^MATERIALS = \{(.*?)^\}", f.read(), re.S | re.M)
    return set(re.findall(r'"(\w+)":', block.group(1)))


def test_the_materials_are_the_songbirds_regions_and_the_fixed_ones():
    # The looks table colours a ground bird by the same names as any other.
    assert set(gb.MATERIALS) - set(gb.FIXED) == songbird_regions() - {"glint", "wingedge"}
    for name in gb.FIXED:
        assert name in gb.MATERIALS


@pytest.mark.parametrize("kind", sorted(gb.KINDS))
def test_each_bird_stands_on_the_ground(kind):
    k = gb.KINDS[kind]
    # A leg is as long as its hip is high, so the foot is at height 0, and
    # the hip is inside the body, not under it.
    hip_z = k["hip"][2]
    belly = min(k["stand"] + z - rz for _y, z, _rx, rz in k["body"] if rz)
    assert belly < hip_z < k["stand"]
    assert 0.4 < gb.height(kind) < 1.5
    # Every lofted shape closes to a point at both ends.
    for shape in (k["body"], k["neck"]):
        assert shape[0][2:] == (0, 0) and shape[-1][2:] == (0, 0)


def test_the_turkey_is_the_bigger_bird():
    assert gb.height("turkey") > gb.height("pheasant") * 1.4


@pytest.mark.parametrize("kind", sorted(gb.KINDS))
def test_the_committed_model_has_the_scripts_parts_and_materials(kind):
    model = model_json(kind)
    nodes = {n["name"] for n in model["nodes"]}
    for part in gb.PARTS:
        assert part in nodes, part
    assert ("fan" in nodes) == (kind == "turkey")
    materials = {m["name"] for m in model["materials"]}
    assert materials <= set(gb.MATERIALS)
    # The pheasant wears the collar; the turkey has none.
    assert ("collar" in materials) == (gb.KINDS[kind]["collar"] is not None)
    assert ("wattle" in materials) == (kind != "duck")


@pytest.mark.parametrize("kind", sorted(gb.KINDS))
def test_the_committed_model_is_built_from_these_numbers(kind):
    # The body stands where the script says, and the legs hang from its hips.
    model = model_json(kind)
    at = {n["name"]: n.get("translation", [0, 0, 0]) for n in model["nodes"]}
    k = gb.KINDS[kind]
    # Exported Y up: Blender's z is the file's y.
    assert at["body"][1] == pytest.approx(k["stand"], abs=1e-5)
    assert at["leg_L"][1] == pytest.approx(k["hip"][2], abs=1e-5)
    assert at["leg_L"][0] == pytest.approx(k["hip"][0], abs=1e-5)
    assert at["leg_R"][0] == pytest.approx(-k["hip"][0], abs=1e-5)


def test_turkey_has_one_textured_fan_with_a_continuous_spread():
    model = model_json("turkey")
    nodes = {n["name"]: n for n in model["nodes"]}
    assert "mesh" not in nodes["tail"]
    assert "snood" in nodes
    fan = model["meshes"][nodes["fan"]["mesh"]]
    assert fan["extras"]["targetNames"] == ["Folded", "Half"]
    assert len(fan["primitives"]) == 1
    vane = fan["primitives"][0]
    assert "TEXCOORD_0" in vane["attributes"]
    vertices = model["accessors"][vane["attributes"]["POSITION"]]["count"]
    assert len(vane["targets"]) == 2
    for target in vane["targets"]:
        assert model["accessors"][target["POSITION"]]["count"] == vertices
    assert len(model["images"]) == 1
    assert "bufferView" in model["images"][0]
    # Keep the feather work within the old turkey's mobile rendering cost.
    primitives = [p for mesh in model["meshes"] for p in mesh["primitives"]]
    assert len(primitives) <= 32
    assert sum(model["accessors"][p["indices"]]["count"] for p in primitives) <= 5874 * 3


def test_duck_has_a_separate_curl_and_paint_for_both_wing_faces():
    model, data = model_file("duck")
    nodes = {n["name"]: n for n in model["nodes"]}
    assert nodes["bird"]["extras"]["paint"] == "duck"
    assert "mesh" in nodes["curl"]
    assert model["nodes"].index(nodes["curl"]) in nodes["tail"]["children"]
    assert "images" not in model  # Share one GLB across all duck plumages.

    def vectors(index):
        acc = model["accessors"][index]
        view = model["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        assert acc["componentType"] == 5126
        fmt = {"VEC2": "<2f", "VEC3": "<3f"}[acc["type"]]
        step = view.get("byteStride", struct.calcsize(fmt))
        return [struct.unpack_from(fmt, data, start + i*step) for i in range(acc["count"])]

    for name in ("head", "body", "neck", "beak_upper", "beak_lower", "tail", "wing_L_1", "wing_R_1"):
        node = nodes[name]
        mesh = model["meshes"][node["mesh"]]
        for part in mesh["primitives"]:
            attrs = part["attributes"]
            coords = vectors(attrs["TEXCOORD_0"])
            assert all(0 < u < 1 and 0 < v < 1 for u, v in coords), name
            assert "NORMAL" in attrs
            if name.startswith("wing"):
                assert mesh["extras"]["targetNames"] == ["Spread"]
                assert any(201 <= 512*v <= 239 for _, v in coords)
                assert any(250 <= 512*v <= 506 for _, v in coords)
                folded = vectors(attrs["POSITION"])
                delta = vectors(part["targets"][0]["POSITION"])
                assert len(folded) == len(delta)
                x = node["translation"][0]
                assert max(abs(x + p[0]) for p in folded) < 0.24
                reach = max(abs(x + p[0] + d[0]) for p, d in zip(folded, delta))
                assert reach > 0.4
