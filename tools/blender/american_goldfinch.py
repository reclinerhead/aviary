"""Paint three American Goldfinch plumages. Run from the repo root with Pillow.

The head, flight feathers and tail use bird.py's UVs. The bill occupies
the strip above the head, and wrapBreast(false) puts the seam on the back.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw, ImageFilter

from black_capped_chickadee import curve, mix, shade

S = 3
JET = (16, 15, 20)
SILK = (253, 250, 243)
GOLD = (255, 227, 9)
LEMON = (255, 240, 44)
PALE = (255, 246, 159)
OLIVE = (163, 148, 78)
# Lower edge of the forehead, up from the base of the bill past the eye.
CAP = curve((0, 132), (38, 133), (62, 119), (79, 96), (94, 78),
            (111, 64), (123, 47), (129, 32), (136, 17))


def bill(x, y, winter):
    if winter:
        ridge, upper, lower = (79, 71, 80), (221, 213, 201), (166, 129, 101)
    else:
        ridge, upper, lower = (249, 97, 23), (255, 152, 58), (255, 130, 26)
    if y < 11:
        tone = mix(ridge, upper, (y-4)/6)
        tone = mix((96, 55, 33), tone, hypot((x-56)/14, (y-8)/1.5))
    elif y <= 12:
        tone = (87, 48, 28)
    else:
        tone = mix(shade(lower, 27), shade(lower, -38), (y-14)/5)
    return mix(tone, (56, 43, 40), (x-(132 if winter else 171))/57)


def face(x, y, form):
    winter = form == "male"
    if y < 23:
        return bill(x, y, winter)
    r = hypot(x-80, (y-103)*.96)
    if form == "breeding":
        cheek = mix(GOLD, LEMON, (x-47)/113)
        cheek = mix(cheek, (226, 186, 19), 1-hypot((x-119)/48, (y-134)/26))
        cap = mix((39, 40, 51), (10, 9, 13), (y-32)/48)
        edge = y-CAP(x)+1.35*sin(.78*x+.4*y)+1.8*sin(.37*x)
        tone = mix(cap, cheek, (edge+3)/6)
        lid = (182, 143, 71)
    else:
        # Yellow reaches up around the face, leaving the nape and ear
        # coverts much closer to the colour of the mantle.
        crown = (135, 108, 74) if winter else (130, 122, 51)
        ear = (184, 150, 92) if winter else (197, 176, 65)
        tone = mix(crown, ear, (y-32)/88)
        chin = (255, 221, 82) if winter else GOLD
        tone = mix(tone, chin, (y-113-.39*(x-49))/48)
        brow = hypot((x-79)/81, (y-84+.24*(x-80))/29)
        tone = mix((242, 206, 81) if winter else (237, 221, 92), tone, brow)
        if winter:
            tone = mix(SILK, tone, hypot((x-69)/57, (y-132)/23))
        lore = abs(y-123+.36*(x-24))+max(0, x-76)
        tone = mix((73, 61, 40) if winter else (104, 88, 35), tone, (lore-4)/21)
        lid = (239, 218, 156)
    tone = mix(JET, tone, (r-16)/9)
    return mix(lid, tone, abs(r-20+.55*sin(.71*x))/2.5+max(0, 107-y)/28)


def body(x, y, form):
    # Breast centreline at y=128. Leave white coverts above and below
    # the tail and carry the mantle down onto the shoulders.
    arc = abs(y-128)
    if form == "breeding":
        chest = mix(GOLD, LEMON, (x-281)/104)
        flank, mantle = (255, 232, 32), (255, 224, 22)
    elif form == "female":
        chest = mix((255, 224, 23), (255, 239, 137), (x-348)/90)
        flank, mantle = (233, 212, 107), (152, 135, 70)
    else:
        chest = mix((244, 220, 122), (228, 199, 159), (x-270)/49)
        flank, mantle = (188, 153, 118), (148, 112, 88)
    tone = mix(chest, flank, (arc-22)/40)
    tone = mix(tone, mantle, (arc-56)/28)
    return mix(tone, SILK, (x-398-.18*arc+3*sin(y*.31))/43)


def paint(form):
    rng = Random(183)
    breeding = form == "breeding"
    winter = form == "male"
    black = (47, 42, 41) if form == "female" else JET
    white = (255, 235, 203) if winter else SILK
    atlas = Image.new("RGB", (512, 512), black)
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), face(x, y, form))
            atlas.putpixel((x+256, y), body(x+256, y, form))
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    pen = ImageDraw.Draw(large)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    def stroke(tone, width, *path):
        pen.line(points(path), tone, round(width*S), joint="curve")

    def sample(x, y):
        return large.getpixel((round(x*S), round(y*S)))

    def tuft(x, y, length, slope, colour, strength):
        # Loose fans of barbs. Each tuft has a split tip and a pale side.
        tone = mix(sample(x, y), colour, strength)
        width = length*rng.uniform(.18, .3)
        for i in range(-9, 10):
            k = i/9
            dx = length*(1-.34*abs(k))*rng.uniform(.79, 1.12)
            tint = shade(tone, rng.uniform(-20, 21)+12*k)
            stroke(tint, width*.17, (x, y+k*width*.43),
                   (x+dx, y+slope*dx+k*width))

    # Islands of winter feathers in the spring coat. Group them along
    # the crown edge, behind the cheek, at the shoulder and on the flanks.
    if breeding:
        for x, y, slope, colour in [(96, 66, -.33, PALE), (118, 46, -.1, OLIVE),
                                    (142, 81, .24, PALE), (166, 111, .41, OLIVE),
                                    (117, 142, .23, OLIVE), (146, 163, .49, PALE)]:
            for _ in range(7):
                tuft(x+rng.uniform(-10, 8), y+rng.uniform(-7, 8),
                     rng.uniform(10, 24), slope, colour, rng.uniform(.32, .7))
    for sign in (-1, 1):
        for x, arc, colour in [(302, 64, OLIVE), (306, 53, PALE), (313, 41, OLIVE),
                               (317, 35, PALE), (335, 45, LEMON), (351, 74, PALE),
                               (319, 90, OLIVE), (346, 99, OLIVE), (356, 94, LEMON),
                               (378, 110, PALE), (373, 35, OLIVE), (382, 31, PALE),
                               (391, 40, OLIVE), (398, 23, PALE), (401, 49, SILK)]:
            for _ in range(6):
                strength = rng.uniform(.34, .73) if breeding else rng.uniform(.21, .46)
                tuft(x+rng.uniform(-8, 5), 128+sign*(arc+rng.uniform(-7, 7)),
                     rng.uniform(8, 21), -sign*rng.uniform(.03, .43), colour, strength)

    large = large.filter(ImageFilter.GaussianBlur(.53*S))
    pen = ImageDraw.Draw(large)
    # Sweep the short feathers back off the face. Longer filaments on
    # the sides follow the breast round to the white under-tail coverts.
    for left, top, right, bottom, count in [(18, 31, 232, 221, 8000), (268, 8, 489, 246, 11500)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            length = rng.uniform(3, 11)
            if left < 256:
                if hypot(x-80, y-103) < 21:
                    continue
                slope = .13 + (x-109)/195 + .26*sin((y-99)/32)
                if y > 123 and x < 80:
                    slope += .53
            else:
                length *= .51 if x < 307 else 1.37
                slope = -.29*sin((y-128)/23)
            tone = shade(sample(x, y), rng.uniform(-38, 34))
            stroke(tone, rng.uniform(.37, 1.14), (x, y),
                   (x+length, y+length*slope+rng.uniform(-1.6, 1.6)))

    def feather(root, tip, width, fringe, bar, window=False):
        # Two dark vanes, a fine lit edge, and a scallop of white across
        # the end. Long white windows on the outer tail feathers.
        x, y = root
        dx, dy = tip[0]-x, tip[1]-y
        length = hypot(dx, dy)

        def at(t, w):
            d = width*(w+.11*sin(3.14*t))/length
            return x+t*dx-dy*d, y+t*dy+dx*d

        rim = [(0, .48), (.41, .92), (.65, 1), (.86, .86),
               (.94, .64), (.99, .27), (1, 0)]
        shaft = [at(t/9, 0) for t in range(10)]
        for side in (-1, 1):
            edge = [at(t, side*w) for t, w in rim]
            colour = shade(black, rng.uniform(1, 13)+side*5)
            pen.polygon(points(shaft+edge[::-1]), colour)
            stroke(shade(colour, 34), fringe*2.4, *edge)
            stroke(mix(colour, white, .72), fringe, *edge[2:])
            for _ in range(27):
                t = rng.uniform(.17, .8)
                stroke(shade(colour, rng.uniform(-12, 26)), .51, at(t, 0),
                       at(t+.14, side*rng.uniform(.53, .91)))
            if window and side == (1 if dx < 0 else -1):
                patch = [(.31, .39), (.66, .86), (.87, .67), (.94, .34), (.79, .1)]
                pen.polygon(points([at(t, side*w) for t, w in patch]), white)
            if bar:
                # Pale, slightly frayed ends form the wing bars.
                stroke(mix(white, colour, .18), bar*.76, *edge[4:])
                for i in range(24):
                    k = i/23
                    t = 1-.085*k*k
                    w = side*k*.73
                    b = bar*rng.uniform(.36, .68)/length
                    stroke(shade(white, rng.uniform(-26, 7)), 1,
                           at(t-b, w*.83), at(t+b*.75, w))
        stroke(shade(black, -9), 1.1, *shaft[:-1])

    # The rows of flight feathers radiate out from the wrist. White
    # wedges on the inner flights lead into fine pale rims at the tips.
    for i in reversed(range(7)):
        feather((17+12.2*i, 318), (27+15*i, 470-2.58*(i-3)**2),
                13, 1.7 if i < 4 else 1.05, 3.8 if i < 5 else 2.6)
    tips = [(133, 462), (156, 466), (179, 462), (199, 450), (216, 432),
            (230, 404), (237, 373), (232, 343), (214, 318)]
    for i, tip in enumerate(tips):
        feather((108, 386-i*10.75), tip, 13, 1.2, max(0, 5-i*.64))
    for row in range(3):
        for i in reversed(range(9)):
            x = 21+i*16.8+row%2*6
            y = 420-43*row-(.32-.12*row)*x+rng.uniform(-3, 3)
            bar = (0, 13, 7.4)[row] if i < 7-row else 0
            feather((x-34, max(264, y-59)), (x, y), 13, .85, bar, row == 0 and i < 4)

    # The small feathers of the shoulder spill over the upper wing bar.
    shoulder = LEMON if breeding else (170, 138, 105) if winter else (186, 166, 74)
    for row in range(3):
        for i in range(30):
            x = 3+i*3.6
            y = 315-10*row-.13*x+rng.uniform(-3, 3)
            colour = shade(shoulder, rng.uniform(-16, 23))
            if 15 < i < 24 and rng.random() < .73:
                colour = mix(colour, OLIVE if breeding else white, .46)
            tuft(x, y, rng.uniform(13, 23), .72, colour, 1)

    # Little feathers reach round the leading edge to soften the fold.
    for _ in range(110):
        y = rng.uniform(292, 405)
        x = rng.uniform(4, 17)
        colour = mix(shoulder, white, (y-342)/83)
        tuft(x, y, rng.uniform(8, 18), .35, shade(colour, rng.uniform(-21, 19)), 1)

    for i in (3, -3, 2, -2, 1, -1, 0):
        feather((384+10*i, 267), (384+23.4*i, 489-7*abs(i)), 19, 1.7, 4, abs(i) >= 2)

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Give the triangles that cross the spine a little overlap.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    path = Path(f"web/public/models/american-goldfinch-{form}.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    for form in ("breeding", "male", "female"):
        paint(form)
