"""Paint both adult Northern Cardinals. Run from the repo root with Pillow."""
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4


def paint(female):
    rng = Random(344)
    image = Image.new("RGB", (512*S, 512*S))
    brush = ImageDraw.Draw(image)

    def poly(color, *points):
        brush.polygon([(round(x*S), round(y*S)) for x, y in points], color)

    def line(color, width, *points):
        brush.line([(round(x*S), round(y*S)) for x, y in points],
                   fill=color, width=round(width*S), joint="curve")

    def wash(box, stops, count, slope):
        # Soft changes of hue under the tiny streaks of light and shadow.
        left, top, right, bottom = box
        for (y0, c0), (y1, c1) in zip(stops, stops[1:]):
            a, b = [bytes.fromhex(c) for c in (c0, c1)]
            for y in range(y0, y1):
                rgb = tuple(round(u+(v-u)*(y-y0)/(y1-y0)) for u, v in zip(a, b))
                brush.rectangle((left*S, y*S, right*S-1, (y+1)*S-1), rgb)
        for _ in range(count):
            x, y = rng.randrange(left+2, right-17), rng.randrange(top+3, bottom-11)
            length = rng.uniform(3, 15)
            delta = rng.randint(-25, 25)
            rgb = tuple(max(0, min(255, v+delta)) for v in image.getpixel((x*S, y*S)))
            line(rgb, rng.uniform(.5, 1.4), (x, y), (x+length, y+slope*length+rng.uniform(-2, 2)))

    # Crown, cheek and throat. The mask surrounds the bill, with a small
    # eyebrow and a much shorter, softer bib on the female.
    wash((0, 0, 256, 256),
         [(0,"b07851"), (76,"ac9073"), (136,"d4aa77"), (256,"e2af6c")] if female else
         [(0,"fb4121"), (95,"ee301c"), (158,"e8311f"), (256,"b7261e")], 2200, .35)
    if female:
        poly("#bd632f", (42,96), (66,82), (102,80), (85,90), (62,95))
    poly("#483539" if female else "#17131b", (0,48), (44,68 if not female else 80), (60,91),
         (72,89), (94,96), (102,105), (88,116), (77,119), (68,128),
         (68,127), (53,146), (63,143), (79,164), (75,161),
         (78 if female else 116, 184 if female else 229), (0,254))
    poly("#29212a" if female else "#100e14", (0,94), (50,106), (75,101),
         (51,134), (57,131), (45,151), (52,149), (58,179), (0,202))
    for i in range(85):
        x, y = rng.uniform(30, 55), rng.uniform(99, 170)
        line("#655047" if female else "#36212a", .7, (x,y), (x+6,y+6))

    for x in range(145, 252):
        t = max(0, min(1, (x-169)/50))
        base, tip = ((168,139,106), (247,87,30)) if female else ((219,43,22), (255,66,26))
        rgb = tuple(round(a+(b-a)*t) for a, b in zip(base, tip))
        brush.rectangle((x*S, 233*S, (x+1)*S, 255*S), rgb)

    # Gray-olive mantle to honey breast and warm buff belly.
    wash((256, 0, 512, 256),
         [(0,"897c6b"), (68,"887e72"), (121,"d6a265"), (186,"f5c07f"), (256,"eed3a1")] if female else
         [(0,"a63330"), (75,"c63024"), (149,"e6301b"), (211,"f6321b"), (256,"de2819")], 2800, .55)
    # Wing. Slender vermilion edges under rounded, overlapping coverts.
    wash((0,256,256,512), [(256,"853830"), (512,"492430")], 400, .2)
    for i in range(10):
        y, end = 285+22*i, 324+15*i
        poly("#c44028" if female else "#ad3030", (45,y), (134,y+2), (255,end),
             (255,end+10), (135,y+18), (45,y+17))
        line("#fc713d" if female else "#f44729", 2.5, (60,y+14), (134,y+17), (246,end+9))
        line("#842e30", 1.6, (122,y+9), (240,end+4))
    for row in range(4):
        for i in reversed(range(6)):
            x, y = 10+18*i-row*5, 456-34*row-i*4
            shade = (["#95372d","#aa4637","#986454","#99806d"] if female else
                     ["#932c29","#aa342e","#bb3930","#c34031"])[row]
            poly(shade, (x-15,y-51), (x+8,y-54), (x+35,y-9), (x+33,y-3),
                 (x+26,y+1), (x+15,y), (x,y-11))
            line("#c38465" if female else "#dc5543", 1.8, (x,y-11), (x+15,y), (x+27,y+1), (x+33,y-3))
            line("#693637" if female else "#942b28", 1.4, (x+3,y-27), (x+23,y-5))
    wash((0,256,130,326), [(256,"877865"), (326,"a68970")] if female else
         [(256,"c5332a"), (326,"bf3a2d")], 450, .65)
    # Long paired tail feathers with dark shafts and paler outer vanes.
    wash((256,256,512,512), [(256,"ec582c"), (512,"9e3533")] if female else
         [(256,"bf3226"), (512,"812733")], 1100, .6)
    for i in range(-5, 6):
        x, end = 384+13*i, 384+23*i
        line("#742f32", 3, (x,262), (end,511))
        line("#ee7544" if female else "#df5035", 2, (x+3,262), (end+4,511))

    sex = "female" if female else "male"
    path = Path("web/public/models") / f"northern-cardinal-{sex}.png"
    small = image.resize((512,512), Image.Resampling.LANCZOS)
    small.quantize(256, dither=Image.Dither.NONE).save(path, optimize=True)


if __name__ == "__main__":
    paint(False)
    paint(True)
