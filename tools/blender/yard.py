"""A four-season feeder clearing, in the feeder's Y-up coordinates.

blender -b -t 1 -P tools/blender/yard.py -- --out web/public/models/yard.glb
The companion yard-seasons.json is the palette. The GLB opens in summer
colours with all layers visible, including the optional winter geometry.
"""

import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Color, Vector


# One batch per material/visibility pair. Share positions within the batch.
# No split normals needed: the feeder shades each triangle from its plane.
batches = {}


def tri(material, a, b, c, back=False):
    points, faces = batches.setdefault(material, ({}, []))
    # The stage culls back faces. Keep the undersides of paper-thin
    # petals and grass separate so Blender retains both windings.
    face = tuple(points.setdefault((*p, back), len(points)) for p in (a, b, c))
    faces.append(face)


def quad(material, a, b, c, d):
    tri(material, a, b, c)
    tri(material, c, d, a)


def limb(material, a, b, r0, r1, sides=5):
    axis = (Vector(b) - Vector(a)).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    rays = [u * math.cos(i * math.tau / sides) + v * math.sin(i * math.tau / sides) for i in range(sides)]
    lo = [Vector(a) + ray * r0 for ray in rays]
    hi = [Vector(b) + ray * r1 for ray in rays]
    for i in range(sides):
        quad(material, lo[i - 1], lo[i], hi[i], hi[i - 1])
    # The bases are buried in soil or inside a parent branch.
    if r1 > 0.012:
        for i in range(2, sides):
            tri(material, hi[0], hi[i - 1], hi[i])


def ball(material, center, radii):
    x, y, z = center
    a, b, c = radii
    rim = [(x + a, y, z), (x, y, z + c), (x - a, y, z), (x, y, z - c)]
    for i in range(4):
        tri(material, (x, y + b, z), rim[i], rim[i - 1])
        tri(material, (x, y - b, z), rim[i - 1], rim[i])


def crown(material, center, radii, rng, sides=7):
    x, y, z = center
    a, b, c = radii
    phase = rng.random() * math.tau
    step = math.tau / sides

    def ring(h, angle):
        pts = []
        for i in range(sides):
            t = angle + i * step
            r = rng.uniform(0.69, 1.03)
            pts.append(
                (x + a * r * math.cos(t), y + b * (h + rng.uniform(-0.21, 0.21)), z + c * r * math.sin(t))
            )
        return pts

    lo = ring(-0.39, phase)
    hi = ring(0.42, phase + step * 0.46)
    for i in range(sides):
        tri(material, (x, y + b, z), hi[i], hi[i - 1])
        quad(material, hi[i - 1], hi[i], lo[i], lo[i - 1])
        tri(material, (x, y - b, z), lo[i - 1], lo[i])


def bank(material, center, radii, rng, sides=9):
    # A low rounded mound with its skirt buried below the ground plane.
    x, y, z = center
    a, b, c = radii
    rim = []
    for i in range(sides):
        t = i * math.tau / sides
        r = rng.uniform(0.72, 1.12)
        rim.append((x + a * r * math.cos(t), -0.028, z + c * r * math.sin(t)))
    peak = (x + 0.14 * a, y + b, z)
    for i in range(sides):
        tri(material, peak, rim[i], rim[i - 1])


def horizon():
    quad("ground", (-200, 0, -160), (-200, 0, 40), (200, 0, 40), (200, 0, -160))
    rng = random.Random(725)
    # Overlapping spurs with a low saddle behind the feeder.
    for j, z in enumerate((-72, -64)):
        for i in range(9):
            x = -73 + 18 * i + 6 * j + rng.uniform(-4, 4)
            h = rng.uniform(6.8, 9.3) - j * 2.2
            if abs(x) < 11:
                h -= 1.5
            bank(
                "ridge_far" if not j else "ridge",
                (x, -0.7, z + rng.uniform(-3, 3)),
                (rng.uniform(15, 24), h, rng.uniform(5, 7)),
                rng,
                7,
            )

    # Broken bands of distant spruce on the foothills. The central dip
    # and gaps between groups keep the high perches on a quiet background.
    for row, depth in enumerate((-51, -43)):
        x = -29
        while x < 29:
            z = depth + rng.uniform(-3, 3)
            h = rng.uniform(2.6, 6.8) * (1 if row == 0 else 0.72)
            h *= min(1, 0.32 + abs(x) * 0.054)
            w = rng.uniform(0.21, 0.33) * h
            key = rng.choice(("fir_dark", "fir_light"))
            for t in (0, 0.42, 0.66):
                y = t * h
                r = w * (1 - t)
                top = (x + 0.06, min(1, t + 0.57) * h, z)
                front = (x, y + 0.05, z + r)
                tri(key, (x - r, y - 0.05, z), front, top)
                tri(key, front, (x + r, y - 0.06, z), top)
            x += rng.uniform(0.51, 1.67)

    for i in range(27):
        x = rng.uniform(-22, 22)
        if abs(x) > 5.4:
            crown(
                "fir_light" if i % 3 else "fir_dark",
                (x, -0.12, rng.uniform(-31, -20)),
                (rng.uniform(0.85, 2.1), rng.uniform(0.52, 1.47), 1.23),
                rng,
                5,
            )


def firs():
    # x, z, height. Uneven ranks leave pools of sky behind flying birds.
    stands = [
        (-46, -28, 6),
        (-43, -21, 7.8),
        (-39, -34, 5),
        (-36, -25, 6.3),
        (-33, -21, 4.6),
        (-28, -38, 7),
        (-25, -24, 6),
        (-22, -19, 4.1),
        (-15, -22, 7.8),
        (-13.8, -19, 4.6),
        (-8, -35, 6.2),
        (-6.6, -23, 5.6),
        (-5.4, -34, 4.2),
        (-0.6, -40, 3.4),
        (5.6, -34, 5.3),
        (6.8, -24, 6.3),
        (14, -20, 5.3),
        (15, -23, 7.7),
        (22, -32, 6),
        (24, -20, 4.4),
        (27, -35, 7.6),
        (32, -26, 6.4),
        (35, -19, 4),
        (40, -32, 7),
        (44, -24, 6),
        (49, -30, 7.6),
    ]
    rng = random.Random(128)
    for x, z, h in stands:
        limb("trunk", (x, 0, z), (x, 0.43 * h, z), 0.024 * h, 0.014 * h, 5)
        width = h * rng.uniform(0.23, 0.32)
        # Dense, shaded inner needles behind the gaps between sprays.
        limb("fir_dark", (x, 0.12 * h, z), (x, 0.89 * h, z), width * 0.53, 0.04, 4)
        layers = 7 if abs(x) < 16 else 4
        for k in range(layers):
            # Offset successive whorls. Fold each spray along a descending
            # spine, leaving a sawtooth skirt of unequal branch tips.
            t = k / (layers - 1)
            high = k == layers - 1
            count = 9 if abs(x) < 16 else 6
            phase = rng.random() * math.tau
            radius = width * (1 - 0.73 * t)
            y = (0.127 + 0.668 * t) * h
            apex = (x, h if high else y + 0.29 * h, z)
            tips, notches = [], []
            for i in range(count):
                a = phase + math.tau * i / count
                r = radius * rng.uniform(0.62, 1.19)
                tips.append((x + r * math.cos(a), y + rng.uniform(-0.047, 0.065) * h, z + r * math.sin(a)))
                a += math.pi / count
                notches.append(
                    (x + 0.54 * r * math.cos(a), y + rng.uniform(0.043, 0.092) * h, z + 0.54 * r * math.sin(a))
                )
            for i, tip in enumerate(tips):
                key = "fir_light" if rng.random() < 0.19 + 0.45 * t else "fir_dark"
                left, right = notches[i - 1], notches[i]
                tri(key, apex, tip, left)
                tri(key, apex, right, tip)
                if not high and rng.random() > 0.36 + 0.36 * t:
                    continue

                # Snow drapes over the ridge of a spray but stops short of
                # the green tips. Lift from its exact face to avoid flicker.
                def snow(p, fraction):
                    return (
                        x + (p[0] - x) * fraction,
                        apex[1] + (p[1] - apex[1]) * fraction + 0.025,
                        z + (p[2] - z) * fraction,
                    )

                top = snow(apex, 1)
                end = snow(tip, rng.uniform(0.76, 0.98))
                tri("fir_snow", top, end, snow(left, 0.8))
                tri("fir_snow", top, snow(right, 0.8), end)


# Slide both garden borders back together, into the portrait field of view.
BORDER_DEPTH = 3.1


def clearing():
    rng = random.Random(70)
    # A bank breaks the horizon at the foot of the trees. Keep the lawn
    # by the post completely open, even at the squirrel's eye level.
    for i in range(19):
        x = i * 4.8 - 43
        z = rng.uniform(-22, -18.4)
        bank("drifts", (x, -0.11, z), (rng.uniform(3, 6), rng.uniform(0.31, 0.72), 1.95), rng, 6)
        if i % 2:
            bank("snow_patches", (x, -0.045, z), (3.4, 0.16, 1.7), rng, 5)
    for sign in (-1, 1):
        bank("drifts", (sign * 3.72, -0.09, -2.7 - BORDER_DEPTH), (1.16, 0.46, 0.87), rng)
        bank("snow_patches", (sign * 3.56, -0.04, -2 - BORDER_DEPTH), (0.56, 0.11, 0.32), rng)
        for i in range(19):
            x = sign * rng.uniform(2.91, 5.37)
            z = rng.uniform(-3.65, -2.05) - BORDER_DEPTH
            bank("grass", (x, 0, z), (0.39, rng.uniform(0.04, 0.12), 0.47), rng, 6)
        for i in range(34):
            x, z = sign * rng.uniform(2.62, 5.78), rng.uniform(-3.8, -1.73) - BORDER_DEPTH
            for j in range(3):
                a = rng.random() * math.tau
                dx, dz = math.cos(a) * 0.11, math.sin(a) * 0.11
                blade = [
                    (x - dz * 0.21, 0, z + dx * 0.21),
                    (x + dz * 0.21, 0, z - dx * 0.21),
                    (x + dx, rng.uniform(0.065, 0.24), z + dz),
                ]
                tri("grass", *blade)
                tri("grass", *reversed(blade), back=True)
            if i % 4 == 0:
                ball("clover", (x, 0.095, z), (0.046, 0.035, 0.048))
                limb("grass", (x, 0, z), (x, 0.09, z), 0.008, 0.006, 3)
            # Windrows in the garden borders.
            a = rng.random() * math.tau
            dx, dz = math.cos(a) * 0.09, math.sin(a) * 0.09
            quad(
                "ground_leaves",
                (x + dx, 0, z + dz),
                (x + dz * 0.64, 0.03, z - dx * 0.64),
                (x - dx, 0.002, z - dz),
                (x - dz * 0.64, 0.012, z + dx * 0.64),
            )


def hardwoods():
    """Open, low crabapple, taller maple, and three slender paper birches."""
    rng = random.Random(9203)

    def twig(a, b, r):
        # Three facets suffice for the little pointed tips against the sky.
        x, y, z = a
        dx, dy = b[0] - x, b[1] - y
        s = r / math.hypot(dx, dy)
        left = (x - s * dy, y + s * dx, z - 0.5 * r)
        right = (x + s * dy, y - s * dx, z - 0.5 * r)
        front = (x, y, z + r)
        tri("trunk", right, b, front)
        tri("trunk", front, b, left)
        tri("trunk", left, b, right)

    def snow(a, b, r):
        # A peaked pillow sits astride the wood, narrowing to either end.
        dx, dy, dz = (v - u for u, v in zip(a, b))
        w = (r + 0.035) / math.hypot(dx, dz)
        t = rng.uniform(0.35, 0.65)
        x, y, z = a[0] + t * dx, a[1] + t * dy + 0.45 * r, a[2] + t * dz
        p = (x - w * dz, y, z + w * dx)
        q = (x + w * dz, y, z - w * dx)
        peak = (x, y + r + 0.06, z)
        for tip, left, right in ((a, p, q), (b, q, p)):
            tri("branch_snow", tip, left, peak)
            tri("branch_snow", tip, peak, right)
            tri("branch_snow", tip, right, left)

    def bough(material, points):
        for (a, r), (b, end) in zip(points, points[1:]):
            if not end:
                twig(a, b, r)
                continue
            # Overlap the tapered sections so no sky peeks through a bend.
            scale = end * 0.68 / math.dist(a, b)
            joint = tuple(v + scale * (v - u) for u, v in zip(a, b))
            limb(material, a, joint, r, end, 5 if r > 0.13 else 3)
            if abs(b[0] - a[0]) > 0.34 and b[1] - a[1] < 0.94:
                snow(a, b, r)

    def fork(start, bend, tip, r):
        bough("trunk", [(start, r), (bend, r * 0.64), (tip, 0)])
        side = 1 if bend[0] > tip[0] else -1
        twig(
            bend,
            (
                bend[0] + side * rng.uniform(0.17, 0.46),
                bend[1] + rng.uniform(0.25, 0.64),
                bend[2] + rng.uniform(-0.3, 0.3),
            ),
            r * 0.52,
        )

    def broadleaf(x, z, crab, leader, branches):
        def point(dx, y, dz):
            return x + dx, y, z + dz

        tips = random.Random(x)
        stem = [(point(*p), r) for *p, r in leader]
        bough("trunk", stem)
        twig(stem[-2][0], point(0.27 if crab else -0.24, stem[-1][0][1] + 0.12, -0.34), 0.029)
        leaves = "canopy_crab" if crab else "canopy_maple"

        def cluster(tip, width):
            tx, y, tz = tip
            h = width * rng.uniform(0.72, 0.95) * (1 if crab else 1.25)
            crown(leaves, tip, (width, h, width * 0.93), rng, 6)
            for sign in (-1, 1):
                s = width * tips.uniform(0.28, 0.46)
                edge_x = tx + sign * width * 0.64
                if abs(edge_x) > 8.05 + s:
                    ball(
                        leaves, (edge_x, y + h * tips.uniform(-0.42, 0.55), tz + width * 0.44), (s, s * 0.83, s)
                    )
            if crab:
                # Mixed sprays of blossom break up the edge of the crown.
                for sign in (-1, 1):
                    centre = (
                        tx + sign * width * 0.33,
                        y + h * rng.uniform(0.05, 0.47),
                        tz + width * rng.uniform(0.35, 0.64),
                    )
                    s = width * rng.uniform(0.44, 0.67)
                    ball("blossom", centre, (s, s * 0.83, s))
                    ball(
                        "blossom",
                        (centre[0] + sign * s * 0.54, centre[1] + s * 0.36, centre[2] + 0.21 * s),
                        (s * 0.51, s * 0.53, s * 0.64),
                    )

        cluster(stem[-1][0], 0.91)
        for index, elbow, bend, tip, spur, width in branches:
            a = stem[index][0]
            b, c, d, e = (point(*p) for p in (elbow, bend, tip, spur))
            bough("trunk", [(a, 0.083), (b, 0.067), (c, 0.043), (d, 0)])
            bud = tuple(0.47 * u + 0.53 * v for u, v in zip(c, d))
            twig(
                bud,
                (
                    bud[0] + math.copysign(tips.uniform(0.21, 0.55), d[0] - x),
                    bud[1] + tips.uniform(0.07, 0.56),
                    bud[2] + 0.13,
                ),
                0.019,
            )
            fork(b, ((b[0] + e[0]) * 0.5, (b[1] + e[1]) * 0.5 + 0.14, (b[2] + e[2]) * 0.5), e, 0.041)
            fork(
                c,
                (c[0] + rng.uniform(-0.33, 0.33), c[1] + 0.5, c[2] - 0.18),
                (d[0] + rng.uniform(-0.34, 0.34), d[1] + 0.44, d[2] - 0.27),
                0.03,
            )
            cluster(d, width)
            cluster(e, width * rng.uniform(0.61, 0.81))
            crown("canopy_fill", c, (width * 0.91, width * 0.73, width), rng, 5)

    # Each branch leaves the leader at a numbered joint, bends twice,
    # and bears a pair of leaf masses, one on a shorter lateral spur.
    broadleaf(
        -10.8,
        -26.8,
        True,
        [
            (0, -0.03, 0, 0.225),
            (-0.13, 0.73, 0, 0.16),
            (0.08, 1.44, 0.06, 0.15),
            (-0.05, 2.06, 0.12, 0.126),
            (0.29, 2.89, -0.12, 0.093),
            (0.19, 3.48, -0.23, 0.082),
            (-0.24, 4.16, -0.06, 0.068),
            (-0.19, 4.86, 0.15, 0.044),
            (-0.44, 5.43, 0.07, 0),
        ],
        [
            (2, (0.8, 2, 0.2), (1.51, 2.26, 0.58), (1.89, 3.18, 0.62), (0.9, 3.31, 1.18), 0.94),
            (2, (-0.88, 2.24, 0.21), (-1.77, 2.46, 0.12), (-2.08, 3.5, 0.19), (-1.14, 3.26, 0.9), 0.96),
            (3, (-0.63, 2.95, -0.69), (-1.27, 3.44, -0.87), (-1.68, 4.41, -0.78), (-0.49, 4, -1.48), 1),
            (4, (0.87, 3.49, -0.56), (1.69, 3.78, -0.61), (1.92, 4.46, -0.4), (0.82, 4.6, -1.28), 0.85),
            (4, (0.05, 3.33, 0.68), (-0.55, 3.88, 1.29), (-0.91, 4.46, 1.18), (0.31, 4.05, 1.65), 0.95),
            (5, (0.76, 4.04, 0.32), (0.95, 4.87, 0.43), (0.69, 5.26, 0.51), (1.32, 4.31, 0.93), 0.99),
        ],
    )
    broadleaf(
        10.6,
        -25.8,
        False,
        [
            (0, -0.03, 0, 0.245),
            (0.06, 0.95, -0.02, 0.169),
            (-0.08, 2.19, 0.04, 0.14),
            (0.07, 2.87, 0.15, 0.119),
            (-0.18, 3.68, -0.03, 0.102),
            (-0.09, 4.51, -0.24, 0.076),
            (0.23, 5.18, -0.09, 0.066),
            (0.12, 5.87, 0.02, 0.04),
            (0.43, 6.55, 0.16, 0),
        ],
        [
            (2, (-0.82, 2.84, 0.14), (-1.55, 3.18, 0.32), (-1.8, 4.02, 0.52), (-0.79, 3.74, 1.09), 0.91),
            (3, (0.91, 3.29, -0.29), (1.31, 4.08, -0.58), (1.92, 4.67, -0.49), (1.53, 3.83, -1.02), 1.04),
            (3, (0.52, 3.53, 0.68), (1.14, 3.92, 0.98), (1.03, 4.61, 1.49), (0.16, 4.04, 1.86), 1.14),
            (4, (-0.83, 4.25, -0.4), (-1.07, 5.02, -0.93), (-1.39, 5.65, -0.59), (-1.72, 4.72, -1.1), 0.99),
            (4, (0.37, 4.28, -0.71), (0.34, 5, -1.47), (0.68, 5.68, -1.31), (1.26, 4.85, -1.11), 1.08),
            (5, (-0.42, 5.09, 0.46), (-0.86, 5.37, 0.72), (-0.64, 6.14, 0.89), (-1.31, 5.14, 1.16), 1.12),
            (6, (1, 5.56, 0.19), (1.25, 6.08, 0.48), (1.21, 6.47, 0.55), (1.95, 5.67, 0.23), 0.85),
        ],
    )

    def birch(x, z, height, lean, width, count):
        stem = []
        for i in range(count + 2):
            t = i / (count + 1)
            stem.append(
                (
                    (
                        x + t * lean + rng.uniform(-0.1, 0.1),
                        -0.03 + height * (0.27 + 0.73 * t if i else 0),
                        z + rng.uniform(-0.19, 0.19),
                    ),
                    0.122 - t * 0.09,
                )
            )
        bough("birch_bark", stem)
        twig(stem[-1][0], (x + lean * 1.31, height + 0.54, z + 0.1), 0.032)
        twig(stem[-2][0], (x + lean - 0.31, height - 0.17, z - 0.3), 0.029)
        crown("canopy_birch", stem[-1][0], (0.72, 1.03, 0.77), rng, 5)
        for i, (a, r) in enumerate(stem[1:-1]):
            angle = i * 2.39 + x
            dx = math.cos(angle) * width * (1.18 - i * 0.095)
            dz = math.sin(angle) * width
            b = (a[0] + 0.67 * dx, a[1] + 0.58, a[2] + 0.57 * dz)
            c = (a[0] + dx, a[1] + rng.uniform(0.64, 1), a[2] + dz)
            fork(a, b, c, 0.053)
            s = rng.uniform(0.62, 0.86)
            crown("canopy_birch", c, (s, s * 1.33, s), rng, 5)
            if i % 2 == 0:
                crown("canopy_fill", b, (0.81, 1, 0.77), rng, 5)

    birch(-19.3, -39, 6.6, 0.85, 1.12, 6)
    birch(-19.48, -38.79, 5.11, -1.24, 0.69, 4)
    birch(19, -39.5, 6.49, -0.49, 1.16, 6)
    birch(-30, -32, 5.93, 0.33, 1.24, 5)


def garden():
    """Winterberry to the left of the feeder, a drift of wildflowers to the right."""
    rng = random.Random(1832)
    between = rng.uniform

    def along(a, b, t):
        return tuple(x + (y - x) * t for x, y in zip(a, b))

    def blade(material, base, left, tip, right):
        # Seen from above and below as the camera follows a bird.
        for a, b in ((left, right), (right, left)):
            tri(material, base, a, b, back=(a is right))
            tri(material, a, tip, b, back=(a is right))

    def leaf(base, angle, length, rise, width):
        # The leaves twist away from the stem and curl down to a point.
        x, y, z = base
        dx, dz = math.cos(angle), math.sin(angle)
        mx, my, mz = x + 0.49 * length * dx, y + 0.69 * rise + width, z + 0.49 * length * dz
        tip = (x + length * dx, y + rise, z + length * dz)
        left = (mx - width * dz, my + 0.32 * width, mz + width * dx)
        right = (mx + width * dz, my - 0.32 * width, mz - width * dx)
        blade("bed", base, left, tip, right)

    # The canes grow from a single stool. Keep the fruiting tips outside
    # the leaf masses so the berries read both before and after leaf drop.
    for i, (x, y, z, spread) in enumerate(
        (
            (-4.27, 0.55, -2.42, 0.19),
            (-3.98, 0.82, -2.54, 0.27),
            (-3.81, 0.48, -2.06, 0.23),
            (-3.56, 1.00, -2.39, 0.26),
            (-3.36, 0.66, -2.10, 0.26),
            (-3.14, 0.90, -2.46, 0.24),
            (-2.96, 0.47, -2.16, 0.23),
            (-2.70, 0.62, -2.48, 0.16),
        )
    ):
        z -= BORDER_DEPTH
        sign = 1 if i % 2 else -1
        foot = (-3.53 + (x + 3.53) * 0.18, -0.01, between(-2.86, -2.56) - BORDER_DEPTH)
        elbow = along(foot, (x, y, z), 0.43)
        fork = (x + sign * 0.08, y - 0.18, z - 0.24)
        spur = (x, y, z)
        whip = (x - sign * 0.12, y + between(0.02, 0.13), z - 0.32)
        limb("trunk", foot, elbow, 0.034, 0.024, 4)
        limb("trunk", elbow, fork, 0.027, 0.017, 3)
        limb("trunk", fork, whip, 0.019, 0.005, 3)
        limb("trunk", fork, spur, 0.016, 0.007, 3)
        limb("trunk", elbow, (x + sign * 0.14, y - 0.06, z - 0.47), 0.017, 0.004, 3)
        if i % 3 != 1:
            limb("trunk", along(fork, whip, 0.53), (x + sign * 0.06, y + 0.04, z - 0.42), 0.01, 0.003, 3)
        snow = (fork[0], fork[1] + 0.018, fork[2])
        limb("branch_snow", snow, along(snow, whip, 0.76), 0.032, 0.013, 3)
        for dx, dy, dz in ((0, 0.006, -0.005), (0.039, -0.011, 0.002), (-0.014, -0.028, 0.009)):
            r = between(0.034, 0.044)
            ball("bush_berries", (x + dx * sign, y + dy, z + dz), (r, r, r))
        crown("bed", (x, y - 0.09, z - 0.21), (spread, spread * 0.92, 0.22), rng, 6)
        leaf(spur, sign * 2.85, 0.12, 0.05, 0.039)
        leaf(along(fork, spur, 0.77), sign * 0.37, 0.13, -0.02, 0.045)
    for x, y, z, r in (
        (-4, 0.31, -2.66, 0.31),
        (-3.62, 0.47, -2.78, 0.42),
        (-3.47, 0.28, -2.44, 0.35),
        (-3.05, 0.35, -2.73, 0.33),
    ):
        crown("bed", (x, y, z - BORDER_DEPTH), (r, r * 0.81, r), rng, 6)

    def flower(x, y, z, radius, yaw, tilt, sunflower=False):
        z -= BORDER_DEPTH
        base = (max(2.67, x + between(-0.12, 0.12)), -0.01, z + between(-0.09, 0.09))
        head = (x, y, z)
        limb("bed", base, head, 0.017 if sunflower else 0.011, 0.009, 3)
        for j in range(5 if sunflower else 3):
            leaf(
                along(base, head, 0.22 + 0.156 * j),
                j * 2.4 + x,
                radius * between(1, 1.48),
                between(0.025, 0.14),
                radius * 0.36,
            )

        # Work in the plane of each bloom. Sunflowers face out and cup
        # their seeds. Coneflowers face up and their rays droop past the disk.
        cy, sy = math.cos(yaw), math.sin(yaw)
        ct, st = math.cos(tilt), math.sin(tilt)

        def point(angle, reach, depth):
            a = radius * reach * math.cos(angle)
            b = radius * reach * math.sin(angle)
            c = radius * depth
            forward = c * ct - b * st
            return (x + a * cy + forward * sy, y + b * ct + c * st, z - a * sy + forward * cy)

        rays = 12 if sunflower else 8
        disk = 0.48 if sunflower else 0.36
        tip = point(0, 0, 0.24 if sunflower else 0.46)
        back = point(0, 0, -0.13)
        step = math.tau / rays
        phase = between(0, step)
        for j in range(rays):
            a = phase + j * step
            p = point(a - step / 2, disk, 0.06)
            q = point(a + step / 2, disk, 0.06)
            tri("seeds", tip, p, q)
            tri("seeds", back, q, p)
            # Each ray meets the stem even in spring, before the seeds show.
            bend = 0.05 if sunflower else -0.17
            depth = between(0.09, 0.26) if sunflower else between(-0.57, -0.36)
            end = point(a, between(0.90, 1.04), depth)
            left = point(a - step * 0.48, 0.73, bend)
            right = point(a + step * 0.48, 0.73, bend)
            blade("petals" if sunflower else "flowers", head, left, end, right)
        if sunflower:
            for a in (-0.55, 3.92):
                leaf(along(base, head, 0.94), a, 0.093, 0.12, 0.036)
        else:
            ball("flowers", head, (radius * 0.36,) * 3)

    flower(2.87, 0.82, -2.84, 0.15, -0.34, 0.48, True)
    flower(3.35, 0.99, -2.71, 0.18, -0.65, 0.25, True)
    flower(4.04, 0.81, -2.88, 0.16, 0.05, 0.42, True)
    for bloom in (
        (2.68, 0.43, -2.39, 0.096),
        (2.97, 0.57, -2.19, 0.12),
        (3.17, 0.34, -2.34, 0.092),
        (3.47, 0.50, -2.14, 0.11),
        (3.72, 0.68, -2.47, 0.13),
        (3.87, 0.37, -2.22, 0.10),
        (4.19, 0.52, -2.55, 0.098),
    ):
        flower(*bloom, between(-0.8, 0.28), between(0.69, 1.14))

    # Clumps of long leaves bridge the gaps between the stems.
    for x, z in (
        (2.77, -2.42),
        (2.98, -2.65),
        (3.17, -2.14),
        (3.41, -2.62),
        (3.59, -2.28),
        (3.93, -2.51),
        (4.18, -2.38),
    ):
        for j in range(5):
            leaf(
                (x, -0.008, z - BORDER_DEPTH),
                j * 2.4 + x,
                between(0.12, 0.25),
                between(0.14, 0.37),
                between(0.041, 0.073),
            )


def build(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    batches.clear()
    horizon()
    firs()
    clearing()
    hardwoods()
    garden()

    palette = Path(__file__).resolve().parents[2] / "web/public/models/yard-seasons.json"
    seasons = json.loads(palette.read_text())["seasons"]
    colors = next(s["colors"] for s in seasons if s["name"] == "summer")
    root = bpy.data.objects.new("yard", None)
    collection = bpy.context.scene.collection
    collection.objects.link(root)
    for name, (points, faces) in batches.items():
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(x, -z, y) for x, y, z, _ in points], [], faces)
        if mesh.validate():
            raise ValueError(f"Invalid faces in {name}")
        mat = bpy.data.materials.new(name)
        rgb = Color([x / 255 for x in bytes.fromhex(colors[name][1:])])
        mat.diffuse_color = (*rgb.from_srgb_to_scene_linear(), 1)
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        obj.parent = root

    count = sum(len(faces) for _, faces in batches.values())
    print(f"Yard: {count} triangles in {len(batches)} meshes")
    if count > 12000 or len(batches) > 24:
        raise ValueError("Yard exceeds geometry budget")
    bpy.ops.export_scene.gltf(
        filepath=str(path.resolve()),
        export_format="GLB",
        export_yup=True,
        export_normals=False,
        export_texcoords=False,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    if path.stat().st_size >= 400000:
        raise ValueError("Yard exceeds download budget")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--out", type=Path, required=True)
    build(args.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else None).out)
