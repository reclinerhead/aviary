"""Paint the Black-capped Chickadee. Run from the repo root with Pillow.

The upper half of the 512 px atlas is the head in profile (bill to the
left) and the body wrapped round the belly, spine at the top and bottom
edges. The lower half is the feathers, laid out by web/lib/chickadee.ts:

  left, rows 257 to 446    the folded wing as it shows on a perched bird,
                           in bird.py's flat wing layout moved up 31 rows
  right, the same rows     the underwing, in the same layout
  left, rows 448 to 511    the upper face of each kind of wing feather, a
                           32 px column each, root at the top
  right, rows 448 to 507   the tail feathers, a 12 px row each, root at
                           the left: three kinds above, then two below

No photographs are embedded.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4
INK = (20, 20, 24)
SHEEN = (41, 42, 50)
WHITE = (251, 250, 246)
CHALK = (228, 230, 230)
BREAST = (247, 245, 239)
BUFF = (226, 190, 136)
RUSSET = (207, 168, 114)
MANTLE = (107, 112, 118)
OLIVE = (117, 116, 106)
SLATE = (62, 65, 73)
EDGE = (243, 243, 239)
TAIL = (68, 72, 81)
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


# The cap's lower edge runs from the gape under the eye and back to the
# nape, where it comes down to a point on the hindneck. The bib's upper
# edge falls away from the gape to the shoulder. Between them the white
# cheek widens toward the side of the neck.
CAP = curve((0, 134), (30, 133), (52, 130), (80, 126.5), (112, 123), (150, 119),
            (190, 116), (210, 117), (224, 126), (233, 146), (239, 190), (256, 256))
BIB = curve((0, 135), (30, 135), (52, 144), (80, 158), (104, 180), (118, 215),
            (122, 256))


def profile(x, y):
    # The cheek: clean white by the face, a little chalky toward the neck.
    base = mix(WHITE, CHALK, (x-150+.6*(y-150))/100)
    base = mix(INK, base, (BIB(x)-y+1.5)/3)
    # The cap, with a soft sheen along the crown.
    cap = mix(SHEEN, INK, (y-34-.1*abs(x-120))/34)
    base = mix(cap, base, (y-CAP(x)+1.5)/3)
    # A fine, slightly paler lid round the dark eye, so it can be found.
    r = hypot((x-EYE[0])*.92, y-EYE[1])
    lid = mix((66, 64, 66), INK, (y-96)/-18)
    return mix(lid, base, abs(r-20.5)/1.6)


def arc(y):
    """How far round the body from the belly line, in px: 116 is the spine."""
    a = abs(y-128)
    return a if a <= 116 else 232-a


def bib(a):
    """How far back along the body the bib reaches, this far round it."""
    return 291 - .0022*a*a


def torso(x, y):
    a = arc(y)
    # White below, with the buff of the flanks from under the wing down.
    under = mix(BREAST, (240, 228, 205), (x-440)/50)
    flank = mix(BUFF, RUSSET, (x-410)/80)
    top = 50 + 14*min(1, max(0, (x-316)/30)) + 16*min(1, max(0, (x-440)/20))
    weight = min((a-9)/24, (x-294-.12*a)/38, (508-x)/36, (top-a)/9)
    under = mix(under, flank, weight)
    # The grey mantle, a little olive toward the rump.
    back = mix(MANTLE, OLIVE, (x-400)/90)
    line = 73 + 2.2*sin(x/7.3) + 1.3*sin(x/3.1) - 20*min(1, max(0, (330-x)/28))
    # It runs on down behind the upper edge of the folded wing.
    line -= 16*min(1, max(0, (x-326)/14))
    base = mix(under, back, (a-line)/11)
    # The cheek's white carries on down the side of the neck, and fades
    # into the mantle short of the spine.
    neck = min((322-x-.3*max(0, a-70))/22, (a-32)/12, (106-a)/12)
    base = mix(base, WHITE, neck)
    reach = bib(a) + 1.2*sin(a*.9) + .8*sin(a*2.3)
    return mix(INK, base, (x-reach+1)/2.5)


def planar(span, chord, hand=False):
    """bird.py's flat wing layout, moved up 31 rows."""
    return 14 + 235*(span + (.4 if hand else 0)), 306 + 430*chord


# bird.py's feather(): the rim as (along, across), and the flight feathers
# as root, tip and half-width.
RIM = [(0, -.5), (.65, -1), (.95, -.68), (1, 0), (.95, .68), (.65, 1), (0, .5)]
SECONDARIES = [((.012+i*.052, -.045), (.055+i*.064, .309-.006*(i-3)**2), .057) for i in range(7)]
COVERTS = [((.405*i/6, -.09), (.405*i/6+.085, .107), .066) for i in range(6)]
PRIMARIES = [((0, .114-i*.025), tip, .061) for i, tip in enumerate(
    [(.105, .29), (.205, .3), (.303, .29), (.389, .263), (.46, .221), (.52, .156),
     (.55, .084), (.526, .014), (.45, -.045)])]


def outline(feather, hand, grow=1.0):
    (x, y), (u, v), width = feather
    dx, dy = u-x, v-y
    k = width*grow/hypot(dx, dy)
    return [planar(x + t*dx - w*dy*k, y + t*dy + w*dx*k, hand) for t, w in RIM]


def upper(column, across, along):
    """The upper face of a wing feather: across from -1 to 1, root to tip.
    Column 0 is the arm's coverts, 1 the pale rims under their tips, 2 the
    tertials, 3 the secondaries, 4 to 6 the primaries from the innermost
    out and 7 the hand's coverts."""
    w = abs(across)
    if column == 1:
        return mix(MANTLE, (196, 200, 201), (along-.5)/.3)
    if column in (0, 7):
        # Grey like the back at the root, then dark with pale edges.
        dark = mix(MANTLE, (72, 76, 84), (along-.3)/.3)
        fringe = (232, 233, 230) if column == 0 else (150, 155, 161)
        dark = mix(dark, fringe, (along-.92+.12*w*w)/.05)
        return mix(dark, fringe, min((w-.74)/.14, (along-.42)/.2))
    if column == 2:
        # Dark centres with broad white edges and tips.
        dark = mix(SLATE, (48, 50, 57), w/.5)
        dark = mix(dark, EDGE, (along-.9+.1*w*w)/.06)
        return mix(dark, EDGE, (w-.56+.3*max(0, .25-along))/.12)
    if column == 3:
        # A crisp white edge on one web and a fine pale one on the other.
        dark = mix(shade(SLATE, 10), SLATE, w/.6)
        dark = mix(dark, (196, 199, 201), (along-.94+.1*w*w)/.05)
        white = mix(dark, EDGE, (along-.1)/.2)
        dark = mix(dark, white, (across-.62)/.12)
        return mix(dark, (168, 172, 176), (-across-.84)/.1)
    # Primaries: a pale edge on the outer web, finer toward the wingtip.
    dark = mix(shade(SLATE, 8), SLATE, w/.6)
    pale = ((226, 228, 227), (186, 190, 193), (146, 150, 156))[column-4]
    edge = mix(dark, pale, min((along-.2)/.2, (.92-along)/.12))
    return mix(dark, edge, (-across-(.68, .76, .82)[column-4])/.1)


def rectrix(row, across, along):
    """A tail feather: across is -1 on the side away from the middle.
    Rows 0 to 2 are the upper faces of the middle three, the next pair
    out and the outermost; 3 and 4 the under faces."""
    under = row >= 3
    base = (128, 131, 137) if under else TAIL
    vane = mix(shade(base, 10), base, abs(across)/.5)
    vane = mix(vane, shade(base, 34), (abs(across)-.76)/.14)
    if row in (0, 3):
        return vane
    white = mix(vane, EDGE, (along-.1)/.25)
    return mix(vane, white, (-across-(.84, .62, 0, .3)[row-1])/.14)


def paint():
    atlas = Image.new("RGB", (512, 512), SLATE)
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), profile(x, y))
            atlas.putpixel((x+256, y), torso(x+256, y))
    for y in range(448, 512):
        along = min(1, max(0, (y-451)/58))
        row = min(4, (y-448)//12)
        for x in range(256):
            across = min(1.1, max(-1.1, (x % 32-15.5)/14))
            atlas.putpixel((x, y), upper(x//32, across, along))
            across = min(1.2, (y-448-12*row-5.5)/4.5)
            atlas.putpixel((x+256, y), rectrix(row, across, min(1, max(0, (x-6)/244))))

    rng = Random(47)
    base = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    large = base.copy()
    brush = ImageDraw.Draw(large)

    def px(points, dx=0):
        return [(round((x+dx)*S), round(y*S)) for x, y in points]

    def line(colour, width, *points, on=None):
        (on or brush).line(px(points), fill=colour, width=max(1, round(width*S)), joint="curve")

    def here(x, y):
        return large.getpixel((min(512*S-1, max(0, round(x*S))), min(512*S-1, max(0, round(y*S)))))

    # --- The folded wing. First the primaries, as the feathers lie: dark,
    # each with a fine pale edge.
    brush.rectangle(px([(0, 257), (255, 446)]), SLATE)
    for feather in PRIMARIES:
        shape = outline(feather, True, 1.06)
        brush.polygon(px(shape), (57, 60, 68))
        line((80, 84, 92), 1.1, planar(*feather[0], True), planar(*feather[1], True))
        line((158, 162, 168), 1.3, *shape[4:7][::-1])
    # Over the arm, a picture of the closed wing rather than its seven
    # hanging secondaries: the white-edged tertials and secondaries sweep
    # back to the primaries from under the coverts.
    arm = Image.new("RGB", large.size, SLATE)
    pen = ImageDraw.Draw(arm)
    for k in range(9):
        # The upper three are the tertials, with the broadest edges. The
        # lowest lies against the flank, plain grey like the primaries.
        top = 318 + k*15.4
        fall = 30 - k*2.4
        path = [(u, top + fall*max(0, (u-8)/120)**1.15) for u in range(-4, 150, 6)]
        centre = (46, 48, 55) if k < 3 else (66, 69, 78) if k < 8 else (98, 102, 110)
        pen.polygon(px(path + [(u, v+16.4) for u, v in path][::-1]), centre)
        line(shade(centre, 15), 1.2, *[(u, v+4.5) for u, v in path], on=pen)
        white = (7.8, 6.6, 5.4, 3.1, 2.8, 2.5, 2.2, 1.9, 0)[k]
        if white:
            edge = EDGE if k < 3 else (230, 231, 229)
            line(edge, white, *[(u, v+16.4-white/2) for u, v in path], on=pen)
            line((196, 199, 201), 1.0, *[(u, v+15.6-white) for u, v in path], on=pen)
    for i in reversed(range(4)):
        # Greater coverts: rounded dark feathers with a white lower edge.
        u, v = -10 + i*24, 286 + i*9.5
        low = [(u, v+15), (u+22, v+23), (u+42, v+28), (u+52, v+27), (u+58, v+21), (u+59, v+14)]
        pen.polygon(px([(u-2, v-4), *low, (u+44, v+2)]), (62, 66, 74))
        line((100, 104, 112), 1.1, (u+4, v+5), (u+46, v+16), on=pen)
        line(EDGE, 4.4, *low[:4], on=pen)
        line((214, 216, 215), 2.0, *low[3:5], on=pen)
    # Small coverts and scapulars, the colour of the back, in soft rows.
    pen.polygon(px([(-4, 257), (255, 257), (255, 270), (130, 284), (60, 288), (-4, 288)]), MANTLE)
    for row in range(3):
        for i in reversed(range(11)):
            u, v = -6 + i*12.5 + row*5, 266 + row*9 + i*(1.9 - row*.5)
            if v > 284 + i*1.4:
                continue
            tip = [(u, v+8), (u+7, v+13), (u+14, v+12), (u+18, v+7)]
            pen.polygon(px([(u-4, v-8), *tip, (u+16, v-8)]), shade(MANTLE, rng.randrange(-5, 6)))
            line(shade(MANTLE, 24), 1.0, *tip, on=pen)
    mask = Image.new("L", large.size, 0)
    cut = ImageDraw.Draw(mask)
    for feather in SECONDARIES + COVERTS:
        cut.polygon(px(outline(feather, False, 1.1)), 255)
    large.paste(arm, (0, 0), mask)

    # --- The underwing, as the feathers lie: silvery flight feathers,
    # paler at the base, under a white lining.
    brush.rectangle(px([(256, 257), (511, 446)]), (228, 228, 223))

    def below(feather, hand):
        shape = outline(feather, hand, 1.06)
        brush.polygon(px(shape, 256), (181, 184, 189))
        (x, y), (u, v), width = feather
        inner = outline(((x, y), (x+.8*(u-x), y+.8*(v-y)), width*.5), hand)
        brush.polygon(px(inner, 256), (171, 174, 180))
        line((231, 232, 230), 1.6, *px_free(shape[4:7][::-1]))
        line((146, 149, 156), 1.3, *px_free(shape[2:5]))

    def px_free(points):
        return [(x+256, y) for x, y in points]

    for feather in reversed(SECONDARIES):
        below(feather, False)
    for feather in PRIMARIES:
        below(feather, True)
    for u in range(256, 512):
        # The lining hides the bases of the flight feathers.
        t = (u-270)/235
        depth = 343 + 12*sin(t*5) - 30*max(0, t-.55)
        line((238, 237, 231), 1.4, (u, 257), (u, depth))
        if u % 3 == 0:
            line((214, 212, 204), .8, (u, depth-10), (u+3, depth+2))

    # The two pictures keep to their own rows.
    for box in [(0, 0, 512*S, 257*S), (0, 447*S, 512*S, 512*S)]:
        large.paste(base.crop(box), box[:2])

    # --- Fine strokes along the lie of the feathers.
    for left, top, right, bottom, count in [(16, 26, 242, 230, 5200),
                                            (258, 2, 510, 254, 7800)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            length = rng.uniform(2, 9)
            if left > 256:
                a = arc(y)
                if x < bib(a) + 12:
                    # Short over the breast, where the painting is drawn out.
                    length *= .25
                # Down and back over the flanks, straight back on the mantle.
                droop = -.5 if a < 70 else 0
                dx, dy = length, length*droop*(1 if y > 128 else -1) + rng.uniform(-1.2, 1.2)
            else:
                if hypot(x-EYE[0], y-EYE[1]) < 22:
                    continue
                dx, dy = length, length*max(-.1, (x-120)/160) + rng.uniform(-1.6, 1.6)
            tone = here(x, y)
            if abs(sum(tone) - sum(here(x+dx, y+dy))) > 60:
                # Leave the edges between colours clean.
                continue
            if sum(tone) < 200:
                delta = rng.uniform(-4, 13)
            elif sum(tone) < 600:
                delta = rng.uniform(-8, 8)
            else:
                delta = rng.uniform(-9, 4)
            line(shade(tone, delta), rng.uniform(.5, 1.3), (x, y), (x+dx, y+dy))
    # Loose buff wisps out over the white, and white ones back over the buff.
    for _ in range(1100):
        x, y = rng.uniform(306, 500), rng.uniform(128-80, 128+80)
        a = arc(y)
        if not 5 < a < 52:
            continue
        length = rng.uniform(6, 16)
        sign = 1 if y > 128 else -1
        tone = mix(here(x, y), here(x, y+sign*rng.uniform(4, 12)), .3)
        line(tone, rng.uniform(.6, 1.4), (x, y), (x+length, y-sign*length*.45))
    # The bib's ragged edges: black tips out over the white, white ticks in.
    for _ in range(360):
        y = rng.uniform(128-70, 128+70)
        x = bib(arc(y)) + rng.uniform(-3, 1)
        length = rng.uniform(1, 3)
        colour = INK if rng.random() < .6 else BREAST
        line(colour, rng.uniform(.6, 1.3), (x, y), (x+length, y+rng.uniform(-1, 1)))
    for _ in range(260):
        x = rng.uniform(34, 120)
        y = BIB(x) + rng.uniform(-2.5, 2.5)
        length = rng.uniform(2, 6)
        colour = INK if rng.random() < .5 else WHITE
        line(colour, rng.uniform(.6, 1.3), (x, y), (x+length*.7, y+length*.6))

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Give triangles crossing the spine an overlap on each side.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    path = Path("web/public/models/black-capped-chickadee.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint()
