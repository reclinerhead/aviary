"""Paint an adult male White-breasted Nuthatch on the shared songbird UVs.
Run from the repo root with Python and Pillow. No photographs are embedded.
"""
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

S = 4
image = Image.new("RGB", (512*S, 512*S), "#f7f5ee")
brush = ImageDraw.Draw(image)
rng = Random(42)


def poly(colour, *points):
    brush.polygon([(round(x*S), round(y*S)) for x, y in points], fill=colour)


def line(colour, width, *points):
    brush.line([(round(x*S), round(y*S)) for x, y in points], fill=colour,
               width=round(width*S), joint="curve")


def filaments(count, colours, bounds, slope=0):
    left, top, right, bottom = bounds
    for _ in range(count):
        x, y = rng.uniform(left, right), rng.uniform(top, bottom)
        length = rng.uniform(3, 12)
        line(rng.choice(colours), rng.uniform(0.4, 1.1),
             (x, y), (x+length, y+length*slope+rng.uniform(-1.8, 1.8)))


# Head in profile. The black cap sweeps just above the eye at (80, 103).
ink = "#151b2b"
white = "#fffef8"
poly(white, (0,0), (255,0), (255,140), (156,168), (80,142), (0,130))
filaments(520, ["#dededf", "#f4f1eb", "#ebeaeb"], (23,82,212,177), 0.28)
poly(ink, (0,0), (255,0), (255,235), (206,220), (177,183),
     (193,185), (165,166), (180,169), (161,150), (172,155),
     (160,123), (142,100), (119,87), (123,93), (96,79),
     (108,88), (83,80), (52,83), (28,101), (0,126))
poly("#252f47", (0,0), (255,0), (255,91), (172,66), (93,53), (0,76))
filaments(380, ["#37405b", "#1b2337", "#2c3753"], (28,26,221,70), 0.07)
poly("#4c5362", (3,110), (25,103), (56,102), (43,107), (23,108))
poly("#303746", (80,101), (132,99), (118,103), (137,105), (84,109))
line("#a3a6ae", 2, (97,112), (117,107), (143,107))

# Body. Cool mantle, warm breast and a small chestnut patch under the tail.
poly("#ece9e2", (256,0), (512,0), (512,256), (256,256))
poly(white, (256,0), (352,0), (377,179), (406,218), (438,256), (256,256))
filaments(460, ["#e6e2df", "#faf7ef"], (273,104,419,218), 0.32)
poly("#d9a16e", (415,145), (503,110), (508,185), (452,195), (431,203), (437,192), (414,186))
poly("#ab582f", (433,137), (490,88), (505,163), (451,176), (427,184), (436,173), (419,178))
filaments(180, ["#ce7845", "#934727", "#da9863"], (431,136,478,170), -0.3)
poly("#798da9", (295,0), (512,0), (512,117), (443,135), (414,148),
     (371,157), (349,140), (323,102), (314,76))
poly("#9caec3", (312,0), (512,0), (512,83), (430,72), (386,79), (337,65))
filaments(440, ["#7185a1", "#acbdd0", "#899eb8"], (325,18,478,98), 0.25)
poly(ink, (296,0), (330,0), (320,51), (314,70), (321,92), (299,67))

# Wing. Long pale edges converge on the dark primaries. The wrist is at x=108.
poly("#202737", (0,256), (255,256), (255,512), (0,512))
for i in range(9):
    y = 305 + i*22
    end = 351 + i*11
    poly("#404858", (57,y), (136,y+7), (255,end), (136,y+19), (57,y+12))
    line("#a7afc0", 3, (65,y+14), (130,y+18), (217,end+4), (253,end))
    line("#77869d", 1.5, (120,y+13), (216,end))
# Rounded tips of overlapping coverts, with two narrow, pale wing bars.
for row in range(3):
    for i in reversed(range(6-row)):
        x, y = 8 + 18*i, 456 - row*41 - i*4
        poly("#202638", (x-9,y-45), (x+13,y-43), (x+33,y-8),
             (x+31,y-2), (x+25,y+2), (x+13,y), (x,y-10))
        line("#d7deea" if row else "#919eb2", 3.6, (x,y-10),
             (x+12,y), (x+24,y+2), (x+31,y-2), (x+33,y-8))
        line("#475573", 3, (x+4,y-28), (x+21,y-8))
poly("#788ca9", (0,256), (160,256), (156,304), (138,327), (114,344),
     (89,349), (95,343), (68,356), (49,366), (56,357), (24,369), (0,389))
filaments(300, ["#586983", "#869bb8", "#93a6bf"], (6,294,113,341), 0.3)

# Tail. White outer flashes with a dark band just before the pale tips.
poly("#333d50", (256,256), (512,256), (512,512), (256,512))
for sign in (-1, 1):
    for i in (3, 2, 1):
        x = 384+sign*i*23
        u = 384+sign*i*11
        poly(white if i >= 2 else "#66738c", (u,265), (x,500),
             (x+sign*21,500), (u+sign*12,265))
        line("#1e2330", 4, (u,265), (x,500))
    poly(ink, (384,385), (384+sign*110,376), (384+sign*110,449), (384,463))
    line("#adb6c6", 5, (384+sign*99,450), (384,466))
    line("#78869d", 3, (384+sign*6,265), (384+sign*13,494))

out = Path("web/public/models/white-breasted-nuthatch.png")
atlas = image.resize((512, 512), Image.Resampling.LANCZOS)
atlas.quantize(160, dither=Image.Dither.NONE).save(out, optimize=True)
