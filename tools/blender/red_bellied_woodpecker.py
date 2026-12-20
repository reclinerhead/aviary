"""Paint the Red-bellied Woodpecker. Run from the repo root with Pillow.

The 512 px atlas uses the Flicker's torso wrap and hinged bill. Below
them, each face of a wing or tail feather uses one of eight 32 px strips.
"""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4
INK = (26, 31, 42)
PEARL = (244, 245, 242)


def mix(a, b, t):
    t = min(1, max(0, t))
    t = t*t*(3-2*t)
    return tuple(round(u + t*(v-u)) for u, v in zip(a, b))


def shade(rgb, delta):
    return tuple(min(255, max(0, round(c+delta))) for c in rgb)


def profile(x, y):
    if y < 23:
        # Blue-grey steel on top, a fine dark gape and paler lower bill.
        if y < 11:
            grey = mix((105, 120, 138), (36, 41, 53), (y-4)/6)
        elif y < 13:
            grey = (20, 21, 29)
        else:
            grey = mix((156, 156, 152), (44, 53, 67), (x-25)/110)
        return mix(grey, INK, (x-145)/81)

    # Buff face and throat with an apricot wash on the lores.
    base = mix((253, 242, 215), (212, 200, 176), (165-y+.32*(x-123))/112)
    base = mix((251, 188, 121), base, hypot((x-49)/82, (y-108)/63))
    lore = abs(y-131+.36*(x-23)) + max(0, x-56)
    base = mix((104, 82, 72), base, lore/6)

    # One red cap, narrow over each eye, widening down the nape.
    edge = 56 + .0065*(x-114)**2 + .032*max(0, x-159)**2 + 1.8*sin(.25*x)
    cap = mix((248, 78, 23), (228, 31, 30), (x-31)/80)
    cap = mix(cap, (249, 90, 30), (y-70)/100)
    base = mix(cap, base, (y-edge+6)/15)

    # A narrow chestnut iris and a dark, fine lid around the domed eye.
    r = hypot(x-77, (y-101)*.94)
    base = mix((74, 50, 41), base, (r-21)/9)
    base = mix((239, 205, 151), base, abs(r-23)/2)
    return mix((174, 52, 23), base, (r-18)/3)


def torso(x, y):
    # y=128 runs down the belly. The barred mantle meets across 12/244.
    arc = abs(y-128)
    base = mix((242, 230, 205), (202, 194, 177), (arc-13)/62)
    base = mix((246, 194, 134), base, hypot((x-332)/53, arc/54))
    # A small red patch low between the legs. Fade to soft peach at the sides.
    belly = hypot((x-382+.24*arc)/33, arc/45)
    base = mix((238, 97, 42), base, belly)
    base = mix(base, PEARL, (x-424)/26)
    # Short scallops along each irregular crossbar, fading to a pale rump.
    bar = x + 1.13*sin(arc*.30) + 1.25*sin(arc*.14+x*.21)
    stripe = abs(bar % 8 - 4)
    back = mix(PEARL, INK, (stripe-1.24)/.68)
    depth = 53 + .0016*(x-369)**2 + 2*sin(x*.35)
    back = mix(back, PEARL, (x-415+.23*(arc-102))/15)
    return mix(base, back, (arc-depth)/11)


def feather(kind, under, x, y):
    # x is signed distance from the shaft and y runs from 267 to 502.
    dark = (97, 100, 108) if under else INK
    pale = PEARL if under else (231, 237, 242)
    w = abs(x)
    if kind == 0:
        # The little feathers over the shoulder have close wavy bars.
        bar = y + .056*x*x + 2.5*sin(.44*x+.028*y)
        vane = mix(pale, dark, (abs(bar % 44 - 22)-7)/4)
        if under:
            vane = mix((178, 175, 169), vane, .45)
    elif kind in (1, 2, 3, 4):
        # Pairs of white lozenges recede along the trailing edge.
        step = (0, 38, 39, 43, 46)[kind]
        d = abs((y+step/2+2*sin(.08*y)-.27*x-289) % step - step/2)
        spot = hypot((w-10)/11, d/(step*.305))
        vane = mix(pale, dark, (spot-.88)/.22)
        if kind >= 3:
            # A broad white window before the dark fingers of the wing.
            window = 393 if kind == 4 else 405
            vane = mix(vane, dark, (y-window+61)/34)
            vane = mix((255, 253, 246), vane, (abs(y-window+.6*x)-18+.062*w*w)/8)
        vane = mix(vane, dark, (y-466)/19)
        vane = mix(vane, pale, (y-493)/12)
    elif kind == 6:
        vane = mix(INK, (93, 101, 115), w/20)
    else:
        # Through the middle of the tail runs a white stripe with dark
        # flecks. The outer vanes are barred almost to their tips.
        d = abs((y+3*sin(x*.26)+x*.31) % 47 - 23.5)
        spot = hypot((w-10)/10, d/11) if kind == 5 else d/10
        vane = mix(INK, PEARL, (spot-.8)/.43)
        vane = mix(vane, INK, (y-465)/35)
    # Narrow shaft and a little light along the vane, even at rest.
    vane = shade(vane, .88*x-6*w/14)
    return mix(vane, dark, .67*max(0, 1-w/1.6))


def paint():
    atlas = Image.new("RGB", (512, 512))
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), profile(x, y))
            atlas.putpixel((x+256, y), torso(x+256, y))
            for under in (0, 1):
                color = feather(x//32, under, x%32-15.5, y+256)
                atlas.putpixel((x+256*under, y+256), color)

    rng = Random(76)
    large = atlas.resize((512*S, 512*S), Image.Resampling.BILINEAR)
    brush = ImageDraw.Draw(large)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    for _ in range(84):
        x, y = rng.uniform(426, 472), rng.uniform(13, 242)
        if x < 443 and abs(y-128) < 74:
            continue
        brush.polygon(points([(x-4, y), (x, y-2), (x+3, y+.5), (x+2, y+3)]), shade(INK, rng.uniform(0, 81)))

    # Fine directional strokes break up the washes and feather edges.
    for left, top, right, bottom, count in [(20, 29, 239, 223, 6200),
                                            (262, 8, 496, 244, 8100),
                                            (4, 265, 508, 498, 7200)]:
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            if top < 256 and hypot(x-77, y-101) < 22:
                continue
            length = rng.uniform(2, 11)
            if top >= 256:
                dx, dy = (1 if x%32 > 16 else -1)*length*.27, length*.53
                if int(x//32) != int((x+dx)//32):
                    continue
            elif left > 256 and abs(y-128) > 52:
                dx, dy = length*.22, rng.uniform(-1.4, 1.4)
            else:
                slope = max(0, (x-116)/80) if left < 256 else 0
                dx, dy = length, length*slope+rng.uniform(-2, 3)
            contrast = .62 if left > 256 and abs(y-128) < 52 else 1
            color = shade(large.getpixel((round(x*S), round(y*S))), rng.uniform(-30, 27)*contrast)
            brush.line(points([(x, y), (x+dx, y+dy)]), color, rng.randrange(2, 6))

    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    # Give triangles crossing the spine an overlap on each side.
    atlas.paste(atlas.crop((256, 12, 512, 24)), (256, 244))
    atlas.paste(atlas.crop((256, 232, 512, 244)), (256, 0))
    path = Path("web/public/models/red-bellied-woodpecker.png")
    atlas.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint()
