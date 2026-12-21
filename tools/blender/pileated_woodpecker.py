"""Paint the adult male Pileated Woodpecker. Run from the repo root with Pillow.

The 512 px atlas follows the Red-bellied Woodpecker's: the head in profile
top left (bill to the left) under a strip for the bill, the torso wrapped
round the belly top right, and below them eight 32 px columns of feather,
upper faces on the left and under faces on the right. The strip along the
foot of the head is the crest, each blade from root to tip.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4
INK = (25, 25, 30)
SOOT = (40, 37, 38)
WHITE = (245, 242, 232)
CREAM = (247, 240, 219)
SCARLET = (226, 31, 33)
EYE = (80, 103)


def mix(a, b, t):
    t = min(1, max(0, t))
    t = t*t*(3-2*t)
    return tuple(round(u + t*(v-u)) for u, v in zip(a, b))


def shade(rgb, delta):
    return tuple(min(255, max(0, round(c+delta))) for c in rgb)


def curve(*points):
    """Height of a line through the points, at x."""
    def at(x):
        for (a, b), (c, d) in zip(points, points[1:]):
            if x <= c:
                return b + (d-b)*min(1, max(0, (x-a)/(c-a)))
        return points[-1][1]
    return at


# The face's lines fan out from the base of the bill: under the red crown a
# black stripe through the eye, a white one below it that runs on down the
# neck, the red moustache that turns black behind the cheek, and the throat.
CROWN = curve((0, 118), (22, 104), (44, 88), (62, 77), (82, 72), (112, 74),
              (150, 83), (190, 98), (222, 114), (256, 134))
MASK = curve((0, 126), (40, 122), (62, 124), (84, 128), (112, 124), (150, 131),
             (188, 147), (222, 172), (256, 204))
CHEEK = curve((0, 139), (40, 140), (80, 147), (112, 156), (150, 177),
              (186, 206), (214, 238), (256, 280))
MOUSTACHE = curve((0, 156), (40, 158), (80, 167), (112, 181), (146, 206),
                  (172, 232), (200, 262))


def crest(x, y):
    # Each blade runs from a deep root to a bright tip, a row to a blade.
    red = mix((198, 24, 30), SCARLET, (x-10)/60)
    red = mix(red, (245, 68, 43), (x-110)/130)
    return shade(red, 9*sin(y*1.8))


def profile(x, y):
    if y < 23:
        # Slate above the gape and paler horn below, dark toward the tip.
        if y < 11:
            bill = mix((98, 105, 119), (52, 56, 68), (y-3)/7)
        elif y < 13:
            bill = (22, 22, 28)
        else:
            bill = mix((176, 171, 158), (96, 99, 106), (x-40)/120)
        return mix(bill, (30, 31, 38), (x-150)/75)
    if y >= 233:
        return crest(x, y)

    # White throat, greyer low on the neck where it meets the breast.
    base = mix(WHITE, (203, 201, 196), (y-176+.2*(x-110))/60)
    # The moustache: scarlet from the bill, black from under the eye back.
    bar = mix((208, 26, 30), (236, 50, 38), (y-CHEEK(x))/14)
    bar = mix(bar, INK, (x-92)/14)
    base = mix(bar, base, (y-MOUSTACHE(x)+2)/5)
    # The white stripe, buff where it leaves the bristles over the nostril.
    stripe = mix((233, 205, 128), WHITE, (x-26)/34)
    base = mix(stripe, base, (y-CHEEK(x)+2)/5)
    # Black through the lores and the eye, widening to the nape.
    base = mix(INK, base, (y-MASK(x)+2)/5)
    # A thin white line over it, from above the eye to the nape.
    brow = abs(y-CROWN(x)-4.5) + max(0, 96-x)*.5 + max(0, x-212)*.4
    base = mix(WHITE, base, (brow-2.2)/2.2)
    # Scarlet from the base of the bill over the whole crown.
    red = mix((240, 52, 38), SCARLET, (y-34)/40)
    red = mix(red, (186, 21, 29), (y-CROWN(x)+16)/20)
    base = mix(red, base, (y-CROWN(x)+2)/4)

    # A golden iris round the dark, domed eye, with a fine dark lid.
    r = hypot(x-EYE[0], (y-EYE[1])*.94)
    base = mix(INK, base, (r-18.5)/3)
    base = mix((203, 146, 38), base, (r-16)/2)
    return mix((250, 208, 70), base, (r-14)/2.5)


def torso(x, y):
    # y=128 runs down the belly. The back meets across 12/244.
    arc = abs(y-128)
    base = mix(SOOT, INK, (arc-34)/40)
    # Faint pale scallops along the flanks.
    wave = abs((x + 2.4*sin(arc*.33)) % 13 - 6.5)
    flank = mix((92, 91, 94), base, (wave-.7)/1.7)
    weight = hypot((x-420)/44, (arc-52)/20)
    base = mix(flank, base, weight)
    # The white stripe comes off the cheek and down the side of the neck
    # to the bend of the wing.
    line = 49 + .36*(x-262)
    width = 9 - .1*(x-262)
    return mix(WHITE, base, (abs(arc-line)-width)/2.5)


def feather(kind, under, x, y):
    # x is signed distance from the shaft and y runs from 267 to 502.
    w = abs(x)
    t = (y-267)/235
    if kind >= 5:
        vane = (66, 60, 60) if under else mix(INK, (37, 37, 44), w/14)
        return mix(vane, shade(vane, 26 if under else 16), 1-w/1.4)
    if not under:
        vane = mix(INK, (36, 36, 43), w/15)
        if kind == 0:
            # A dull sheen on each small feather's rim.
            vane = mix((58, 60, 69), vane, abs(t-.93+.0026*x*x)/.035)
        elif kind >= 2:
            # White across the base of the primaries.
            reach = (0, 0, .19, .28, .24)[kind]
            patch = mix(WHITE, vane, (t-reach+.012*w)/.05)
            vane = mix(vane, patch, (t-.03)/.05)
            if kind >= 3:
                vane = mix(vane, (226, 224, 216), (t-.975+.004*w)/.02)
        return mix(vane, shade(vane, 14), 1-w/1.3)
    if kind == 0:
        # The wing's lining.
        vane = mix(CREAM, (223, 213, 190), (t-.72)/.3)
        vane = mix((182, 172, 152), vane, abs(t-.95+.0026*x*x)/.03)
        return vane
    reach = (0, .42, .43, .44, .36)[kind]
    dark = mix((108, 90, 80), (68, 58, 56), (t-reach)/.4)
    vane = mix(CREAM, dark, (t-reach+.005*x)/.09)
    return mix(vane, shade(vane, -22), 1-w/1.3)


def paint():
    atlas = Image.new("RGB", (512, 512))
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), profile(x, y))
            atlas.putpixel((x+256, y), torso(x+256, y))
            for under in (0, 1):
                color = feather(x//32, under, x%32-15.5, y+256)
                atlas.putpixel((x+256*under, y+256), color)

    rng = Random(43)
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    brush = ImageDraw.Draw(large)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    # Fine strokes along the lie of the feathers: grey lights in the
    # black, soft shadows in the white and both in the red.
    for left, top, right, bottom, count in [(14, 27, 242, 230, 5200),
                                            (14, 234, 242, 255, 420),
                                            (258, 2, 510, 254, 7600),
                                            (2, 265, 510, 504, 6400)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            if top == 27 and hypot(x-EYE[0], y-EYE[1]) < 19:
                continue
            length = rng.uniform(2, 10)
            if top >= 256:
                dx, dy = (1 if x%32 > 16 else -1)*length*.27, length*.53
                if int(x//32) != int((x+dx)//32):
                    continue
            elif top == 234:
                dx, dy = length*2, 0
            elif left > 256:
                dx, dy = length, rng.uniform(-1.2, 1.2)
            else:
                dx, dy = length, length*max(0, (x-116)/80) + rng.uniform(-2, 2)
            here = large.getpixel((round(x*S), round(y*S)))
            dark = sum(here) < 210
            delta = rng.uniform(-6, 15) if dark else rng.uniform(-30, 14)
            brush.line(points([(x, y), (x+dx, y+dy)]), shade(here, delta), rng.randrange(2, 6))

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Give triangles crossing the spine an overlap on each side.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    path = Path("web/public/models/pileated-woodpecker.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint()
