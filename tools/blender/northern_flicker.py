"""Paint both male Northern Flicker forms. Run at the repo root with Pillow.

The upper row is the head profile and a wrap of the torso. Below it
are individual feather vanes, dorsal then ventral (web/lib/woodpecker.ts).
"""
from math import cos, hypot, pi, sin
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4


def mix(a, b, t):
    t = min(1, max(0, t))
    t = t*t*(3-2*t)
    return tuple(round(u + (v-u)*t) for u, v in zip(a, b))


def malar(x, y):
    """A narrow root at the gape, ending in a rounded fan below the eye."""
    # The chin folds round the midline just below the base of the bill.
    # Keep the two sides apart, even where the UVs pinch together.
    # The reshaped throat stretches this part of the UVs vertically.
    centre = 133 + .255*(x-31)
    width = 4 + .126*(x-27)
    fan = hypot((x-96)/25, (y-150)/13)
    return min((fan-1)*19, max(24-x, x-96, abs(y-centre)-width))


def profile(x, y, red):
    # Smoke brown over pearl grey in the west, slate over warm buff in
    # the east. The ear coverts form a raised fan behind the eye.
    crown = mix((107, 90, 79), (133, 124, 114), (x-78)/120) if red else (130, 143, 155)
    chin = (205, 202, 195) if red else (246, 213, 186)
    throat = (172, 170, 164) if red else (218, 177, 156)
    base = mix(crown, mix(chin, throat, (x-46)/77), (y-.96*x+16)/64)
    ear = hypot((x-127)/56, (y-122+.17*(x-127))/28)
    fold = mix(base, (78, 71, 69) if red else (184, 139, 108), (x-63)/80)
    base = mix(fold, base, abs(ear-1)*8 + max(0, 134-y)/12)
    cheek = (182, 181, 173) if red else (239, 195, 165)
    base = mix(cheek, base, (ear-.65)/.44)
    # Cinnamon lores and a darker brow, bounded below by the cheek.
    brow = hypot((x-71)/66, (y-78+.19*(x-71))/22)
    base = mix((67, 55, 51) if red else (119, 95, 85), base, brow)
    lore = hypot((x-49)/89, (y-105+.23*(x-49))/38)
    base = mix((171, 102, 64) if red else (189, 113, 59), base, (lore-.59)/.55)
    base = mix((83, 64, 56), base, hypot((x-24)/22, (y-130)/19))
    if not red:
        # Scarlet crescent across the nape. Both tips lie above the ears.
        t = (x-157)/66
        distance = abs(y-66-16*t*t) - 19*min(1, t*1.65)
        base = mix(mix((255, 50, 29), (184, 21, 24), (y-72)/37), base, (distance+2)/4)
    base = mix(base, (255, 244, 218), (y-155)/39)
    colour = mix((167, 30, 26), (244, 46, 34), (x-33)/53) if red else (13, 16, 25)
    return mix(colour, base, malar(x, y)/2)


def face(red):
    rng = Random(1203)
    base = Image.new("RGB", (256, 256))
    base.putdata([profile(x+.5, y+.5, red) for y in range(256) for x in range(256)])
    head = base.resize((256*S, 256*S), Image.Resampling.BICUBIC)
    draw = ImageDraw.Draw(head)

    # Tapered tufts followed by finer barbs. Sample roots from the
    # underpainting so feathers can overlap without smearing the colours.
    for size, count in ((2.4, 3200), (1, 10500)):
        for _ in range(count):
            x, y = rng.uniform(6, 246), rng.uniform(29, 227)
            if malar(x, y) < 3:
                angle = .22
            elif y < 106:
                angle = .0055*(x-128)  # follow the crown
            elif y < 162 and x < 180:
                angle = .24 + .004*(y-123) - .006*(x-80)
            else:
                angle = 1.11 - .003*(x-100)  # down the throat
            angle += rng.uniform(-.19, .19)
            length = rng.uniform(4, 10)*size**.5
            dx, dy = length*cos(angle), length*sin(angle)
            width = rng.uniform(.32, .87)*size
            delta = rng.randint(-38, 36) if size == 1 else rng.randint(-17, 14)
            pixel = base.getpixel((int(x), int(y)))
            color = tuple(max(0, min(255, v+delta)) for v in pixel)
            draw.polygon([(x*S, y*S), ((x+.29*dx)*S, (y+.29*dy-width)*S),
                          ((x+dx)*S, (y+dy)*S), ((x+.27*dx)*S, (y+.27*dy+width)*S)], color)

    # The glint and dark dome belong to the model. Paint a warm iris rim,
    # narrow dark lids and a pale orbital edge just beyond the dome.
    for radius, color, lift in [(20, "#855338", 0), (19, "#efc38c", 0), (17.5, "#382624", .5),
                                (16.5, "#663b30", 0), (15, "#161219", .8)]:
        draw.ellipse(((80-radius)*S, (103-lift-1.07*radius)*S,
                      (80+radius)*S, (103-lift+1.07*radius)*S), fill=color)

    # songbird.ts maps the moving upper and lower mandibles above the
    # crown, meeting at y=12. A slate ridge darkens towards the tip.
    for y in range(23*S):
        v = y/S
        for x in range(256):
            # Fine lengthwise grain breaks up the narrow highlight at the
            # base. The first 80 pixels are inside the head at the hinge.
            grain = rng.uniform(-.35, .35)
            if v < 12:
                color = mix((131, 152, 174), (49, 64, 88), (v+grain-4)/7)
                gleam = abs(v-9.5-(x-90)*.017+grain)
                color = mix((175, 196, 221), color, gleam + (x-88)/92)
                nostril = hypot((x-98)/8, (v-7.5)/1.6)
                color = mix((17, 17, 27), color, (nostril-.6)/.55)
            else:
                color = mix((188, 169, 145), (70, 77, 88), (x-65)/66+grain*.3)
            color = mix((18, 20, 29), color, (abs(v-12)-.35)/1.1)
            color = mix(color, (22, 24, 37), (x-108)/100+grain*.24)
            draw.line((x*S, y, (x+1)*S-1, y), color)
    return head.resize((256, 256), Image.Resampling.LANCZOS)


def repaint_head(atlas, red):
    # The palette is shared. Reuse only indices exclusive to the old
    # profile, keeping every pixel of the torso and flight feathers intact.
    used = set(atlas.crop((256, 0, 512, 256)).tobytes())
    used.update(atlas.crop((0, 256, 512, 512)).tobytes())
    palette = atlas.getpalette()
    shades = ("68696a 777879 8b8b89 999a98 a7a8a4 b6b6af c5c5bf fff4da f52d23 758596 404857"
              if red else
              "0e111e 3b4656 586378 697787 788691 8493a1 92a1ad a8b3bf c4cdd4 "
              "986141 b7703c c8834c da9a68 b98d75 c49984 d2a48f deb39b eebfa4 f4ccb1 f8d6be "
              "ff301c e9291e c91f1a aa1d19 f04828 cf6251 af5743 7d4c38")
    for i, shade in zip(sorted(set(range(256))-used), shades.split()):
        palette[3*i:3*i+3] = bytes.fromhex(shade)
    atlas.putpalette(palette)
    atlas.paste(face(red).quantize(palette=atlas, dither=Image.Dither.NONE), (0, 0))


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

    # Keep the original block-in for the atlas-wide adaptive palette
    # and the seeded flecks that follow. Replace this profile last.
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
    atlas = small.quantize(256, dither=Image.Dither.NONE)
    repaint_head(atlas, red)
    atlas.save(path, optimize=True)


if __name__ == "__main__":
    paint(False)
    paint(True)
