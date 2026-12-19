"""Paint both Dark-eyed Junco forms. Run from the repo root with Pillow."""
from math import hypot, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw


def fade(t):
    t = min(1, max(0, t))
    return t*t*(3-2*t)


def mix(a, b, t):
    t = fade(t)
    return tuple(round(x + (y-x)*t) for x, y in zip(a, b))


def face(x, y, red):
    # The two hinged mandibles share the narrow strip above the crown.
    if y < 23:
        top = (66, 64, 79) if red else (248, 203, 191)
        bottom = (225, 212, 205) if red else (244, 167, 149)
        bill = mix(top, (245, 234, 222), (y-5)/6) if y < 12 else bottom
        if y == 12:
            bill = (89, 62, 65)
        return mix(bill, (46, 39, 44) if red else (165, 107, 92), (x-178)/44)

    grey = (144, 147, 164) if red else (89, 94, 111)
    throat = (222, 219, 216) if red else (65, 68, 80)
    base = mix(grey, throat, (y-98-(x-75)*0.15)/72)
    # Dark lores flow into a soft charcoal oval all round the glossy eye.
    r = hypot((x-80)*0.89, y-103)
    bridge = abs(y-130+0.44*(x-20)) + max(0, x-63)
    shadow = min((r-20)/32, (bridge-9)/29)
    base = mix((24, 23, 31), base, shadow)
    # A very fine, broken eyelid, brightest along the lower arc.
    lid = mix((88, 81, 84), (154, 144, 139), (y-91)/28)
    return mix(lid, base, abs(hypot(x-80, y-103)-19)/2.4)


def body(x, y, red):
    # Side projection, neck to rump. Curve the hood down over the chest.
    back = (135, 139, 154) if red else (103, 108, 126)
    chest = (175, 174, 181) if red else (69, 72, 84)
    ground = mix(back, chest, (365-x+0.48*(y-115))/70)
    if red:
        # Cinnamon saddle feathers stop short of the nape and the rump.
        saddle = hypot((x-381)/53, (y-25)/50) + 0.055*sin(0.45*y) + 0.03*sin(x*0.5-y)
        rust = mix((171, 99, 60), (141, 71, 42), (y-20)/70)
        ground = mix(rust, ground, (saddle-0.70)/0.38)
    edge = 160 - 0.42*(x-345) + 6*sin((x-395)/18)
    return mix(ground, (249, 247, 243), (y-edge+8)/(56 if red else 14))


def paint(red):
    rng = Random(63)
    atlas = Image.new("RGB", (512, 512), "#282631")
    for y in range(256):
        for x in range(256):
            atlas.putpixel((x, y), face(x, y, red))
            atlas.putpixel((x+256, y), body(x+256, y, red))

    scale = 3
    large = atlas.resize((512*scale, 512*scale), Image.Resampling.BILINEAR)
    brush = ImageDraw.Draw(large)

    def line(colour, width, *points):
        brush.line([(round(x*scale), round(y*scale)) for x, y in points],
                   fill=colour, width=round(width*scale), joint="curve")

    # Radiating edged primaries and the shorter row of secondaries.
    for i in range(9):
        x = -26 + 14*i
        u, v = 18 + 15*i, 476 - 1.9*(i-4)**2
        line("#565664", 15, (x, 342), (u, v))
        line("#9295a3", 1.8, (x-3, 342), (u-5, v-4), (u, v))
    tips = [(133, 462), (156, 466), (179, 462), (199, 450), (216, 432),
            (230, 404), (237, 373), (232, 343), (214, 318)]
    for i, (u, v) in enumerate(tips):
        y = 386 - i*10.75
        line("#494855", 11, (108, y), (u, v))
        line("#6e6e7e", 1.3, (108, y), (u, v))
        line("#d3d4df", 3.0, (108, y+5), ((108+u)/2-4, (y+v)/2+7), (u-5, v+3), (u, v))

    # Broad scalloped coverts overlap the dark flight feathers.
    for row in range(4):
        for i in reversed(range(9)):
            x, y = i*17-row*6, 434-row*30-i*6
            grey = 83 + row*10 + rng.randrange(-5, 6) + (12 if red else 0)
            tip = [(x, y-13), (x+14, y-2), (x+26, y), (x+32, y-4), (x+34, y-9)]
            points = [(x-16, y-52), *tip, (x+11, y-51)]
            brush.polygon([(a*scale, b*scale) for a, b in points], (grey, grey+3, grey+18))
            line("#454653", 5, *tip)
            line("#9da1af", 1.9, *tip)
            line("#858796", 1, (x, y-33), (x+23, y-7))

    # Break up the transitions with fine, swept filaments of local colour.
    for left, top, right, bottom, count in [(16, 33, 232, 215, 3400), (273, 23, 485, 226, 3700),
                                            (12, 294, 126, 363, 420)]:
        for _ in range(count):
            x, y = rng.randrange(left, right), rng.randrange(top, bottom)
            delta = rng.randrange(-21, 22)
            if 264 < x < 305 or y < 54:
                delta //= 2
            colour = tuple(max(0, min(255, c+delta)) for c in large.getpixel((x*scale, y*scale)))
            dx = rng.uniform(2, 9)
            slope = min(1, max(-0.6, (350-x)/53)) if left > 256 else 0.24
            line(colour, rng.uniform(0.4, 1.2), (x, y), (x+dx, y+dx*slope+rng.uniform(-2, 2)))

    # Long white outer vanes frame a charcoal centre when the tail opens.
    brush.rectangle((256*scale, 257*scale, 512*scale, 512*scale), "#faf9f6")
    for sign in (-1, 1):
        for i in range(4):
            x, u = 384+sign*10*i, 384+sign*23*i
            line("#faf9f6" if i == 3 else "#41414e", 26, (x, 269), (u, 502))
            line("#cacbd4" if i == 3 else "#777886", 1.8, (x, 269), (u, 502))
    atlas = large.resize((512, 512), Image.Resampling.LANCZOS)
    form = "red" if red else "slate"
    path = Path(f"web/public/models/dark-eyed-junco-{form}.png")
    atlas.quantize(224, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint(False)
    paint(True)
