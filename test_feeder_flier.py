# The feeder scene's flying birds (#803): the numbers the models are built
# from (tools/blender/flier.py) and the models the web app ships
# (web/public/models/flier-*.glb). What is held together here is the
# script, the files, and the songbird's regions that the looks table
# colours: a new material or a renamed part without a rebuild fails.
#
# Six shapes are plain. The seventh, the accipiter (#909, the Cooper's
# Hawk), has a file of its own (tools/blender/accipiter.py) and is painted
# from an atlas: its proportions, its layout on the atlas and its two
# paintings are held here too.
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


def materials_of(kind):
    """A shape's materials: the plain fliers share one table, and a shape
    with a file of its own brings its own."""
    return fl.OWN[kind].MATERIALS if kind in fl.OWN else fl.MATERIALS


def fixed_of(kind):
    return fl.OWN[kind].FIXED if kind in fl.OWN else fl.FIXED


def test_the_shapes_are_the_web_apps():
    assert set(fl.KINDS) == web_shapes()


def test_the_materials_are_the_songbirds_regions_and_the_fixed_ones():
    # The looks table colours a flier by the same names as any other bird,
    # less the crest a bird in the air never shows.
    regions = songbird_regions() - {"glint", "wingedge", "crest"}
    assert set(fl.MATERIALS) - set(fl.FIXED) == regions
    for name in fl.FIXED:
        assert name in fl.MATERIALS
    # A shape of its own is coloured by the same names, so the looks table
    # still dresses it when its painting has not loaded.
    for kind, own in fl.OWN.items():
        assert set(own.MATERIALS) - set(own.FIXED) <= songbird_regions() - {"wingedge", "crest"}, kind
        for name in own.FIXED:
            assert name in own.MATERIALS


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
    assert materials <= set(materials_of(kind))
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


# --- The accipiter (#909) ----------------------------------------------------

acc = fl.accipiter


def test_the_accipiter_is_a_coopers_hawk_in_its_proportions():
    # 35 to 50 cm long on a wingspan of 62 to 99 cm, tail 17 to 24 cm: the
    # bird is about half as long as its wings are wide, and nearly half of
    # that is tail.
    assert acc.wingspan() == pytest.approx(1.0, abs=0.02)
    assert 0.49 <= acc.length() <= 0.53
    assert 0.21 <= acc.TAIL_LENGTH <= 0.25
    assert acc.TAIL_LENGTH / acc.length() == pytest.approx(0.45, abs=0.04)
    # Short and BROAD wings: the chord is about a quarter of the wingspan,
    # and widest at the secondaries, not at the body.
    chord = [acc.along(acc.TRAILING, x) - acc.along(acc.LEADING, x) for x in acc.ARM_X]
    assert 0.22 <= max(chord) <= 0.27
    assert max(chord) > chord[0] and max(chord) > chord[-1]
    # The head reaches well ahead of the wings, and the tail's tip is round.
    bill_tip = acc.HEAD_AT[1] + acc.head_point(*acc.BILL_TIP)[1]
    assert min(y for _, y in acc.LEADING) - bill_tip > 0.06
    assert acc.TAIL_TIP[-1][1] < 0.5 < acc.TAIL_TIP[0][1]


def test_the_accipiters_bill_is_short_deep_and_hooked():
    ridge = [row[0] for row in acc.BILL_UPPER]
    edge = [row[1] for row in acc.BILL_UPPER]
    length = max(f for f, _ in ridge) - ridge[0][0]
    depth = ridge[0][1] - acc.BILL_LOWER[0][1][1]
    assert depth > length  # deeper at the base than it is long
    # The hook hangs below the lower mandible, and curls back under the ridge.
    assert acc.BILL_TIP[1] < min(z for _, z in [acc.BILL_LOWER[0][1], acc.BILL_LOWER[1][1]]) - 0.2
    assert acc.BILL_TIP[0] < max(f for f, _ in ridge)
    assert all(a[1] >= b[1] for a, b in zip(edge, edge[1:]))


def test_the_accipiters_paintings_keep_to_their_rectangles():
    rects = acc.LAYOUT
    for name, (x, y, w, h) in rects.items():
        assert 0 <= x and 0 <= y and x + w <= acc.ATLAS and y + h <= acc.ATLAS, name
    names = sorted(rects)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            ax, ay, aw, ah = rects[a]
            bx, by, bw, bh = rects[b]
            apart = ax + aw <= bx or bx + bw <= ax or ay + ah <= by or by + bh <= ay
            assert apart, (a, b)
    seen = set()
    for name, mesh, *_ in acc.parts():
        if mesh is None:
            continue
        assert len(mesh.faces) == len(mesh.uvs) == len(mesh.tags) == len(mesh.mats), name
        for px, tag in zip(mesh.uvs, mesh.tags):
            seen.add(tag)
            if tag == "mouth":
                continue
            x, y, w, h = rects[tag]
            for u, v in px:
                assert x - 1e-6 <= u <= x + w + 1e-6 and y - 1e-6 <= v <= y + h + 1e-6, (name, tag, u, v)
    assert seen == set(rects) | {"mouth"}
    # The head has the largest share: it is what a visitor zooms in on.
    area = {name: w * h for name, (_, _, w, h) in rects.items()}
    assert max(area, key=area.get) == "head"


def test_the_accipiters_upper_and_under_sides_are_different_paintings():
    by_name = {name: mesh for name, mesh, *_ in acc.parts() if mesh is not None}
    for part, pair in (("wing_L_1", ("wing_up", "wing_dn")), ("wing_L_2", ("wing_up", "wing_dn")),
                       ("wing_R_1", ("wing_up", "wing_dn")), ("wing_R_2", ("wing_up", "wing_dn")),
                       ("tail", ("tail_up", "tail_dn"))):
        mesh = by_name[part]
        for tag in pair:
            faces = [f for f, t in zip(mesh.faces, mesh.tags) if t == tag]
            assert faces, (part, tag)
        # Faces of the under side look down, those of the upper side up
        # (the edge of the plate goes with the upper side).
        for face, tag in zip(mesh.faces, mesh.tags):
            n = acc._normal([mesh.verts[i] for i in face])
            if tag == pair[1]:
                assert n[2] < 0, (part, tag)
    # The body is one hull unrolled from the middle of the back (the top of
    # its rectangle) round one side to the middle of the under side (the
    # bottom): its back and its belly are different pixels.
    body = by_name["body"]
    _, y0, _, h = acc.LAYOUT["body"]
    first, last = acc.BODY[0][0], acc.BODY[-1][0]
    spine = keel = 0
    for face, px, tag in zip(body.faces, body.uvs, body.tags):
        if tag != "body":
            continue
        for i, (_, v) in zip(face, px):
            x, y, z = body.verts[i]
            if abs(x) > 1e-9 or not first < y < last:
                continue
            if z > 0:
                assert v == pytest.approx(y0), (y, z)
                spine += 1
            else:
                assert v == pytest.approx(y0 + h), (y, z)
                keel += 1
    assert spine and keel


def test_the_committed_accipiter_is_painted_all_over_and_light():
    model = model_json("accipiter")
    bird = next(n for n in model["nodes"] if n["name"] == "bird")
    assert bird["extras"]["paint"] == "whole"
    for mesh in model["meshes"]:
        for primitive in mesh["primitives"]:
            assert sorted(primitive["attributes"]) == ["POSITION", "TEXCOORD_0"], mesh["name"]
    assert os.path.getsize(os.path.join(MODELS, "flier-accipiter.glb")) < 200_000
    # The plain fliers carry no UVs: a painting cannot land on them.
    for kind in fl.KINDS:
        if kind in fl.OWN:
            continue
        for mesh in model_json(kind)["meshes"]:
            for primitive in mesh["primitives"]:
                assert "TEXCOORD_0" not in primitive["attributes"], (kind, mesh["name"])


def test_the_coopers_hawks_two_paintings_are_listed_and_there():
    with open(os.path.join(HERE, "web", "data", "feeder-paint.json"), encoding="utf-8") as f:
        row = json.load(f)["Accipiter cooperii"]
    assert list(row["forms"]) == ["adult", "immature"]
    for label, form in row["forms"].items():
        assert form["paint"] == f"coopers-hawk-{label}.png"
        with open(os.path.join(MODELS, form["paint"]), "rb") as f:
            head = f.read(24)
        assert head[1:4] == b"PNG"
        assert struct.unpack(">II", head[16:24]) == (acc.ATLAS, acc.ATLAS)
    # The paint script paints from this model's own numbers, by these names.
    with open(os.path.join(HERE, "tools", "blender", "coopers_hawk.py"), encoding="utf-8") as f:
        script = f.read()
    for label in row["forms"]:
        assert f'"name": "{label}"' in script
