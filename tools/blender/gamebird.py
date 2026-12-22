"""Build the feeder scene's ground birds (#794) and export each as a .glb.

    blender --background --python tools/blender/gamebird.py -- \
        --kind turkey --out web/public/models/turkey.glb
    blender --background --python tools/blender/gamebird.py -- \
        --kind pheasant --out web/public/models/pheasant.glb
    blender --background --python tools/blender/gamebird.py -- \
        --kind duck --out web/public/models/duck.glb

A desk-machine tool like bird.py, which it borrows its mesh builder from: no
box runs it, the exported models are committed, and a change to a ground
bird is a change to the numbers below.

ONE SCRIPT, THREE SHAPES. A turkey, a pheasant and a duck (#799) are the
same parts in different proportions (KINDS): a body on two legs, a neck
that is its own part so the head can go down to the snow, a wing folded on
each flank, and a tail. The turkey's `fan` has folded and half-spread
shape keys. The scene raises and spreads it when the bird struts;
the pheasant's is long and barred. The duck is low and boat-bodied, its
short legs set back, with webbed feet, a round head, a flat bill and a
short tail turned up.

Apart from the fan and the duck's unfolding wings, the parts are rigid. The browser animates them
(web/components/feederStage.ts). The names the songbird and the ground
birds share mean the same thing on both, so the scene's code for a head or
a beak serves either:

    bird                    the ground under the feet
      body                  tips about its middle
        neck                swings forward and down from the shoulders
          head              turns and nods about the top of the neck
            beak_upper
            beak_lower      opens about the gape
            crest           an empty part: these birds have none
            snood           turkey only: lengthens during the strut
        tail                droops from the rump (a pivot on the turkey)
          curl              on the duck, shown only on the Mallard drake
        fan                 turkey only: stood up and spread to strut
        wing_L_1            the folded wing; drops a little in a strut
          wing_L_2          an empty part, kept for the shared names
        wing_R_1
          wing_R_2
      leg_L                 swings about the hip: the walk
      leg_R

Colour is by NAMED MATERIAL, the songbird's fourteen regions exactly (the
contract with web/lib/feederSpecies.ts), so a species' row in the looks
table dresses these models too. Where each region lies here:

    back, breast, belly     the body, cut as the songbird's is; the thighs
                            are belly and the foot of the neck is breast
    throat                  the neck above its foot (a turkey's bare neck,
                            a pheasant's dark glossy one)
    crown, cheek            the head, above and below the eye
    wing, wingtip           the folded wing, front and rear
    tail, tailtip           the tail and its bars or its end band
    eye, beak, leg          as named

Some materials are not a species' choice: `glint`, the light in the eye;
`wattle`, the red bare skin (a turkey's snood and wattle, the patch round
a pheasant's eye; a duck has none); and `collar`, a pheasant's white neck ring.
The turkey has two more (the first touch-up pass, from a note's photo):
`skin`, the pink flush over the bare blue head round the eye, and
`bronze`, the copper edges of the scaled feathers in the ruff where the
bare neck meets the body. `wingedge`,
the pale bars across the wing, is worked out by the scene from the wing's
colour, as on the songbird.

Duck wings have one Spread shape key. The duck carries a separate 512px
layout (duck_uv and duck_wing) painted by mallard.py. Other ducks still
use the same named material regions.

The turkey carries a 512px texture for its plumage and bare skin. Repaint
it with `python tools/blender/turkey_plumage.py` (Pillow), then rebuild the
turkey. Blender embeds that PNG in the exported file.

The models are built at the size they are drawn: one unit here is one unit
of the scene, the feet are at height 0, and the bird faces -Y in Blender,
so +Z in the exported file.
"""

import argparse
import math
import os
import sys

try:
    import bpy
except ImportError:  # the numbers below import without Blender, for the tests
    bpy = None

# The songbird's regions, and the plain colours they have before a species
# recolours them: a brown hen of a bird.
MATERIALS = {
    "back": (0.36, 0.27, 0.19),
    "breast": (0.30, 0.22, 0.16),
    "belly": (0.33, 0.26, 0.20),
    "crown": (0.40, 0.31, 0.23),
    "cheek": (0.55, 0.42, 0.36),
    "throat": (0.45, 0.33, 0.28),
    "eye": (0.03, 0.03, 0.03),
    "glint": (0.95, 0.95, 0.95),
    "beak": (0.72, 0.66, 0.52),
    "crest": (0.40, 0.31, 0.23),
    "wing": (0.38, 0.30, 0.22),
    "wingtip": (0.26, 0.21, 0.17),
    "wingedge": (0.72, 0.66, 0.56),
    "tail": (0.33, 0.25, 0.18),
    "tailtip": (0.20, 0.16, 0.13),
    "leg": (0.62, 0.45, 0.42),
    "wattle": (0.78, 0.13, 0.12),
    "collar": (0.95, 0.95, 0.93),
    "skin": (0.62, 0.20, 0.30),
    "bronze": (0.33, 0.12, 0.04),
}

# Materials a species does not choose (see the docstring).
FIXED = ("glint", "wingedge", "wattle", "collar", "skin", "bronze")

BODY_SIDES = 18
NECK_SIDES = 12
HEAD_SIDES = 12

# Every number that differs between the two birds. Lengths are scene units.
#
#   stand       the body's middle above the ground
#   body        cross-sections nose to tail: (y, z, half-width, half-height)
#   back_above  the body is `back` above this height, breast or belly below
#   neck_at     the neck's joint, from the body's middle
#   neck        cross-sections foot to top: (height, forward, half-width,
#               half-depth); `neck_foot` is where breast gives way to
#               throat, and `collar` the band of white, or None
#   head_at     the head's joint, from the neck's
#   head        how big the head is against the turkey's
#   hip         a leg's joint, from the ground under the bird (x, y, z):
#               z is also the leg's length, so the foot is on the ground
#   wing_at     the wing's joint, from the body's middle (the left one)
#   wing        how big the wing is against the turkey's
#   tail_at     the tail's joint, from the body's middle
KINDS = {
    "turkey": {
        "stand": 0.66,
        "body": [
            (-0.419, 0.04, 0, 0),
            (-0.38, 0.04, 0.13, 0.155),
            (-0.27, 0.04, 0.24, 0.268),
            (-0.12, 0.01, 0.31, 0.31),
            (0.05, 0.00, 0.33, 0.32),
            (0.22, 0.012, 0.29, 0.255),
            (0.36, 0.01, 0.21, 0.18),
            (0.46, 0.035, 0.12, 0.10),
            (0.52, 0.09, 0, 0),
        ],
        "back_above": 0.06,
        "neck_at": (0, -0.27, 0.15),
        "neck": [
            (-0.10, -0.03, 0, 0),
            (-0.06, -0.02, 0.13, 0.13),
            (0.06, 0.03, 0.145, 0.126),
            (0.18, 0.059, 0.096, 0.092),
            (0.30, 0.077, 0.058, 0.058),
            (0.40, 0.11, 0.05, 0.05),
            (0.44, 0.11, 0, 0),
        ],
        "neck_foot": 0.10,
        "collar": None,
        "head_at": (0, -0.11, 0.40),
        "head": 1.0,
        "hip": (0.12, 0.04, 0.44),
        "wing_at": (0.29, -0.05, 0.07),
        "wing": 1.0,
        "tail_at": (0, 0.44, 0.08),
    },
    "duck": {
        "stand": 0.26,
        "body": [
            (-0.32, 0.003, 0, 0),
            (-0.289, 0.006, 0.083, 0.084),
            (-0.213, 0.007, 0.135, 0.129),
            (-0.085, 0.002, 0.165, 0.151),
            (0.04, 0.006, 0.169, 0.154),
            (0.17, 0.013, 0.149, 0.129),
            (0.27, 0.021, 0.114, 0.092),
            (0.34, 0.034, 0.068, 0.058),
            (0.387, 0.051, 0, 0),
        ],
        "back_above": 0.058,
        "neck_at": (0, -0.205, 0.07),
        "neck": [
            (-0.061, -0.012, 0, 0),
            (-0.026, -0.012, 0.112, 0.117),
            (0.022, -0.002, 0.1, 0.093),
            (0.064, 0.013, 0.081, 0.075),
            (0.104, 0.018, 0.062, 0.063),
            (0.145, 0.04, 0.056, 0.057),
            (0.185, 0.071, 0.064, 0.064),
            (0.22, 0.087, 0.053, 0.053),
            (0.235, 0.095, 0, 0),
        ],
        "neck_foot": 0.09,
        "collar": None,
        "head_at": (0, -0.087, 0.185),
        "head": 1.25,
        "hip": (0.075, 0.048, 0.15),
        "wing_at": (0.095, -0.075, 0.087),
        "tail_at": (0, 0.30, 0.05),
    },
    "pheasant": {
        "stand": 0.40,
        "body": [
            (-0.30, 0.03, 0, 0),
            (-0.27, 0.03, 0.07, 0.08),
            (-0.20, 0.02, 0.14, 0.15),
            (-0.08, 0.00, 0.175, 0.18),
            (0.05, 0.00, 0.18, 0.175),
            (0.18, 0.02, 0.15, 0.14),
            (0.28, 0.045, 0.09, 0.085),
            (0.36, 0.06, 0, 0),
        ],
        "back_above": 0.04,
        "neck_at": (0, -0.20, 0.08),
        "neck": [
            (-0.07, -0.02, 0, 0),
            (-0.04, -0.01, 0.085, 0.085),
            (0.05, 0.03, 0.065, 0.065),
            (0.14, 0.06, 0.05, 0.05),
            (0.22, 0.07, 0.045, 0.045),
            (0.25, 0.07, 0, 0),
        ],
        "neck_foot": 0.055,
        "collar": (0.055, 0.105),
        "head_at": (0, -0.07, 0.22),
        "head": 0.92,
        "hip": (0.07, 0.03, 0.27),
        "wing_at": (0.16, -0.03, 0.04),
        "wing": 0.6,
        "tail_at": (0, 0.31, 0.05),
    },
}

# The parts every ground bird has, by node name: the scene looks them up.
PARTS = (
    "bird", "body", "neck", "head", "beak_upper", "beak_lower", "crest", "tail",
    "wing_L_1", "wing_L_2", "wing_R_1", "wing_R_2", "leg_L", "leg_R",
)

def height(kind):
    """The top of the head above the ground, standing: what the scene
    frames. The head's own half-height is 0.068 at full size."""
    k = KINDS[kind]
    return k["stand"] + k["neck_at"][2] + k["head_at"][2] + (0.03 + 0.068) * k["head"]


def _mesh():
    """bird.py's mesh builder. It needs Blender, so it is fetched late."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bird  # noqa: PLC0415

    return bird


def stood_up(mesh):
    """A shape built lying along Y, stood on end: what ran toward +Y now
    runs up, and what was up now faces forward (-Y). A turn, not a mirror,
    so every face still looks outward."""
    mesh.verts = [(x, -z, y) for x, y, z in mesh.verts]
    return mesh


def moved(mesh, dx, dy, dz):
    mesh.verts = [(x + dx, y + dy, z + dz) for x, y, z in mesh.verts]
    return mesh


def joined(*meshes):
    out = meshes[0]
    for m in meshes[1:]:
        for face, mat in zip(m.faces, m.mats):
            out.face([m.verts[i] for i in face], mat)
    return out


def body_mesh(b, k):
    def region(c):
        _, y, z = c
        if z > k["back_above"]:
            return "back"
        return "breast" if y < 0.0 else "belly"

    m = b.Mesh()
    if k is KINDS["duck"]:
        m.loft(k["body"], 20, region, offset=0)
    else:
        m.loft(k["body"], BODY_SIDES, region)
    if k is KINDS["turkey"]:
        # The tom's dark beard hangs from the breast.
        for i in range(-2, 3):
            m.spindle((i*0.009, -0.369, 0.072),
                      (i*0.012, -0.442, -0.225+0.022*abs(i)), 0.015, 0.004, "eye", 5)
    return m


def neck_mesh(b, k, kind):
    collar = k["collar"]
    turkey = kind == "turkey"

    def region(c):
        # Before it is stood up, the neck's height is its y.
        x, h, f = c
        if h < k["neck_foot"]:
            return "breast"
        if collar and collar[0] <= h < collar[1]:
            return "collar"
        if turkey and h > TURKEY_PALE_FROM and _round_neck(k, x, h, f) > 0.75:
            # Bare skin: red down the front, the head's blue up the sides
            # and the back.
            return "cheek"
        return "throat"

    m = b.Mesh()
    if kind == "duck":
        m.loft(k["neck"], 20, region, offset=0)
    else:
        m.loft(k["neck"], NECK_SIDES, region)
    if turkey:
        turkey_ruff(b, m, k)
        turkey_caruncles(m, k)
    return stood_up(m)


# --- The turkey's bare head and neck (the first touch-up pass) ---------------
#
# A note with a close-up photo asked for more in the head and neck. The
# photo: a bare blue head flushed pink round the eye; the upper neck pale
# blue at the sides; red warty caruncles down the front; and where the bare
# neck meets the body a ruff of dark scaled feathers, each edged copper,
# that comes down in a V at the front. All of it is turkey only: the
# pheasant and the duck are built exactly as before.

# Above this height the bare neck is the head's blue at the sides and
# back; below it, and all the way up the front, it is red.
TURKEY_PALE_FROM = 0.16
# Where the feathered ruff ends on the bare neck, at the back of the neck
# and at the front; how many feathers go half way round, and the rows of
# copper-edged scales below its edge.
RUFF_BACK, RUFF_FRONT = 0.29, 0.154
RUFF_FEATHERS = 4
RUFF_ROWS = 3
RUFF_ROW = 0.042
RUFF_TIP = 0.03


def _neck_at(k, h):
    """The neck's middle (forward) and half-depth at height h, before it is
    stood up: straight lines between its cross-sections."""
    st = [s for s in k["neck"] if s[2] > 0]
    if h <= st[0][0]:
        return st[0][1], st[0][3]
    for (h0, f0, _, d0), (h1, f1, _, d1) in zip(st, st[1:]):
        if h <= h1:
            t = (h - h0) / (h1 - h0)
            return f0 + (f1 - f0) * t, d0 + (d1 - d0) * t
    return st[-1][1], st[-1][3]


def _round_neck(k, x, h, f):
    """How far round the neck a point is: 0 at the front, pi at the back."""
    mid, _ = _neck_at(k, h)
    return math.atan2(abs(x), f - mid)


def _scallop(a, row):
    """The lower edge of a row of feathers at angle a round the neck: the
    row's line, dipping to a rounded tip at the middle of each feather.
    Each row's feathers sit half a feather round from the row above."""
    t = a / math.pi
    line = RUFF_FRONT + (RUFF_BACK - RUFF_FRONT) * t * t - RUFF_ROW * row
    phase = (a / math.pi * RUFF_FEATHERS + 0.5 * row + 0.5) % 1.0
    return line - RUFF_TIP * math.sin(math.pi * phase)


def turkey_ruff(b, m, k):
    """The feathered ruff over the foot of the bare neck, in the breast's
    colour, with a copper edge along each row of feather tips."""
    hull = b._hull_of(m)

    def ruff(x, h, f):
        return _scallop(_round_neck(k, x, h, f), 0) - h

    def edges(x, h, f):
        a = _round_neck(k, x, h, f)
        best = max(0.006 - abs(h - _scallop(a, row) - 0.009) for row in range(RUFF_ROWS))
        return min(best, _scallop(a, 0) - h)

    m.overlay(hull, ruff, "breast", cuts=3)
    m.overlay(hull, edges, "bronze", 1, cuts=4)


def bump(m, centre, r, material):
    """A small round knob: a few-sided ball, not a gem's point."""
    cx, cy, cz = centre
    start = len(m.verts)
    m.loft(
        [(cy - r, cz, 0, 0), (cy - r * 0.3, cz, r, r), (cy + r * 0.5, cz, r * 0.8, r * 0.8),
         (cy + r, cz, 0, 0)],
        5,
        material,
    )
    m.verts[start:] = [(x+cx, y, z) for x, y, z in m.verts[start:]]


def turkey_caruncles(m, k):
    """Red warty knobs down the front of the bare neck and a few round its
    sides, in the wattle's red."""
    for i in range(8):
        h = 0.39 - i * 0.032
        mid, depth = _neck_at(k, h)
        for side, a in ((0, 0.0), (1, 0.6), (-1, 0.6)):
            if side and i % 2 == 0:
                continue
            r = 0.010 + 0.007 * ((i * 5 + side) % 3) / 2
            x = side * math.sin(a) * depth * 0.95
            f = mid + math.cos(a) * depth * 0.92
            bump(m, (x, h, f), r, "wattle")


# The skull's middle, from the top of the neck.
HEAD_Y, HEAD_Z = -0.03, 0.03


def head_mesh(b, kind, k):
    s = k["head"]
    cy, cz = HEAD_Y * s, HEAD_Z * s

    def region(c):
        return "crown" if c[2] > cz + 0.008 * s else "cheek"

    m = b.Mesh()
    m.loft(
        [
            (cy - 0.115 * s, cz - 0.005 * s, 0, 0),
            (cy - 0.095 * s, cz, 0.034 * s, 0.036 * s),
            (cy - 0.04 * s, cz, 0.06 * s, 0.062 * s),
            (cy + 0.02 * s, cz, 0.068 * s, 0.068 * s),
            (cy + 0.07 * s, cz, 0.05 * s, 0.052 * s),
            (cy + 0.10 * s, cz, 0, 0),
        ],
        HEAD_SIDES,
        region,
    )
    if kind == "turkey":
        hull = b._hull_of(m)
    for side in (1, -1):
        if kind == "turkey":
            bump(m, (side*0.063, cy-0.035, cz+0.013), 0.018, "eye")
            m.gem((side*0.078, cy-0.042, cz+0.019), (0.005,0.005,0.005), "glint")
            continue
        if kind == "pheasant":
            # The red bare skin round the eye, flat against the face.
            m.gem((side * 0.054 * s, cy - 0.03 * s, cz + 0.004 * s), (0.014 * s, 0.05 * s, 0.042 * s), "wattle")
            eye_x = 0.064 * s
        else:
            eye_x = 0.056 * s
        m.gem((side * eye_x, cy - 0.035 * s, cz + 0.016 * s), (0.012 * s, 0.016 * s, 0.016 * s), "eye")
        m.gem((side * (eye_x + 0.009 * s), cy - 0.04 * s, cz + 0.022 * s), (0.004 * s, 0.005 * s, 0.005 * s), "glint")
    if kind == "turkey":
        # The pink flush over the bare head: round the eye and back from it,
        # and a few blotches over the crown.
        def flush(x, y, z):
            around = 1.0 - math.hypot((y - (cy - 0.005)) / 0.068, (z - (cz + 0.006)) / 0.042)
            return min(around, abs(x) - 0.028)

        def blotches(x, y, z):
            spots = ((0.024, cy - 0.045, cz + 0.058), (-0.022, cy - 0.03, cz + 0.06),
                     (0.03, cy + 0.03, cz + 0.06), (-0.035, cy + 0.045, cz + 0.05))
            return max(0.011 - math.dist((x, y, z), p) for p in spots)

        m.overlay(hull, flush, "skin", cuts=3)
        m.overlay(hull, blotches, "skin", 1, cuts=3)
        # The wattle under the chin, and the snood that droops over the beak.
        # The wattle: a soft lobe of red skin hanging from the chin.
        start = len(m.verts)
        m.loft([(0, 0, 0, 0), (0.015, 0, 0.018, 0.03), (0.05, 0, 0.022, 0.04),
                (0.115, 0, 0.022, 0.036), (0.176, 0, 0, 0)], 8, "wattle")
        wy, wz = cy - 0.044, cz - 0.014
        m.verts[start:] = [(x, wy + 0.33 * y + z, wz - y) for x, y, z in m.verts[start:]]
    return m


def turkey_snood(b):
    """The fleshy lobe over the bill, rooted just above the nostrils."""
    m = b.Mesh()
    m.loft([(0, 0, 0, 0), (0.008, 0, 0.012, 0.012), (0.035, 0, 0.016, 0.016),
            (0.092, 0, 0.014, 0.014), (0.148, 0, 0, 0)], 6, "wattle")
    m.verts = [(x + 0.033 * min(1, y/0.06), -min(0.064, y*1.6) + z, -y)
               for x, y, z in m.verts]
    return m


def beak_mesh(b, length, depth, width):
    """Half a beak, local to the gape hinge: a wedge running forward (-Y)."""
    back = 0.03
    tip = (0.0, -length, 0.0)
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


def duck_head(b):
    """Full cheeks rising to a rounded brow and a long, low nape."""
    m = b.Mesh()
    m.loft([
        (-0.14, 0.027, 0, 0),
        (-0.12, 0.034, 0.041, 0.05),
        (-0.09, 0.041, 0.065, 0.07),
        (-0.05, 0.04, 0.078, 0.082),
        (-0.005, 0.036, 0.079, 0.081),
        (0.036, 0.027, 0.063, 0.065),
        (0.065, 0.018, 0.035, 0.038),
        (0.075, 0.015, 0, 0),
    ], 20, lambda c: "crown" if c[2] > 0.055 else "cheek")
    for side in (-1, 1):
        bump(m, (side*0.069, -0.074, 0.054), 0.014, "eye")
        m.gem((side*0.079, -0.077, 0.058), (0.003, 0.0035, 0.0035), "glint")
    return m


def duck_bill(b, upper):
    """Sloping culmen, incurved sides then a broad spoon with a rounded nail."""
    m = b.Mesh()
    m.loft([
        (-0.15, -0.029, 0, 0),
        (-0.144, -0.026, 0.024, 0.011),
        (-0.126, -0.023, 0.037, 0.014),
        (-0.093, -0.018, 0.037, 0.015),
        (-0.055, -0.011, 0.034, 0.022),
        (-0.031, -0.006, 0.038, 0.04),
        (-0.006, 0, 0.044, 0.049),
        (0.012, 0, 0, 0),
    ], 16, "beak")
    # Keep the two halves flush along the gape.
    verts = []
    for x, y, z in m.verts:
        seam = 0.195 * min(y, 0)
        height = z - seam
        if upper:
            verts.append((x, y, seam + max(-0.001, height)))
        else:
            verts.append((0.94*x, 0.965*y, seam - max(0, height * 0.56)))
    if not upper:
        m.faces = [face[::-1] for face in m.faces]
    m.verts = verts
    if upper:
        for side in (-1, 1):
            m.gem((side*0.022, -0.057, 0.005), (0.006, 0.011, 0.004), "eye")
    return m


def duck_tail(b):
    m = b.Mesh()
    for i in range(-4, 5):
        vane = b.Mesh()
        vane.loft([(-0.04, 0, 0, 0), (0, 0, 0.022, 0.016),
                   (0.085, 0, 0.018, 0.009), (0.159, 0, 0, 0)], 6,
                  lambda c: "tailtip" if c[1] > 0.10 else "tail")
        vane.verts = [(x + i*(0.012 + 0.07*y), y*(1 - abs(i)*0.064), z - abs(i)*0.002)
                      for x, y, z in vane.verts]
        joined(m, vane)
    return m


def duck_curl(b):
    """The drake's two small recurved feathers, hidden on all other ducks."""
    m = b.Mesh()
    for x, scale in [(-0.008, 1), (0.008, 0.84)]:
        last = (x, 0, 0)
        for y, z, r in [(0.03, 0.024, 0.007), (0.04, 0.044, 0.007), (0.037, 0.055, 0.006),
                        (0.027, 0.06, 0.005), (0.014, 0.059, 0.004), (0, 0.049, 0.001)]:
            point = (x, y*scale, z*scale)
            m.spindle(last, point, r+0.001, r, "eye")
            last = point
    return m


def duck_uv(b, obj):
    """Wrap the body and neck. Map the head in profile, bill and tail from above.
    Rows count from the top of mallard.py's 512px painting."""
    mesh = obj.data
    if obj.name == "body":
        # Preserve the spacing of the markings right up to the spine.
        rings = {round(y, 6): (z, rx, rz) for y, z, rx, rz in b.refine(KINDS["duck"]["body"], b.LENGTH_STEPS)}
    if obj.name in ("head", "neck"):
        # Adjacent loft faces need shared normals for the drake's sheen.
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-6)
        bm.to_mesh(mesh)
        bm.free()
        for face in mesh.polygons:
            face.use_smooth = True
    uv = mesh.uv_layers.active
    for loop in mesh.loops:
        x, y, z = mesh.vertices[loop.vertex_index].co
        if obj.name == "body":
            middle, width, depth = rings[round(y, 6)]
            angle = math.atan2(abs(x)*depth, (z-middle)*width) if width else math.pi/2
            u, v = 6 + 378*(y+0.32)/0.707, 6 + 185*angle/math.pi
        elif obj.name == "head":
            u, v = 392 + 114*(y+0.14)/0.215, 6 + 114*(0.122-z)/0.167
        elif obj.name == "neck":
            u = 392 + 114*_round_neck(KINDS["duck"], x, z, -y)/math.pi
            if z > 0.064:
                v = max(128, 201 - 630*(z-0.09))
            else:
                v = min(238, 217 - 240*(z-0.064))
        elif obj.name == "tail":
            u, v = 110 + 122*(y+0.04)/0.199, 220 + 190*x
        elif obj.name.startswith("beak"):
            u, v = 6 + 94*(y+0.15)/0.162, 220 + 424*x
        else:
            u, v = 216, 150  # feathered thighs
        uv.data[loop.index].uv = (u/512, 1-v/512)


# Leading and trailing edges in body space. The wrist (u=251) lies low
# against the flank until the duck unfolds the ten long outer primaries.
# Each row is u, folded front/back, spread front/back.
DUCK_WING = [
    (11, (0.04, -0.08, 0.112), (0.021, 0.24, 0.128), (0.063, -0.095, 0.08), (0.087, 0.165, 0.07)),
    (71, (0.108, -0.121, 0.102), (0.092, 0.26, 0.101), (0.16, -0.11, 0.099), (0.167, 0.165, 0.084)),
    (171, (0.159, -0.107, 0.052), (0.133, 0.228, 0.063), (0.29, -0.141, 0.11), (0.297, 0.148, 0.092)),
    (251, (0.158, -0.067, 0.025), (0.145, 0.19, 0.021), (0.405, -0.152, 0.1), (0.427, 0.132, 0.07)),
    (326, (0.165, 0.042, 0.019), (0.139, 0.246, 0.071), (0.488, -0.141, 0.085), (0.55, 0.11, 0.06)),
    (401, (0.154, 0.168, 0.042), (0.109, 0.289, 0.096), (0.57, -0.119, 0.063), (0.674, 0.065, 0.04)),
    (476, (0.093, 0.295, 0.078), (0.052, 0.35, 0.093), (0.68, -0.065, 0.047), (0.752, 0.006, 0.027)),
    (501, (0.069, 0.34, 0.081), (0.027, 0.381, 0.086), (0.732, -0.029, 0.032), (0.756, -0.019, 0.028)),
]


def duck_wing(b, body, pivot, mats, side):
    """One closed shell with a scalloped trailing edge. The upper and
    lower surfaces have separate paint, held fixed through the spread."""
    m = b.Mesh()
    opened, coords = [], []
    px, py, pz = pivot
    # Boundaries and centres of twelve secondaries and ten primaries.
    columns = [11 + 10*i for i in range(24)] + [251 + 12.5*i for i in range(21)]
    rows = (0, 0.08, 0.26, 0.45, 0.58, 0.83, 0.94, 1)
    for i, u in enumerate(columns):
        a, c = next((a, c) for a, c in zip(DUCK_WING, DUCK_WING[1:]) if a[0] <= u <= c[0])
        front, rear, lead, trail = [b._mix(p, q, (u-a[0])/(c[0]-a[0])) for p, q in zip(a[1:], c[1:])]
        for v in rows:
            # A crease between the tips. Taper both the relief and the
            # section thickness away from the shoulder.
            t = v - (0.026*v**16 if i % 2 == 0 else 0)
            arch = math.sin(t*math.pi) * (1 - 0.94*(u/501)**2)
            # The coverts overlap most of the secondaries at rest,
            # leaving a narrow speculum showing along the rear edge.
            tuck = min(1, (501-u)/110)
            folded = t + (1-t - (1-t)**3.8)*tuck
            x, y, z = b._mix(front, rear, folded)
            sx, sy, sz = b._mix(lead, trail, t)
            for face in (1, -1):
                w = (0.026*arch + 0.001) * face
                m.verts.append((side*(x - px + w + 0.011*arch), y - py, z - pz + 0.8*w + 0.009*arch))
                opened.append((side*(sx-px), sy-py, sz-pz + w + 0.01*arch))
                coords.append((u, 250 + 256*v) if face == 1 else (245 + (u-11)*133/490, 201 + 38*v))

    def quad(ids, material):
        m.faces.append(ids if side == 1 else ids[::-1])
        m.mats.append(material)

    stride = 2*len(rows)
    for i, u in enumerate(columns[:-1]):
        for j, v in enumerate(rows[:-1]):
            a = i*stride + j*2
            c = a + stride
            mat = "wing" if v < 0.45 else "wingedge" if v >= 0.94 and u < 251 else "wingtip"
            quad((a, c, c+2, a+2), mat)
            quad((a+1, a+3, c+3, c+1), mat)
            if not j:
                quad((a, a+1, c+1, c), mat)
            if j == len(rows)-2:
                quad((a+2, c+2, c+3, a+3), mat)
            if not i:
                quad((a, a+2, a+3, a+1), mat)
            if i == len(columns)-2:
                quad((c, c+1, c+3, c+2), mat)
    name = "wing_L" if side == 1 else "wing_R"
    wing = b.make_object(name+"_1", m, (side*px, py, pz), body, mats)
    b.make_object(name+"_2", None, (0, 0, 0), wing, mats)
    uv = wing.data.uv_layers.active
    for poly in wing.data.polygons:
        # Side walls take the upper colour along the edge, never a slice
        # across the atlas between the two surfaces.
        underside = all(i % 2 for i in poly.vertices)
        poly.use_smooth = True
        for index in poly.loop_indices:
            point = wing.data.loops[index].vertex_index
            u, v = coords[point if underside else point - point % 2]
            uv.data[index].uv = (u/512, 1-v/512)
    wing.shape_key_add(name="Basis")
    spread = wing.shape_key_add(name="Spread")
    for point, xyz in zip(spread.data, opened):
        point.co = xyz


def wing_mesh(b, k):
    """The left wing, folded on the flank: a shallow shell, local to the
    shoulder, running back and a little down. Pale bars cross its rear
    half, where the flight feathers lie."""
    s = k["wing"]

    def region(c):
        _, y, _ = c
        if y < 0.10 * s:
            return "wing"
        return "wingedge" if int((y / s - 0.10) / 0.045) % 2 == 1 else "wingtip"

    m = b.Mesh()
    m.loft(
        [
            (-0.25 * s, 0.02 * s, 0, 0),
            (-0.19 * s, 0.02 * s, 0.035 * s, 0.10 * s),
            (-0.03 * s, 0.00, 0.055 * s, 0.17 * s),
            (0.17 * s, -0.03 * s, 0.05 * s, 0.15 * s),
            (0.35 * s, -0.07 * s, 0.03 * s, 0.08 * s),
            (0.46 * s, -0.09 * s, 0, 0),
        ],
        10,
        region,
    )
    return m


def turkey_wing(b):
    """A domed shoulder over layered, barred flight feathers."""
    m = b.Mesh()
    m.loft([(-0.236, 0.01, 0, 0), (-0.15, 0.01, 0.067, 0.12),
            (0.008, 0, 0.088, 0.163), (0.19, -0.04, 0.076, 0.15),
            (0.36, -0.075, 0.038, 0.075), (0.46, -0.09, 0, 0)], 10, "wing")
    for i in range(9):
        vane = b.Mesh()
        b.feather(vane, (-0.12, -0.11+i*0.016),
                  (0.43+0.02*i, -0.225+0.021*i), 0.054, 0.043+i*0.005, "wingtip")
        # The long tips tuck towards the rump.
        vane.verts = [(z - 0.32*max(0, x-0.15), x, y) for x, y, z in vane.verts]
        joined(m, vane)
    return m


def turkey_fan(b, spread):
    """One mesh, same vertex order at every spread. The tips trace an arc,
    and each feather is set slightly behind its neighbour as they stack."""
    m = b.Mesh()
    uv = []
    for i in range(18):
        t = (i-8.5)/8.5
        angle = t * math.radians(10 + 83*spread)
        reach = (0.59 + 0.18*spread) * (1 - 0.08*t*t)
        depth = abs(t)*0.099 - 0.042
        def point(w, h, ridge=0):
            x, z = 0.075*w, reach*h
            uv.append((446 + 53*w, 502 - 236*h))
            return (x*math.cos(angle) + z*math.sin(angle),
                    depth*h + ridge - (1-spread)*0.012*math.sin(math.pi*h), z*math.cos(angle) - x*math.sin(angle))

        edge = [(-0.18,0), (-0.84,0.6), (-1,0.94), (-0.78,0.985), (0,1),
                (0.78,0.985), (1,0.94), (0.84,0.6), (0.18,0)]
        for j, right in enumerate(edge):
            left = edge[j-1]
            m.face([point(*left), point(*right), point(0, 0.62, 0.011)], "tail")
            m.face([point(*right), point(*left), point(0, 0.62, -0.011)], "tail")
    return m, uv


def turkey_plumage(mats):
    """Embed one shared atlas. The other birds keep their plain materials."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "turkey_plumage.png")
    image = bpy.data.images.load(path)
    for name in ("back", "breast", "belly", "wing", "wingtip", "tail", "skin", "cheek", "crown", "throat"):
        tree = mats[name].node_tree
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.links.new(node.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])


def turkey_uv(obj, fan_uv=None):
    mesh = obj.data
    uv = mesh.uv_layers.active
    ruff = {i for poly in mesh.polygons if mesh.materials[poly.material_index].name == "breast"
            for i in poly.loop_indices} if obj.name == "neck" else set()
    for loop in mesh.loops:
        index = loop.vertex_index
        x, y, z = mesh.vertices[index].co
        if fan_uv:
            u, v = fan_uv[index]
        elif obj.name == "body":
            u = 178 + 171*math.atan2(x, -y)/math.pi
            v = 124 - 346*z
        elif obj.name.startswith("wing_"):
            u, v = 110 + 426*y, 355 - 490*z
        elif obj.name == "head":
            u, v = 453 + 565*y, 78 - 560*z
        elif obj.name == "neck":
            if loop.index in ruff:
                u, v = 178 + 250*x, 172 - 320*z
            else:
                mid, _ = _neck_at(KINDS["turkey"], z)
                u = 358 + 149*math.atan2(abs(x), -y-mid)/math.pi
                v = 240 - (z-0.1)*382
        else:
            u, v = 130 + 450*y, 150 - 270*z
        uv.data[loop.index].uv = (u/512, 1 - v/512)


def pheasant_tail(b):
    """Long, drawn out to a point and barred across: thin, but with enough
    depth to be seen from the side."""

    def region(c):
        _, y, _ = c
        return "tailtip" if y > 0.1 and int(y / 0.065) % 2 == 0 else "tail"

    m = b.Mesh()
    m.loft(
        [
            (-0.05, 0.0, 0, 0),
            (-0.02, 0.0, 0.045, 0.035),
            (0.26, 0.0, 0.06, 0.03),
            (0.52, 0.0, 0.042, 0.024),
            (0.78, 0.0, 0.024, 0.016),
            (0.95, 0.0, 0.01, 0.008),
            (0.97, 0.0, 0, 0),
        ],
        8,
        region,
    )
    return m


def leg_mesh(b, k, kind):
    """Local to the hip: a feathered thigh, a bare shank down to the
    ground, and a foot of three toes and a spur behind. A duck's shank is
    short and stout, and its foot is one webbed paddle."""
    length = k["hip"][2]
    s = length / 0.44
    thigh = b.Mesh()
    thigh.loft(
        [
            (-0.20 * s, 0.0, 0, 0),
            (-0.15 * s, 0.0, 0.035 * s, 0.045 * s),
            (-0.04 * s, 0.0, 0.07 * s, 0.09 * s),
            (0.06 * s, 0.0, 0.05 * s, 0.06 * s),
            (0.10 * s, 0.0, 0, 0),
        ],
        8,
        "belly",
    )
    m = stood_up(thigh)
    if kind == "turkey":
        hock = (0, 0.026, -0.148)
        foot = (0, -0.018, -length+0.019)
        m.spindle((0, 0, -0.049), hock, 0.034, 0.022, "leg")
        bump(m, hock, 0.026, "leg")
        m.spindle(hock, foot, 0.023, 0.016, "leg")
        m.spindle((0, 0.011, -0.31), (0, 0.072, -0.286), 0.013, 0.002, "beak")
        for x, y in [(0, -0.19), (0.09,-0.14), (-0.09,-0.14), (0,0.062)]:
            tip = (x*0.8, y*0.8, -length+0.012)
            m.spindle(foot, tip, 0.017, 0.009, "leg")
            m.spindle(tip, (x, y, -length+0.002), 0.009, 0.002, "beak", 5)
        return m
    if kind == "duck":
        hock = (0, 0.018, -0.045)
        foot = (0, -0.024, -length + 0.013)
        m.spindle((0, 0, 0), hock, 0.021, 0.017, "leg", 8)
        m.spindle(hock, foot, 0.016, 0.012, "leg", 8)
        bump(m, hock, 0.018, "leg")
        # The membrane dips between the three long, splayed toes.
        web = b.Mesh()
        web.plate([(0, -0.012), (-0.039, -0.12), (-0.015, -0.119), (0.014, -0.134),
                   (0.038, -0.116), (0.069, -0.112)], 0.01, "leg")
        for x, y in [(-0.039, -0.12), (0.014, -0.134), (0.069, -0.112), (0, 0.022)]:
            m.spindle(foot, (x, y, -length+0.007), 0.011, 0.006, "leg")
        return joined(m, moved(web, 0, 0, -length+0.007))
    t = 0.02 * s
    m.box((-t, -t, -length), (t, t, -0.12 * s), "leg")
    foot = b.Mesh()
    w = 0.014 * s
    for angle in (-0.5, 0.0, 0.5):
        reach = (0.16 if angle == 0 else 0.13) * s
        dx, dy = math.sin(angle), -math.cos(angle)
        foot.plate(
            [
                (-w * dy, w * dx),
                (dx * reach - w * dy * 0.6, dy * reach + w * dx * 0.6),
                (dx * reach + w * dy * 0.6, dy * reach - w * dx * 0.6),
                (w * dy, -w * dx),
            ],
            0.024 * s,
            "leg",
        )
    foot.plate([(-w, 0.0), (-w * 0.6, 0.06 * s), (w * 0.6, 0.06 * s), (w, 0.0)], 0.024 * s, "leg")
    return joined(m, moved(foot, 0, 0, -length + 0.012 * s))


def build(kind):
    k = KINDS[kind]
    b = _mesh()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    saved = b.MATERIALS
    b.MATERIALS = MATERIALS
    mats = b.make_materials()
    b.MATERIALS = saved
    obj = b.make_object

    root = obj("bird", None, (0, 0, 0), None, mats)
    body = obj("body", body_mesh(b, k), (0, 0, k["stand"]), root, mats)

    neck = obj("neck", neck_mesh(b, k, kind), k["neck_at"], body, mats)
    skull = duck_head(b) if kind == "duck" else head_mesh(b, kind, k)
    head = obj("head", skull, k["head_at"], neck, mats)
    s = k["head"]
    gape = (0, (HEAD_Y - 0.10) * s, (HEAD_Z - 0.008) * s)
    if kind == "turkey":
        for name, length, depth in [("beak_upper", 0.088, 0.031), ("beak_lower", 0.073, -0.018)]:
            bill = b.beak_mesh(length, depth)
            bill.verts = [(x*0.58, y, z - 0.012*(min(y, 0)/length)**2) for x,y,z in bill.verts]
            obj(name, bill, gape, head, mats)
    elif kind == "duck":
        root["paint"] = "duck"
        gape = (0, -0.092, 0.001)
        obj("beak_upper", duck_bill(b, True), gape, head, mats)
        obj("beak_lower", duck_bill(b, False), gape, head, mats)
    else:
        obj("beak_upper", beak_mesh(b, 0.085 * s, 0.03 * s, 0.027 * s), gape, head, mats)
        obj("beak_lower", beak_mesh(b, 0.07 * s, -0.018 * s, 0.024 * s), gape, head, mats)
    obj("crest", None, (0, 0, 0), head, mats)

    if kind == "turkey":
        obj("snood", turkey_snood(b), (0, HEAD_Y - 0.069, HEAD_Z + 0.044), head, mats)
        turkey_plumage(mats)
        # Keep the tail pivot for the same pose interface as other walkers.
        obj("tail", None, k["tail_at"], body, mats)
        mesh, coords = turkey_fan(b, 1)
        fan = obj("fan", mesh, k["tail_at"], body, mats)
        turkey_uv(fan, coords)
        fan.shape_key_add(name="Basis")
        for name, spread in [("Folded", 0), ("Half", 0.5)]:
            key = fan.shape_key_add(name=name, from_mix=False)
            target, _ = turkey_fan(b, spread)
            for point, xyz in zip(key.data, target.verts):
                point.co = xyz
    elif kind == "duck":
        tail = obj("tail", duck_tail(b), k["tail_at"], body, mats)
        obj("curl", duck_curl(b), (0, 0.069, 0.01), tail, mats)
    else:
        obj("tail", pheasant_tail(b), k["tail_at"], body, mats)

    if kind == "duck":
        duck_wing(b, body, k["wing_at"], mats, 1)
        duck_wing(b, body, k["wing_at"], mats, -1)
    else:
        wing = turkey_wing(b) if kind == "turkey" else wing_mesh(b, k)
        x, y, z = k["wing_at"]
        wing_l = obj("wing_L_1", wing, (x, y, z), body, mats)
        obj("wing_L_2", None, (0, 0, 0), wing_l, mats)
        wing_r = obj("wing_R_1", wing.mirrored(), (-x, y, z), body, mats)
        obj("wing_R_2", None, (0, 0, 0), wing_r, mats)

    leg = leg_mesh(b, k, kind)
    hx, hy, hz = k["hip"]
    obj("leg_L", leg, (hx, hy, hz), root, mats)
    obj("leg_R", leg.mirrored(), (-hx, hy, hz), root, mats)
    if kind == "turkey":
        for part in (body, head, neck, wing_l, wing_r, bpy.data.objects["leg_L"], bpy.data.objects["leg_R"]):
            turkey_uv(part)
    elif kind == "duck":
        for part in (body, head, neck, tail, bpy.data.objects["beak_upper"], bpy.data.objects["beak_lower"],
                     bpy.data.objects["leg_L"], bpy.data.objects["leg_R"]):
            duck_uv(b, part)
    return b


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kind", required=True, choices=sorted(KINDS), help="which bird")
    parser.add_argument("--out", required=True, help="where to write the .glb")
    args = parser.parse_args(argv)
    b = build(args.kind)
    b.export(args.out, normals=args.kind != "turkey", texcoords=args.kind != "pheasant",
             extras=args.kind == "duck")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
