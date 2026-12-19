"""Paint the Blue Jay on bird.py's UV layout. Run from the repo root
with Pillow installed: python tools/blender/blue_jay.py
"""
from PIL import Image, ImageDraw

S = 4
image = Image.new("RGB", (512*S, 512*S))
brush = ImageDraw.Draw(image)
ink = "#111c31"
white = "#fcfcf4"


def polygon(color, *points):
    brush.polygon([(round(x*S), round(y*S)) for x, y in points], fill=color)


def oval(color, x, y, w, h):
    brush.ellipse(tuple(round(n*S) for n in (x-w, y-h, x+w, y+h)), fill=color)


# Head in profile, bill to the left. The bridle splits around the eye.
polygon("#739be1", (0,0), (256,0), (256,256), (0,256))
polygon(white, (0,95), (53,92), (86,80), (131,86), (185,103),
        (192,166), (148,256), (0,256))
polygon(ink, (0,113), (43,112), (71,101), (100,104), (124,96),
        (151,94), (101,111), (69,114), (45,132), (0,142))
oval(ink, 79, 103, 23, 19)
polygon(ink, (141,93), (166,77), (209,68), (193,86), (174,105),
        (174,142), (185,174), (173,170), (184,193), (127,242),
        (143,152), (154,159), (134,132), (146,104))
polygon("#acc8f2", (5,86), (64,68), (122,64), (54,77), (14,101))

# Mantle, soft grey breast and the black necklace under the throat.
polygon("#7399d8", (256,0), (512,0), (512,256), (256,256))
polygon("#e4e1db", (256,72), (306,73), (344,109), (391,137),
        (512,136), (512,256), (256,256))
polygon(white, (256,154), (321,182), (384,184), (512,140), (512,256), (256,256))
polygon(ink, (256,91), (289,89), (319,54), (332,0), (350,0),
        (337,74), (328,72), (303,121), (256,134))

# Wing. The wrist sits at pixel 108. Break the bars into rows of vanes.
polygon("#3868b2", (0,256), (256,256), (256,512), (0,512))
for i in range(9):
    x = 6 + i*16
    polygon("#54a7ed", (x,319), (x+14,319), (x+32,476), (x+17,476))
    for y in (357,386,414,442):
        offset = (y-319)*0.11
        polygon(ink, (x+offset,y), (x+offset+16,y-3),
                (x+offset+18,y+6), (x+offset,y+11))
    oval(white, x+24, 471-2*abs(3-i), 9, 18)
primary_tips = [(139,469),(162,472),(186,465),(206,454),(223,435),
                (237,409),(252,375),(248,343),(229,315)]
for i, (x, y) in enumerate(primary_tips):
    u, v = 109, 386-i*11
    polygon(ink, (u,v-12), (x+12,y-18), (x+10,y+10), (x-12,y+9), (u,v+12))
    polygon("#518edd", (u,v), (x+6,y-15), (x-5,y-9), (u,v+9))
    for t in (0.34, 0.6, 0.82):
        a, b = u+(x-u)*t, v+(y-v)*t
        polygon(ink, (a-10,b+7), (a+6,b-10), (a+10,b-5), (a-6,b+12))
    if i < 6:
        oval(white, x-4, y-6, 12, 17)
polygon("#467bd0", (0,256), (176,256), (175,344), (142,377), (0,375))
for i in range(9):
    x = 31+i*17
    oval(ink, x, 363-i, 11, 23)
    oval(white, x, 360-i, 10, 18)
    oval("#2963b5", x-3, 342-i, 12, 23)
    oval("#61adf4", x-6, 336-i, 9, 18)
    oval("#437ccc", x-11, 317-i, 13, 22)

# Tail, with the central feathers extending furthest.
polygon("#479cdc", (256,256), (512,256), (512,512), (256,512))
for i in range(-3,4):
    x = 384+i*23
    u = 384+i*11
    polygon("#73c1f0", (u,270), (x,501), (x+8,501), (u+5,270))
    polygon("#1f477d", (u-7,270), (x-14,501), (x-10,501))
    for y in range(305,478,28):
        a = u + (x-u)*(y-270)/231
        polygon(ink, (a-13,y-4), (a+13,y), (a+13,y+7), (a-13,y+5))
    oval(white, x, 496-abs(i)*7, 15, 24)

atlas = image.resize((512, 512), Image.Resampling.LANCZOS)
atlas.quantize(128, dither=Image.Dither.NONE).save("web/public/models/blue-jay.png", optimize=True)
