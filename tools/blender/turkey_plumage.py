"""Paint the turkey atlas for gamebird.py. Run with Python and Pillow
before rebuilding turkey.glb if changing the pattern. No photos are embedded.
"""
from pathlib import Path
from random import Random
from PIL import Image, ImageDraw

S = 3
image = Image.new("RGB", (512*S, 512*S), "#2b2020")
paint = ImageDraw.Draw(image)


def poly(colour, *points):
    paint.polygon([(round(x*S), round(y*S)) for x, y in points], fill=colour)


def oval(colour, x, y, w, h):
    paint.ellipse(tuple(round(n*S) for n in (x-w, y-h, x+w, y+h)), fill=colour)


def scales(left, right, top, rows, width, height, palette):
    # Lay the lower rows down first. Each feather has a dark terminal
    # band and a narrow bronze crescent below the iridescent centre.
    for row in reversed(range(rows)):
        y = top + row*height
        for i, x in enumerate(range(left + width*(row % 2)//2, right, width)):
            w = width*0.56
            copper, sheen, core = palette[(i*7 + row*3) % len(palette)]
            if y < 256:
                if y < 60 or y > 189:
                    copper, sheen, core = "#534637", "#34323b", "#19202a"
                elif abs(x - 178) < 55:
                    copper, sheen, core = "#ab6136", "#5d593e", "#1d3440"
                elif abs(x - 178) > 107:
                    copper, sheen, core = "#996542", "#56463a", "#30262a"
            oval("#141218", x, y, w, height*1.22)
            oval(copper, x, y-height*0.24, w*0.91, height*1.12)
            oval(sheen, x, y-height*0.36, w*0.88, height*1.12)
            oval(core, x, y-height*0.81, w*0.82, height*1.18)


# Body, from the centre of the breast around either flank.
bronze = [("#8b613e", "#52352f", "#243134"), ("#785336", "#464035", "#293234"),
          ("#895332", "#4e342c", "#39303a"), ("#784b36", "#413935", "#223336")]
scales(-12, 350, -10, 21, 14, 13, bronze)
poly("#281f20", (0,243), (512,243), (512,255), (0,255))
# Side of the head, eye socket and folded skin down the neck.
rng = Random(863)
poly("#79a3b9", (354,0), (512,0), (512,242), (354,242))
oval("#c8bec1", 431, 25, 90, 18)
oval("#ba6979", 421, 59, 56, 32)
oval("#674863", 416, 53, 24, 20)
oval("#6692ad", 416, 53, 20, 16)
oval("#24415c", 416, 53, 15, 14)
for y in range(116, 245, 8):
    poly("#406886", (355,y), (427,y+4), (511,y-1), (511,y+2), (427,y+6), (355,y+3))
    poly("#abcede", (355,y+4), (427,y+6), (511,y+3), (511,y+5), (427,y+8), (355,y+6))
for i in range(450):
    x, y = rng.randrange(356, 510), rng.randrange(8, 242)
    oval(rng.choice(["#8d4858", "#e9b4a7", "#4b637a", "#d2deec"]), x, y, 1.1, 1.2)
poly("#c94751", (354,110), (383,115), (401,177), (492,243), (354,243))
for i in range(60):
    x, y = rng.randrange(356, 415), rng.randrange(146, 242)
    oval("#8f293a", x, y, 3.5, 4)
    oval("#de676a", x, y-1, 2.5, 2.7)
# Folded wing. Pale bars on the primaries and chestnut secondaries.
poly("#251f21", (0,256), (380,256), (380,512), (0,512))
for i in range(11):
    y = 314 + 15*i
    poly("#574237", (35,y), (370,y+42), (370,y+54), (35,y+11))
    for x in range(80, 400, 17):
        z = y + (x-35)*0.126
        poly("#f1dfbe" if i >= 5 else "#be8857", (x,z), (x+7,z+1),
             (x+4,z+12), (x-6,z+10))
for j in range(6):
    x = 117 + 39*j
    y = 397 - j*4
    oval("#261917", x, y, 56, 27)
    oval("#c69262", x, y-2, 53, 25)
    oval("#80482d", x, y-5, 51, 24)
slate = [("#aa977a", "#60594c", "#2a3540"), ("#736557", "#403b39", "#27303e"),
         ("#968065", "#51494b", "#1d2d3b")]
scales(-16, 213, 277, 6, 30, 18, slate)
# A single tail vane is reused on all the fan feathers, tip at the top.
poly("#805034", (380,256), (512,256), (512,512), (380,512))
for y in range(330, 512, 8):
    poly("#523326", (380,y), (446,y+3), (512,y-2), (512,y+2), (446,y+6), (380,y+3))
for y, colour in [(326,"#c18a56"), (322,"#1a171d"), (282,"#e5bb87"), (277,"#b57947")]:
    poly(colour, (380,256), (512,256), (512,y-5), (446,y), (380,y-5))
# Inner arc of warm coverts, with pale edges above the dark base.
for y, colour in [(383, "#ebca95"), (391, "#873f22"), (411, "#361e19"),
                  (422, "#b76a36"), (429, "#562c1d"), (453, "#251e20")]:
    poly(colour, (380, y+9), (446,y), (512,y+9), (512,512), (380,512))
poly("#382522", (379,256), (396,256), (396,509), (379,509))
poly("#382522", (497,256), (512,256), (512,509), (497,509))
poly("#382522", (441,512), (445,284), (450,512))
poly("#cd9556", (445,512), (446,292), (448,512))

atlas = image.resize((512, 512), Image.Resampling.LANCZOS)
atlas.quantize(192, dither=Image.Dither.NONE).save(Path(__file__).with_suffix(".png"), optimize=True)
