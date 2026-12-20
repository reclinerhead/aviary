"""Paint the three adult House Finch forms. Run from the repo root with Pillow.

The head, wings and tail use the shared songbird layout. The bill takes
the Junco strip. The body wraps as in web/lib/woodpecker.ts (wrapBreast).
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

S = 3
# Strongest at the forehead and throat, fading to pale, worn feather tips.
PIGMENT = {
    "red": ((212, 35, 50), (243, 110, 97)),
    "yellow": ((249, 180, 32), (240, 209, 140)),
}
BIB_EDGE = {"red": 335, "yellow": 315}


def mix(a, b, t):
    t = max(0, min(t, 1))
    t = t*t*(3-2*t)
    return tuple(round(u + (v-u)*t) for u, v in zip(a, b))


def shade(color, change):
    return tuple(max(0, min(255, round(c+change))) for c in color)


def face(x, y, form):
    # The hinged bill uses the same strip as the Junco. Cool horn above
    # the dark gape, warm ivory below it and a worn, darker point.
    if y < 23:
        if y < 11:
            horn = mix((193, 189, 190), (129, 117, 117), (y-5)/6)
            horn = mix((78, 61, 54), horn, hypot((x-56)/13, (y-8)/1.35))
        elif y <= 12:
            horn = (76, 53, 45)
        else:
            horn = mix((238, 217, 184), (159, 126, 103), (y-14)/5)
        return mix(horn, (77, 57, 51), (x-148)/62)

    # Crown and throat feather out into an earth-brown nape. Leave the
    # ear coverts brown and let the colour curl up onto the lower cheek.
    base = mix((149, 128, 108), (206, 186, 160), (y-69)/127)
    if form in PIGMENT:
        strong, soft = PIGMENT[form]
        crown = hypot((x-32)/169, (y-55+0.14*x)/61)
        throat = hypot((x-16)/112, (y-201+0.40*x)/62)
        if form == "yellow":
            crown *= 1.26
            throat *= 1.23
        patch = min(crown, throat) + .035*sin(.3*x+.4*y)
        hue = mix(strong, soft, (x-41)/111)
        base = mix(hue, base, (patch-.66)/.48)
    # A quiet shadow between bill and eye, and a thin broken orbital rim.
    r = hypot(x-80, (y-103)*.94)
    lore = abs(y-130+.46*(x-20)) + max(0, x-65)
    shadow = (86, 70, 63) if form in PIGMENT else (120, 99, 82)
    base = mix(shadow, base, min((lore-4)/25, (r-16)/22))
    return mix((221, 202, 174), base, abs(r-19+.7*sin(x))/3.7)


def body(x, y, form):
    # Wrapped torso. y=128 is the belly, y=70/186 the flanks, 12/244 the spine.
    arc = abs(y-128)
    ground = mix((235, 219, 196), (146, 123, 101), (arc-25)/57)
    if form not in PIGMENT:
        return ground
    strong, soft = PIGMENT[form]
    yellow = form == "yellow"
    # A bib with a broken edge. The yellow male carries less colour.
    chest = BIB_EDGE[form] - x - .012*arc**2 + 3*sin(y*.33)
    hue = mix(strong, soft, (x-266 + .24*arc)/(44 if yellow else 73))
    ground = mix(ground, hue, (chest+18)/35)
    rump = hypot((x-468)/56, (116-arc)/48)
    return mix(soft if yellow else strong, ground, (rump-.54)/.56)


def paint(form):
    rng = Random(205)
    atlas = Image.new("RGB", (512, 512), "#544339")
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), face(x, y, form))
            atlas.putpixel((x+256, y), body(x+256, y, form))
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    brush = ImageDraw.Draw(large)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    def line(color, width, *path):
        brush.line(points(path), color, round(width*S), joint="curve")

    def sample(x, y):
        return large.getpixel((round(x*S), round(y*S)))

    def streak(x, y, dx, dy, width, strength):
        # Soft-edged brown centre and two buff vanes, tapering to a point.
        ground = sample(x, y)
        for scale, color in [(1.6, (254, 233, 202)), (1, (109, 84, 66)), (.55, (61, 46, 39))]:
            w = width*scale
            path = [(x, y), (x+dx*.4, y+dy*.4-w), (x+dx, y+dy),
                    (x+dx*.54, y+dy*.54+w)]
            brush.polygon(points(path), mix(ground, color, strength))

    # Long streaks on the flanks, shorter and softer along the spine.
    for i in range(-10, 11):
        x = rng.uniform(273, 292)
        while x < 477:
            y = 128 + i*11 + rng.uniform(-2, 2)
            length = rng.uniform(20, 36) if abs(i) < 7 else rng.uniform(14, 27)
            strength = rng.uniform(.57, .79) if abs(i) < 7 else rng.uniform(.44, .68)
            if form in PIGMENT:
                chest = (x+20-BIB_EDGE[form]+.011*(y-128)**2)/24
                rump = (529-x-abs(y-128))/29
                strength *= max(.16, min(1, chest, rump))
            streak(x, y, length, rng.uniform(-3, 3), rng.uniform(3.5, 5.5), strength)
            x += length*rng.uniform(.74, 1.03)

    for _ in range(220):
        x, y = rng.randrange(23, 221), rng.randrange(34, 203)
        if hypot(x-80, y-103) < 28:
            continue
        streak(x, y, rng.uniform(8, 24), rng.uniform(-3, 9), rng.uniform(1.2, 3),
               rng.uniform(.11, .34 if form in PIGMENT else .48))
    large = large.filter(ImageFilter.GaussianBlur(.8*S))
    brush = ImageDraw.Draw(large)

    def feather(root, tip, width, color, edge, fringe):
        # Two curved vanes around a shaft. Broader, pale fringes are
        # confined to the rounded tips of the overlapping coverts.
        x, y = root
        dx, dy = tip[0]-x, tip[1]-y
        length = hypot(dx, dy)

        def point(t, w):
            d = (w + .18*sin(t*3.14))*width/length
            return x+dx*t-dy*d, y+dy*t+dx*d

        stem = [point(t/8, 0) for t in range(9)]
        arc = [(0, .45), (.48, .97), (.69, 1), (.85, .83), (.94, .55), (.99, .23), (1, 0)]
        for side in (-1, 1):
            boundary = [point(t, side*w) for t, w in arc]
            brush.polygon(points(stem + boundary[::-1]), shade(color, side*5))
            line(mix(color, edge, .29), fringe*2.9, *boundary)
            line(mix(color, edge, .56), fringe*1.8, *boundary)
            line(edge, fringe*.81, *boundary[2:])
            for _ in range(13):
                t = rng.uniform(.14, .78)
                line(shade(color, rng.uniform(-14, 25)), .48, point(t, 0),
                     point(t+.15, side*rng.uniform(.41, .81)))
        line(shade(color, -28), 1, *stem[:-1])

    # Follow the flight feathers in wing_meshes(), with the wrist at x=108.
    cream = (231, 211, 183)
    for i in reversed(range(7)):
        feather((17+12.2*i, 318), (27+15*i, 470-2.58*(i-3)**2),
                12, (92, 71, 58), cream, 1.55)
    tips = [(133, 462), (156, 466), (179, 462), (199, 450), (216, 432),
            (230, 404), (237, 373), (232, 343), (214, 318)]
    for i, tip in enumerate(tips):
        feather((108, 386-i*10.75), tip, 12, (87, 68, 56), cream, 1.65)

    # Stagger the smaller feathers so the light tips break into scallops.
    for row in range(4):
        for i in reversed(range(9)):
            x = 22 + i*17 + row%2*6
            y = 423-row*31-i*6.3+rng.uniform(-6, 6)
            if y < 302:
                continue
            color = shade((109, 84, 69), row*15 + rng.uniform(-8, 8))
            edge = mix(cream, color, row*.22)
            feather((x-27, max(264, y-61)), (x, y), 12, color, edge, 2.6-row*.42)

    # Fanned tail feathers get narrow pale margins and long, dark shafts.
    for i in (3, -3, 2, -2, 1, -1, 0):
        feather((384+10*i, 267), (384+23*i, 489-7*abs(i)), 17,
                (98, 76, 65), (207, 183, 159), 1.9)

    # Short, swept filaments soften the change from one feather to the next.
    for left, top, right, bottom, count in [(17, 28, 232, 212, 5600), (268, 9, 487, 245, 7100),
                                            (15, 300, 115, 356, 660)]:
        for _ in range(count):
            x, y = rng.randrange(left, right), rng.randrange(top, bottom)
            dx = rng.uniform(2, 11)
            slope = .23 if left < 256 else 0
            dy = dx*slope+rng.uniform(-2.6, 2.6)
            color = shade(sample(x, y), rng.uniform(-27, 28))
            line(color, rng.uniform(.4, 1.15), (x, y), (x+dx, y+dy))

    path = Path(f"web/public/models/house-finch-{form}.png")
    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Overlap the seam on the back for triangles crossing it.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    for form in ("red", "yellow", "female"):
        paint(form)
