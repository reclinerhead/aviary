# The feeder scene's squirrel (#826) and chipmunk (#851): the numbers the
# models are built from (tools/blender/critter.py) and the models the web
# app ships (web/public/models/<kind>.glb). What is held together here is
# the script, the files, and the part names the stage turns: a renamed part
# or a new colour without a rebuild fails. And every part faces outward:
# the squirrel shipped inside out at first, and its far eye showed through
# its head (#851).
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


def model_file(kind):
    """A .glb's description and its binary chunk."""
    with open(os.path.join(MODELS, f"{kind}.glb"), "rb") as f:
        data = f.read()
    magic, _version, _length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    size, chunk = struct.unpack("<I4s", data[12:20])
    assert chunk == b"JSON"
    desc = json.loads(data[20:20 + size])
    at = 20 + size
    bin_size, bin_chunk = struct.unpack("<I4s", data[at:at + 8])
    assert bin_chunk == b"BIN\x00"
    return desc, data[at + 8:at + 8 + bin_size]


def model_json(kind):
    return model_file(kind)[0]


def read_accessor(desc, blob, index):
    acc = desc["accessors"][index]
    view = desc["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    width = {"SCALAR": 1, "VEC3": 3}[acc["type"]]
    fmt = {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[acc["componentType"]]
    n = acc["count"] * width
    values = struct.unpack_from(f"<{n}{fmt}", blob, start)
    return [values[i:i + width] for i in range(0, n, width)] if width > 1 else list(values)


def stage_parts():
    """The part names web/lib/feederCritter.test.ts and the stage look up."""
    with open(os.path.join(HERE, "web", "components", "feederStage.ts"), encoding="utf-8") as f:
        text = f.read()
    block = text[text.index("critterVisit("):text.index("get critterVisiting")]
    return set(re.findall(r'part\("(\w+)"\)', block)) | set(re.findall(r'"(pouch_[LR])"', block))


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
    # Small against a turkey (gamebird.py: about 1.3 tall): a squirrel is
    # about 0.3 tall on all fours and half a unit long, a chipmunk about
    # half that.
    assert 0.12 < cr.tall(kind) * k["scale"] < 0.45
    assert 0.25 < cr.length(kind) * k["scale"] < 0.7


def test_the_chipmunk_is_about_half_the_squirrels_length():
    size = {kind: cr.length(kind) * cr.KINDS[kind]["scale"] for kind in ("squirrel", "chipmunk")}
    assert 0.4 < size["chipmunk"] / size["squirrel"] < 0.65


@pytest.mark.parametrize("kind", sorted(cr.KINDS))
def test_the_colours_are_plain_srgb(kind):
    for name, colour in cr.COLOURS[kind].items():
        assert re.fullmatch(r"#[0-9a-f]{6}", colour), name
        assert all(0 <= c <= 1 for c in cr.srgb_to_linear(colour))


def test_the_stage_turns_the_scripts_parts():
    extras = {p for parts in cr.EXTRA_PARTS.values() for p in parts}
    assert set(cr.EXTRA_PARTS) == set(cr.KINDS)
    assert stage_parts() == (set(cr.PARTS) | extras) - {"critter"}


def test_the_chipmunks_stripes_run_where_they_should():
    # Five dark stripes down the back: one down the middle, two each side.
    around = [cr.chip_body_region(i, -0.1) for i in range(0, 17)]
    assert around[0] == "stripe"
    assert [i for i, r in enumerate(around) if r == "stripe"] == [0, 3, 6]
    assert {around[4], around[5]} == {"pale"}
    assert around[16] == "belly"
    # On the face: white over the eye, the eye in the dark stripe, white
    # under it, and the brown cheek stripe below that.
    face = [cr.chip_head_region(i, -0.03) for i in range(0, 15)]
    eye = round(cr.CHIP_EYE_AROUND / (2 * cr.math.pi / cr.KINDS["chipmunk"]["head_sides"]))
    assert face[eye] == "facedark"
    above = max(i for i in range(eye) if face[i] != "facedark")
    below = min(i for i in range(eye, 15) if face[i] != "facedark")
    assert face[above] == "facepale" and face[below] == "facepale"
    assert "cheek" in face[below:]


@pytest.mark.parametrize("kind", sorted(cr.KINDS))
def test_the_committed_model_has_the_scripts_parts_and_colours(kind):
    model = model_json(kind)
    nodes = {n["name"] for n in model["nodes"]}
    for part in cr.PARTS + cr.EXTRA_PARTS[kind]:
        assert part in nodes, part
    materials = {m["name"] for m in model["materials"]}
    assert materials == set(cr.COLOURS[kind])
    # The colours in the file are the script's.
    for m in model["materials"]:
        want = cr.srgb_to_linear(cr.COLOURS[kind][m["name"]])
        got = m["pbrMetallicRoughness"]["baseColorFactor"][:3]
        assert got == pytest.approx(want, abs=1e-4), m["name"]


@pytest.mark.parametrize("kind", sorted(cr.KINDS))
def test_every_part_faces_outward(kind):
    # The volume a closed shell encloses, counted face by face, is positive
    # only when its faces look outward; inside out, it is negative, and the
    # scene (which draws front faces only) shows the inside of the far side.
    desc, blob = model_file(kind)
    for mesh in desc["meshes"]:
        volume = 0.0
        for prim in mesh["primitives"]:
            pts = read_accessor(desc, blob, prim["attributes"]["POSITION"])
            idx = read_accessor(desc, blob, prim["indices"])
            for a, b, c in zip(idx[0::3], idx[1::3], idx[2::3]):
                (ax, ay, az), (bx, by, bz), (cx, cy, cz) = pts[a], pts[b], pts[c]
                volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
        assert volume > 0, mesh["name"]
