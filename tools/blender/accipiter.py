"""The accipiter: the flying birds' seventh shape, and the first to be painted.

    blender --background --python tools/blender/flier.py -- \
        --kind accipiter --out web/public/models/flier-accipiter.glb

flier.py's `hawk` is a buteo: long broad wings and a short fanned tail. A
hawk of the woods is another bird in the air, the "flying cross": short,
broad, rounded wings with a straight leading edge, a tail nearly half the
bird's length, rounded at the tip, and a large head that reaches well ahead
of the wings. The Cooper's Hawk measures 35 to 50 cm long on a wingspan of
62 to 99 cm, tail 17 to 24 cm, so with the wingspan one unit the bird is
about 0.52 long and its tail about 0.23.

It is built with more care than the six plain fliers, the head most of all,
because the species page lets a visitor zoom right in on it: a flat crown,
a brow ridge that overhangs the eye, an eye of its own (iris, pupil and a
glint), the cere, a hooked bill, the throat, and the feet tucked back under
the base of the tail.

The rig is flier.py's, node for node, so the scene poses it with the same
code: `bird` > `body` > `head` (> `beak_upper`, `beak_lower`), `tail`,
`wing_L_1` > `wing_L_2`, `wing_R_1` > `wing_R_2`. It faces -Y in Blender,
so +Z in the exported file, left wing toward +X, wings spread.

PAINT. Unlike the plain fliers it carries UVs for a 512 px atlas, and the
`bird` node says so (`"paint": "whole"` in its extras): every face is drawn
from the painting, the eye, bill and feet included, and the upper and under
sides of the wings, tail and body are different parts of it. LAYOUT below
is where each part lies; tools/blender/coopers_hawk.py paints the Cooper's
Hawk's two forms from this same geometry, so a change here means running
that script again.

The MATERIALS are still the songbird's regions, face by face, so that when
the painting has not loaded a row of the looks table dresses a recognisable
hawk: `crown` the cap, `cheek` and `throat` the rest of the head, `back`,
`breast` and `belly` the body (and `belly`, which is pale, the under side of
the wings), `wing` and `wingtip` the upper wing, `tail` and `tailtip` the
tail's bands, `eye` the IRIS, `beak` the bill and `leg` the feet. Two more
are not a species' choice: `cere`, the bare yellow skin at the base of the
bill, and `pupil`.

Nothing in this file needs Blender until build() runs: the paint script and
the tests read the same meshes.
"""

import math
import os
import sys

try:
    import bpy
except ImportError:  # the geometry below imports without Blender
    bpy = None

# The regions and their plain colours (an adult Cooper's Hawk, roughly),
# then the two fixed ones.
MATERIALS = {
    "back": (0.33, 0.37, 0.43),
    "breast": (0.74, 0.50, 0.34),
    "belly": (0.90, 0.87, 0.82),
    "crown": (0.16, 0.17, 0.20),
    "cheek": (0.58, 0.54, 0.51),
    "throat": (0.92, 0.90, 0.86),
    "eye": (0.80, 0.27, 0.09),
    "glint": (0.95, 0.95, 0.95),
    "beak": (0.15, 0.15, 0.17),
    "wing": (0.35, 0.39, 0.45),
    "wingtip": (0.26, 0.28, 0.32),
    "tail": (0.38, 0.41, 0.46),
    "tailtip": (0.19, 0.20, 0.23),
    "leg": (0.90, 0.70, 0.16),
    "cere": (0.86, 0.78, 0.20),
    "pupil": (0.02, 0.02, 0.02),
}
FIXED = ("glint", "cere", "pupil")

PARTS = (
    "bird", "body", "head", "beak_upper", "beak_lower", "tail",
    "wing_L_1", "wing_L_2", "wing_R_1", "wing_R_2",
)

ATLAS = 512

# --- The numbers -------------------------------------------------------------
# Lengths are in wingspans. x is toward the left wing, y toward the tail,
# z up.

# The body's cross-sections, nose to tail: (y, z, half-width, half-height
# above the centre, half-height below). The chest is deep and the back
# nearly flat; the first ring is the neck, which lies inside the head, and
# the last two are the coverts lying over and under the tail.
BODY = [
    (-0.128, 0.007, 0, 0),
    (-0.118, 0.006, 0.0240, 0.019, 0.026),
    (-0.095, 0.003, 0.037, 0.025, 0.039),
    (-0.060, 0.000, 0.054, 0.037, 0.051),
    (-0.015, -0.002, 0.061, 0.039, 0.054),
    (0.035, 0.000, 0.056, 0.035, 0.048),
    (0.080, 0.004, 0.043, 0.027, 0.036),
    (0.120, 0.007, 0.029, 0.017, 0.024),
    (0.155, 0.008, 0.019, 0.009, 0.014),
    (0.185, 0.008, 0, 0),
]
BODY_SIDES = 16

# The head is measured in EYES: D is the eye's diameter, and (f, z) is how
# far forward of the eye's centre and how far above it, in the plane of the
# profile. The head's joint is behind and a little below the eye.
D = 0.0125
HEAD_AT = (0.0, -0.105, 0.008)
EYE_AT = (2.6, 0.6)  # the eye from the joint, in eyes: forward and up


def head_point(f, z, x=0.0):
    """Eyes from the eye's centre to the head's own coordinates."""
    return (x * D, -(f + EYE_AT[0]) * D, (z + EYE_AT[1]) * D)


# The skull's cross-sections, back to front: (f, top, bottom, half-width,
# the brow's height, how far the brow stands out, how far the eye is set in
# under it, the height of the cheek's widest point), all in eyes. A rounded
# block: the crown is a low dome, highest just behind the eye, and drops
# steeply down the forehead to the cere; the jaw falls away quickly behind
# the chin into a deep cheek and a short thick neck. The brow ridge slants
# down toward the bill, low enough to hide the top of the eye from the side,
# which is the frown; it and the socket fade out behind the eye.
HEAD = [
    (-3.70, 0.72, -3.12, 2.10, 0.50, 0.00, 0.00, -1.40),
    (-2.80, 1.04, -3.06, 2.25, 0.56, 0.00, 0.00, -1.35),
    (-1.90, 1.32, -2.95, 2.24, 0.60, 0.00, 0.00, -1.25),
    (-1.20, 1.42, -2.80, 2.16, 0.60, 0.04, 0.05, -1.15),
    (-0.62, 1.43, -2.60, 2.04, 0.57, 0.11, 0.15, -1.06),
    (0.58, 1.30, -2.18, 1.66, 0.42, 0.15, 0.22, -0.97),
    (1.08, 1.06, -1.84, 1.28, 0.30, 0.07, 0.12, -0.90),
    (1.50, 0.77, -1.52, 0.99, 0.20, 0.00, 0.03, -0.84),
    (1.86, 0.48, -1.30, 0.77, 0.10, 0.00, 0.00, -0.80),
]
EYE_RINGS = (4, 5)  # the rings the eye lies between
HEAD_BACK = (-4.3, -1.0)
HEAD_FRONT = (2.2, -0.45)
EYE_R = 0.42  # the eye's radius, in eyes
PUPIL_R = 0.215

# The upper mandible, base to tip: the ridge (f, z) and the cutting edge
# (f, z, half-width). Short, deep at the base and strongly hooked: the
# first stretch is the cere, and the tip hangs well below the lower
# mandible. Then the lower one: its edge and its keel.
BILL_UPPER = [
    ((1.90, 0.44), (1.68, -0.80, 0.69)),
    ((2.34, 0.30), (2.12, -0.80, 0.57)),
    ((2.68, 0.04), (2.44, -0.86, 0.45)),
    ((2.90, -0.38), (2.64, -1.00, 0.31)),
    ((2.96, -0.86), (2.74, -1.20, 0.17)),
]
BILL_TIP = (2.82, -1.52)
BILL_LOWER = [
    ((1.68, -0.84, 0.62), (1.68, -1.22)),
    ((2.16, -0.88, 0.42), (2.12, -1.21)),
]
BILL_LOWER_TIP = (2.54, -1.02)
GAPE = (1.3, -0.85)  # where the bill opens from

# The wings: short and BROAD, the chord at the body nearly a quarter of the
# wingspan, the trailing edge bulging at the secondaries. The shoulder and
# the wrist are the joints; a feather of the hand runs out from the wrist
# at an angle (0 is straight back, 90 straight out along the wing) to its
# own length, and the outer six are fingers, free of the wing past where
# the web ends.
SHOULDER = (0.04, -0.035, 0.012)
WRIST_X = 0.25  # from the bird's middle
WRIST = (WRIST_X, -0.070)
ARM_X = (0.024, 0.055, 0.085, 0.13, 0.19, 0.25)  # the first is inside the body
LEADING = [(0.024, -0.074), (0.12, -0.090), (0.25, -0.098)]
TRAILING = [(0.024, 0.118), (0.055, 0.134), (0.085, 0.144), (0.13, 0.150), (0.19, 0.149), (0.25, 0.142)]
HAND_LEADING = [(0.25, -0.098), (0.32, -0.094), (0.375, -0.084)]
PRIMARIES = 10
PRIMARY_FIRST, PRIMARY_STEP = 9.0, 8.556  # degrees
PRIMARY_LENGTH = (0.213, 0.215, 0.220, 0.229, 0.241, 0.253, 0.262, 0.265, 0.250, 0.215)
FINGERS = 6  # the outermost
WEB = (0.204, 0.197, 0.189, 0.180, 0.170, 0.160)  # where each finger leaves the wing
WING_THICK = (0.0036, 0.0012)  # half, at the leading and the trailing edge

# The tail from its joint: narrower at the base than at the tip, the tip
# rounded. BANDS is where the dark bands start and stop, the last the
# broadest; the pale tip starts where it ends.
TAIL_AT = (0.0, 0.115, 0.006)
TAIL_LENGTH = 0.228
TAIL_HALF = (0.020, 0.036)
TAIL_BANDS = [(0.030, 0.047), (0.080, 0.099), (0.131, 0.152), (0.180, 0.213)]
TAIL_TIP = [(0.205, 1.0), (0.218, 0.88), (0.225, 0.60), (0.228, 0.24)]
TAIL_THICK = 0.0022

# The feet, tucked back along the under side of the tail's base: the shank
# from under the belly, and the fist.
FEET = {"x": 0.0125, "shank": ((0.092, -0.034), (0.150, -0.0135)), "fist": (0.150, 0.188)}

# --- Where each part lies on the atlas ----------------------------------------
# Pixels, from the top left: (left, top, width, height). The head has the
# largest share, because it is what a visitor zooms in on. It and the body
# are unrolled from the middle of the back (the top of the rectangle) round
# one side to the middle of the under side; both sides share it. Wings,
# tail and bill are flat views: seen from above or below, or in profile.
# The wings lie on their sides, tips down.
LAYOUT = {
    "head": (2, 2, 306, 242),
    "body": (312, 2, 198, 112),
    "bill": (312, 118, 104, 70),
    "bill_lower": (312, 192, 30, 50),
    "eye": (418, 118, 92, 92),
    "wing_up": (2, 246, 146, 266),
    "wing_dn": (150, 246, 146, 266),
    "tail_up": (300, 248, 62, 192),
    "tail_dn": (364, 248, 62, 192),
    "feet": (430, 248, 28, 84),
}
MOUTH_PX = (368.0, 216.0)  # a dark patch beside the lower bill: the inside of the mouth
HEAD_PX = 46.0  # pixels to an eye, on the head
HEAD_FLAT = 0.36  # the crown and the chin, seen edge on in profile, get this share
BILL_PX = 50.0
WING_PX = 556.0  # pixels to a wingspan
TAIL_PX = 800.0
FEET_PX = 780.0
BODY_FRONT = 2.2  # the neck and the breast get this many times the belly's pixels


def lerp(a, b, t):
    return a + (b - a) * t


def clamp01(t):
    return min(1.0, max(0.0, t))


def along(points, x):
    """Height of the line through `points` at x."""
    if x <= points[0][0]:
        return points[0][1]
    for (a, b), (c, d) in zip(points, points[1:]):
        if x <= c:
            return b + (d - b) * (x - a) / (c - a)
    return points[-1][1]


class Mesh:
    """Faces gathered one by one: each with its material, where its corners
    lie on the atlas (pixels), and the name of the painting it belongs to."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.mats = []
        self.uvs = []
        self.tags = []

    def add(self, pts, material, uv, tag, inside=None, flip=False):
        """A face wound to look away from `inside`, or as given (turned
        over by `flip`) with none. `uv` maps a corner to its pixel, or is
        the corners' pixels in order; `material` may be a function of the
        face's centre."""
        pts = [tuple(p) for p in pts]
        px = [uv(p) for p in pts] if callable(uv) else list(uv)
        c = [sum(p[k] for p in pts) / len(pts) for k in range(3)]
        if callable(material):
            material = material(c)
        if inside is not None:
            n = _normal(pts)
            flip = sum(n[k] * (c[k] - inside[k]) for k in range(3)) < 0
        if flip:
            pts, px = pts[::-1], px[::-1]
        start = len(self.verts)
        self.verts.extend(pts)
        self.faces.append(tuple(range(start, start + len(pts))))
        self.mats.append(material)
        self.uvs.append(px)
        self.tags.append(tag)

    def mirrored(self):
        """The same shape across the bird's middle: the other wing."""
        out = Mesh()
        for face, mat, px, tag in zip(self.faces, self.mats, self.uvs, self.tags):
            pts = [self.verts[i] for i in face]
            start = len(out.verts)
            out.verts.extend([(-x, y, z) for x, y, z in pts][::-1])
            out.faces.append(tuple(range(start, start + len(pts))))
            out.mats.append(mat)
            out.uvs.append(px[::-1])
            out.tags.append(tag)
        return out


def _normal(pts):
    n = [0.0, 0.0, 0.0]
    for (x0, y0, z0), (x1, y1, z1) in zip(pts, pts[1:] + pts[:1]):
        n[0] += (y0 - y1) * (z0 + z1)
        n[1] += (z0 - z1) * (x0 + x1)
        n[2] += (x0 - x1) * (y0 + y1)
    return n


def both_sides(half):
    """A ring's points down one side, top to bottom, made a whole ring:
    down the left side (+x) and back up the right. The ends lie on the
    middle and are not doubled."""
    return half + [(-x, y, z) for x, y, z in half[-2:0:-1]]


def unrolled(rings, u_of, scale, x0, y0, top_of=None, weight=None):
    """Pixels for a hull's rings, unrolled round one side: across the
    rectangle by `u_of(ring index)`, down it by the distance round from the
    middle of the top. `weight` may shorten the stretches the profile sees
    edge on. Each ring starts `top_of(ring index)` pixels down."""
    out = []
    for i, half in enumerate(rings):
        v = y0 + (top_of(i) if top_of else 0.0)
        row = [(x0 + u_of(i), v)]
        for a, b in zip(half, half[1:]):
            step = math.hypot(b[0] - a[0], b[2] - a[2])
            if weight:
                step = weight(abs(b[2] - a[2]), step)
            v += step * scale
            row.append((x0 + u_of(i), v))
        out.append(row)
    return out


def hull(mesh, rings, px, material, tag, front, back, front_px, back_px):
    """Skin the rings (each one side's points, top to bottom, with `px`
    their pixels) and close both ends to a point."""
    n = len(rings[0])
    last = len(rings) - 1
    # Which way round looks outward follows from the way the rings run (a
    # facet under the brow faces down and in, so no point inside can say).
    toward_tail = rings[1][0][1] > rings[0][0][1]
    for side in (1, -1):
        flip = (side < 0) == toward_tail

        def at(i, k):
            x, y, z = rings[i][k]
            return (side * x, y, z)

        for i in range(last):
            for k in range(n - 1):
                pts = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)]
                uv = [px[i][k], px[i][k + 1], px[i + 1][k + 1], px[i + 1][k]]
                mesh.add(pts, material, uv, tag, flip=flip)
        for k in range(n - 1):
            mesh.add([front, at(0, k + 1), at(0, k)], material, [front_px, px[0][k + 1], px[0][k]], tag, flip=flip)
            mesh.add([at(last, k), at(last, k + 1), back], material, [px[last][k], px[last][k + 1], back_px], tag, flip=flip)


# --- The body ----------------------------------------------------------------


def body_rings():
    rings = []
    for y, zc, rx, up, down in BODY[1:-1]:
        half = []
        steps = BODY_SIDES // 2
        for k in range(steps + 1):
            a = math.pi * k / steps
            c = math.cos(a)
            half.append((rx * math.sin(a), y, zc + (up if c > 0 else down) * c))
        rings.append(half)
    return rings


def body_region(c):
    _, y, z = c
    if z > 0.010:
        return "back"
    return "breast" if y < 0.03 else "belly"


def body_px(rings):
    """Pixels for the body's rings. Along the bird the neck and the breast
    get more of the rectangle than the belly (BODY_FRONT times), since they
    are in the picture when the head is; round it, every ring fills the
    rectangle's height. Returns the rings' pixels, and a function from y to
    how far across the rectangle."""
    x0, y0, w, h = LAYOUT["body"]
    first, last = BODY[0][0], BODY[-1][0]

    def dense(y):
        return lerp(BODY_FRONT, 1.0, clamp01((y - first) / 0.11))

    def run(y, steps=64):
        return sum(dense(first + (y - first) * (k + 0.5) / steps) for k in range(steps)) * (y - first) / steps

    def across(y):
        return x0 + w * run(y) / run(last)

    out = []
    for half in rings:
        steps = [math.hypot(b[0] - a[0], b[2] - a[2]) for a, b in zip(half, half[1:])]
        total, gone, row = sum(steps), 0.0, [(across(half[0][1]), float(y0))]
        for s_ in steps:
            gone += s_
            row.append((across(half[0][1]), y0 + h * gone / total))
        out.append(row)
    return out, across


def body_mesh():
    _, y0, _, h = LAYOUT["body"]
    rings = body_rings()
    px, across = body_px(rings)
    m = Mesh()
    front = (0.0, BODY[0][0], BODY[0][1])
    back = (0.0, BODY[-1][0], BODY[-1][1])
    hull(m, rings, px, body_region, "body", front, back,
         (across(BODY[0][0]), y0 + h / 2), (across(BODY[-1][0]), y0 + h / 2))
    feet(m)
    return m


def feet(m):
    """Both feet, tucked: a shank lying back under the belly and a fist
    under the base of the tail."""
    x0, y0, _, _ = LAYOUT["feet"]
    (ya, za), (yb, zb) = FEET["shank"]
    yc, yd = FEET["fist"]

    def uv(p):
        return (x0 + 14 + (abs(p[0]) - FEET["x"]) * FEET_PX, y0 + 3 + (p[1] - ya) * FEET_PX)

    for side in (1, -1):
        x = side * FEET["x"]
        # The shank, four-sided, thinner toward the foot.
        a = [(x - 0.0040, ya, za - 0.004), (x + 0.0040, ya, za - 0.004), (x + 0.0040, ya, za + 0.004), (x - 0.0040, ya, za + 0.004)]
        b = [(x - 0.0032, yb, zb - 0.003), (x + 0.0032, yb, zb - 0.003), (x + 0.0032, yb, zb + 0.003), (x - 0.0032, yb, zb + 0.003)]
        inside = (x, (ya + yb) / 2, (za + zb) / 2)
        for i in range(4):
            j = (i + 1) % 4
            m.add([a[i], a[j], b[j], b[i]], "leg", uv, "feet", inside)
        # The fist: toes closed, widest at the knuckles.
        rings = []
        for y, w, h, z in ((yc - 0.004, 0.0034, 0.003, zb), (yc + 0.006, 0.0062, 0.0046, zb + 0.0015),
                           (yd - 0.012, 0.0066, 0.0044, zb + 0.004), (yd, 0.0030, 0.0022, zb + 0.0055)):
            rings.append([(x - w, y, z - h), (x + w, y, z - h), (x + w * 0.8, y, z + h), (x - w * 0.8, y, z + h)])
        for r0, r1 in zip(rings, rings[1:]):
            inside = (x, (r0[0][1] + r1[0][1]) / 2, (r0[0][2] + r1[2][2]) / 2)
            for i in range(4):
                j = (i + 1) % 4
                m.add([r0[i], r0[j], r1[j], r1[i]], "leg", uv, "feet", inside)
        m.add(rings[-1], "leg", uv, "feet", (x, yc, zb))
        m.add(rings[0], "leg", uv, "feet", (x, yd, zb))


# --- The head ----------------------------------------------------------------


def head_ring(f, top, bottom, w, brow_z, brow, eye_in, cheek_z):
    """One side of a cross-section of the skull, top to bottom, in eyes:
    the low dome of the crown, the brow's edge, the socket set in under it,
    the cheek (the widest point), the jaw and the chin."""
    crown = top - brow_z
    return [
        (0.0, top),
        (0.50 * w, top - 0.05 * crown),
        (0.88 * w, top - 0.40 * crown),
        (0.95 * w + brow, brow_z),
        (0.95 * w - eye_in, brow_z - 0.12),
        (0.95 * w - eye_in, -0.62),
        (w, cheek_z),
        (0.72 * w, lerp(cheek_z, bottom, 0.60)),
        (0.34 * w, lerp(cheek_z, bottom, 0.92)),
        (0.0, bottom),
    ]


def head_rings():
    return [[head_point(f, z, x) for x, z in head_ring(f, *rest)] for f, *rest in HEAD]


def head_region(c):
    _, y, z = c
    f, up = -y / D - EYE_AT[0], z / D - EYE_AT[1]
    if up > along([(row[0], row[4]) for row in HEAD], f) and f > -3.3:
        return "crown"
    return "throat" if up < -1.05 - 0.30 * (1.9 - f) else "cheek"


def eye_place():
    """The eye's centre, the way it faces and two directions across it, in
    the head's coordinates: it lies in the socket's facet, a hair proud."""
    rings = head_rings()
    a, b = rings[EYE_RINGS[0]], rings[EYE_RINGS[1]]
    p0, p1, p2 = a[4], a[5], b[4]
    u = [p2[k] - p0[k] for k in range(3)]
    v = [p1[k] - p0[k] for k in range(3)]
    n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    if n[0] < 0:
        n = [-c for c in n]
    length = math.sqrt(sum(c * c for c in n))
    n = [c / length for c in n]
    # The point of the facet beside the eye's place in the profile.
    _, y, z = head_point(0.0, 0.0)
    x = p0[0] - (n[1] * (y - p0[1]) + n[2] * (z - p0[2])) / n[0]
    forward = [0.0, -1.0, 0.0]
    d = sum(forward[k] * n[k] for k in range(3))
    forward = [forward[k] - d * n[k] for k in range(3)]
    length = math.sqrt(sum(c * c for c in forward))
    forward = [c / length for c in forward]
    up = [n[1] * forward[2] - n[2] * forward[1], n[2] * forward[0] - n[0] * forward[2], n[0] * forward[1] - n[1] * forward[0]]
    if up[2] < 0:
        up = [-c for c in up]
    return (x, y, z), n, forward, up


def eye_mesh(m):
    """Both eyes: a shallow dome, the pupil at its middle and a glint on
    the pupil's upper forward edge. Its rim is sunk into the head."""
    x0, y0, w, _ = LAYOUT["eye"]
    centre, n, forward, up = eye_place()
    mid, scale = (x0 + w / 2, y0 + w / 2), (w / 2 - 2) / EYE_R

    def at(r, a, lift):
        c, s = math.cos(a) * r * D, math.sin(a) * r * D
        return tuple(centre[k] + forward[k] * c + up[k] * s + n[k] * lift * D for k in range(3))

    def uv(r, a):
        return (mid[0] + math.cos(a) * r * scale, mid[1] - math.sin(a) * r * scale)

    sides = 12
    inside = (0.0, centre[1], centre[2])
    half = Mesh()
    for i in range(sides):
        a0, a1 = math.tau * i / sides, math.tau * (i + 1) / sides
        # Sunk rim, the iris, the pupil.
        half.add([at(EYE_R, a0, -0.10), at(EYE_R, a1, -0.10), at(EYE_R * 0.9, a1, 0.05), at(EYE_R * 0.9, a0, 0.05)],
                 "eye", [uv(EYE_R, a0), uv(EYE_R, a1), uv(EYE_R * 0.9, a1), uv(EYE_R * 0.9, a0)], "eye", inside)
        half.add([at(EYE_R * 0.9, a0, 0.05), at(EYE_R * 0.9, a1, 0.05), at(PUPIL_R, a1, 0.13), at(PUPIL_R, a0, 0.13)],
                 "eye", [uv(EYE_R * 0.9, a0), uv(EYE_R * 0.9, a1), uv(PUPIL_R, a1), uv(PUPIL_R, a0)], "eye", inside)
        half.add([at(PUPIL_R, a0, 0.13), at(PUPIL_R, a1, 0.13), at(0, 0, 0.15)],
                 "pupil", [uv(PUPIL_R, a0), uv(PUPIL_R, a1), uv(0, 0)], "eye", inside)
    # The glint: a small facet standing just off the pupil's edge.
    g = [(PUPIL_R * 0.95, 0.62), (PUPIL_R * 1.35, 0.50), (PUPIL_R * 1.45, 0.95), (PUPIL_R * 1.0, 1.05)]
    half.add([at(r, a, 0.17) for r, a in g], "glint", [uv(r, a) for r, a in g], "eye", inside)
    for part in (half, half.mirrored()):
        base = len(m.verts)
        m.verts.extend(part.verts)
        m.faces.extend(tuple(i + base for i in f) for f in part.faces)
        m.mats.extend(part.mats)
        m.uvs.extend(part.uvs)
        m.tags.extend(part.tags)


def head_mesh():
    x0, y0, _, _ = LAYOUT["head"]
    rings = head_rings()
    f0 = HEAD_BACK[0]
    top = max(row[1] for row in HEAD)

    def weight(rise, step):
        # The crown and the chin are seen edge on in profile: short measure.
        return max(rise, HEAD_FLAT * step)

    px = unrolled(
        rings, lambda i: (HEAD[i][0] - f0) * HEAD_PX, HEAD_PX / D, x0, y0,
        top_of=lambda i: (top - HEAD[i][1]) * HEAD_PX, weight=weight,
    )
    m = Mesh()
    front, back = head_point(*HEAD_FRONT), head_point(*HEAD_BACK)
    mid = [(row[0][1] + row[-1][1]) / 2 for row in px]
    hull(m, rings, px, head_region, "head", back, front,
         (x0, mid[0]), (x0 + (HEAD_FRONT[0] - f0) * HEAD_PX, mid[-1]))
    eye_mesh(m)
    return m


def gape():
    return head_point(*GAPE)


def bill_uv(p, lower=False):
    """The bill in profile, turned a quarter: down the bird is across the
    atlas, forward is down it."""
    x0, y0, _, _ = LAYOUT["bill_lower" if lower else "bill"]
    g = gape()
    f, z = -(p[1] + g[1]) / D - EYE_AT[0], (p[2] + g[2]) / D - EYE_AT[1]
    if lower:
        return (x0 + 2 + (-0.80 - z) * BILL_PX, y0 + 2 + (f - 1.64) * BILL_PX)
    return (x0 + 2 + (0.48 - z) * BILL_PX, y0 + 2 + (f - 1.64) * BILL_PX)


def bill_upper_mesh():
    """The upper mandible from the gape: five-sided, the ridge and a
    shoulder each side over the two cutting edges, curving down to the
    hook. Its first stretch is the cere."""
    g = gape()
    m = Mesh()

    def local(f, z, x=0.0):
        p = head_point(f, z, x)
        return (p[0] - g[0], p[1] - g[1], p[2] - g[2])

    rows = []
    for (rf, rz), (ef, ez, w) in BILL_UPPER:
        sf, sz = lerp(rf, ef, 0.42), lerp(rz, ez, 0.42)
        rows.append((local(rf, rz), local(sf, sz, 0.80 * w), local(ef, ez, w), local(ef, ez, -w), local(sf, sz, -0.80 * w)))
    tip = local(*BILL_TIP)
    n = len(rows[0])
    for i, (r0, r1) in enumerate(zip(rows, rows[1:] + [None])):
        material = "cere" if i == 0 else "beak"
        if r1 is None:
            inside = tuple(sum(p[k] for p in r0) / n for k in range(3))
            for a in range(n):
                b = (a + 1) % n
                m.add([r0[a], r0[b], tip], material, bill_uv, "bill", inside)
            continue
        inside = tuple(sum(p[k] for p in r0 + r1) / (2 * n) for k in range(3))
        for a in range(n):
            b = (a + 1) % n
            if (a, b) == (2, 3):  # between the cutting edges: the roof of the mouth
                m.add([r0[a], r0[b], r1[b], r1[a]], "beak", [MOUTH_PX] * 4, "mouth", inside)
            else:
                m.add([r0[a], r0[b], r1[b], r1[a]], material, bill_uv, "bill", inside)
    m.add(list(rows[0]), "cere", bill_uv, "bill", tip)
    return m


def bill_lower_mesh():
    g = gape()
    m = Mesh()

    def local(f, z, x=0.0):
        p = head_point(f, z, x)
        return (p[0] - g[0], p[1] - g[1], p[2] - g[2])

    def uv(p):
        return bill_uv(p, lower=True)

    rows = [(local(e[0], e[1], e[2]), local(e[0], e[1], -e[2]), local(*keel)) for e, keel in BILL_LOWER]
    tip = local(*BILL_LOWER_TIP)
    r0, r1 = rows
    inside = tuple(sum(p[k] for p in r0 + r1) / 6 for k in range(3))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        if (a, b) == (0, 1):  # between the edges: the floor of the mouth
            m.add([r0[a], r0[b], r1[b], r1[a]], "beak", [MOUTH_PX] * 4, "mouth", inside)
            m.add([r1[a], r1[b], tip], "beak", [MOUTH_PX] * 3, "mouth", inside)
        else:
            m.add([r0[a], r0[b], r1[b], r1[a]], "beak", uv, "bill_lower", inside)
            m.add([r1[a], r1[b], tip], "beak", uv, "bill_lower", inside)
    m.add(list(r0), "beak", uv, "bill_lower", tip)
    return m


# --- The wings ---------------------------------------------------------------


def wing_half(y):
    """Half the wing's thickness at y: a wedge, thick at the leading edge."""
    t = clamp01((y + 0.09) / 0.13)
    return lerp(WING_THICK[0], WING_THICK[1], t)


def wing_uv(top, origin):
    """A wing seen from above (or below): pixels from the bird's own x and
    y, whichever joint the part hangs from."""
    x0, y0, _, _ = LAYOUT["wing_up" if top else "wing_dn"]

    def uv(p):
        return (x0 + 2 + (p[1] + origin[1] + 0.100) * WING_PX, y0 + 1 + (abs(p[0] + origin[0]) - 0.024) * WING_PX)

    return uv


def primary(i):
    """A feather of the hand, 0 the innermost: its angle and its length."""
    return math.radians(PRIMARY_FIRST + PRIMARY_STEP * i), PRIMARY_LENGTH[i]


def from_wrist(angle, r):
    return (WRIST[0] + r * math.sin(angle), WRIST[1] + r * math.cos(angle))


def slab(mesh, outline, origin, top_mat, bottom_mat, lift=0.0, half=None, hub=None):
    """A wing's plate from its outline (the bird's x and y): the upper
    face, the under face and the edge. The faces fan from `hub`, a point
    inside, or with none from the outline's first point."""
    ox, oy = origin[0], origin[1]
    h = half or wing_half
    up, dn = wing_uv(True, origin), wing_uv(False, origin)

    def top(p):
        return (p[0] - ox, p[1] - oy, lift + h(p[1]))

    def bottom(p):
        return (p[0] - ox, p[1] - oy, lift - h(p[1]))

    spokes = zip(outline, outline[1:] + outline[:1]) if hub else zip(outline[1:], outline[2:])
    hub = hub or outline[0]
    for a, b in spokes:
        inside = ((hub[0] + a[0] + b[0]) / 3 - ox, (hub[1] + a[1] + b[1]) / 3 - oy, lift)
        mesh.add([top(hub), top(a), top(b)], top_mat, up, "wing_up", inside)
        mesh.add([bottom(hub), bottom(a), bottom(b)], bottom_mat, dn, "wing_dn", inside)
    cx = sum(p[0] for p in outline) / len(outline) - ox
    cy = sum(p[1] for p in outline) / len(outline) - oy
    for a, b in zip(outline, outline[1:] + outline[:1]):
        inside = (lerp((a[0] + b[0]) / 2 - ox, cx, 0.05), lerp((a[1] + b[1]) / 2 - oy, cy, 0.05), lift)
        mesh.add([bottom(a), bottom(b), top(b), top(a)], top_mat, up, "wing_up", inside)


def arm_mesh():
    """The inner wing, shoulder to wrist: the secondaries and their coverts."""
    m = Mesh()
    outline = [(x, along(LEADING, x)) for x in ARM_X] + [(x, along(TRAILING, x)) for x in ARM_X[::-1]]
    slab(m, outline, SHOULDER, "wing", "belly", hub=((ARM_X[0] + ARM_X[-1]) / 2, 0.015))
    return m


def hand_outline():
    """The hand's web, from the wrist round: the trailing edge by the tips
    of the inner primaries, in to where the fingers leave it, and back
    along the leading edge."""
    pts = [WRIST, (WRIST_X, along(TRAILING, WRIST_X))]
    step = math.radians(PRIMARY_STEP)
    for i in range(PRIMARIES):
        angle, length = primary(i)
        finger = i - (PRIMARIES - FINGERS)
        r = WEB[finger] if finger >= 0 else length
        pts.append(from_wrist(angle - 0.42 * step, r))
        pts.append(from_wrist(angle + 0.42 * step, r))
    return pts + HAND_LEADING[::-1]


def finger_outline(i):
    """A finger: the free end of one of the outer primaries."""
    angle, length = primary(i)
    r0 = WEB[i - (PRIMARIES - FINGERS)] - 0.012
    half = 0.44 * math.radians(PRIMARY_STEP) * (r0 + 0.012)
    ax, ay = math.sin(angle), math.cos(angle)
    bx, by = ay, -ax  # toward the leading edge
    reach = length - r0

    def at(along_it, across):
        r = r0 + reach * along_it
        return (WRIST[0] + ax * r + bx * across * half, WRIST[1] + ay * r + by * across * half)

    return [at(0, -1), at(0, 1), at(0.78, 0.95), at(0.93, 0.62), at(1, 0.05), at(0.95, -0.55), at(0.80, -0.92)]


def hand_mesh():
    """The outer wing from the wrist: the primaries, the last six free as
    fingers."""
    origin = (WRIST_X, SHOULDER[1], SHOULDER[2])
    m = Mesh()
    outline = hand_outline()
    slab(m, outline, origin, "wingtip", "belly")
    for n, i in enumerate(range(PRIMARIES - FINGERS, PRIMARIES)):
        # Each finger lies a hair under the one behind it, as primaries do.
        slab(m, finger_outline(i), origin, "wingtip", "wingtip", lift=-0.0005 * n, half=lambda y: WING_THICK[1])
    return m


# --- The tail ----------------------------------------------------------------


def tail_half(y):
    return lerp(TAIL_HALF[0], TAIL_HALF[1], clamp01(y / 0.18) ** 0.8)


def tail_mesh():
    """The tail, closed as it is carried in a glide (the scene fans it by
    widening it): cut across where its bands change, so the plain colours
    band it too, and rounded at the tip."""
    m = Mesh()
    cuts = sorted({0.0, *[y for band in TAIL_BANDS for y in band]})
    stations = [(y, tail_half(y)) for y in cuts] + [(y, TAIL_HALF[1] * w) for y, w in TAIL_TIP[1:]]
    dark = lambda y: any(a <= y < b for a, b in TAIL_BANDS)
    xu, yu, wu, _ = LAYOUT["tail_up"]
    xd, yd, wd, _ = LAYOUT["tail_dn"]
    up = lambda p: (xu + wu / 2 + p[0] * TAIL_PX, yu + 4 + p[1] * TAIL_PX)
    dn = lambda p: (xd + wd / 2 + p[0] * TAIL_PX, yd + 4 + p[1] * TAIL_PX)
    t = TAIL_THICK
    for (y0, w0), (y1, w1) in zip(stations, stations[1:]):
        mid = (y0 + y1) / 2
        material = "belly" if mid > TAIL_BANDS[-1][1] else "tailtip" if dark(mid) else "tail"
        inside = (0.0, mid, 0.0)
        m.add([(-w0, y0, t), (w0, y0, t), (w1, y1, t), (-w1, y1, t)], material, up, "tail_up", inside)
        m.add([(-w0, y0, -t), (w0, y0, -t), (w1, y1, -t), (-w1, y1, -t)], material, dn, "tail_dn", inside)
        for s in (1, -1):
            m.add([(s * w0, y0, -t), (s * w1, y1, -t), (s * w1, y1, t), (s * w0, y0, t)], material, up, "tail_up", inside)
    y, w = stations[-1]
    m.add([(-w, y, -t), (w, y, -t), (w, y, t), (-w, y, t)], "belly", up, "tail_up", (0.0, 0.0, 0.0))
    return m


# --- All of it ---------------------------------------------------------------


def parts():
    """Every part: (name, mesh, where its joint is from its parent's,
    parent, where its joint is from the bird's middle)."""
    g = gape()
    head_abs = HEAD_AT
    gape_abs = tuple(head_abs[k] + g[k] for k in range(3))
    arm, hand = arm_mesh(), hand_mesh()
    x, y, z = SHOULDER
    reach = WRIST_X - x
    return [
        ("bird", None, (0, 0, 0), None, (0, 0, 0)),
        ("body", body_mesh(), (0, 0, 0), "bird", (0, 0, 0)),
        ("head", head_mesh(), HEAD_AT, "body", head_abs),
        ("beak_upper", bill_upper_mesh(), g, "head", gape_abs),
        ("beak_lower", bill_lower_mesh(), g, "head", gape_abs),
        ("tail", tail_mesh(), TAIL_AT, "body", TAIL_AT),
        ("wing_L_1", arm, (x, y, z), "body", (x, y, z)),
        ("wing_L_2", hand, (reach, 0, 0), "wing_L_1", (WRIST_X, y, z)),
        ("wing_R_1", arm.mirrored(), (-x, y, z), "body", (-x, y, z)),
        ("wing_R_2", hand.mirrored(), (-reach, 0, 0), "wing_R_1", (-WRIST_X, y, z)),
    ]


def length():
    """Bill tip to tail tip, in wingspans."""
    return (TAIL_AT[1] + TAIL_LENGTH) - (HEAD_AT[1] + head_point(*BILL_TIP)[1])


def wingspan():
    tips = [from_wrist(*primary(i))[0] for i in range(PRIMARIES)]
    return 2 * max(tips)


# What flier.py's table says of a shape, for its tests: the joints, and the
# outlines from them.
KIND = {
    "body": [tuple(row[:4]) for row in BODY],
    "neck": None,
    "head_at": HEAD_AT,
    "head": ((HEAD_FRONT[0] - HEAD_BACK[0]) * D, 2.15 * D, 2.2 * D),
    "beak": ((BILL_TIP[0] - BILL_UPPER[0][0][0]) * D, (BILL_UPPER[0][0][1] - BILL_TIP[1]) * D),
    "hooked": True,
    "shoulder": SHOULDER,
    "arm": [(x - SHOULDER[0], along(LEADING, x) - SHOULDER[1]) for x in ARM_X]
    + [(x - SHOULDER[0], along(TRAILING, x) - SHOULDER[1]) for x in ARM_X[::-1]],
    "hand": [(x - WRIST_X, y - SHOULDER[1]) for x, y in hand_outline()]
    + [(from_wrist(*primary(i))[0] - WRIST_X, from_wrist(*primary(i))[1] - SHOULDER[1]) for i in range(PRIMARIES)],
    "fingers": None,
    "tail_at": TAIL_AT,
    "tail": ([(-tail_half(y), y) for y in (0.0, 0.1, TAIL_LENGTH)] + [(tail_half(y), y) for y in (TAIL_LENGTH, 0.1, 0.0)], TAIL_BANDS[-1][0]),
    # Feet tucked under the tail's base: they reach no way behind it.
    "legs": 0.0,
}


def build():
    """The scene, in Blender, ready to export."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bird as b  # noqa: PLC0415

    bpy.ops.wm.read_factory_settings(use_empty=True)
    saved = b.MATERIALS, b.MARKS
    b.MATERIALS, b.MARKS = MATERIALS, {}
    mats = b.make_materials()
    b.MATERIALS, b.MARKS = saved
    made = {}
    for name, mesh, location, parent, _ in parts():
        data = None
        if mesh is not None:
            data = bpy.data.meshes.new(name)
            data.from_pydata(mesh.verts, [], mesh.faces)
            used = sorted(set(mesh.mats))
            for mat in used:
                data.materials.append(mats[mat])
            for poly, mat in zip(data.polygons, mesh.mats):
                poly.material_index = used.index(mat)
                poly.use_smooth = False
            uv = data.uv_layers.new(name="Plumage")
            for poly, px in zip(data.polygons, mesh.uvs):
                for loop, (u, v) in zip(poly.loop_indices, px):
                    uv.data[loop].uv = (u / ATLAS, 1 - v / ATLAS)
            data.update()
        obj = bpy.data.objects.new(name, data)
        obj.location = location
        obj.parent = made.get(parent)
        bpy.context.scene.collection.objects.link(obj)
        made[name] = obj
    # The scene reads this: the whole bird is painted, not the feathers only.
    made["bird"]["paint"] = "whole"


def export(path):
    """As bird.py's, with the UVs and the `bird` node's note kept."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=False,
        export_texcoords=True,
        export_materials="EXPORT",
        export_extras=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
