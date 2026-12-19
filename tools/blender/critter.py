"""Build the feeder scene's ground animals (#826) and export each as a .glb.

    blender --background --python tools/blender/critter.py -- \
        --kind squirrel --out web/public/models/squirrel.glb

A desk-machine tool like bird.py, which it borrows its mesh builder from: no
box runs it, the exported model is committed, and a change to an animal is
a change to the numbers below. The same script runs under the `bpy` wheel
(`pip install bpy==5.2.2`, then `python tools/blender/critter.py ...`).

ONE SCRIPT, TWO KINDS. The squirrel (#826) and the chipmunk (#851) are
entries in KINDS, built from the same parts. These are not birds: they are
never dressed from the looks table, so their colours are their own
(COLOURS, by kind), written into the file, and the scene uses them as they
are. The chipmunk's coat is its stripes: its body and head are cut finely
round, and each facet is coloured by where it lies round the body and along
it (`banded_loft`), so the five dark back stripes, the pale ones between,
and the face's stripes through and either side of the eye run nose to tail
as they do on the animal.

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

The chipmunk has two more, children of its head:

          pouch_L, pouch_R  its cheek pouches, built full; the scene scales
                            them down into the head when empty and lets
                            them swell as it stuffs seed into them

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

# The colours, as they look on screen (sRGB), by kind. The scene shows them
# as they are: no species table recolours an animal.
COLOURS = {
    "squirrel": {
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
    },
    # The eastern chipmunk, from Todd's photos (#851).
    "chipmunk": {
        "back": "#8b7562",       # grizzled grey-brown over the shoulders
        "agouti": "#a08470",     # the grey-brown bands either side of the middle stripe
        "stripe": "#2a1e17",     # the five dark back stripes
        "pale": "#eee3cf",       # the cream stripes between the dark pairs
        "flank": "#d29a62",      # orange-tan along the sides
        "rump": "#bf6c35",       # the rusty rump and thighs
        "belly": "#f2ece2",
        "crown": "#a4693f",      # the rusty crown and muzzle
        "facedark": "#3d2a1f",   # the stripe through the eye
        "facepale": "#f3ebde",   # the white stripes above and below it
        "cheek": "#a8754b",      # the brown stripe under the cheek
        "pouch": "#e7cfac",      # the buff of a stretched pouch
        "eye": "#09090b",
        "glint": "#f4f4f4",
        "nose": "#c48a86",       # pink
        "ear": "#6e4c36",
        "earback": "#e9dccb",
        "whisker": "#231a15",
        "paw": "#d9ad8a",        # pink-tan feet
        "tail": "#7a5d48",
        "tailband": "#2a1f19",   # the dark band inside the tail's edge
        "fringe": "#d9bf9b",     # its buff edge
    },
}

# The parts every animal has, by node name: the scene looks them up.
PARTS = (
    "critter", "body", "head", "arm_L", "arm_R", "leg_L", "leg_R",
    "tail_1", "tail_2", "tail_3",
)
# And the ones only some have.
EXTRA_PARTS = {"squirrel": (), "chipmunk": ("pouch_L", "pouch_R")}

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
    # Built in the squirrel's units and shrunk: about half its length nose
    # to rump, a third its weight. Lower on its legs, a rounder head for
    # its body, and a slimmer, flatter tail.
    "chipmunk": {
        "scale": 0.74,
        "hip": 0.105,
        "body": [
            (0.082, 0.03, 0, 0),
            (0.068, 0.03, 0.05, 0.05),
            (0.035, 0.025, 0.08, 0.078),
            (-0.01, 0.02, 0.086, 0.08),
            (-0.06, 0.016, 0.084, 0.077),
            (-0.11, 0.011, 0.077, 0.071),
            (-0.16, 0.007, 0.068, 0.065),
            (-0.205, 0.009, 0.057, 0.057),
            (-0.24, 0.015, 0.044, 0.046),
            (-0.262, 0.019, 0, 0),
        ],
        "neck": (0, -0.235, 0.04),
        "head": [
            (0.058, 0.035, 0, 0),
            (0.048, 0.035, 0.046, 0.046),
            (0.012, 0.03, 0.068, 0.065),
            (-0.03, 0.024, 0.063, 0.058),
            (-0.064, 0.012, 0.049, 0.044),
            (-0.09, 0.002, 0.033, 0.03),
            (-0.104, -0.002, 0.019, 0.018),
            (-0.112, -0.003, 0, 0),
        ],
        "shoulder": (0.04, -0.19, -0.02),
        "haunch": (0.058, 0.0, -0.02),
        "tail_at": (0, 0.078, 0.035),
        "tail": [(0.1, 0.034, 0.026), (0.12, 0.044, 0.032), (0.12, 0.042, 0.03)],
        "body_sides": 56,
        "head_sides": 40,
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


def loft(m, stations, sides, material):
    """bird.py's loft, whichever way the cross-sections are listed. Its
    faces look outward when the sections run along +Y; an animal's are
    listed rump to nose (-Y), and lofted as they were they came out inside
    out: the near side of the head was not drawn, and the far eye showed
    through it (#851). So a list that runs the other way is turned round
    first."""
    if stations[0][0] > stations[-1][0]:
        stations = stations[::-1]
    m.loft(stations, sides, material)
    return m


def scaled(mesh, s):
    mesh.verts = [(x * s, y * s, z * s) for x, y, z in mesh.verts]
    return mesh


def blob(m, centre, radii, sides, material):
    """A closed egg along Y: a haunch, a paw. Centred on x 0 (a part's own
    middle) whatever `centre` says: `egg` puts one anywhere."""
    cx, cy, cz = centre
    rx, ry, rz = radii
    stations = []
    for k in range(7):
        a = math.pi * k / 6
        y = cy + ry * math.cos(a)
        r = math.sin(a)
        stations.append((y, cz, rx * r, rz * r) if 0 < k < 6 else (y, cz, 0, 0))
    loft(m, stations, sides, lambda c: material)
    return m


def egg(b, m, centre, radii, sides, material):
    """A closed, round ellipsoid at `centre`: an eye, an ear, a nose. Made
    directly, not lofted: the loft rounds every radius up to 0.01, which is
    bigger than an eye's catch of light."""
    cx, cy, cz = centre
    rx, ry, rz = radii
    rows = max(4, sides // 2)
    top = (cx, cy, cz + rz)
    bottom = (cx, cy, cz - rz)
    rings = []
    for k in range(1, rows):
        polar = math.pi * k / rows
        ring = []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            ring.append((
                cx + rx * math.sin(polar) * math.cos(a),
                cy + ry * math.sin(polar) * math.sin(a),
                cz + rz * math.cos(polar),
            ))
        rings.append(ring)
    for i in range(sides):
        j = (i + 1) % sides
        m.face([top, rings[0][i], rings[0][j]], material)
        m.face([bottom, rings[-1][j], rings[-1][i]], material)
        for r0, r1 in zip(rings, rings[1:]):
            m.face([r0[i], r1[i], r1[j], r0[j]], material)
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
        x, y, z = c
        # The white underside, coming up over the chest to the throat.
        if z < -0.035 or (z < 0.005 and y < -0.13 and abs(x) < 0.06):
            return "belly"
        if z < 0.012 and abs(x) > 0.05:
            return "flank"
        return "back"

    m = b.Mesh()
    loft(m, k["body"], BODY_SIDES, region)
    return m


def head_mesh(b, k):
    def region(c):
        _x, y, z = c
        if z < 0.0 and y < 0.01:
            return "cheek"
        return "crown"

    m = b.Mesh()
    loft(m, k["head"], HEAD_SIDES, region)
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


def arm_mesh(b, k, upper="flank"):
    """The left front leg, from the shoulder down to the paw on the ground."""
    reach = k["hip"] + k["shoulder"][2]
    m = b.Mesh()
    # Lofted along Y, then stood on end: down is -Z.
    loft(
        m,
        [(0.0, 0, 0, 0), (0.01, 0, 0.028, 0.03), (0.05, 0, 0.02, 0.022),
         (reach - 0.012, 0, 0.014, 0.016), (reach, 0, 0, 0)],
        LIMB_SIDES,
        lambda c: upper if c[1] < 0.04 else "paw",
    )
    # Stood on end by a mirror image, so the faces are turned back out.
    m.verts = [(x, -z, -y) for x, y, z in m.verts]
    m.faces = [f[::-1] for f in m.faces]
    blob(m, (0, -0.012, -reach + 0.008), (0.017, 0.024, 0.01), LIMB_SIDES, "paw")
    return m


def leg_mesh(b, k, haunch="flank"):
    """The left hind leg: a round haunch and a long foot flat on the ground."""
    drop = k["hip"] + k["haunch"][2]
    m = b.Mesh()
    blob(m, (0.006, 0.005, -0.004), (0.03, 0.058, 0.05), LIMB_SIDES, haunch)
    loft(
        m,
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


# --- The chipmunk (#851) ------------------------------------------------------


def banded_loft(b, m, stations, sides, region):
    """bird.py's loft, with each facet's colour chosen by where it lies:
    `region(around, y)`, `around` counting facets from the top of the
    section down either side (0 is the facet centred on the top), `y` the
    facet's place along the hull. Stripes along an animal are bands of
    `around`, so they come out as clean rows of facets."""
    if stations[0][0] > stations[-1][0]:
        stations = stations[::-1]
    rings = []
    for y, z, rx, rz, *rest in b.refine(stations, b.LENGTH_STEPS):
        down = rest[0] if rest else rz
        if rx == 0 and rz == 0:
            rings.append((y, [(0.0, y, z)]))
            continue
        ring = []
        for i in range(sides):
            a = 2 * math.pi * (i + 0.5) / sides
            c = math.cos(a)
            ring.append((rx * math.sin(a), y, z + (rz if c > 0 else down) * c))
        rings.append((y, ring))
    for (ya, a), (yb, bb) in zip(rings, rings[1:]):
        y = (ya + yb) / 2
        for i in range(sides):
            j = (i + 1) % sides
            # The facet between points i and j is centred at angle j.
            around = min(j % sides, sides - j % sides)
            if len(a) == 1:
                pts = [a[0], bb[j], bb[i]]
            elif len(bb) == 1:
                pts = [a[i], a[j], bb[0]]
            else:
                pts = [a[i], a[j], bb[j], bb[i]]
            m._add(pts, region(around, y))
    return m


def chip_body_region(around, y):
    """The coat, by facet (56 round) and place along the back (+y behind).
    One dark stripe down the middle of the back from the shoulders to the
    rump, grey-brown bands either side of it, then on each side a cream
    stripe between two dark ones, shorter than the middle one. Orange-tan
    sides, a rusty rump, a white belly."""
    if around >= 16:
        return "belly"
    if around == 0 and -0.215 < y < 0.06:
        return "stripe"
    if 3 <= around <= 6 and -0.18 < y < 0.03:
        return "stripe" if around in (3, 6) else "pale"
    if around in (1, 2) and -0.2 < y < 0.045:
        return "agouti"
    if y > 0.0:
        return "rump"
    if around <= 6:
        return "back"
    return "flank"


def chip_head_region(around, y):
    """The face, by facet (40 round) and place along the head (+y behind,
    the nose at -0.118). From the crown down: a broad rusty crown, a white
    stripe over the eye, the dark stripe through it, a white one under it,
    a brown one along the cheek, and a white chin and throat. They run from
    the muzzle back to the ear, and close up toward the nose as the head
    does."""
    if y < -0.096:
        return "crown" if around <= 5 else "facepale"
    if y > 0.032:
        return "crown" if around <= 10 else "facepale"
    if around <= 4:
        return "crown"
    if around == 5:
        return "facepale"
    if around <= 8:
        return "facedark"
    if around <= 10:
        return "facepale"
    if around <= 12:
        return "cheek"
    return "facepale"


# Where the eye sits: in the middle of the dark stripe (facet 7 of 40 round),
# level with the head's fourth cross-section.
CHIP_EYE_AROUND = 7 * 2 * math.pi / 40


def chip_head_mesh(b, k):
    m = b.Mesh()
    banded_loft(b, m, k["head"], k["head_sides"], chip_head_region)
    y, z, rx, rz = k["head"][3]
    ex = rx * math.sin(CHIP_EYE_AROUND)
    ez = z + rz * math.cos(CHIP_EYE_AROUND)
    for side in (1, -1):
        # A big, round, glossy black eye in the dark stripe, with a thin
        # pale ring round it, and a catch of light.
        egg(b, m, (side * (ex - 0.003), y + 0.001, ez), (0.006, 0.025, 0.023), 12, "facepale")
        egg(b, m, (side * (ex - 0.005), y, ez), (0.012, 0.022, 0.02), 12, "eye")
        egg(b, m, (side * (ex + 0.0056), y - 0.007, ez + 0.007), (0.0015, 0.0045, 0.0045), 8, "glint")
        # Short round ears, standing up behind the eye: dark in front, with
        # a pale back and rim.
        egg(b, m, (side * 0.039, 0.03, 0.097), (0.016, 0.006, 0.017), 12, "earback")
        egg(b, m, (side * 0.039, 0.026, 0.098), (0.012, 0.004, 0.013), 12, "ear")
        # A white whisker pad each side of the nose, and the whiskers.
        egg(b, m, (side * 0.011, -0.093, -0.006), (0.013, 0.015, 0.013), 10, "facepale")
        for dz, dy in ((0.012, 0.01), (0.0, 0.0), (-0.012, -0.004)):
            root = (side * 0.024, -0.095, -0.004)
            tip = (side * 0.09, -0.082 + dy, -0.004 + dz * 2.5)
            w = 0.0009
            tri = [(root[0], root[1], root[2] - w), tip, (root[0], root[1], root[2] + w)]
            m.face(tri, "whisker")
            m.face(tri[::-1], "whisker")
    egg(b, m, (0, -0.11, 0.002), (0.011, 0.008, 0.009), 10, "nose")
    return m


# The left cheek pouch, about its pivot, full. Its pivot is deep in the
# head behind the whisker pad, so a pouch scaled down (CHIP_POUCH_EMPTY in
# web/lib/feederCritter.ts) is hidden there.
CHIP_POUCH_AT = (0.022, -0.03, -0.008)
CHIP_POUCH_RADII = (0.072, 0.05, 0.052)


def chip_pouch_mesh(b):
    rx, ry, rz = CHIP_POUCH_RADII
    stations = []
    n = 8
    for i in range(n + 1):
        a = math.pi * i / n
        r = math.sin(a)
        stations.append((ry * math.cos(a), 0, rx * r, rz * r) if 0 < i < n else (ry * math.cos(a), 0, 0, 0))
    m = b.Mesh()
    # Stretched over seed: the white of the under-eye stripe across its top,
    # the cheek's brown stripe, and pale buff below.
    banded_loft(
        b, m, stations, 20,
        lambda around, y: "facepale" if around <= 2 else "cheek" if around <= 4 else "pouch",
    )
    return m


def chip_body_mesh(b, k):
    m = b.Mesh()
    banded_loft(b, m, k["body"], k["body_sides"], chip_body_region)
    return m


def chip_tail_mesh(b, seg_len, rx, rz, root=False):
    """One segment of the chipmunk's tail: slimmer than the squirrel's, grey-
    brown through the middle with a dark band inside a buff edge."""
    m = b.Mesh()
    lead = 0.015 if root else 0.035
    m.loft(
        [(-lead, 0, 0, 0), (-lead * 0.7, 0, rx * (0.5 if root else 0.85), rz * 0.85),
         (seg_len * 0.5, 0, rx, rz), (seg_len, 0, rx * 0.95, rz * 0.95),
         (seg_len + 0.025, 0, rx * 0.75, rz * 0.75), (seg_len + 0.04, 0, 0, 0)],
        TAIL_SIDES * 2,
        lambda c: "fringe" if abs(c[2]) > rz * 0.78 else "tailband" if abs(c[2]) > rz * 0.55 else "tail",
    )
    return m


def make_materials(kind):
    out = {}
    for name, colour in COLOURS[kind].items():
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
    mats = make_materials(kind)

    def obj(name, mesh, at, parent):
        return b.make_object(
            name,
            scaled(mesh, s) if mesh is not None else None,
            tuple(v * s for v in at),
            parent,
            mats,
        )

    chipmunk = kind == "chipmunk"
    root = obj("critter", None, (0, 0, 0), None)
    body = obj("body", chip_body_mesh(b, k) if chipmunk else body_mesh(b, k), (0, 0, k["hip"]), root)
    head = obj("head", chip_head_mesh(b, k) if chipmunk else head_mesh(b, k), k["neck"], body)
    if chipmunk:
        pouch = chip_pouch_mesh(b)
        x, y, z = CHIP_POUCH_AT
        obj("pouch_L", pouch, (x, y, z), head)
        obj("pouch_R", pouch.mirrored(), (-x, y, z), head)

    arm = arm_mesh(b, k)
    x, y, z = k["shoulder"]
    obj("arm_L", arm, (x, y, z), body)
    obj("arm_R", arm.mirrored(), (-x, y, z), body)

    leg = leg_mesh(b, k, "rump" if chipmunk else "flank")
    x, y, z = k["haunch"]
    obj("leg_L", leg, (x, y, z), body)
    obj("leg_R", leg.mirrored(), (-x, y, z), body)

    parent = body
    at = k["tail_at"]
    for i, (seg_len, rx, rz) in enumerate(k["tail"]):
        make = chip_tail_mesh if chipmunk else tail_mesh
        parent = obj(f"tail_{i + 1}", make(b, seg_len, rx, rz, root=i == 0), at, parent)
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
