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
each flank, and a tail. The turkey's tail is short and closed, with a
second part, the `fan`, that the scene raises and spreads when it struts;
the pheasant's is long and barred. The duck is low and boat-bodied, its
short legs set back, with webbed feet, a round head, a flat bill and a
short tail turned up.

The parts are RIGID, as the songbird's are, and the browser animates them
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
        tail                droops from the rump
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
            (-0.40, 0.04, 0, 0),
            (-0.36, 0.04, 0.12, 0.13),
            (-0.27, 0.03, 0.24, 0.25),
            (-0.12, 0.01, 0.31, 0.31),
            (0.05, 0.00, 0.33, 0.32),
            (0.22, 0.02, 0.29, 0.27),
            (0.36, 0.05, 0.20, 0.18),
            (0.46, 0.08, 0.09, 0.08),
            (0.52, 0.09, 0, 0),
        ],
        "back_above": 0.06,
        "neck_at": (0, -0.27, 0.15),
        "neck": [
            (-0.10, -0.03, 0, 0),
            (-0.06, -0.02, 0.13, 0.13),
            (0.06, 0.03, 0.10, 0.10),
            (0.18, 0.08, 0.07, 0.07),
            (0.30, 0.10, 0.055, 0.055),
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
            (-0.27, 0.02, 0, 0),
            (-0.24, 0.02, 0.08, 0.08),
            (-0.16, 0.01, 0.15, 0.13),
            (-0.03, 0.00, 0.18, 0.15),
            (0.10, 0.00, 0.175, 0.14),
            (0.20, 0.02, 0.13, 0.10),
            (0.28, 0.05, 0.07, 0.05),
            (0.34, 0.07, 0, 0),
        ],
        "back_above": 0.03,
        "neck_at": (0, -0.17, 0.07),
        "neck": [
            (-0.06, -0.02, 0, 0),
            (-0.03, -0.01, 0.085, 0.085),
            (0.04, 0.02, 0.07, 0.07),
            (0.11, 0.04, 0.06, 0.06),
            (0.15, 0.045, 0.055, 0.055),
            (0.17, 0.045, 0, 0),
        ],
        "neck_foot": 0.03,
        "collar": None,
        "head_at": (0, -0.045, 0.15),
        "head": 1.25,
        "hip": (0.075, 0.06, 0.15),
        "wing_at": (0.155, -0.02, 0.05),
        "wing": 0.62,
        "tail_at": (0, 0.27, 0.05),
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

# The turkey's fan: how far its feathers reach from the rump, and how much
# of that is the dark band and pale tip at their ends.
FAN_REACH = 0.56
FAN_BAND = 0.11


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
    m.loft(k["body"], BODY_SIDES, region)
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
RUFF_BACK, RUFF_FRONT = 0.21, 0.13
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
        best = max(0.008 - abs(h - _scallop(a, row) - 0.009) for row in range(RUFF_ROWS))
        return min(best, _scallop(a, 0) - h)

    m.overlay(hull, ruff, "breast", cuts=3)
    m.overlay(hull, edges, "bronze", 1)


def bump(m, centre, r, material):
    """A small round knob: a few-sided ball, not a gem's point."""
    cx, cy, cz = centre
    m.loft(
        [(cy - r, cz, 0, 0), (cy - r * 0.3, cz, r, r), (cy + r * 0.5, cz, r * 0.8, r * 0.8),
         (cy + r, cz, 0, 0)],
        5,
        material,
    )


def turkey_caruncles(m, k):
    """Red warty knobs down the front of the bare neck and a few round its
    sides, in the wattle's red."""
    for i in range(8):
        h = 0.39 - i * 0.028
        mid, depth = _neck_at(k, h)
        for side, a in ((0, 0.0), (1, 0.6), (-1, 0.6)):
            if side and i % 2 == 0:
                continue
            r = 0.010 + 0.003 * ((i * 5 + side) % 3) / 2
            start = len(m.verts)
            bump(m, (0, h, 0), r, "wattle")
            x = side * math.sin(a) * depth * 0.95
            f = mid + math.cos(a) * depth * 0.92
            m.verts[start:] = [(vx + x, vy, vz + f) for vx, vy, vz in m.verts[start:]]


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
    for side in (1, -1):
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
        hull = b._hull_of(m)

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
                (0.085, 0, 0.016, 0.03), (0.1, 0, 0, 0)], 8, "wattle")
        wy, wz = cy - 0.045, cz - 0.04
        m.verts[start:] = [(x, wy + 0.25 * y + z, wz - y) for x, y, z in m.verts[start:]]
        # The snood: a soft finger from the forehead, hanging over the beak.
        start = len(m.verts)
        m.loft([(0, 0, 0, 0), (0.008, 0, 0.009, 0.009), (0.035, 0, 0.007, 0.007),
                (0.065, 0, 0.009, 0.009), (0.078, 0, 0, 0)], 6, "wattle")
        sy, sz = cy - 0.112, cz + 0.022
        m.verts[start:] = [(x, sy - 0.3 * y + z, sz - y) for x, y, z in m.verts[start:]]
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


def bill_mesh(b, length, depth, width):
    """Half a duck's bill, local to the gape: flat, broad and round-ended,
    running forward (-Y). A positive depth is the upper half."""
    m = b.Mesh()
    w, back = width, 0.03
    m.plate(
        [
            (-w * 0.8, back), (-w, -length * 0.55), (-w * 0.85, -length * 0.88), (-w * 0.45, -length),
            (w * 0.45, -length), (w * 0.85, -length * 0.88), (w, -length * 0.55), (w * 0.8, back),
        ],
        abs(depth),
        "beak",
    )
    return moved(m, 0, 0, depth / 2)


def duck_tail(b):
    """Short and flat, with a darker end; the scene turns it up."""

    def region(c):
        return "tailtip" if c[1] > 0.09 else "tail"

    m = b.Mesh()
    m.loft(
        [
            (-0.04, 0.0, 0, 0),
            (-0.02, 0.0, 0.06, 0.03),
            (0.08, 0.0, 0.07, 0.02),
            (0.15, 0.0, 0.04, 0.012),
            (0.17, 0.0, 0, 0),
        ],
        8,
        region,
    )
    return m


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


def turkey_tail(b):
    """Closed: a short, flattened wedge with a dark band and a pale end."""

    def region(c):
        _, y, _ = c
        return "tail" if y < 0.29 else "tailtip" if y < 0.37 else "wingedge"

    m = b.Mesh()
    m.loft(
        [
            (-0.06, 0.0, 0, 0),
            (-0.03, 0.0, 0.07, 0.04),
            (0.14, 0.0, 0.11, 0.045),
            (0.29, 0.0, 0.135, 0.035),
            (0.37, 0.0, 0.135, 0.028),
            (0.42, 0.0, 0.12, 0.02),
            (0.43, 0.0, 0, 0),
        ],
        10,
        region,
    )
    return m


def turkey_fan(b):
    """Spread: the tail feathers stood up in a half circle behind the bird,
    local to the rump. Built lying flat and stood on end. Each feather is a
    wedge from the rump, brown with a dark band and a pale tip."""
    feathers = 13
    spread = math.radians(200)
    m = b.Mesh()
    for i in range(feathers):
        a0 = -spread / 2 + spread * i / feathers
        a1 = a0 + spread / feathers
        mid = (a0 + a1) / 2

        def at(angle, r):
            return (r * math.sin(angle), r * math.cos(angle))

        inner = FAN_REACH - FAN_BAND
        # A feather's end is rounded: its middle reaches a little further.
        m.plate([(0.0, 0.0), at(a0, inner), at(a1, inner)], 0.022, "tail")
        m.plate([at(a0, inner), at(a0, inner + 0.07), at(a1, inner + 0.07), at(a1, inner)], 0.022, "tailtip")
        m.plate(
            [at(a0, inner + 0.07), at(a0, FAN_REACH - 0.012), at(mid, FAN_REACH), at(a1, FAN_REACH - 0.012), at(a1, inner + 0.07)],
            0.022,
            "wingedge",
        )
    return stood_up(m)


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
    if kind == "duck":
        m.box((-0.013, -0.013, -length), (0.013, 0.013, -0.12 * s), "leg")
        web = b.Mesh()
        web.plate([(0.0, 0.03), (-0.06, -0.10), (-0.02, -0.115), (0.02, -0.115), (0.06, -0.10)], 0.016, "leg")
        return joined(m, moved(web, 0, 0, -length + 0.008))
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
    head = obj("head", head_mesh(b, kind, k), k["head_at"], neck, mats)
    s = k["head"]
    gape = (0, (HEAD_Y - 0.10) * s, (HEAD_Z - 0.008) * s)
    if kind == "duck":
        obj("beak_upper", bill_mesh(b, 0.12, 0.024, 0.04), gape, head, mats)
        obj("beak_lower", bill_mesh(b, 0.105, -0.012, 0.035), gape, head, mats)
    else:
        obj("beak_upper", beak_mesh(b, 0.085 * s, 0.03 * s, 0.027 * s), gape, head, mats)
        obj("beak_lower", beak_mesh(b, 0.07 * s, -0.018 * s, 0.024 * s), gape, head, mats)
    obj("crest", None, (0, 0, 0), head, mats)

    if kind == "turkey":
        obj("tail", turkey_tail(b), k["tail_at"], body, mats)
        obj("fan", turkey_fan(b), k["tail_at"], body, mats)
    elif kind == "duck":
        obj("tail", duck_tail(b), k["tail_at"], body, mats)
    else:
        obj("tail", pheasant_tail(b), k["tail_at"], body, mats)

    wing = wing_mesh(b, k)
    x, y, z = k["wing_at"]
    wing_l = obj("wing_L_1", wing, (x, y, z), body, mats)
    obj("wing_L_2", None, (0, 0, 0), wing_l, mats)
    wing_r = obj("wing_R_1", wing.mirrored(), (-x, y, z), body, mats)
    obj("wing_R_2", None, (0, 0, 0), wing_r, mats)

    leg = leg_mesh(b, k, kind)
    hx, hy, hz = k["hip"]
    obj("leg_L", leg, (hx, hy, hz), root, mats)
    obj("leg_R", leg.mirrored(), (-hx, hy, hz), root, mats)
    return b


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kind", required=True, choices=sorted(KINDS), help="which bird")
    parser.add_argument("--out", required=True, help="where to write the .glb")
    args = parser.parse_args(argv)
    b = build(args.kind)
    b.export(args.out)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
