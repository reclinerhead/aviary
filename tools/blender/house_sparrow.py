"""Paint the House Sparrow forms. Run from the repo root with Pillow.

The head, wings and tail use bird.py's songbird projections. The bill
uses paintBill's strip, and the breast wraps from spine to spine as on
the House Finch. No photographs are needed to regenerate the paintings.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

from black_capped_chickadee import curve, mix, shade

S = 3
INK = (24, 22, 26)
IVORY = (255, 247, 222)
# The grey cap narrows to a point above the bill. The chestnut of the
# nape hooks forward around the cheek, leaving a pale line at the neck.
CAP = curve((0, 94), (39, 101), (66, 74), (114, 44), (154, 43), (197, 58), (245, 109))
CHEEK = curve((0, 136), (45, 133), (78, 121), (110, 108), (140, 113),
              (159, 127), (168, 139), (170, 161), (175, 171), (204, 168), (252, 148))
CHIN = curve((0, 124), (35, 135), (46, 159), (59, 188), (78, 204), (109, 209), (146, 221))
BROW = curve((0, 106), (39, 98), (81, 79), (141, 78), (203, 105), (251, 130))


def bill(x, y, form):
    # Horn, changing to black in the breeding male. The female's lower
    # mandible is honey coloured at the base and dark toward the tip.
    if form == "breeding":
        ridge, base = (91, 89, 99), (47, 42, 45)
    elif form == "male":
        ridge, base = (159, 155, 151), (170, 147, 114)
    else:
        ridge, base = (162, 149, 137), (255, 213, 123)
    if y < 11:
        upper = mix(ridge, (50, 45, 49), (y-4)/7)
        base = mix(INK, upper, hypot((x-55)/13, (y-8)/1.4))
    elif y < 12:
        base = (25, 20, 22)
    else:
        base = mix(base, shade(base, -51), (y-14)/5)
    return mix(base, INK, (x-135)/80)


def face(x, y, form):
    if y < 23:
        return bill(x, y, form)
    r = hypot(x-80, (y-103)*.94)
    if form == "female":
        # A buff eyebrow fans out behind the eye, over a warm brown stripe.
        edge = BROW(x)
        cheek = mix((252, 236, 205), (208, 185, 146), hypot((x-39)/131, (y-179)/68))
        ground = mix((157, 128, 95), cheek, (y-edge-7)/35)
        stripe = min((r-20)/11, (abs(y-edge-26)-6)/19 + max(0, x-124)/69)
        ground = mix((87, 64, 48), ground, stripe)
        brow = min((y-edge+18)/16, (edge+17-y)/13, (x-31)/77, (212-x)/50)
        ground = mix(ground, (245, 213, 160), brow)
        lid = (205, 176, 133)
    else:
        breeding = form == "breeding"
        grey = (157, 156, 160) if breeding else (162, 153, 139)
        rust = (143, 55, 31) if breeding else (149, 78, 44)
        ground = mix(grey, rust, (y-CAP(x)+(9 if breeding else 3))/10)
        ground = mix(ground, (101, 43, 30), (y-88)/98)
        ear = (221, 219, 218) if breeding else (216, 196, 170)
        cheek = mix(ear, (255, 253, 243), hypot((x-132)/70, (y-143)/35))
        ground = mix(ground, cheek, (y-CHEEK(x)+4)/8)
        # Lores join the eye to the gape. A tiny white tick at either
        # corner of the eye stays clear of the dark orbital feathers.
        lore = abs(y-124+.44*(x-20)) + max(0, x-74)
        mask = min((lore-16)/9, (r-20)/7, (hypot((x-94)*.6, y-105)-7)/10)
        ground = mix(INK if breeding else (40, 33, 30), ground, mask)
        tick = min(hypot((x-105)/12, (y-91)/6), hypot((x-57)/9, (y-90)/5))
        ground = mix(IVORY, ground, (tick-.55)/.57)
        chin = CHIN(x) + (0 if breeding else 6)
        throat = mix(INK, cheek, (y-178)/57) if not breeding else INK
        ground = mix(ground, throat, (y-chin+4)/8)
        lid = (138, 127, 113) if breeding else (187, 161, 129)
    return mix(lid, ground, abs(r-20+.8*sin(x*.7))/2.2 + max(0, 108-y)/39)


def bib_edge(y, form):
    if form == "breeding":
        # A broad shield with a round lower edge and steep sides.
        a = abs(y-128)
        return 301 - .004*a*a - .03*max(0, a-42)**2
    return 288 - .006*(y-128)**2 + 1.2*sin(y*1.7)


def body(x, y, form):
    # The underside is palest along the midline, shaded under the wing.
    arc = abs(y-128)
    if form == "breeding":
        chest, flank = (232, 226, 218), (176, 165, 154)
    else:
        chest, flank = (236, 223, 200), (187, 164, 135)
    ground = mix(chest, flank, (arc-11)/53)
    ground = mix(ground, (248, 239, 218), (x-368-1.2*arc)/102)
    shoulder = (160, 125, 85) if form == "female" else (163, 91, 51)
    back = mix(shoulder, (145, 123, 102), (x-398)/50)
    ground = mix(ground, back, (arc-63)/20)
    collar = min((319-x)/20, (arc-32)/22, (98-arc)/30)
    ground = mix(ground, (230, 207, 167) if form == "female" else IVORY, collar)
    if form == "female":
        return ground
    distance = x-bib_edge(y, form)
    if form == "male":
        return mix(INK, ground, (distance+7)/10)
    return mix(INK, ground, (distance+3)/6)


def paint(form):
    rng = Random(925)
    atlas = Image.new("RGB", (512, 512), "#443328")
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), face(x, y, form))
            atlas.putpixel((x+256, y), body(x+256, y, form))
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    pen = ImageDraw.Draw(large)

    def pixels(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    def stroke(colour, width, *path):
        pen.line(pixels(path), colour, round(width*S), joint="curve")

    def sample(x, y):
        return large.getpixel((round(x*S), round(y*S)))

    # Staggered dark centres with russet and straw edges on the mantle.
    # The streaks stop just short of the plain, grey-brown rump.
    female = form == "female"
    tawny = (177, 134, 86) if female else (178, 85, 39)
    dark = (66, 47, 38) if female else (42, 28, 24)
    straw = (232, 197, 146)
    for row in range(7):
        y = 9 + row*14 if row < 4 else 247 - (row-3)*14
        x = rng.uniform(410, 438)
        while x > 329:
            v = y+rng.uniform(-4, 4)
            length = rng.uniform(37, 66)
            for width, colour in [(10, straw), (8, tawny), (4.9, dark)]:
                w = width*rng.uniform(.76, 1.2)
                path = [(x-length, y), (x-length*.47, v-w),
                        (x-5, v-.53*w), (x, v), (x-length*.51, v+w)]
                pen.polygon(pixels(path), shade(colour, rng.uniform(-12, 16)))
            x -= length*rng.uniform(.62, .9)

    # Short, swept filaments over head and breast. Lengthen them on
    # the flanks and down the back, following the lie of the feathers.
    large = large.filter(ImageFilter.GaussianBlur(.58*S))
    pen = ImageDraw.Draw(large)
    for left, top, right, bottom, count in [(18, 31, 231, 224, 7600), (268, 7, 488, 246, 11000)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            length = rng.uniform(3, 10)
            if left < 256:
                if hypot(x-80, y-103) < 21:
                    continue
                slope = .21 + .28*sin((y-87)/24) + (x-126)/230
                if y > 128 and x < 72:
                    slope += .42
            else:
                length *= .38 if x < 307 else 1.45
                slope = -.32*sin((y-128)/24)
            u, v = x+length, y+length*slope+rng.uniform(-1.6, 1.6)
            tone = sample(x, y)
            if left < 256 and abs(sum(tone)-sum(sample(u, v))) > 140:
                u, v = x+.33*(u-x), y+.33*(v-y)
            colour = shade(tone, rng.uniform(-32, 33))
            stroke(colour, rng.uniform(.36, 1.25), (x, y), (u, v))

    # On the breast the pale tips of the overlapping black feathers
    # wear away as spring approaches, exposing a broad, dark bib.
    if form == "breeding":
        # Stagger the rows of scalloped tips and break their pale
        # margins with fine barbs. The lowest row has the most white.
        for row in range(4):
            for i in range(-6, 7):
                y = 128+10*i+row%2*5+rng.uniform(-1, 1)
                x = bib_edge(y, form)-5*row+rng.uniform(-.8, .8)
                if x < 277:
                    continue
                light = rng.uniform(.67, .92)-row*.125
                for k in range(-6, 7):
                    u = x-.062*k*k+rng.uniform(-.6, .55)
                    v = y+k*.84
                    tip = mix(INK, IVORY, light+rng.uniform(-.24, .1))
                    stroke(INK, 1, (u-4, v), (u-1, v))
                    stroke(tip, .84, (u-rng.uniform(.6, 2), v), (u+.35, v+.12*k))
    elif form == "male":
        for row in range(5):
            for i in range(-7, 8):
                y = 128+6*i+row%2*3+rng.uniform(-1, 1)
                x = bib_edge(y, form)+3-4.3*row+rng.uniform(-1, 1)
                if x < 276:
                    continue
                colour = mix(INK, IVORY, rng.uniform(.64, .95))
                for _ in range(rng.randint(3, 6)):
                    u, v = x+rng.uniform(-.6, .6), y+rng.uniform(-2.4, 2.4)
                    stroke(colour, .8, (u-1, v), (u+.7, v+.4))
                    stroke(INK, .9, (u-3.5, v), (u-1, v))

    def feather(root, tip, width, core, vane, edge, fringe, bar=False):
        # Curve both webs around a common shaft, giving the exposed web
        # a broader warm margin. A row of ivory tips makes the wing bar.
        x, y = root
        dx, dy = tip[0]-x, tip[1]-y
        length = hypot(dx, dy)

        def at(t, w):
            d = width*(w+.16*sin(3.14*t))/length
            return x+t*dx-dy*d, y+t*dy+dx*d

        rim = [(0, .58), (.38, .91), (.65, 1), (.84, .85), (.95, .58), (.99, .26), (1, 0)]
        shaft = [at(t/9, 0) for t in range(10)]
        for side in (-1, 1):
            boundary = [at(t, side*w) for t, w in rim]
            pen.polygon(pixels(shaft+boundary[::-1]), shade(vane, side*9))
            centre = .72 if side < 0 else .48
            inner = [at(t*.97, w*side*centre) for t, w in rim]
            pen.polygon(pixels(shaft[:-1]+inner[::-1]), shade(core, side*5))
            stroke(mix(vane, edge, .46), fringe*2.2, *boundary)
            stroke(edge, fringe, *boundary[2:])
            for _ in range(23):
                t = rng.uniform(.16, .78)
                a = at(t, 0)
                b = at(t+.14, side*rng.uniform(.48, .89))
                stroke(shade(vane, rng.uniform(-22, 29)), .49, a, b)
            if bar:
                stroke(IVORY if not female else (246, 224, 185), 6.2, *boundary[3:])
        stroke(shade(core, -19), 1, *shaft[:-1])

    # Follow bird.py's flight feathers from the shoulder into the hand.
    flight = (70, 52, 44)
    for i in reversed(range(7)):
        feather((17+12.2*i, 318), (27+15*i, 470-2.58*(i-3)**2),
                12, flight, (125, 83, 52), (208, 165, 108), 1.3)
    tips = [(133, 462), (156, 466), (179, 462), (199, 450), (216, 432),
            (230, 404), (237, 373), (232, 343), (214, 318)]
    for i, tip in enumerate(tips):
        feather((108, 386-i*10.75), tip, 13, (55, 41, 37), (90, 68, 55), (194, 161, 122), 1.3)

    for row in range(4):
        for i in reversed(range(9)):
            x = 21+i*16.8+row%2*6
            y = 431-36*row-(.56-.17*row)*x+rng.uniform(-3, 3)
            if y < 301:
                continue
            vane = shade(tawny, rng.uniform(-23, 20))
            core = mix(dark, vane, .78 if row == 1 and i < 6 else rng.uniform(.01, .38))
            edge = mix(straw, vane, .18+row*.19)
            feather((x-38, max(263, y-59)), (x, y), 13, core, vane, edge,
                    1.65-.32*row, bar=row == 2 and 1 <= i <= 5)

    # Wisps of copper and straw break up the small coverts.
    for _ in range(1200):
        x, y = rng.uniform(9, 158), rng.uniform(289, 387)
        if y > 400-.38*x:
            continue
        colour = shade(sample(x, y), rng.uniform(-25, 28))
        stroke(colour, rng.uniform(.45, 1.15), (x, y),
               (x+rng.uniform(1, 3), y+rng.uniform(2, 5)))

    for i in (3, -3, 2, -2, 1, -1, 0):
        feather((384+10*i, 267), (384+23.4*i, 489-7*abs(i)), 17,
                (80, 60, 53), (105, 81, 65), (192, 163, 130), 1.5)

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Allow for the triangles crossing wrapBreast's seam along the spine.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    path = Path(f"web/public/models/house-sparrow-{form}.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    for form in ("male", "breeding", "female"):
        paint(form)
