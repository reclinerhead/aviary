"""Build the feeder scene's flying birds (#803) and export each as a .glb.

    blender --background --python tools/blender/flier.py -- \
        --kind hawk --out web/public/models/flier-hawk.glb

and the same for falcon, owl, goose, crane, heron and accipiter.

A desk-machine tool like bird.py and gamebird.py, whose mesh builder it
borrows: no box runs it, the exported models are committed, and a change to
a flying bird is a change to the numbers below.

These are the birds heard passing OVER the yard: a hawk circling, a skein
of geese, a heron going home. None of them comes down to the feeder, so
each model is built in flight, wings out and feet tucked (or trailing, for
the crane and the heron), and is only ever seen from below and from a way
off. Six plain shapes cover every bird the scene flies over
(web/lib/feederSpecies.ts says which bird takes which):

    hawk     broad wings with fingered tips, a short fanned tail: the
             buteos, eagles, the osprey and most accipiters
    falcon   narrow, pointed, swept wings and a long tail: falcons, gulls,
             terns, swallows, swifts, the nighthawk, shorebirds
    owl      broad, rounded wings, a short tail and a big round head
    goose    a heavy body, long neck held straight out, long wings: geese,
             swans, the loon
    crane    the goose's straight neck, longer, with legs trailing
    heron    the neck drawn back into an S and the legs trailing

A seventh, `accipiter`, is a hawk of the woods drawn with more care (short
round wings, a long tail, a head with a brow and a hooked bill) and painted
from an atlas instead of dressed in flat colours. It has a file of its own,
accipiter.py, which this script builds like the others; its row in KINDS is
that file's summary of itself.

The parts are RIGID, as the songbird's are, and the browser animates them
(web/components/feederStage.ts):

    bird                    the bird's middle
      body                  the body, with the neck and trailing legs
        head                turns a little about the top of the neck
          beak_upper
          beak_lower
        tail                fans and tilts to steer
        wing_L_1            flaps about the shoulder
          wing_L_2          ... and the hand about the wrist
        wing_R_1
          wing_R_2

Colour is by NAMED MATERIAL, the songbird's regions (the contract with
web/lib/feederSpecies.ts), so a species' row in the looks table dresses
these models too. The arm of the wing is `wing` and the hand `wingtip`; the
body is `back` above and `breast` and `belly` below. One material is new:
`neck`, which no species names. The scene paints it from the region the
species' flyover entry chooses (a Canada Goose's neck is the black of its
crown, a swan's the white of its throat).

The models are built with a wingspan of one unit; the scene draws each
species at its own span. The bird faces -Y in Blender, so +Z in the
exported file, with its left wing toward +X.
"""

import argparse
import os
import sys

try:
    import bpy
except ImportError:  # the numbers below import without Blender, for the tests
    bpy = None

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import accipiter  # noqa: E402

# The songbird's regions, and the plain colours they have before a species
# recolours them: a brown bird of prey.
MATERIALS = {
    "back": (0.36, 0.27, 0.19),
    "breast": (0.78, 0.70, 0.58),
    "belly": (0.84, 0.78, 0.68),
    "crown": (0.36, 0.27, 0.19),
    "cheek": (0.66, 0.58, 0.48),
    "throat": (0.82, 0.76, 0.66),
    "eye": (0.03, 0.03, 0.03),
    "glint": (0.95, 0.95, 0.95),
    "beak": (0.30, 0.28, 0.26),
    "wing": (0.40, 0.31, 0.23),
    "wingtip": (0.24, 0.19, 0.15),
    "tail": (0.55, 0.35, 0.22),
    "tailtip": (0.30, 0.22, 0.16),
    "leg": (0.55, 0.50, 0.30),
    "neck": (0.36, 0.27, 0.19),
}

# Materials a species does not choose: the light in the eye, and the neck,
# which the scene paints from the region the species' entry names.
FIXED = ("glint", "neck")

BODY_SIDES = 12
HEAD_SIDES = 10
NECK_SIDES = 8

# Every number that differs between the shapes. Lengths are in wingspans.
#
#   body        cross-sections nose to tail: (y, z, half-width, half-height)
#   neck        None, or cross-sections from the shoulders out to the head
#               (y, z, half-width, half-height), lofted with the body
#   head_at     the head's joint, from the body's middle
#   head        the skull: (length, half-width, half-height)
#   beak        (length, depth) of the upper half; `hooked` bends its tip
#   shoulder    the left wing's joint, from the body's middle
#   arm         the inner wing's outline, (out, back) from the shoulder;
#               the wrist is where it ends, at `out` = arm[-1] reach
#   hand        the outer wing's outline, from the wrist
#   fingers     None, or (count, reach, width): slotted primaries
#   tail_at     the tail's joint, from the body's middle
#   tail        the tail's outline, (side, back) from its joint, and where
#               its tip band starts
#   legs        None, or how far behind the tail the trailing feet reach
#               (0 for feet that show but are tucked under it)
KINDS = {
    "hawk": {
        "body": [
            (-0.10, 0.0, 0, 0),
            (-0.085, 0.0, 0.035, 0.035),
            (-0.04, 0.0, 0.06, 0.055),
            (0.03, 0.0, 0.065, 0.06),
            (0.10, 0.005, 0.045, 0.04),
            (0.15, 0.01, 0.022, 0.018),
            (0.17, 0.01, 0, 0),
        ],
        "neck": None,
        "head_at": (0, -0.09, 0.012),
        "head": (0.075, 0.034, 0.033),
        "beak": (0.032, 0.016),
        "hooked": True,
        "shoulder": (0.035, -0.035, 0.012),
        "arm": [(0.0, -0.055), (0.21, -0.065), (0.21, 0.115), (0.12, 0.125), (0.0, 0.13)],
        "hand": [(0.0, -0.065), (0.13, -0.055), (0.17, -0.03), (0.17, 0.09), (0.09, 0.11), (0.0, 0.115)],
        "fingers": (5, 0.095, 0.024),
        "tail_at": (0, 0.15, 0.008),
        "tail": ([(-0.022, 0.0), (-0.07, 0.13), (-0.035, 0.145), (0.0, 0.15), (0.035, 0.145), (0.07, 0.13), (0.022, 0.0)], 0.115),
        "legs": None,
    },
    "falcon": {
        "body": [
            (-0.09, 0.0, 0, 0),
            (-0.075, 0.0, 0.028, 0.028),
            (-0.035, 0.0, 0.045, 0.042),
            (0.03, 0.0, 0.045, 0.042),
            (0.10, 0.004, 0.03, 0.028),
            (0.14, 0.008, 0.015, 0.012),
            (0.155, 0.008, 0, 0),
        ],
        "neck": None,
        "head_at": (0, -0.08, 0.01),
        "head": (0.06, 0.027, 0.027),
        "beak": (0.024, 0.012),
        "hooked": True,
        "shoulder": (0.03, -0.03, 0.01),
        "arm": [(0.0, -0.04), (0.17, -0.05), (0.17, 0.07), (0.0, 0.09)],
        "hand": [(0.0, -0.05), (0.15, -0.025), (0.30, 0.075), (0.24, 0.075), (0.10, 0.07), (0.0, 0.07)],
        "fingers": None,
        "tail_at": (0, 0.135, 0.006),
        "tail": ([(-0.018, 0.0), (-0.032, 0.17), (0.0, 0.175), (0.032, 0.17), (0.018, 0.0)], 0.145),
        "legs": None,
    },
    "owl": {
        "body": [
            (-0.08, 0.0, 0, 0),
            (-0.07, 0.0, 0.05, 0.05),
            (-0.02, 0.0, 0.075, 0.07),
            (0.05, 0.0, 0.07, 0.065),
            (0.11, 0.004, 0.045, 0.04),
            (0.145, 0.008, 0.02, 0.018),
            (0.16, 0.008, 0, 0),
        ],
        "neck": None,
        "head_at": (0, -0.07, 0.018),
        "head": (0.11, 0.07, 0.065),
        "beak": (0.022, 0.014),
        "hooked": True,
        "shoulder": (0.045, -0.03, 0.012),
        "arm": [(0.0, -0.06), (0.2, -0.07), (0.2, 0.13), (0.0, 0.14)],
        "hand": [(0.0, -0.07), (0.12, -0.072), (0.21, -0.045), (0.255, 0.015), (0.24, 0.075), (0.16, 0.115), (0.0, 0.13)],
        "fingers": None,
        "tail_at": (0, 0.14, 0.006),
        "tail": ([(-0.03, 0.0), (-0.055, 0.09), (0.0, 0.1), (0.055, 0.09), (0.03, 0.0)], 0.07),
        "legs": None,
    },
    "goose": {
        "body": [
            (-0.12, 0.0, 0, 0),
            (-0.10, 0.0, 0.045, 0.045),
            (-0.04, 0.0, 0.07, 0.062),
            (0.05, 0.0, 0.07, 0.06),
            (0.13, 0.004, 0.048, 0.04),
            (0.19, 0.008, 0.02, 0.018),
            (0.21, 0.008, 0, 0),
        ],
        "neck": [
            (-0.09, 0.0, 0.032, 0.034),
            (-0.17, 0.004, 0.022, 0.024),
            (-0.27, 0.008, 0.02, 0.021),
            (-0.33, 0.01, 0.02, 0.021),
        ],
        "head_at": (0, -0.345, 0.012),
        "head": (0.07, 0.026, 0.028),
        "beak": (0.05, 0.012),
        "hooked": False,
        "shoulder": (0.04, -0.04, 0.012),
        "arm": [(0.0, -0.05), (0.2, -0.055), (0.2, 0.08), (0.0, 0.1)],
        "hand": [(0.0, -0.055), (0.15, -0.035), (0.26, 0.025), (0.24, 0.06), (0.12, 0.075), (0.0, 0.08)],
        "fingers": None,
        "tail_at": (0, 0.19, 0.008),
        "tail": ([(-0.03, 0.0), (-0.045, 0.06), (0.0, 0.075), (0.045, 0.06), (0.03, 0.0)], 0.05),
        "legs": None,
    },
    "crane": {
        "body": [
            (-0.10, 0.0, 0, 0),
            (-0.085, 0.0, 0.035, 0.035),
            (-0.03, 0.0, 0.055, 0.05),
            (0.05, 0.0, 0.055, 0.048),
            (0.12, 0.004, 0.035, 0.03),
            (0.16, 0.008, 0.015, 0.013),
            (0.175, 0.008, 0, 0),
        ],
        "neck": [
            (-0.08, 0.0, 0.024, 0.026),
            (-0.18, 0.003, 0.016, 0.017),
            (-0.30, 0.006, 0.014, 0.015),
            (-0.36, 0.008, 0.014, 0.015),
        ],
        "head_at": (0, -0.375, 0.009),
        "head": (0.055, 0.02, 0.022),
        "beak": (0.075, 0.009),
        "hooked": False,
        "shoulder": (0.03, -0.03, 0.01),
        "arm": [(0.0, -0.055), (0.21, -0.06), (0.21, 0.1), (0.0, 0.12)],
        "hand": [(0.0, -0.06), (0.13, -0.05), (0.2, -0.02), (0.2, 0.08), (0.1, 0.1), (0.0, 0.1)],
        "fingers": (5, 0.08, 0.02),
        "tail_at": (0, 0.16, 0.008),
        "tail": ([(-0.025, 0.0), (-0.04, 0.06), (0.0, 0.07), (0.04, 0.06), (0.025, 0.0)], 0.05),
        "legs": 0.2,
    },
    "heron": {
        "body": [
            (-0.09, 0.0, 0, 0),
            (-0.075, 0.0, 0.03, 0.032),
            (-0.03, 0.0, 0.048, 0.045),
            (0.05, 0.0, 0.048, 0.043),
            (0.11, 0.004, 0.032, 0.028),
            (0.15, 0.008, 0.014, 0.012),
            (0.165, 0.008, 0, 0),
        ],
        # Drawn back: the neck sags into a pouch under the shoulders and the
        # head rests just ahead of them.
        "neck": [
            (-0.07, -0.01, 0.026, 0.03),
            (-0.1, -0.045, 0.028, 0.034),
            (-0.125, -0.04, 0.022, 0.026),
            (-0.14, -0.012, 0.016, 0.018),
        ],
        "head_at": (0, -0.15, -0.004),
        "head": (0.06, 0.02, 0.022),
        "beak": (0.1, 0.012),
        "hooked": False,
        "shoulder": (0.03, -0.03, 0.012),
        "arm": [(0.0, -0.06), (0.21, -0.065), (0.21, 0.12), (0.0, 0.13)],
        "hand": [(0.0, -0.065), (0.12, -0.065), (0.2, -0.04), (0.245, 0.02), (0.23, 0.08), (0.14, 0.115), (0.0, 0.12)],
        "fingers": None,
        "tail_at": (0, 0.145, 0.008),
        "tail": ([(-0.025, 0.0), (-0.04, 0.055), (0.0, 0.065), (0.04, 0.055), (0.025, 0.0)], 0.045),
        "legs": 0.24,
    },
    # Built by accipiter.py, from numbers of its own.
    "accipiter": accipiter.KIND,
}

# The shapes with a file of their own: painted, so exported with their UVs.
OWN = {"accipiter": accipiter}

# The parts every flier has, by node name: the scene looks them up.
PARTS = (
    "bird", "body", "head", "beak_upper", "beak_lower", "tail",
    "wing_L_1", "wing_L_2", "wing_R_1", "wing_R_2",
)

WING_THICK = 0.008


def span(kind):
    """Tip to tip, wings level: the shoulder, the arm and the hand (or
    the fingers past it), both sides. One unit, near enough, for each."""
    k = KINDS[kind]
    arm = max(x for x, _ in k["arm"])
    hand = max(x for x, _ in k["hand"])
    if k["fingers"]:
        hand = max(hand, max(x for x, _ in k["hand"]) - 0.02 + k["fingers"][1])
    return 2 * (k["shoulder"][0] + arm + hand)


def _mesh():
    """bird.py's mesh builder. It needs Blender, so it is fetched late."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bird  # noqa: PLC0415

    return bird


def moved(mesh, dx, dy, dz):
    mesh.verts = [(x + dx, y + dy, z + dz) for x, y, z in mesh.verts]
    return mesh


def body_mesh(b, k):
    def region(c):
        _, y, z = c
        if z > 0.012:
            return "back"
        return "breast" if y < 0.02 else "belly"

    m = b.Mesh()
    m.loft(k["body"], BODY_SIDES, region)
    if k["neck"]:
        m.loft(k["neck"], NECK_SIDES, "neck")
    if k["legs"]:
        # Trailing: two thin shanks from under the belly to past the tail,
        # the feet a little apart.
        tail_end = k["tail_at"][1] + max(y for _, y in k["tail"][0])
        for side in (1, -1):
            x = side * 0.014
            m.box((x - 0.006, 0.07, -0.028), (x + 0.006, tail_end + k["legs"], -0.016), "leg")
            m.box((x - 0.011, tail_end + k["legs"] - 0.03, -0.03), (x + 0.011, tail_end + k["legs"], -0.014), "leg")
    return m


def head_mesh(b, k, kind):
    length, rx, rz = k["head"]

    def region(c):
        _, y, z = c
        # An owl's face is the disc on its front; any other bird's cheek is
        # under the eye.
        if kind == "owl":
            return "cheek" if y < -0.025 else "crown"
        return "crown" if z > 0.004 else "cheek"

    m = b.Mesh()
    m.loft(
        [
            (-length * 0.55, -0.002, 0, 0),
            (-length * 0.45, 0.0, rx * 0.65, rz * 0.65),
            (-length * 0.15, 0.0, rx, rz),
            (length * 0.2, 0.0, rx * 0.9, rz * 0.9),
            (length * 0.45, 0.0, 0, 0),
        ],
        HEAD_SIDES,
        region,
    )
    # The eyes: forward and close-set on an owl, on the sides on the rest.
    if kind == "owl":
        eye, r, x = (-length * 0.42, rz * 0.2), rx * 0.24, rx * 0.4
    else:
        eye, r, x = (-length * 0.25, rz * 0.3), rx * 0.26, rx * 0.86
    for side in (1, -1):
        m.gem((side * x, eye[0], eye[1]), (r, r, r), "eye")
        m.gem((side * x * 1.08, eye[0] - r * 0.5, eye[1] + r * 0.35), (r * 0.35, r * 0.35, r * 0.35), "glint")
    return m


def beak_mesh(b, length, depth, width, hooked):
    """Half a beak, local to the gape: a wedge running forward (-Y). A
    positive depth is the upper half; a hooked one bends down at the tip."""
    back = 0.01
    tip_z = -abs(depth) * 0.9 if (hooked and depth > 0) else 0.0
    tip = (0.0, -length, tip_z)
    left, right = (width, back, 0.0), (-width, back, 0.0)
    ridge = (0.0, back, depth)
    m = b.Mesh()
    if depth > 0:
        m.face([tip, right, ridge], "beak")
        m.face([tip, ridge, left], "beak")
        m.face([tip, left, right], "beak")
        m.face([left, ridge, right], "beak")
    else:
        m.face([tip, ridge, right], "beak")
        m.face([tip, left, ridge], "beak")
        m.face([tip, right, left], "beak")
        m.face([right, ridge, left], "beak")
    return m


def wing_meshes(b, k):
    """The left wing, spread: the arm from the shoulder and the hand from
    the wrist, each a plate in the wing's plane, leading edge at -Y. A
    hawk's hand ends in fingers: the slotted primaries it soars on."""
    arm = b.Mesh()
    arm.plate(k["arm"], WING_THICK, "wing")
    hand = b.Mesh()
    hand.plate(k["hand"], WING_THICK * 0.8, "wingtip")
    if k["fingers"]:
        count, reach, width = k["fingers"]
        base = max(x for x, _ in k["hand"]) - 0.02
        ys = [y for x, y in k["hand"] if x >= base]
        y0, y1 = min(ys) + width * 0.5, max(ys) - width * 0.5
        for i in range(count):
            y = y0 + (y1 - y0) * i / max(1, count - 1)
            # The middle fingers are the longest; each is swept back a little.
            r = reach * (1 - 0.35 * abs(i - (count - 1) * 0.4) / count)
            hand.plate(
                [(base, y - width / 2), (base + r, y - width * 0.15 + r * 0.12),
                 (base + r - 0.01, y + width * 0.4 + r * 0.12), (base, y + width / 2)],
                WING_THICK * 0.7,
                "wingtip",
            )
    return arm, hand


def tail_mesh(b, k):
    """The tail spread a little, as in flight, with a band across its end:
    the outline cut in two where it crosses `band`."""
    outline, band = k["tail"]
    inner, tip = [], []
    n = len(outline)
    for i in range(n):
        (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % n]
        (inner if y0 < band else tip).append((x0, y0))
        if (y0 < band) != (y1 < band):
            t = (band - y0) / (y1 - y0)
            cut = (x0 + (x1 - x0) * t, band)
            inner.append(cut)
            tip.append(cut)
    m = b.Mesh()
    m.plate(inner, WING_THICK, "tail")
    if len(tip) >= 3:
        m.plate(tip, WING_THICK * 1.2, "tailtip")
    return m


def build(kind):
    if kind in OWN:
        OWN[kind].build()
        return None
    k = KINDS[kind]
    b = _mesh()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    saved = b.MATERIALS, b.MARKS
    b.MATERIALS, b.MARKS = MATERIALS, {}
    mats = b.make_materials()
    b.MATERIALS, b.MARKS = saved
    obj = b.make_object

    root = obj("bird", None, (0, 0, 0), None, mats)
    body = obj("body", body_mesh(b, k), (0, 0, 0), root, mats)
    head = obj("head", head_mesh(b, k, kind), k["head_at"], body, mats)
    length, rx, rz = k["head"]
    gape = (0, -length * 0.45 + 0.008, -rz * 0.15)
    blen, bdepth = k["beak"]
    obj("beak_upper", beak_mesh(b, blen, bdepth, rx * 0.45, k["hooked"]), gape, head, mats)
    obj("beak_lower", beak_mesh(b, blen * 0.85, -bdepth * 0.6, rx * 0.4, False), gape, head, mats)
    obj("tail", tail_mesh(b, k), k["tail_at"], body, mats)

    arm, hand = wing_meshes(b, k)
    x, y, z = k["shoulder"]
    wrist = max(px for px, _ in k["arm"])
    wing_l = obj("wing_L_1", arm, (x, y, z), body, mats)
    obj("wing_L_2", hand, (wrist, 0, 0), wing_l, mats)
    wing_r = obj("wing_R_1", arm.mirrored(), (-x, y, z), body, mats)
    obj("wing_R_2", hand.mirrored(), (-wrist, 0, 0), wing_r, mats)
    return b


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kind", required=True, choices=sorted(KINDS), help="which shape")
    parser.add_argument("--out", required=True, help="where to write the .glb")
    args = parser.parse_args(argv)
    b = build(args.kind)
    if b is None:
        OWN[args.kind].export(args.out)
    else:
        b.export(args.out, normals=False)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
