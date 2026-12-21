"""Paint the Downy Woodpecker, male and female. Run from the repo root with Pillow.

The 512 px atlas follows the Red-bellied Woodpecker's: the head in profile
top left (bill to the left) under a strip for the bill, the torso wrapped
round the belly top right, and below them eight 32 px columns of feather,
upper faces on the left and under faces on the right. The two paintings
differ only at the back of the crown, red on the male and black on the
female. This is the eastern bird, white below with boldly spotted wings.

The Hairy Woodpecker is the same painting with its own few marks, so
hairy_woodpecker.py paints it from here: plain white outer tail feathers,
smaller tufts at the base of a longer bill and a longer spur at the shoulder.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4
INK = (24, 24, 29)
SOOT = (39, 38, 42)
WHITE = (244, 242, 234)
BUFF = (233, 214, 170)
SCARLET = (222, 34, 32)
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


# From the crown down: black cap, a white stripe that starts over the eye
# and widens to the nape, black through the eye and the ear, a white cheek
# that runs back onto the side of the neck, a thin black moustache from
# the bill to the shoulder, and the white throat.
CAP = curve((0, 96), (40, 92), (60, 82), (80, 75), (110, 70), (150, 69),
            (190, 73), (215, 80), (256, 92))
BROW = curve((0, 100), (58, 89), (80, 86), (100, 88), (130, 92), (165, 97),
             (200, 103), (256, 112))
MASK = curve((0, 130), (25, 126), (45, 121), (63, 118), (100, 119), (130, 124),
             (165, 131), (200, 141), (225, 153), (256, 172))
CHEEK = curve((0, 137), (22, 138), (60, 147), (100, 157), (130, 170),
              (150, 186), (165, 205), (175, 226), (256, 300))
MOUSTACHE = curve((0, 143), (22, 144), (60, 156), (100, 169), (128, 186),
                  (145, 206), (155, 227), (256, 330))


def profile(x, y, female, hairy):
    if y < 23:
        # A short slate bill, paler under the gape, with the pale bristles
        # of the nostril lying over its base. The Hairy's bill is twice as
        # long, so the same bristles cover half as much of it.
        if y < 11:
            bill = mix((92, 97, 108), (58, 62, 72), (y-3)/7)
            reach, fade = (46, 14) if hairy else (78, 22)
            bill = mix(mix(BUFF, WHITE, (y-2)/7), bill, (x-reach)/fade)
        elif y < 13:
            bill = (26, 26, 32)
        elif hairy:
            bill = mix((168, 168, 164), (84, 88, 97), (x-40)/60)
        else:
            bill = mix((168, 168, 164), (84, 88, 97), (x-60)/90)
        return mix(bill, (34, 35, 42), (x-140)/75)

    base = mix(WHITE, (226, 224, 216), (y-170)/50)
    # The moustache starts at the side of the bill, clear of the chin.
    bar = mix(INK, base, (y-MOUSTACHE(x)+2)/4)
    base = mix(base, bar, (x-34)/10 - max(0, y-CHEEK(x)-4)/6 * max(0, 60-x)/20)
    base = mix(WHITE, base, (y-CHEEK(x)+2)/4)
    base = mix(INK, base, (y-MASK(x)+2)/4)
    # The stripe over the eye ends where the red begins on the male, and
    # a little further back on the female.
    end = 209 if female else 205
    brow = max(y-BROW(x), CAP(x)-y, (60-x)*.6, (x-end)*.8)
    base = mix(WHITE, base, (brow+2)/4)
    base = mix(INK, base, (y-CAP(x)+2)/4)
    if not female:
        # One small patch across the back of the crown.
        red = mix((236, 62, 44), SCARLET, (y-60)/30)
        red = mix(red, (176, 24, 30), (y-BROW(x)+6)/14)
        patch = max(y-100, (207-x)*.9)
        base = mix(red, base, (patch+2)/5)
    # Pale tufts over the nostrils, buff where they meet the bill. They
    # are a smaller part of the Hairy's face.
    tuft = hypot((x-24)/15, (y-119)/9) if hairy else hypot((x-27)/20, (y-119)/11)
    base = mix(mix(BUFF, WHITE, (x-16)/22), base, (tuft-.72)/.4)
    # A dark lid round the domed eye.
    r = hypot(x-EYE[0], (y-EYE[1])*.94)
    return mix(INK, base, (r-18)/3)


BACK = curve((256, 90), (275, 88), (300, 66), (322, 60), (440, 58), (511, 50))
STRIPE = curve((256, 0), (300, 0), (318, 16), (345, 19), (400, 18), (428, 13),
               (446, 0), (511, 0))


def torso(x, y, hairy):
    # y=128 runs down the belly. The back meets across 12/244.
    arc = abs(y-128)
    base = mix(WHITE, (218, 216, 208), (arc-18)/48)
    base = mix(base, (232, 228, 214), (x-440)/50)
    # The moustache runs on down the side of the neck to the shoulder,
    # and on the Hairy a little way past it onto the side of the breast.
    spur = 40 + .5*(x-262)
    base = mix(INK, base, (abs(arc-spur)-7+max(0, x-296)*(.3 if hairy else .5))/3)
    black = mix(INK, SOOT, (arc-70)/40)
    base = mix(base, black, (arc-BACK(x)+2)/5)
    # The broad white stripe down the middle of the back.
    width = STRIPE(x) + 1.3*sin(x*.45)
    return mix(base, WHITE, (arc-116+width)/3) if width > 1 else base


def spots(w, t, rows, at, across, along):
    """Distance from the nearest of a feather's paired white spots."""
    return min(hypot((w-at)/across, (t-row)/along) for row in rows)


def feather(kind, under, x, y, hairy):
    # x is signed distance from the shaft and y runs from 267 to 502.
    w = abs(x)
    t = (y-267)/235
    dark = (104, 104, 110) if under else mix(INK, (36, 36, 42), w/14)
    pale = (238, 238, 232) if under else WHITE
    if kind == 0:
        if under:
            # The wing's lining, white with a few dark flecks.
            vane = mix(pale, (212, 210, 204), (t-.7)/.3)
            return mix((120, 118, 120), vane, hypot(w/4, (t-.9)/.035)/1.1)
        # One white spot near the tip of each small feather.
        vane = mix(pale, dark, (hypot(w/6.5, (t-.85)/.06)-.85)/.3)
    elif kind <= 4:
        if kind == 1:
            rows, at, across, along = (.3, .43, .56, .69, .82), 8.5, 5.6, .034
        else:
            first = (0, 0, .2, .24, .28)[kind]
            rows = [first + .125*i for i in range(5)]
            at, across, along = 8.5, 4.8, .028
        vane = mix(pale, dark, (spots(w, t, rows, at, across, along)-.85)/.3)
        # A fine white tip.
        vane = mix(vane, pale, (t-.975+.004*w)/.015)
    elif kind == 5:
        vane = dark
    else:
        # The outer tail is white with a few black spots toward the tip,
        # stained buff at the very end. The under faces show more white.
        # The Hairy's outer tail is plain white: that is the field mark.
        white = mix(pale, BUFF, (t-.9)/.12)
        if kind == 6 and not under:
            vane = mix(dark, white, (t-.93+.004*w)/.05)
        else:
            reach = 9 if kind == 7 else 12
            spot = min(hypot(w/reach, (t-row)/.03) for row in (.7, .85))
            vane = white if hairy else mix(dark, white, (spot-.8)/.3)
            vane = mix(dark, vane, (t-.3)/.2)
    # A narrow shaft and a little light along the vane.
    return mix(vane, shade(vane, 14 if sum(vane) < 300 else -16), 1-w/1.3)


def paint(female, hairy=False):
    atlas = Image.new("RGB", (512, 512))
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), profile(x, y, female, hairy))
            atlas.putpixel((x+256, y), torso(x+256, y, hairy))
            for under in (0, 1):
                color = feather(x//32, under, x%32-15.5, y+256, hairy)
                atlas.putpixel((x+256*under, y+256), color)

    rng = Random(61)
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    brush = ImageDraw.Draw(large)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    # Fine strokes along the lie of the feathers: grey lights in the
    # black and soft shadows in the white.
    for left, top, right, bottom, count in [(14, 27, 242, 252, 5600),
                                            (258, 2, 510, 254, 7600),
                                            (2, 265, 510, 504, 6400)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            if top == 27 and hypot(x-EYE[0], y-EYE[1]) < 19:
                continue
            length = rng.uniform(2, 9)
            if top >= 256:
                dx, dy = (1 if x%32 > 16 else -1)*length*.27, length*.53
                if int(x//32) != int((x+dx)//32):
                    continue
            elif left > 256:
                dx, dy = length, rng.uniform(-1.2, 1.2)
            else:
                dx, dy = length, length*max(0, (x-116)/80) + rng.uniform(-2, 2)
            here = large.getpixel((round(x*S), round(y*S)))
            dark = sum(here) < 210
            delta = rng.uniform(-6, 15) if dark else rng.uniform(-24, 10)
            brush.line(points([(x, y), (x+dx, y+dy)]), shade(here, delta), rng.randrange(2, 6))

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Give triangles crossing the spine an overlap on each side.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    bird = "hairy" if hairy else "downy"
    name = "female" if female else "male"
    path = Path(f"web/public/models/{bird}-woodpecker-{name}.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint(False)
    paint(True)
