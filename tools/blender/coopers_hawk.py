"""Paint the Cooper's Hawk, adult and immature. Run from the repo root:

    python3 tools/blender/coopers_hawk.py

with Pillow and numpy. It writes web/public/models/coopers-hawk-adult.png
and coopers-hawk-immature.png, the two 512 px paintings the accipiter model
(accipiter.py, built by flier.py) is drawn from. No photo is read or
embedded: every mark is worked out here.

The painting is laid on the MODEL, not on the flat atlas. accipiter.py says
where each face lies on the atlas; this script finds, for every pixel, the
point of the bird it covers (bake() below), and colours the pixel from
where that point is on the bird: how far behind the eye, which feather of
the wing and how far from its tip, how far round the body from the middle
of the back. So a mark cannot slide off the part it belongs to when the
model's shape changes, and the head and the neck agree where they meet. A
change to accipiter.py means running this again.

What is painted, from field marks of the species:

    adult      slate cap over a paler nape, orange-red eye, blue-grey above,
               the under side barred rusty on white, white under the tail;
               pale flight feathers barred dark below, the wing's lining
               barred like the breast; a grey tail with dark bands and a
               white tip
    immature   brown above, each feather edged rusty-buff, with a few white
               spots at the shoulders; a streaked head with a pale eyebrow
               and a yellow eye; cream below with dark brown teardrops,
               heaviest on the breast
"""

import math
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import accipiter as acc  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "web", "public", "models")
SIZE = acc.ATLAS
SS = 3  # each pixel is painted as 3 x 3 and averaged
N = SIZE * SS

# --- Small tools -------------------------------------------------------------


def rgb(*c):
    return np.array(c, dtype=np.float32) / 255.0


def step(a, b, x):
    """0 below a, 1 above b, smooth between."""
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, dtype=np.float32)[..., None]
    return a + (b - a) * t


def band(x, lo, hi, soft):
    """1 between lo and hi, with soft edges."""
    return step(lo - soft, lo + soft, x) * (1 - step(hi - soft, hi + soft, x))


def hash01(ix, iy, seed=0):
    """A number from 0 to 1 for each whole-number pair: the same every run."""
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = (h ^ (h >> 16)) & 0xFFFFFFFF
    return (h & 0xFFFFFF).astype(np.float32) / 16777216.0


def noise(x, y, seed=0):
    """Smooth noise, 0 to 1, one lump to a unit."""
    x0, y0 = np.floor(x), np.floor(y)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = hash01(x0, y0, seed), hash01(x0 + 1, y0, seed)
    c, d = hash01(x0, y0 + 1, seed), hash01(x0 + 1, y0 + 1, seed)
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy


def grain(x, y, seed=0):
    """Two sizes of noise, centred on nothing: -1 to 1."""
    return (noise(x, y, seed) * 2 + noise(x * 2.3, y * 2.3, seed + 7)) / 1.5 - 1.0


def curve(points, x):
    """Height of the line through `points` at each x."""
    xs = np.array([p[0] for p in points], dtype=np.float32)
    ys = np.array([p[1] for p in points], dtype=np.float32)
    return np.interp(x, xs, ys)


def streaks(along, across, seed, length=1.0, width=1.0):
    """Fine feather strokes lying along `along`: -1 to 1."""
    return grain(along / length, across / width, seed)


# --- Finding the bird under each pixel ---------------------------------------


def bake():
    """For every sample of the atlas: which painting it belongs to and the
    point of the bird it covers. The point is in the part's own measure:
    the bird's x, y, z for the body and the wings, the tail's own for the
    tail, and eyes from the eye (forward, up, out) for the head and bill."""
    tags = ["", "head", "body", "wing_up", "wing_dn", "tail_up", "tail_dn", "bill", "bill_lower"]
    which = np.zeros((N, N), dtype=np.uint8)
    where = np.zeros((N, N, 3), dtype=np.float32)
    gape = acc.gape()
    for name, mesh, _, _, at in acc.parts():
        if mesh is None or name.startswith("wing_R"):
            continue
        for face, px, tag in zip(mesh.faces, mesh.uvs, mesh.tags):
            if tag not in tags:
                continue
            pts = []
            for i in face:
                x, y, z = mesh.verts[i]
                if name == "head":
                    pts.append((-y / acc.D - acc.EYE_AT[0], z / acc.D - acc.EYE_AT[1], abs(x) / acc.D))
                elif name.startswith("beak"):
                    pts.append((-(y + gape[1]) / acc.D - acc.EYE_AT[0], (z + gape[2]) / acc.D - acc.EYE_AT[1], abs(x) / acc.D))
                elif name == "tail":
                    pts.append((x, y, z))
                else:
                    pts.append((abs(x + at[0]), y + at[1], z + at[2]))
            for k in range(1, len(face) - 1):
                tri = [(px[j][0] * SS, px[j][1] * SS) for j in (0, k, k + 1)]
                _fill(which, where, tri, [pts[j] for j in (0, k, k + 1)], tags.index(tag))
    return tags, which, where


def _fill(which, where, tri, pts, tag):
    (x0, y0), (x1, y1), (x2, y2) = tri
    area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
    if abs(area) < 1e-6:
        return
    left, right = max(0, int(math.floor(min(x0, x1, x2))) - 1), min(N, int(math.ceil(max(x0, x1, x2))) + 1)
    top, bottom = max(0, int(math.floor(min(y0, y1, y2))) - 1), min(N, int(math.ceil(max(y0, y1, y2))) + 1)
    xs, ys = np.meshgrid(np.arange(left, right) + 0.5, np.arange(top, bottom) + 0.5)
    a = ((x1 - xs) * (y2 - ys) - (x2 - xs) * (y1 - ys)) / area
    b = ((x2 - xs) * (y0 - ys) - (x0 - xs) * (y2 - ys)) / area
    c = 1 - a - b
    # A sample's width over the edge, so that neighbours leave no gap.
    inside = (a >= -0.02) & (b >= -0.02) & (c >= -0.02)
    if not inside.any():
        return
    p = np.array(pts, dtype=np.float32)
    point = a[..., None] * p[0] + b[..., None] * p[1] + c[..., None] * p[2]
    which[top:bottom, left:right][inside] = tag
    where[top:bottom, left:right][inside] = point[inside]


# --- The colours ---------------------------------------------------------------
# The scene's light is strong from above: what faces the sky comes out paler
# than it is painted here, and what faces the ground a little darker.

ADULT = {
    "name": "adult",
    "adult": True,
    # The head.
    "cap": rgb(36, 40, 50),
    "cap_light": rgb(64, 68, 82),
    "forehead": rgb(74, 68, 66),
    "cheek": rgb(142, 120, 108),
    "cheek_dark": rgb(96, 76, 66),
    "cheek_pale": rgb(178, 154, 138),
    "neck": rgb(208, 130, 80),
    "nape": rgb(168, 140, 122),
    "nape_dark": rgb(110, 98, 96),
    "lores": rgb(186, 180, 170),
    "bristle": rgb(70, 64, 62),
    "throat": rgb(244, 238, 228),
    "throat_streak": rgb(84, 64, 54),
    "lid": rgb(176, 160, 70),
    "iris_in": rgb(244, 120, 22),
    "iris_out": rgb(214, 52, 14),
    "iris_rim": rgb(120, 26, 10),
    "cere": rgb(226, 206, 58),
    "gape": rgb(232, 204, 60),
    "horn": rgb(150, 170, 192),
    # Above.
    "upper": rgb(82, 92, 112),
    "upper_dark": rgb(60, 68, 86),
    "upper_edge": rgb(110, 120, 140),
    "flight": rgb(66, 73, 90),
    "flight_pale": rgb(84, 92, 110),
    "flight_bar": rgb(46, 50, 64),
    "tail": rgb(112, 120, 136),
    "tail_bar": rgb(40, 42, 52),
    # Below.
    "under": rgb(255, 245, 224),
    "mark": rgb(208, 112, 56),
    "mark_dark": rgb(180, 88, 44),
    "quill": rgb(250, 240, 220),
    "quill_bar": rgb(62, 56, 58),
    "quill_tip": rgb(126, 120, 120),
    "tail_under": rgb(218, 216, 212),
    "tail_under_bar": rgb(66, 62, 66),
    "feet": rgb(240, 186, 40),
}

IMMATURE = {
    "name": "immature",
    "adult": False,
    "cap": rgb(70, 50, 36),
    "cap_light": rgb(184, 150, 108),
    "forehead": rgb(120, 96, 72),
    "cheek": rgb(146, 114, 82),
    "cheek_dark": rgb(74, 52, 38),
    "cheek_pale": rgb(218, 198, 164),
    "neck": rgb(206, 182, 146),
    "nape": rgb(208, 184, 146),
    "nape_dark": rgb(74, 54, 40),
    "lores": rgb(186, 178, 158),
    "bristle": rgb(84, 66, 52),
    "throat": rgb(244, 239, 226),
    "throat_streak": rgb(78, 54, 40),
    "lid": rgb(170, 168, 96),
    "iris_in": rgb(244, 236, 150),
    "iris_out": rgb(214, 198, 88),
    "iris_rim": rgb(120, 104, 40),
    "cere": rgb(194, 200, 92),
    "gape": rgb(208, 202, 96),
    "horn": rgb(140, 158, 178),
    "upper": rgb(60, 45, 35),
    "upper_dark": rgb(42, 31, 25),
    "upper_edge": rgb(150, 110, 74),
    "flight": rgb(58, 44, 35),
    "flight_pale": rgb(124, 102, 82),
    "flight_bar": rgb(40, 30, 25),
    "tail": rgb(134, 122, 110),
    "tail_bar": rgb(48, 37, 31),
    "under": rgb(255, 246, 226),
    "mark": rgb(84, 54, 38),
    "mark_dark": rgb(62, 40, 30),
    "quill": rgb(250, 241, 222),
    "quill_bar": rgb(64, 50, 44),
    "quill_tip": rgb(136, 122, 112),
    "tail_under": rgb(224, 219, 210),
    "tail_under_bar": rgb(70, 56, 50),
    "feet": rgb(232, 208, 84),
}

WHITE = rgb(248, 246, 240)
INK = rgb(18, 16, 18)

# --- The head ----------------------------------------------------------------
# All in eyes: f forward of the eye's centre, z above it, x out from the
# middle of the head.

BROW_LINE = [(row[0], row[4]) for row in acc.HEAD]
# The lower edge of an adult's cap: along the brow, then down behind the eye
# to the nape, where the cap ends.
CAP_EDGE = [(-3.7, -0.30), (-3.0, -0.08), (-2.2, 0.14), (-1.3, 0.34), (-0.62, 0.44), (0.58, 0.31), (1.08, 0.24), (1.5, 0.17), (2.0, 0.10)]
CAP_END = -3.3
THROAT_EDGE = [(-9.0, -3.9), (-4.4, -3.0), (-3.0, -2.70), (-2.0, -2.45), (-1.0, -2.08), (0.0, -1.62), (0.8, -1.20), (1.4, -0.99), (1.9, -0.92)]
FAN = (1.7, -0.35)  # the feathers of the face fan back and down from here


def head_field(f, z, x, P):
    """The head's and the neck's plumage at a point, without the eye's
    surround or the gape: also what the body wears where the two meet."""
    adult = P["adult"]
    brow = curve(BROW_LINE, f)
    # The lie of the feathers on the side of the head: how far from the
    # corner of the mouth, and the angle below straight back.
    r = np.hypot(f - FAN[0], z - FAN[1])
    a = np.arctan2(-(z - FAN[1]), -(f - FAN[0]))
    fine = grain(r / 1.0, a / 0.045, 11)
    coarse = grain(r / 1.5, a / 0.085, 12)
    round_it = x - z  # a measure round the head, for marks that run along it

    # The cheek, warming to the side of the neck below and behind it.
    warm = step(-0.8, -2.4, z + 0.30 * f)
    base = mix(P["cheek"], P["neck"], warm * (0.9 if adult else 0.7))
    if adult:
        base = mix(base, P["cheek_dark"], step(0.15, 0.6, fine) * 0.75 * (1 - 0.45 * warm))
        base = mix(base, P["cheek_pale"], step(0.2, 0.7, -fine) * 0.5)
        # Pale scallops begin on the side of the neck, toward the breast.
        scallop = step(0.35, 0.8, coarse) * step(-1.6, -3.4, f) * step(-0.6, -1.6, z)
        base = mix(base, P["throat"], scallop * 0.55)
    else:
        base = mix(base, P["cheek_pale"], step(0.05, 0.6, -coarse) * 0.7)
        base = mix(base, P["cheek_dark"], step(0.1, 0.6, fine) * 0.85)

    # The nape: paler behind the cap, streaked on an immature.
    behind = step(CAP_END + 0.15, CAP_END - 0.25, f) * step(-1.7, -0.5, z)
    lengthwise = grain(f / 1.1, round_it / 0.13, 13)
    if adult:
        nape = mix(P["nape"], P["nape_dark"], step(0.1, 0.8, lengthwise) * 0.45)
    else:
        nape = mix(P["nape"], P["nape_dark"], step(-0.1, 0.45, lengthwise) * 0.9)
    base = mix(base, nape, behind)

    # The throat: pale, with hairline shafts fanning back from the chin.
    edge = curve(THROAT_EDGE, f) + 0.10 * fine
    throat = step(edge + 0.13, edge - 0.13, z)
    hair = grain(r / 1.6, (x + 0.6 * a) / 0.085, 14)
    hairline = step(0.45, 0.72, hair) * (0.85 if adult else 0.0)
    pale = mix(P["throat"], P["throat_streak"], hairline)
    if adult:
        # Rusty flecks creep in toward the breast.
        fleck = step(0.30, 0.70, grain(f * 1.6, x * 2.2 + z * 2.2, 15)) * step(-1.9, -3.6, f)
        pale = mix(pale, P["mark"], fleck * 0.9)
    else:
        # Dark streaks down the throat, the boldest in the middle.
        streak = step(0.25, 0.6, grain(f / 1.4, x / 0.16, 15)) * step(1.5, 0.6, f)
        pale = mix(pale, P["throat_streak"], streak * 0.9)
    base = mix(base, pale, throat)

    # The lores: pale and bristly, between the eye and the cere.
    lores = band(f, 0.36, 2.1, 0.14) * band(z, -0.74, brow - 0.04, 0.10)
    bristle = step(0.25, 0.8, grain((f + 0.4 * z) / 0.5, (z - 0.4 * f) / 0.045, 16))
    lore = mix(P["lores"], P["bristle"], bristle * (0.55 if adult else 0.4))
    base = mix(base, lore, lores * (0.92 if adult else 0.75))

    # The crown. An adult's cap is solid slate from the cere back, down to
    # the brow, and ends sharply at the nape; the forehead is browner and
    # finely streaked. An immature's crown is brown streaked with buff over
    # a pale eyebrow.
    ragged = 0.05 * grain(f * 3.0, x * 3.0, 17)
    if adult:
        cap_edge = curve(CAP_EDGE, f) + ragged
        soft = 0.05 + 0.12 * step(-0.5, -1.5, f)  # feathery behind the eye
        cap = step(cap_edge - soft, cap_edge + soft, z + 0.12 * fine * step(-0.5, -1.5, f))
        cap = cap * step(CAP_END - 0.12, CAP_END + 0.10, f + 0.10 * grain(z * 2.0, x * 2.0, 18))
        crown = mix(P["cap"], P["cap_light"], step(0.2, 0.9, grain(f / 0.8, round_it / 0.07, 19)) * 0.45)
        streaked = mix(P["forehead"], P["cap"], step(-0.1, 0.5, grain(f / 0.5, round_it / 0.055, 20)) * 0.7)
        crown = mix(crown, streaked, step(0.3, 1.7, f) * 0.85)
        # Browner again along its lower edge, behind the eye.
        crown = mix(crown, P["cheek_dark"], step(0.45, 0.0, z - cap_edge) * step(-0.4, -1.4, f) * 0.5)
    else:
        cap_edge = brow + 0.36 + ragged - 0.9 * step(-1.6, -3.6, f)
        cap = step(cap_edge - 0.07, cap_edge + 0.07, z) * step(-4.6, -3.2, f)
        crown = mix(P["cap"], P["cap_light"], step(0.1, 0.6, grain(f / 1.0, round_it / 0.10, 19)) * 0.8)
        # The eyebrow.
        eyebrow = band(z, brow + 0.02, cap_edge, 0.07) * step(-2.9, -1.7, f) * step(1.7, 1.2, f)
        pale = mix(P["cheek_pale"], P["cheek_dark"], step(0.3, 0.75, fine) * 0.55)
        base = mix(base, pale, eyebrow * 0.9)
    return mix(base, crown, cap)


def paint_head(f, z, x, P):
    adult = P["adult"]
    c = head_field(f, z, x, P)
    brow = curve(BROW_LINE, f)
    # The shade under the brow.
    under = band(z, brow - 0.30, brow + 0.02, 0.07) * band(f, -1.3, 1.4, 0.2)
    c = mix(c, c * 0.62, under * 0.8)
    # The gape: a yellow line back from the bill to under the eye, the
    # mouth's dark line through it.
    line = curve([(0.7, -0.76), (1.2, -0.80), (2.0, -0.80)], f)
    along = step(0.62, 0.86, f)
    c = mix(c, P["gape"], band(z, line - 0.10, line + 0.085, 0.03) * along)
    c = mix(c, INK * 2.2, band(z, line - 0.025, line + 0.02, 0.012) * step(0.72, 0.95, f) * 0.75)
    # Round the eye: a dark rim, and the bare lid, olive yellow, broadest
    # in front and above.
    r = np.hypot(f, z)
    ahead = step(-0.3, 0.5, f * 0.8 + z * 0.6)
    lid = band(r, 0.0, acc.EYE_R + 0.02 + 0.15 * ahead, 0.03)
    c = mix(c, P["lid"], lid * ahead * (0.85 if adult else 0.6))
    c = mix(c, INK * 1.3, band(r, 0.0, acc.EYE_R + 0.022, 0.012))
    return c


# --- The bill, the eye, the feet ----------------------------------------------


def paint_bill(f, z, x, P):
    ridge = curve([(row[0][0], row[0][1]) for row in acc.BILL_UPPER] + [acc.BILL_TIP], f)
    edge = curve([(row[1][0], row[1][1]) for row in acc.BILL_UPPER] + [acc.BILL_TIP], f)
    # Where the cere stops: well forward over the nostril, but back near
    # the head toward the cutting edge, where the horn runs to the gape.
    stop = curve([(-0.80, 1.74), (-0.62, 1.80), (-0.36, 2.24), (0.45, 2.36)], z)
    past = f - stop
    horn = mix(P["horn"], rgb(78, 90, 110), step(0.22, 0.58, past + 0.30 * step(-0.8, -1.3, z)))
    horn = mix(horn, INK, step(0.48, 0.80, past + 0.60 * step(-1.0, -1.45, z)))
    # A light along the side, under the ridge.
    horn = mix(horn, rgb(206, 218, 230), band(ridge - z, 0.16, 0.34, 0.07) * step(0.55, 0.1, past) * 0.6)
    horn = mix(horn, horn * 0.6, step(0.10, 0.0, ridge - z) * 0.5)
    cere = mix(P["cere"], P["cere"] * 0.84, step(0.2, 0.9, grain(f * 6.0, z * 6.0, 21)) * 0.4)
    cere = mix(cere, np.minimum(P["cere"] * 1.12, 1.0), band(ridge - z, 0.05, 0.22, 0.06) * 0.5)
    # The nostril.
    nostril = np.hypot((f - 2.12) / 0.085, (z + 0.16 + 0.3 * (f - 2.12)) / 0.058)
    cere = mix(cere, rgb(50, 38, 26), step(1.15, 0.8, nostril))
    c = mix(cere, horn, step(-0.03, 0.03, past))
    # The gape's yellow runs a little way along the cutting edge.
    c = mix(c, P["gape"], step(0.13, 0.07, z - edge) * step(2.0, 1.85, f))
    return mix(c, INK, step(0.07, 0.0, z - edge) * step(1.95, 2.15, f) * 0.55)


def paint_bill_lower(f, z, x, P):
    c = mix(P["gape"], P["horn"] * 0.92, step(1.86, 2.02, f))
    c = mix(c, rgb(44, 48, 60), step(2.12, 2.5, f))
    return mix(c, c * 0.78, step(-1.05, -1.2, z))


def paint_eye(u, v, P):
    """The eye's own square: u forward and v up from its middle, in eyes."""
    r = np.hypot(u, v) / acc.EYE_R
    a = np.arctan2(v, u)
    pupil = acc.PUPIL_R / acc.EYE_R
    fibre = grain(a * 12.0, r * 3.0, 31)
    iris = mix(P["iris_in"], P["iris_out"], step(pupil + 0.08, 0.86, r + 0.06 * fibre))
    iris = mix(iris, iris * 0.86, step(0.3, 0.9, fibre) * 0.45)
    # A darker ring round the outside of the iris.
    iris = mix(iris, P["iris_rim"], step(0.80, 0.93, r) * 0.75)
    # Lit from above: the lower half glows, the upper lies in the brow's shade.
    iris = mix(iris, np.minimum(iris * 1.14, 1.0), step(0.2, -0.6, v / acc.EYE_R) * 0.8)
    iris = mix(iris, iris * 0.80, step(0.2, 0.8, v / acc.EYE_R) * 0.7)
    c = mix(rgb(8, 7, 8), iris, step(pupil - 0.01, pupil + 0.05, r))
    c = mix(c, rgb(22, 16, 14), step(0.93, 0.985, r))
    # The glint: on the pupil's upper forward edge, where the facet stands.
    gr = acc.PUPIL_R * 1.2
    gx, gy = gr * math.cos(0.78), gr * math.sin(0.78)
    glint = np.hypot(u - gx, v - gy)
    return mix(c, WHITE, step(0.085, 0.045, glint))


def paint_feet(along, across, P):
    """Shank and fist, 0 to 1 along and -1 to 1 across."""
    c = mix(P["feet"], P["feet"] * 0.78, step(0.4, 1.0, np.abs(across)))
    # Scales across the shank, the knuckles, and the black talons.
    c = mix(c, P["feet"] * 0.7, band(np.mod(along * 16.0, 1.0), 0.0, 0.16, 0.05) * 0.6)
    c = mix(c, P["feet"] * 0.6, band(along, 0.60, 0.635, 0.012))
    return mix(c, INK, step(0.86, 0.93, along))


# --- The feathers of the wing --------------------------------------------------

SECONDARY_PITCH = (acc.WRIST_X - acc.SHOULDER[0]) / 12.0
COVERT_END = 0.45  # how far back across the wing the coverts reach


def wing_feathers(x, y):
    """Which flight feather a point of the wing lies on: how far across it
    (0 at its inner side to 1), how far in from its tip, its length, a
    number for the feather, and whether it is of the hand."""
    wx, wy = acc.WRIST
    step_a = math.radians(acc.PRIMARY_STEP)
    first = math.radians(acc.PRIMARY_FIRST)
    # The arm: feathers lie straight back, numbered inward from the wrist.
    s = (wx - x) / SECONDARY_PITCH
    s_i = np.floor(s)
    centre = wx - (s_i + 0.5) * SECONDARY_PITCH
    trailing = curve(acc.TRAILING, centre)
    arm_across = 1.0 - (s - s_i)
    arm_tip = trailing - y
    arm_len = trailing - (curve(acc.LEADING, centre) + 0.03)
    # The hand: feathers fan from the wrist.
    angle = np.arctan2(x - wx, y - wy)
    r = np.hypot(x - wx, y - wy)
    p = (angle - first) / step_a + 0.5
    p_i = np.clip(np.floor(p), 0, acc.PRIMARIES - 1)
    lengths = np.array(acc.PRIMARY_LENGTH, dtype=np.float32)[p_i.astype(np.int32)]
    hand_across = np.clip(p - p_i, 0.0, 1.0)
    hand = x > wx
    across = np.where(hand, hand_across, arm_across)
    from_tip = np.where(hand, lengths - r, arm_tip)
    length = np.where(hand, lengths, arm_len)
    number = np.where(hand, p_i, -1 - s_i)
    return across, from_tip, length, number, hand


def chord(x, y):
    """How far back across the wing a point lies: 0 at the leading edge,
    1 at the trailing edge, with the coverts ending at COVERT_END. In the
    hand the coverts reach a set way out from the wrist: as far behind it
    as on the arm, and further out along the leading edge."""
    wx, wy = acc.WRIST
    lead = curve(acc.LEADING, np.minimum(x, wx))
    trail = curve(acc.TRAILING, np.minimum(x, wx))
    t_arm = (y - lead) / (trail - lead)
    at_wrist = (wy - acc.LEADING[-1][1]) / (acc.TRAILING[-1][1] - acc.LEADING[-1][1])
    behind = (COVERT_END - at_wrist) * (acc.TRAILING[-1][1] - acc.LEADING[-1][1])
    angle = np.arctan2(x - wx, y - wy)
    r = np.hypot(x - wx, y - wy)
    out = np.clip(angle / (0.5 * math.pi), 0.0, 1.2)
    reach = behind + 0.050 * out ** 1.5
    t_hand = at_wrist + (COVERT_END - at_wrist) * r / reach
    # Ahead of the wrist it is all coverts.
    t_hand = np.where(y < wy, np.minimum(t_hand, at_wrist + (COVERT_END - at_wrist) * (x - wx) / 0.135), t_hand)
    return np.where(x > wx, np.clip(t_hand, 0.0, 1.0), np.clip(t_arm, 0.0, 1.0))


def scales(u, v, seed):
    """Rows of overlapping feathers, tips toward +v: how far a point is past
    its feather's rounded tip (negative on the feather), a number for the
    feather, how far down the feather, and how far across it."""
    row = np.floor(v)
    uu = u + 0.5 * np.mod(row, 2.0)
    col = np.floor(uu)
    fu, fv = uu - col, v - row
    tip = 1.0 - 0.42 * (2.0 * fu - 1.0) ** 2
    return fv - tip, hash01(col, row, seed), fv, fu


def bars(from_tip, across, number, period, share, seed, first=0.0, soft=0.07):
    """Dark bars across a flight feather, counted in from its tip: each
    bows toward the tip at the shaft, and no two feathers quite agree."""
    jitter = hash01(number, number * 0 + 3, seed) - 0.5
    d = from_tip - first + (0.12 * np.abs(across - 0.5) * 2.0 + 0.16 * jitter) * period
    phase = np.mod(d / period, 1.0)
    return band(phase, 0.0, share, soft) * step(-0.2 * period, 0.1 * period, d)


def feathered(covert, edge_colour, dark, e, each, fv, fu, edge, amount):
    """A covert or a feather of the back: darker toward its base, a fine
    dark shaft, a pale edge `edge` wide at its tip and the shadow it casts
    on the feather behind."""
    c = mix(dark, covert, 0.35 + 0.65 * fv)
    c = mix(c, c * (0.90 + 0.2 * each[..., None]), 1.0)
    c = mix(c, dark, band(fu, 0.47, 0.53, 0.02) * step(0.1, 0.5, fv) * 0.45)
    c = mix(c, edge_colour, band(e, -edge, 0.0, 0.035) * amount)
    return mix(c, dark * 0.75, band(e, 0.0, 0.14, 0.04) * 0.7)


def paint_wing(x, y, under, P):
    adult = P["adult"]
    across, from_tip, length, number, hand = wing_feathers(x, y)
    t = chord(x, y)
    quill = step(COVERT_END - 0.012, COVERT_END + 0.012, t)
    # Each feather is a touch darker toward the side its neighbour covers.
    lap = step(0.74, 1.0, across)
    shaft = band(across, 0.47, 0.53, 0.02)
    finger = np.where(hand & (number >= acc.PRIMARIES - acc.FINGERS), 1.0, 0.0)
    if under:
        # Flight feathers: pale, with crisp dark bars, dusky at the tips.
        period = np.where(hand, 0.036, 0.031)
        dark = bars(from_tip, across, number, period, 0.23 if adult else 0.33, 41, first=0.017, soft=0.05)
        # Greyer on the arm, blacker on the fingers.
        feather = mix(P["quill"], P["quill_bar"], dark * (0.72 + 0.28 * finger))
        feather = mix(feather, P["quill_tip"], step(0.013, 0.003, from_tip) * 0.85)
        feather = mix(feather, feather * 0.90, lap * 0.6)
        feather = mix(feather, feather * 0.93, shaft * 0.5)
        # The fingers are greyer toward their ends.
        feather = mix(feather, feather * 0.84, step(0.09, 0.0, from_tip) * finger * 0.6)
        # The lining: barred rusty like the breast on an adult, streaked
        # brown on an immature.
        if adult:
            u, v = x / 0.0150, y / 0.0118
            wave = v + 0.20 * np.sin(u * 2.0 * math.pi) + 0.22 * grain(u * 0.6, v * 1.2, 42)
            mark = band(np.mod(wave, 1.0), 0.0, 0.66, 0.09)
            brick = np.mod(u + 0.5 * np.floor(wave) + 0.2 * grain(u * 0.3, v * 0.3, 45), 1.0)
            mark = mark * band(brick, 0.06, 0.94, 0.05)
            colour = mix(P["mark"], P["mark_dark"], step(0.2, 0.8, grain(u * 1.3, v * 1.3, 44)) * 0.5)
            lining = mix(P["under"], colour, mark * 0.92)
        else:
            u, v = x / 0.0125, y / 0.0180
            row = np.floor(v)
            uu = u + 0.5 * np.mod(row, 2.0) + 0.3 * hash01(row, row * 0 + 1, 42)
            col = np.floor(uu)
            fu, fv = uu - col, v - row
            size = 0.7 + 0.5 * hash01(col, row, 43)
            wide = 0.20 * size * np.sqrt(np.clip((fv - 0.10) / 0.8, 0.0, 1.0)) * step(0.97, 0.80, fv)
            drop = step(wide + 0.045, wide - 0.045, np.abs(fu - 0.5)) * step(0.10, 0.16, fv)
            lining = mix(P["under"], P["mark"], drop * 0.92)
        # The row of greater coverts over the quills: greyer, each with a bar.
        row = band(t, COVERT_END - 0.075, COVERT_END, 0.010)
        spot = np.abs(t - (COVERT_END - 0.036)) / 0.014
        lining = mix(lining, P["quill"], row * 0.9)
        lining = mix(lining, P["mark"] if adult else P["quill_bar"], row * step(1.0, 0.6, spot) * band(across, 0.14, 0.86, 0.06) * 0.7)
        lining = mix(lining, lining * 0.90, row * lap * 0.6)
        c = mix(lining, feather, quill)
        # A shadow where the coverts lie over the quills.
        return mix(c, c * 0.88, band(t, COVERT_END, COVERT_END + 0.035, 0.012) * 0.6)
    # Above. Flight feathers: slate with faint darker bars on an adult,
    # banded brown and grey-buff on an immature, and a fine pale tip.
    period = np.where(hand, 0.036, 0.031)
    dark = bars(from_tip, across, number, period, 0.40 if adult else 0.46, 41, first=0.017)
    feather = mix(P["flight_pale"], P["flight_bar"], dark * (0.50 if adult else 0.92))
    feather = mix(feather, P["flight"], 0.45 if adult else 0.12)
    feather = mix(feather, P["upper_edge"], step(0.005, 0.001, from_tip) * 0.6)
    feather = mix(feather, feather * 0.84, lap * 0.7)
    feather = mix(feather, feather * 0.9, shaft * 0.5)
    # Coverts: rows of scales, small at the leading edge, larger behind.
    rows = curve([(0.0, 0.0), (0.10, 2.4), (0.22, 4.6), (0.33, 5.8), (0.45, 7.0)], t)
    width = np.where(rows < 4.6, 0.0095, 0.0150)
    e, each, fv, fu = scales(x / width, rows, 43)
    covert = feathered(P["upper"], P["upper_edge"], P["upper_dark"], e, each, fv, fu, 0.14 if adult else 0.10, 0.32 if adult else 0.75)
    if not adult:
        # A few white spots on the inner coverts, by the shoulder.
        spot = step(0.74, 0.80, each) * step(1.0, 0.7, np.hypot((fu - 0.5) / 0.36, (fv - 0.62) / 0.26))
        covert = mix(covert, WHITE, spot * step(0.13, 0.10, x) * band(rows, 2.4, 7.0, 0.2) * 0.92)
    c = mix(covert, feather, quill)
    return mix(c, c * 0.84, band(t, COVERT_END, COVERT_END + 0.035, 0.012) * 0.6)


# --- The tail ------------------------------------------------------------------


def paint_tail(x, y, under, P):
    adult = P["adult"]
    half = acc.TAIL_HALF[0] + (acc.TAIL_HALF[1] - acc.TAIL_HALF[0]) * np.clip(y / 0.18, 0.0, 1.0) ** 0.8
    n = np.clip(x / half, -1.0, 1.0)
    # Six feathers a side; the outer ones are a little shorter, so their
    # bands sit a little nearer the base and the tip is round.
    f = np.abs(n) * 6.0
    f_i = np.minimum(np.floor(f), 5.0)
    across = f - f_i
    back = 0.0014 * f_i + (0.0 if adult else 0.003) * np.mod(f_i, 2.0)
    d = y + back
    dark = np.zeros_like(y)
    for lo, hi in acc.TAIL_BANDS:
        if under:  # narrower from below
            lo = lo + (hi - lo) * 0.35
        dark = np.maximum(dark, band(d, lo, hi, 0.003))
    if under:
        c = mix(P["tail_under"], P["tail_under_bar"], dark * 0.9)
    else:
        c = mix(P["tail"], P["tail_bar"], dark)
        # Paler just before each dark band, as the feathers are.
        c = mix(c, np.minimum(c * 1.10, 1.0), (1 - dark) * 0.5)
    # The tip: white on an adult, narrow and buff-white on an immature.
    tip = acc.TAIL_BANDS[-1][1]
    c = mix(c, WHITE, step(tip + (0.002 if adult else 0.007), tip + (0.006 if adult else 0.011), d))
    c = mix(c, c * 0.86, step(0.78, 1.0, across) * 0.7)
    return mix(c, c * 0.92, band(across, 0.46, 0.54, 0.02) * 0.5)


# --- The body ------------------------------------------------------------------

BODY_Y = [row[0] for row in acc.BODY]


def body_shape(y):
    centre = np.interp(y, BODY_Y, [row[1] for row in acc.BODY])
    width = np.interp(y, BODY_Y, [row[2] for row in acc.BODY])
    up = np.interp(y, BODY_Y, [row[3] for row in acc.BODY])
    down = np.interp(y, BODY_Y, [row[4] if len(row) > 4 else row[3] for row in acc.BODY])
    return centre, np.maximum(width, 1e-4), np.maximum(up, 1e-4), np.maximum(down, 1e-4)


def paint_body(x, y, z, P):
    adult = P["adult"]
    centre, width, up, down = body_shape(y)
    h = np.where(z > centre, (z - centre) / up, (z - centre) / down)
    # Round the body from the middle of the back (0) to the middle of the
    # under side (1), and the same as a distance.
    turn = np.arctan2(np.clip(x / width, 0, 1), h) / math.pi
    girth = turn * math.pi * 0.050

    # Above: scales, as on the wing's coverts.
    e, each, fv, fu = scales(girth / 0.0135, y / 0.0150, 51)
    upper = feathered(P["upper"], P["upper_edge"], P["upper_dark"], e, each, fv, fu, 0.14 if adult else 0.10, 0.30 if adult else 0.75)
    if not adult:
        # A few bold white spots at the shoulders.
        spot = band(y, -0.050, 0.045, 0.01) * band(turn, 0.17, 0.40, 0.03) * step(0.64, 0.72, each)
        upper = mix(upper, WHITE, spot * step(1.0, 0.7, np.hypot((fu - 0.5) / 0.36, (fv - 0.62) / 0.26)) * 0.92)

    # Below.
    if adult:
        # Rusty bars on white, a little wavy, each broken where two feathers
        # meet; rusty with white bars on the breast, thinning and fading
        # toward the belly.
        u, v = girth / 0.0135, y / 0.0112
        wave = v + 0.19 * np.sin(u * 2.0 * math.pi + 1.3 * np.sin(v * 0.9)) + 0.20 * grain(u * 0.5, v * 0.8, 52)
        share = np.interp(y, [-0.10, -0.04, 0.05, 0.105], [0.74, 0.66, 0.52, 0.32])
        mark = band(np.mod(wave, 1.0), 0.0, share, 0.07)
        brick = np.mod(u + 0.5 * np.floor(wave) + 0.35 * grain(u * 0.4, v * 0.4, 53), 1.0)
        mark = mark * (1 - band(brick, 0.0, 0.09, 0.03) * np.interp(y, [-0.09, 0.0], [0.25, 0.6]))
        colour = mix(P["mark"], P["mark_dark"], step(0.2, 0.8, grain(u * 1.5, v * 1.5, 54)) * 0.5)
        under = mix(P["under"], colour, mark * np.interp(y, [0.075, 0.118], [0.95, 0.0]))
    else:
        # Dark brown teardrops on cream, in loose columns: long and close
        # on the breast, smaller and fewer toward the belly.
        u = girth / np.interp(y, [-0.10, 0.10], [0.0100, 0.0150])
        v = y / 0.0230
        row = np.floor(v)
        uu = u + 0.5 * np.mod(row, 2.0) + 0.35 * hash01(row, row * 0 + 2, 57)
        col = np.floor(uu)
        fu, fv2 = uu - col, v - row
        luck = hash01(col, row, 55)
        size = np.interp(y, [-0.09, -0.03, 0.06, 0.110], [1.0, 0.92, 0.55, 0.0]) * (0.7 + 0.5 * luck)
        # Fewer of them toward the belly.
        size = size * step(np.interp(y, [-0.03, 0.09], [0.0, 0.55]), np.interp(y, [-0.03, 0.09], [0.02, 0.65]), hash01(col, row, 58))
        # Pointed toward the head, round toward the tail.
        wide = 0.21 * size * np.clip((fv2 - 0.06) / 0.80, 0.0, 1.0) ** 0.7 * step(0.99, 0.84, fv2)
        drop = step(wide + 0.035, wide - 0.035, np.abs(fu - 0.5 - 0.12 * (luck - 0.5))) * step(0.06, 0.10, fv2) * step(0.05, 0.2, size)
        under = mix(P["under"], P["mark"], drop * 0.95)
    under = mix(under, WHITE, step(0.112, 0.135, y))

    side = step(0.47, 0.39, turn + 0.03 * grain(y / 0.012, girth / 0.012, 56))
    c = mix(under, upper, side)

    # Where the neck meets the head it wears the head's own plumage.
    f = (acc.HEAD_AT[1] - y) / acc.D - acc.EYE_AT[0]
    zz = (z - acc.HEAD_AT[2]) / acc.D - acc.EYE_AT[1]
    neck = head_field(f, zz, x / acc.D, P)
    return mix(neck, c, step(-0.100, -0.070, y - 0.012 * turn))


# --- Putting it together -------------------------------------------------------


def paint(P):
    tags, which, where = bake()
    image = np.zeros((N, N, 3), dtype=np.float32)
    done = np.zeros((N, N), dtype=bool)
    painters = {
        "head": lambda p: paint_head(p[:, 0], p[:, 1], p[:, 2], P),
        "body": lambda p: paint_body(p[:, 0], p[:, 1], p[:, 2], P),
        "wing_up": lambda p: paint_wing(p[:, 0], p[:, 1], False, P),
        "wing_dn": lambda p: paint_wing(p[:, 0], p[:, 1], True, P),
        "tail_up": lambda p: paint_tail(p[:, 0], p[:, 1], False, P),
        "tail_dn": lambda p: paint_tail(p[:, 0], p[:, 1], True, P),
        "bill": lambda p: paint_bill(p[:, 0], p[:, 1], p[:, 2], P),
        "bill_lower": lambda p: paint_bill_lower(p[:, 0], p[:, 1], p[:, 2], P),
    }
    for tag, painter in painters.items():
        mask = which == tags.index(tag)
        image[mask] = np.clip(painter(where[mask]), 0.0, 1.0)
        done |= mask

    # The eye, the feet and the inside of the mouth are flat squares.
    ys, xs = np.mgrid[0:N, 0:N]
    px, py = (xs + 0.5) / SS, (ys + 0.5) / SS

    def square(name):
        x0, y0, w, h = acc.LAYOUT[name]
        mask = (px >= x0) & (px < x0 + w) & (py >= y0) & (py < y0 + h)
        return mask, px[mask] - x0, py[mask] - y0, w, h

    mask, u, v, w, h = square("eye")
    scale = (w / 2 - 2) / acc.EYE_R
    image[mask] = np.clip(paint_eye((u - w / 2) / scale, (h / 2 - v) / scale, P), 0.0, 1.0)
    done |= mask
    mask, u, v, w, h = square("feet")
    reach = (acc.FEET["fist"][1] - acc.FEET["shank"][0][0]) * acc.FEET_PX
    image[mask] = np.clip(paint_feet((v - 3) / reach, (u - 14) / 5.0, P), 0.0, 1.0)
    done |= mask
    mx, my = acc.MOUTH_PX
    mask = (np.abs(px - mx) < 5) & (np.abs(py - my) < 5)
    image[mask] = rgb(46, 28, 30)
    done |= mask

    # Average each pixel's samples, then let every island's edge colour
    # run on outward, so that a face sampled at its very edge, or from far
    # away, never picks up the empty atlas beside it.
    weight = done.astype(np.float32).reshape(SIZE, SS, SIZE, SS).sum(axis=(1, 3))
    colour = (image * done[..., None]).reshape(SIZE, SS, SIZE, SS, 3).sum(axis=(1, 3))
    filled = weight > 0
    colour[filled] /= weight[filled][:, None]
    for _ in range(24):
        if filled.all():
            break
        total = np.zeros_like(colour)
        count = np.zeros((SIZE, SIZE), dtype=np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            shifted = np.roll(colour * filled[..., None], (dy, dx), axis=(0, 1))
            near = np.roll(filled, (dy, dx), axis=(0, 1)).astype(np.float32)
            total += shifted
            count += near
        grow = (~filled) & (count > 0)
        colour[grow] = total[grow] / count[grow][:, None]
        filled |= grow
    colour[~filled] = rgb(120, 116, 112)
    atlas = Image.fromarray((np.clip(colour, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), "RGB")
    path = os.path.normpath(os.path.join(OUT, f"coopers-hawk-{P['name']}.png"))
    atlas.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)
    return path


if __name__ == "__main__":
    for form in (ADULT, IMMATURE):
        print("wrote", paint(form))
