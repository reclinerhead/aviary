"""Paint both Mallards on the shared duck UVs from gamebird.py.

Run python3 tools/blender/mallard.py with NumPy and Pillow. Coordinates
are pixels from the top left. The head uses one profile, the body wraps
from spine to belly and the neck from chin to nape. Wings run from the
shoulder to the outermost primary, leading edge to feather tips.
"""

from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "models"
SCALE = 3


def mix(a, b, weight):
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    return a + (b - a) * np.asarray(weight, dtype=np.float32)[..., None]


def step(start, end, x):
    t = np.clip((x - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def spot(x, y):
    return np.exp(-x * x - y * y)


def streaks(x, y):
    """Fine, broken brush strokes running along x."""
    y = y + 0.44 * np.sin(0.32 * y + 0.11 * x) + 0.22 * np.sin(0.93 * y - 0.38 * x)
    return (np.sin(2.9 * y + 1.3 * np.sin(x * 0.53 + y)) +
            np.sin(1.8 * y - 0.49 * x + np.cos(y * 3.1 + 0.24 * x))) * 0.5


def plumage(x, y, back, breast):
    """A hen's overlapping feathers. A dark tongue down each buff vane
    breaks into chevrons on the sides, with narrow piping on the back.
    x measures rows along the bird and y counts feathers across a row.
    """
    u = x + 0.12 * np.cos(3 * y + x) + 0.06 * np.sin(7 * y - 2 * x)
    v = y + 0.085 * np.sin(2 * x + 3 * y) + 0.08 * np.cos(3.5 * x - y)
    row = np.floor(u)
    across = v + row * 0.5
    side = 2 * (across - np.rint(across))
    # A gap beyond the rounded tip reveals the following, offset row.
    row += (u - row + 0.42 * side**2 > 1)
    across = v + row * 0.5
    col = np.rint(across)
    side = abs(2 * (across - col))
    tip = u - row + 0.42 * side**2
    value = 0.5 + 0.5 * np.sin(4.13 * row + 1.72 * col + 2 * np.sin(row + col * 3))
    fleck = streaks(u * 9, v * 9)
    edge = np.maximum(tip, side) + (0.09 + 0.08 * breast) * fleck
    buff = mix((181, 125, 75), (245, 211, 155), value)
    brown = mix((46, 28, 23), (109, 71, 44), value)
    # Buff shaft streak and a broken bar inside the edge.
    bar = step(0.12, 0.02, abs(tip - 0.52 + 0.11 * side + 0.08 * fleck))
    rim = 0.61 + 0.25 * back + 0.14 * value - 0.11 * breast
    light = step(rim - 0.08, rim + 0.06, edge)
    light += 0.45 * bar * (1 - back) + 0.22 * step(0.09, 0, side)
    paint = mix(brown, buff, np.clip(light, 0, 1))
    return paint + (16 * fleck - 30 * step(0.91, 1, edge))[..., None]


def body(x, y, male):
    # y measures the angle round the duck. Use the arc length for the
    # small feathers and the height in profile for the chest and rump.
    angle = np.pi * (y - 6) / 185
    arc = 93 * (angle - np.pi / 2)
    y = 98.5 - 92.5 * np.cos(angle)
    # Feathers sweep down the front, then turn along the flanks.
    sweep = x + 0.49 * y - 0.0018 * (y - 45)**2
    across = arc + 69 * np.exp(-x / 59) + 0.16 * x
    grain = streaks(sweep, across)
    back = step(78, 28, y)
    if not male:
        breast = step(145, 20, x)
        paint = plumage(sweep / 24 + 5 * (1 - np.exp(-sweep / 102)), across / 11, back, breast)
        flecks = streaks(sweep, arc * 0.71)
        paint = mix(paint, (80, 47, 31), 0.37 * step(0.2, 1, flecks))
        paint = mix(paint, (227, 191, 138), 0.26 * step(0.1, -0.8, flecks))
        return mix(paint, (230, 202, 161), 0.46 * step(128, 202, y))

    # Vermiculation on the pearl-grey sides.
    ripple = np.sin(1.85 * sweep + 1.65 * np.sin(0.48 * across + 0.21 * x) + 0.7 * grain)
    pearl = mix((180, 173, 165), (236, 231, 222), step(58, 178, y))
    pearl += (37 * ripple + 9 * grain)[..., None]
    mantle = plumage(x / 22, across / 11, back, 0)
    # The drake has a low-contrast grey-brown saddle.
    saddle = mix((144, 131, 119), (85, 73, 67), step(142, 282, x))
    mantle = mix(mantle, saddle, 0.53)
    paint = mix(pearl, mantle, back * 0.93)
    bib = mix((79, 39, 37), (133, 69, 47), step(26, 145, y))
    bib += (11 * grain + 6 * np.sin(across * 0.7))[..., None]
    boundary = 115 - 0.0047 * (y - 41)**2 + 6 * grain + 2 * np.sin(0.7 * y)
    paint = mix(paint, bib, step(boundary + 7, boundary - 11, x))

    # Black rump and undertail coverts, with a white wedge at the flank.
    rump = x - 286 + 0.55 * (y - 83) + grain * 2
    paint = mix(paint, (253, 248, 232), step(-12, 0, rump))
    ink = mix((17, 22, 30), (18, 46, 46), back)
    return mix(paint, ink, step(1, 5, rump - step(100, 152, y) * 21))


def head(x, y, male):
    x, y = x - 427, y - 53  # eye
    grain = streaks(x, y - 0.09 * x + 3 * np.sin(0.053 * x) - 0.004 * x * x)
    eye = spot(x / 16, y / 11)
    if male:
        # Velvet around the eye, a blue-green arc over the cheek and a
        # deeper emerald nape. The stage adds the moving sheen.
        paint = mix((9, 23, 28), (13, 115, 74), spot((x - 35) / 53, (y - 13) / 58))
        paint = mix(paint, (15, 115, 108), spot((x - 12) / 36, (y - 18) / 18) * 0.72)
        paint = mix(paint, (14, 87, 83), spot(x / 32, (y + 15) / 12) * 0.68)
        paint = mix(paint, (13, 77, 56), 0.72 * step(27, 60, y))
        paint = mix(paint, (9, 17, 22), eye)
        return paint + (grain * 8)[..., None]

    # Buff eyebrow, dark eye line running to the bill, fine cheek streaks.
    line = y + 0.13 * x - 0.003 * x * x + 2.3 * grain
    cheek = mix((212, 167, 123), (154, 116, 83), step(12, 76, x))
    cheek = mix(cheek, (254, 212, 148), spot(x / 44, (line + 10) / 9))
    cheek = mix(cheek, (243, 205, 157), spot((x + 22) / 23, (y - 47) / 21))
    moustache = spot((x + 14) / 24, (line - 17) / 4)
    cheek = mix(cheek, (98, 59, 39), 0.69 * moustache)
    stripe = step(8, 4, abs(line)) * step(63, 35, x)
    cap = step(-10, -16, line + 0.002 * x * x - 5 * grain)
    paint = mix(cheek, (43, 25, 21), np.maximum(stripe, cap))
    return paint + ((28 + 14 * cap) * grain)[..., None]


def neck(x, y, male):
    x -= 392
    grain = streaks(y, x + 0.12 * y)
    if not male:
        cheek = mix((234, 199, 151), (139, 103, 74), step(-6, 99, x))
        # The lower neck covers more distance per pixel where it
        # flares out into the chest.
        chest = plumage(y / 9 + np.maximum(0, y - 217) / 6, x / 6, step(63, 111, x), 0.73)
        paint = mix(cheek, chest, step(174, 211, y + grain * 6))
        cheek_grain = streaks(x, y + 0.18 * x)
        return paint + (grain * 11 + cheek_grain * 15)[..., None]

    paint = mix((10, 25, 27), (11, 98, 64), spot((x - 68) / 54, (y - 155) / 43))
    paint = mix(paint, (13, 68, 51), 0.7 * step(156, 128, y))
    # The collar stops just short of meeting behind the neck.
    level = y - 201 + 0.6 * grain + 1.3 * np.sin(0.033 * x)
    chest = mix((83, 43, 37), (97, 50, 40), step(204, 234, y))
    paint = mix(paint, chest, step(-1, 3, level))
    ring = step(6.5, 5.3, abs(level)) * step(104, 96, x)
    return mix(paint + (8 * grain)[..., None], (255, 249, 235), ring)


def bill(x, y, male):
    side = abs(y - 220)
    paint = mix((255, 222, 73) if male else (240, 150, 64),
                (214, 144, 26) if male else (190, 86, 35), step(1, 19, side))
    if not male:
        saddle = step(19, 28, x - 0.18 * side**2 + 4 * streaks(x / 3, y / 3))
        paint = mix(paint, (67, 62, 65), saddle)
    nail = step(14, 11, x + 0.072 * side**2)
    return mix(paint, (33, 29, 34), nail)


def tail(x, y, male):
    side = abs(y - 220)
    d = abs((side / (4.1 + 0.013 * (x - 110))) % 1 - 0.5)
    vane = mix((216, 205, 185), (253, 249, 236), step(0.02, 0.4, d))
    if not male:
        vane = mix((75, 51, 39), vane, step(0.29, 0.5, d + 0.09 * np.sin(0.23 * x - side)))
    return mix(vane, (51, 46, 44), step(0.4, 0.5, d) * 0.62)


def wing(x, y, male, under=False):
    if under:
        x = 11 + (x - 245) * 490 / 133
        y = 250 + (y - 201) * 256 / 38
    # Follow each feather's shaft out from the wrist. Twenty-pixel
    # secondaries give way to longer, swept, 25-pixel primaries.
    t = np.clip((y - 355) / 151, 0, 1)
    primary = x >= 251
    index = np.where(primary, (x - 257 - 6.5 * t) / (22.7 + 2.3 * t), (x - 21) / 20)
    shaft = index - np.rint(index)
    d = abs(shaft)
    barb = streaks(y + d * 8, 19 * shaft)
    quill = step(0.065, 0.01, d)
    edge = step(0.39, 0.5, d)
    tip = y + 41 * d * d + 2.2 * np.sin(5 * np.rint(index))
    white = (252, 249, 235)
    dark = (22, 23, 35)

    if under:
        shade = step(331, 506, y) * 0.38 + step(196, 505, x) * 0.43
        vanes = mix(white, (77, 68, 62), shade)
    else:
        buff = step(0.017, 0.18, shaft) * step(0.54, 0.22, shaft)
        vanes = mix((84, 69, 62), (165, 139, 112), buff)
        vanes += (10 * np.cos(index * 3) - 12 * d)[..., None]
        # Black-bordered blue speculum between two rows of white tips.
        flash = step(69, 72, x) * step(252, 249, x)
        jewel = mix((57, 41, 138), (44, 124, 228), spot((x - 152) / 90, (y - 413) / 48))
        panel = mix(dark, jewel, step(373, 391, y) * step(473, 445, tip))
        panel = mix(panel, white, step(489, 491, tip))
        vanes = mix(vanes, panel, flash)
        vanes = mix(vanes, (236, 210, 173), 0.65 * edge * primary)
        vanes = mix(vanes, dark, 0.42 * step(469, 510, tip) * primary)
    vanes += (6 * barb + 37 * quill - 29 * edge + 7 * np.sin(12 * shaft))[..., None]

    # Greater coverts with a white trailing bar, smaller feathers above.
    if under:
        coverts = mix(white, (229, 221, 205), step(6, 460, x))
    else:
        coverts = plumage(y / 23 + 0.16 * np.sin(x / 26), (x - 0.16 * y) / 17, 0.9, 0)
        if male:
            grey = mix((194, 180, 165), (99, 78, 66), step(254, 350, y))
            coverts = mix(coverts, grey, 0.74)
        else:
            coverts = mix(coverts, (146, 116, 94), 0.44 * step(68, 182, x))
        bar = step(339, 342, tip) * step(68, 76, x) * step(268, 253, x)
        coverts = mix(coverts, white, bar)
    return mix(coverts, vanes, step(359, 361, tip))


def underwing(x, y, male):
    return wing(x, y, male, under=True)


def paint(male):
    # Extend each region into its gutter so filtered edges keep their colour.
    atlas = Image.new("RGB", (512, 512))
    for region, left, top, right, bottom in (
        (body, 0, 0, 388, 196), (head, 388, 0, 512, 124),
        (neck, 388, 124, 512, 245), (bill, 0, 196, 105, 245),
        (tail, 105, 196, 239, 245), (underwing, 239, 196, 388, 245),
        (wing, 0, 245, 512, 512),
    ):
        y, x = np.mgrid[top * SCALE:bottom * SCALE, left * SCALE:right * SCALE].astype(np.float32)
        x, y = (x + 0.5) / SCALE, (y + 0.5) / SCALE
        pixels = region(x, y, male)
        image = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8))
        size = (right - left, bottom - top)
        atlas.paste(image.resize(size, Image.Resampling.LANCZOS), (left, top))
    # Keep enough of the palette for the small patches of blue and green.
    return atlas.quantize(
        256, method=Image.Quantize.MAXCOVERAGE, kmeans=3, dither=Image.Dither.NONE
    )


if __name__ == "__main__":
    for form in ("male", "female"):
        paint(form == "male").save(OUT / f"mallard-{form}.png", optimize=True)
