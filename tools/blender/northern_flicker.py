"""Paint both male Northern Flicker forms. Run at the repo root with Pillow.

The upper row is the head profile and a wrap of the torso. Below it
are individual feather vanes, dorsal then ventral (web/lib/woodpecker.ts).
"""
from math import cos, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4


def paint(red):
    rng = Random(374)
    image = Image.new("RGB", (512*S, 512*S), "#d0b798")
    draw = ImageDraw.Draw(image)

    def points(path):
        return [(round(x*S), round(y*S)) for x, y in path]

    def poly(color, *path):
        draw.polygon(points(path), fill=color)

    def line(color, width, *path):
        draw.line(points(path), fill=color, width=round(width*S), joint="curve")

    def oval(color, x, y, rx, ry):
        draw.ellipse(points([(x-rx, y-ry), (x+rx, y+ry)]), fill=color)

    def fade(a, b, t):
        return tuple(round(u+(v-u)*t) for u, v in zip(bytes.fromhex(a), bytes.fromhex(b)))

    def wash(left, right, stops):
        for (a, c), (b, d) in zip(stops, stops[1:]):
            for y in range(a, b):
                draw.rectangle((left*S, y*S, right*S-1, (y+1)*S-1), fade(c, d, (y-a)/(b-a)))

    def flecks(count, left, top, right, bottom, angle):
        for _ in range(count):
            x, y = rng.uniform(left, right), rng.uniform(top, bottom)
            dx = rng.uniform(1.8, 10)
            dy = angle*dx + rng.uniform(-2, 2)
            pixel = image.getpixel((int(x*S), int(y*S)))
            delta = rng.randint(-28, 28)
            col = tuple(max(0, min(255, v+delta)) for v in pixel)
            line(col, rng.uniform(0.45, 1.2), (x, y), (x+dx, y+dy))

    # Slim grey crown, cinnamon lores, a narrow orbital ring and
    # the moustache running from the base of the bill down the cheek.
    ink = "#171419"
    wash(0, 256, [(0,"534942"), (45,"786963"), (102,"958d87"),
                  (182,"b9b3ac"), (256,"c6bbb1")] if red else
         [(0,"68686c"), (58,"929399"), (150,"aaa19a"), (256,"dbbea6")])
    if not red:
        poly("#ebc2a0", (0,99), (74,86), (121,119), (158,187),
             (149,180), (168,212), (190,255), (0,255))
        poly("#f3d4b4", (0,129), (50,139), (75,180), (121,214), (103,208),
             (149,247), (0,247))
        # Scarlet nape crescent, with thin points sweeping toward each eye.
        poly("#b6231b", (170,90), (208,80), (240,91), (254,104),
             (254,151), (223,137), (227,144), (202,121), (211,126), (184,102))
        poly("#fb3920", (168,91), (197,81), (231,86), (250,96),
             (250,137), (213,119), (219,125), (197,110), (204,114))
    for i in reversed(range(48)):
        outer = "96867a" if red else "dcad90"
        oval(fade("c47a49" if red else "e89e5f", outer, i/48),
             58, 98, 23+i, 15+i*0.52)
    for r, col in [(24,"#98684c"), (21,"#e0ae79"), (19,ink)]:
        oval(col, 80, 103, r, r*1.04)
    poly("#be221c" if red else ink, (12,132), (39,126), (74,139), (99,158),
         (92,156), (109,169), (91,167), (96,172), (76,170), (58,161), (44,146))
    poly("#f43b20" if red else "#100e14", (27,132), (45,130), (66,139),
         (85,154), (81,153), (96,164), (74,163), (55,153))
    flecks(2400, 12, 20, 243, 240, .25)

    # A slate ridge and pale horn at the base of the lower mandible.
    wash(0, 256, [(0,"52555b"), (10,"1c202a"), (13,"252733"),
                  (18,"c0a386"), (24,"65574a")])
    poly("#292a33", (58,13), (255,13), (255,24), (130,24))

    # Back at the top, belly midline at the bottom. A white rump, barred
    # mantle and a curved bib over staggered, slightly irregular dark dots.
    wash(256, 512, [(0,"968271"), (68,"b19b80"), (105,"d3b995"),
                    (140,"e5c9a2"), (193,"f3dfbe"), (256,"fff3d9")])
    for row in range(9):
        x = 302 + row*14
        for j in range(5):
            u, y = x + 2*(j % 2), j*21
            poly("#392d29", (u,y), (u+5,y+9), (u+3,y+19), (u-1,y+23),
                 (u-1,y+19), (u,y+11), (u-4,y+2))
            line("#d1b798", 1.7, (u+2,y), (u+7,y+9), (u+5,y+17))
    poly("#fffdf1", (415,0), (512,0), (512,126), (464,106),
         (442,88), (429,67), (435,70), (419,45), (424,48))
    for j in range(8):
        y = 100+j*19
        for i in range(10):
            x = 317 + i*16.7 + (j%2)*8 + rng.uniform(-2,2)
            if x > 477 or (x < 324 and y > 171):
                continue
            yy = y + rng.uniform(-2,2) + 3*sin(i*0.9)
            r = rng.uniform(3.75, 5.15) * (0.63 if x > 437 else 1)
            h = r * (0.72 if y < 135 else 1.47)
            oval("#fff0cf", x+1.2, yy+1.6, r+0.5, h+0.6)
            poly(ink, *((x+r*cos(k*pi/6)*rng.uniform(.87,1.12),
                         yy+h*sin(k*pi/6)*rng.uniform(.89,1.08)) for k in range(12)))
            line("#574b42", 0.9, (x-r,yy+1), (x-1,yy+1.5))
    # The points end high on the shoulders and the centre drops lower.
    poly("#151319", (301,131), (307,112), (309,145), (312,137),
         (312,155), (315,174), (318,205), (319,256),
         (296,256), (298,193), (298,166))
    flecks(2500, 257, 11, 501, 245, .25)
    # One continuous seam-free wrap across the belly, with a gutter at the spine.
    half = image.crop((256*S, 10*S, 512*S, 246*S)).resize((256*S, 116*S), Image.Resampling.LANCZOS)
    image.paste(half, (256*S, 12*S))
    image.paste(half.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (256*S, 128*S))
    image.paste(half.crop((0,0,256*S,12*S)), (256*S,244*S))

    # Every column is one full feather. Dark shafts on the coverts,
    # cream notches on the outer webs and saturated colour underneath.
    shaft = "#ff8452" if red else "#ffda38"
    light = "#ffbd81" if red else "#fff49b"
    for side in range(2):
        for kind in range(4):
            x = 32 + 256*side + kind*64
            if side:
                stops = ([(256,"d35733"), (338,"ff6c33"), (428,"ff9354"), (512,"943a2b")] if red else
                         [(256,"bc8119"), (338,"ffcc10"), (428,"ffe12a"), (512,"bb771a")])
            else:
                stops = [(256,"735e50"), (321,"534237"), (438,"322d2c"), (512,"1f1b22")]
            if kind == 0:
                wash(x-32, x+32, [(256,"877564"), (350,"a89177"), (450,"d3b78d"), (512,"f5e0b0")]
                     if not side else [(256,"c7a679"), (400,"ffe8b6"), (512,"d3aa65")])
                for y in [290, 335, 377, 413, 453]:
                    poly("#48332b" if not side else "#916840", (x-32,y-15), (x-9,y+2),
                         (x+5,y+5), (x+31,y-18), (x+29,y-1), (x+7,y+19), (x-7,y+18), (x-32,y))
                    line("#ead0a1", 3, (x-24,y+5), (x,y+23), (x+24,y+6))
                oval("#251e20", x, 479, 18, 12)
            elif kind == 1 and not side:
                wash(x-32, x+32, [(256,"9f856e"), (406,"c7ac88"), (512,"a68d76")])
                for y in range(286, 505, 46):
                    poly("#2d2220", (x-24,y-6), (x-2,y+2), (x+27,y-12),
                         (x+17,y+15), (x+4,y+21), (x-19,y+13))
                    line("#f0d6a9", 3, (x-20,y+16), (x,y+26), (x+24,y+14))
                flecks(400, x-30, 267, x+21, 500, .35)
                continue
            else:
                wash(x-32, x+32, stops)
                if kind < 3:
                    for y in range(312, 489, 34):
                        for sign in (-1, 1):
                            if side:
                                oval("#9a492e" if red else "#ab8126", x+sign*28, y, 11, 12)
                            else:
                                oval("#bca88d", x+sign*25, y, 14, 8)
                if kind == 3:
                    poly("#211c22", (x-32,451), (x-11,463), (x+6,465),
                         (x+32,445), (x+32,511), (x-32,511))
                    line("#d3bb9d", 2, (x-22,490), (x-2,500), (x+21,488))
                elif side:
                    poly("#4c3830", (x-30,443), (x,478), (x+31,443), (x+31,511), (x-31,511))
                end = 460 if kind == 3 else 473
                line("#34262a", 10, (x,267), (x,end))
                line(shaft if side else ("#cc6646" if red else "#d4a332"), 7 if side else 4, (x,265), (x,end))
                if side:
                    line(light, 2, (x-2,265), (x-2,end-8))
            flecks(370, x-30, 267, x+21, 504, .36)

    form = "red" if red else "yellow"
    path = Path("web/public/models") / f"northern-flicker-{form}.png"
    small = image.resize((512,512), Image.Resampling.LANCZOS)
    small.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint(False)
    paint(True)
