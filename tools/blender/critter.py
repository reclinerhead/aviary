"""Build the feeder scene's ground animals (#826) and export each as a .glb.

    blender --background --python tools/blender/critter.py -- \
        --kind squirrel --out web/public/models/squirrel.glb

A desk-machine tool like bird.py, which it borrows its mesh builder from: no
box runs it, the exported model is committed, and a change to an animal is
a change to the numbers below. The same script runs under the `bpy` wheel
(`pip install bpy==5.2.2`, then `python tools/blender/critter.py ...`).

ONE SCRIPT, ONE KIND FOR NOW. The squirrel is the first; a chipmunk is meant
to be another entry in KINDS (smaller, with stripes), built from the same
parts. These are not birds: they are never dressed from the looks table, so
their colours are their own (COLOURS), written into the file, and the scene
uses them as they are.

The parts are RIGID, as the birds' are, and the browser animates them
(web/components/feederStage.ts, from the poses in web/lib/feederCritter.ts):

    critter                 the ground under the hind feet
      body                  pivots at the hips: it rears up to sit, and
                            tips and stretches as it runs and climbs
        head                turns, nods and tilts about the neck
        arm_L, arm_R        the front legs, swinging about the shoulder
        leg_L, leg_R        the hind legs: haunch and long foot, about
                            the hip, so the foot can stay flat when the
                            body rears up
        tail_1              three plume segments, each turning about the
          tail_2            end of the one before: the tail's curl and
            tail_3          its flick

The animal is built on all fours, facing -Y in Blender (so +Z in the
exported file), at the size it is drawn: one unit here is one unit of the
scene. The tail is built straight out behind; the scene curls it.
"""

import argparse
import math
import os
import sys

try:
    import bpy
except ImportError:  # the numbers below import without Blender, for the tests
    bpy = None

# The colours, as they look on screen (sRGB). The scene shows them as they
# are: no species table recolours an animal.
COLOURS = {
    "back": "#8d8a86",       # the grey coat
    "flank": "#9c806a",      # the warm brown wash along the sides
    "belly": "#ece7df",
    "crown": "#977a63",      # the brownish head
    "cheek": "#e6dfd4",
    "eye": "#0b0b0d",
    "glint": "#f4f4f4",
    "eyering": "#e8e1d4",
    "nose": "#5a4544",
    "ear": "#a88d78",
    "paw": "#6f5d50",
    "tail": "#7d7670",
    "fringe": "#ede9e3",     # the silver edge of the plume
}

# The parts every animal has, by node name: the scene looks them up.
PARTS = (
    "critter", "body", "head", "arm_L", "arm_R", "leg_L", "leg_R",
    "tail_1", "tail_2", "tail_3",
)

BODY_SIDES = 16
HEAD_SIDES = 14
LIMB_SIDES = 8
TAIL_SIDES = 12

# Everything that would differ for another animal. Lengths are scene units,
# measured at scale 1; `scale` sizes the whole animal.
#
#   hip         the body's pivot above the ground
#   body        cross-sections rump to nose, about the hip: (y, z, half-width,
#               half-height); +y is behind, -y ahead
#   neck        the head's pivot, from the hip
#   head        cross-sections back to nose, about the neck
#   shoulder    the left arm's pivot, from the hip; the arm reaches the ground
#   haunch      the left hind leg's pivot, from the hip
#   tail_at     the tail's root, from the hip
#   tail        each segment's length and its half-width and half-depth
KINDS = {
    "squirrel": {
        "scale": 1.3,
        "hip": 0.12,
        "body": [
            (0.075, 0.035, 0, 0),
            (0.055, 0.035, 0.055, 0.055),
            (0.0, 0.025, 0.085, 0.082),
            (-0.08, 0.018, 0.088, 0.082),
            (-0.16, 0.008, 0.076, 0.072),
            (-0.23, 0.004, 0.062, 0.062),
            (-0.28, 0.012, 0.045, 0.048),
            (-0.30, 0.016, 0, 0),
        ],
        "neck": (0, -0.27, 0.035),
        "head": [
            (0.055, 0.035, 0, 0),
            (0.04, 0.035, 0.045, 0.045),
            (0.0, 0.03, 0.062, 0.06),
            (-0.045, 0.022, 0.056, 0.05),
            (-0.085, 0.008, 0.038, 0.034),
            (-0.112, -0.002, 0.022, 0.02),
            (-0.124, -0.004, 0, 0),
        ],
        "shoulder": (0.04, -0.215, -0.02),
        "haunch": (0.058, 0.0, -0.02),
        "tail_at": (0, 0.07, 0.04),
        "tail": [(0.12, 0.06, 0.055), (0.15, 0.095, 0.085), (0.15, 0.1, 0.09)],
    },
}


def tall(kind):
    """The top of the head above the ground, on all fours: what the scene
    frames. At scale 1."""
    k = KINDS[kind]
    top = max(z + rz for _y, z, _rx, rz in k["head"])
    return k["hip"] + k["neck"][2] + top


def length(kind):
    """Nose to rump, tail not counted. At scale 1."""
    k = KINDS[kind]
    return k["body"][0][0] - (k["neck"][1] + k["head"][-1][0])


def srgb_to_linear(hex_colour):
    out = []
    for i in (1, 3, 5):
        c = int(hex_colour[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def _mesh():
    """bird.py's mesh builder. It needs Blender, so it is fetched late."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bird  # noqa: PLC0415

    return bird


def scaled(mesh, s):
    mesh.verts = [(x * s, y * s, z * s) for x, y, z in mesh.verts]
    return mesh


def blob(m, centre, radii, sides, material):
    """A closed egg along Y: a haunch, a paw."""
    cx, cy, cz = centre
    rx, ry, rz = radii
    stations = []
    for k in range(7):
        a = math.pi * k / 6
        y = cy + ry * math.cos(a)
        r = math.sin(a)
        stations.append((y, cz, rx * r, rz * r) if 0 < k < 6 else (y, cz, 0, 0))
    m.loft(stations, sides, lambda c: material)
    return m


def cone(m, base, rx, ry, tip, sides, material):
    """A small cone, base flat in the XY plane at `base`, up to `tip`."""
    bx, by, bz = base
    ring = [
        (bx + rx * math.cos(2 * math.pi * i / sides), by + ry * math.sin(2 * math.pi * i / sides), bz)
        for i in range(sides)
    ]
    for i in range(sides):
        j = (i + 1) % sides
        m.face([ring[i], ring[j], tip], material)
    m.face(ring[::-1], material)
    return m


def body_mesh(b, k):
    def region(c):
        x, _y, z = c
        if z < -0.035:
            return "belly"
        if z < 0.012 and abs(x) > 0.05:
            return "flank"
        return "back"

    m = b.Mesh()
    m.loft(k["body"], BODY_SIDES, region)
    return m


def head_mesh(b, k):
    def region(c):
        _x, y, z = c
        if z < 0.0 and y < 0.01:
            return "cheek"
        return "crown"

    m = b.Mesh()
    m.loft(k["head"], HEAD_SIDES, region)
    for side in (1, -1):
        # A big dark eye in a pale ring, set high on the side of the head.
        m.gem((side * 0.047, -0.03, 0.042), (0.012, 0.024, 0.022), "eyering")
        m.gem((side * 0.052, -0.031, 0.043), (0.011, 0.019, 0.018), "eye")
        m.gem((side * 0.061, -0.038, 0.05), (0.004, 0.005, 0.005), "glint")
        # An ear: a short cone, tipped back and out.
        cone(m, (side * 0.03, 0.012, 0.07), 0.016, 0.012, (side * 0.042, 0.03, 0.118), 6, "ear")
        # A whisker pad each side of the nose.
        m.gem((side * 0.016, -0.102, -0.006), (0.016, 0.018, 0.016), "cheek")
    m.gem((0, -0.123, 0.0), (0.012, 0.009, 0.01), "nose")
    return m


def arm_mesh(b, k):
    """The left front leg, from the shoulder down to the paw on the ground."""
    reach = k["hip"] + k["shoulder"][2]
    m = b.Mesh()
    # Lofted along Y, then stood on end: down is -Z.
    m.loft(
        [(0.0, 0, 0, 0), (0.01, 0, 0.028, 0.03), (0.05, 0, 0.02, 0.022),
         (reach - 0.012, 0, 0.014, 0.016), (reach, 0, 0, 0)],
        LIMB_SIDES,
        lambda c: "flank" if c[1] < 0.04 else "paw",
    )
    m.verts = [(x, -z, -y) for x, y, z in m.verts]
    blob(m, (0, -0.012, -reach + 0.008), (0.017, 0.024, 0.01), LIMB_SIDES, "paw")
    return m


def leg_mesh(b, k):
    """The left hind leg: a round haunch and a long foot flat on the ground."""
    drop = k["hip"] + k["haunch"][2]
    m = b.Mesh()
    blob(m, (0.006, 0.005, -0.004), (0.03, 0.058, 0.05), LIMB_SIDES, "flank")
    m.loft(
        [(0.05, -drop + 0.014, 0, 0), (0.035, -drop + 0.014, 0.016, 0.014),
         (-0.02, -drop + 0.012, 0.02, 0.012), (-0.075, -drop + 0.01, 0.018, 0.01),
         (-0.09, -drop + 0.01, 0, 0)],
        LIMB_SIDES,
        lambda c: "paw",
    )
    return m


def tail_mesh(b, seg_len, rx, rz, root=False):
    """One segment of the plume, straight out behind (+Y) from its joint,
    silver along its edges. Its ends are rounded and overlap
    the next segment's, so a curled tail shows no gap at a joint."""
    m = b.Mesh()
    lead = 0.02 if root else 0.06
    m.loft(
        [(-lead, 0, 0, 0), (-lead * 0.7, 0, rx * (0.45 if root else 0.85), rz * 0.85),
         (seg_len * 0.5, 0, rx, rz), (seg_len, 0, rx * 0.95, rz * 0.95),
         (seg_len + 0.04, 0, rx * 0.75, rz * 0.75), (seg_len + 0.065, 0, 0, 0)],
        TAIL_SIDES,
        # Seen side on, as the scene shows it, the plume's top and bottom
        # edges are its outline: silver there, grey-brown through the middle.
        lambda c: "fringe" if abs(c[2]) > rz * 0.66 else "tail",
    )
    return m


def make_materials():
    out = {}
    for name, colour in COLOURS.items():
        r, g, bl = srgb_to_linear(colour)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (r, g, bl, 1.0)
        bsdf.inputs["Roughness"].default_value = 1.0
        bsdf.inputs["Metallic"].default_value = 0.0
        out[name] = m
    return out


def build(kind):
    k = KINDS[kind]
    s = k["scale"]
    b = _mesh()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()

    def obj(name, mesh, at, parent):
        return b.make_object(
            name,
            scaled(mesh, s) if mesh is not None else None,
            tuple(v * s for v in at),
            parent,
            mats,
        )

    root = obj("critter", None, (0, 0, 0), None)
    body = obj("body", body_mesh(b, k), (0, 0, k["hip"]), root)
    obj("head", head_mesh(b, k), k["neck"], body)

    arm = arm_mesh(b, k)
    x, y, z = k["shoulder"]
    obj("arm_L", arm, (x, y, z), body)
    obj("arm_R", arm.mirrored(), (-x, y, z), body)

    leg = leg_mesh(b, k)
    x, y, z = k["haunch"]
    obj("leg_L", leg, (x, y, z), body)
    obj("leg_R", leg.mirrored(), (-x, y, z), body)

    parent = body
    at = k["tail_at"]
    for i, (seg_len, rx, rz) in enumerate(k["tail"]):
        parent = obj(f"tail_{i + 1}", tail_mesh(b, seg_len, rx, rz, root=i == 0), at, parent)
        at = (0, seg_len, 0)
    return b


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kind", required=True, choices=sorted(KINDS), help="which animal")
    parser.add_argument("--out", required=True, help="where to write the .glb")
    args = parser.parse_args(argv)
    b = build(args.kind)
    b.export(args.out, normals=False)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
