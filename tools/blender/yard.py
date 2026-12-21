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
            # Offset the leaders and vary the skirts without changing the
            # spacing of the original tree line.
            lean = math.sin(4.1 * x) * w * 0.24
            for t in (0, 0.42, 0.66):
                y = t * h
                r = w * (1 - t) * (1 + 0.26 * math.cos(7 * x + 10 * t))
                top = (x + lean, min(1, t + 0.51) * h, z)
                front = (x, y + 0.05, z + r)
                tri(key, (x - r, y - 0.05 - 0.23 * r, z), front, top)
                tri(key, front, (x + 0.88 * r, y - 0.06 - 0.34 * r, z), top)
            x += rng.uniform(0.51, 1.67)

    # Low juniper sprays at the edge of the woods.
    for i in range(27):
        x = rng.uniform(-22, 22)
        if abs(x) > 5.4:
            z = rng.uniform(-31, -20)
            width, height = rng.uniform(0.85, 2.1), rng.uniform(0.52, 1.47)
            key = "fir_light" if i % 3 else "fir_dark"
            crown(key, (x, -0.12, z), (width, height, 1.23), rng, 5)
            for side in (-1, 1) if i % 2 else (1,):
                ball(
                    key,
                    (x + side * width * 0.51, 0.25 * height, z + 0.4),
                    (width * 0.48, height * (0.42 + 0.13 * side), 0.61),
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
    for x, z, h in stands:
        rng = random.Random(128 + int(x * 10))
        limb("trunk", (x, 0, z), (x, 0.91 * h, z), 0.022 * h, 0.005 * h, 5)
        width = h * rng.uniform(0.205, 0.28)
        # A narrow core fills the view into the tree between tiers.
        limb("fir_dark", (x, 0.12 * h, z), (x, 0.95 * h, z), width * 0.47, 0.025, 5)
        near = abs(x) < 16
        layers = 8 if near else 5
        phase = rng.random() * math.tau
        for k in range(layers):
            t = k / (layers - 1)
            phase += 2.4 + rng.uniform(-0.3, 0.3)
            count = 6 if near else 5
            y = (0.27 + 0.73 * t) * h
            root = (x, y, z)
            for i in range(count):
                a = phase + (i + rng.uniform(-0.13, 0.13)) * math.tau / count
                c, s = math.cos(a), math.sin(a)
                length = width * (1 - 0.8 * t) * rng.uniform(0.72, 1.22)
                drop = h * rng.uniform(0.108, 0.168)
                key = "fir_light" if rng.random() < 0.2 + 0.37 * t else "fir_dark"

                # Local coordinates along and across this branch. The fronds
                # splay and droop on either side of the raised central stem.
                def point(out, side, down):
                    return (
                        x + length * (out * c - side * s),
                        y - down * drop,
                        z + length * (out * s + side * c),
                    )

                droop = rng.uniform(0.76, 1.22)
                tip = point(1, 0, droop)
                left, right = point(0.64, 0.46, 1.1), point(0.64, -0.46, 1.05)
                if near:
                    stem = point(0.58, 0, 0.48)
                    fan = [
                        root,
                        point(0.35, 0.41, 0.72),
                        left,
                        point(0.66, 0.13, 0.71),
                        tip,
                        point(0.64, -0.15, 0.74),
                        right,
                        point(0.32, -0.39, 0.68),
                    ]
                    for j in range(len(fan)):
                        tri(key, stem, fan[j - 1], fan[j])
                else:
                    tri(key, root, left, tip)
                    tri(key, root, tip, right)

                # Snow rests on top, leaving the ends of the needles exposed.
                if k == layers - 1 or rng.random() < 0.36 + 0.42 * t:
                    peak = (x, y + 0.025, z)
                    end = point(0.79, 0, (0.48 + droop) * 0.5 - 0.045 if near else droop * 0.79 - 0.045)
                    tri("fir_snow", peak, point(0.48, 0.31, 0.68), end)
                    tri("fir_snow", peak, end, point(0.49, -0.30, 0.67))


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
    """Open, low crabapple, taller maple, and slender paper birches."""
    rng = random.Random(9203)
    fringe = random.Random(512)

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

    def along(a, b, t):
        return tuple(u + t * (v - u) for u, v in zip(a, b))

    def snow(a, b, r):
        # Snow lies in uneven ridges, wide at the fork, tapering towards
        # the tip. Set the lower edges into the sides of the branch.
        dx, dz = b[0] - a[0], b[2] - a[2]

        def ridge(t, size):
            x, y, z = along(a, b, t)
            w = size / math.hypot(dx, dz)
            return (
                (x - w * dz, y + r * 0.46, z + w * dx),
                (x, y + r + size * 1.26, z),
                (x + w * dz, y + r * 0.46, z - w * dx),
            )

        p = ridge(rng.uniform(0.16, 0.38), r + 0.05)
        q = ridge(rng.uniform(0.66, 0.84), r + rng.uniform(0.01, 0.04))
        for i in range(3):
            tri("branch_snow", a, p[i - 1], p[i])
            quad("branch_snow", p[i - 1], q[i - 1], q[i], p[i])
            tri("branch_snow", b, q[i], q[i - 1])

    def bough(material, points):
        for (a, r), (b, end) in zip(points, points[1:]):
            if not end:
                twig(a, b, r)
                continue
            # Overlap the tapered sections so no sky peeks through a bend.
            scale = end * 0.68 / math.dist(a, b)
            joint = tuple(v + scale * (v - u) for u, v in zip(a, b))
            limb(material, a, joint, r, end, 5 if r > 0.13 else 3)
            if math.hypot(b[0] - a[0], b[2] - a[2]) > 0.48 and b[1] - a[1] < 0.87:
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
            r * 0.63,
        )

        # Split again partway up the shoot to break up the Y silhouette.
        x, y, z = bud = along(bend, tip, rng.uniform(0.36, 0.68))
        twig(bud, (x - side * 0.32, y + rng.uniform(0.09, 0.41), z + 0.13), r * 0.48)

    def tuft(material, center, radius, aspect):
        # Skew the tips and vary the pitch of the four sides. The small
        # outer sprays catch light independently of the main leaf masses.
        x, y, z = center
        h = radius * aspect
        phase = fringe.uniform(-0.53, 0.53)
        top = (x + radius * phase, y + h, z)
        bottom = (x - radius * phase * 0.61, y - h, z + radius * 0.18)
        rim = []
        for i in range(4):
            t = phase + i * math.pi / 2
            rim.append(
                (x + radius * math.cos(t), y + h * fringe.uniform(-0.43, 0.43), z + radius * math.sin(t))
            )
        for i in range(4):
            tri(material, top, rim[i], rim[i - 1])
            tri(material, bottom, rim[i - 1], rim[i])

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
            # Keep the flowering tree low and spreading. The maple has
            # taller, deeper lobes and shorter lateral shoots near the top.
            h = width * rng.uniform(0.57, 0.82) * (1 if crab else 1.28)
            crown(leaves, tip, (width * 0.8, h, width * 0.76), rng, 6)
            for sign in (-1, 1):
                s = width * tips.uniform(0.31, 0.52)
                u = tx + sign * width * tips.uniform(0.43, 0.59)
                v = y + h * tips.uniform(-0.49, 0.57)
                w = tz + width * tips.uniform(0.14, 0.4)
                if abs(u) < 8 + s:
                    continue
                tuft(leaves, (u, v, w), s, tips.uniform(0.69, 1.14))
                # A few broken edges and hanging tips around each lobe.
                end = u + sign * s * 0.57
                if abs(end) > 8 + s * 0.64:
                    tuft(leaves, (end, v - s * 0.33, w + 0.07), s * 0.62, tips.uniform(0.51, 1.06))
            if crab:
                # Drifts of flowers along the outer edges of the branches.
                # Each sweeps across the front of a lobe, rising then dipping.
                rise = tips.uniform(-0.26, 0.24)
                for i in (-1, 0, 1):
                    u = tx + i * width * 0.46
                    v = y + h * (0.64 - abs(i) * 0.28 + i * rise)
                    w = tz + width * (0.66 - abs(i) * 0.18)
                    s = width * tips.uniform(0.28, 0.49)
                    if abs(u) < 8 + s * 1.16:
                        continue
                    tuft("blossom", (u, v, w), s, 0.72)
                    for sign in (-1, 1):
                        pos = (u + sign * s * 0.68, v + s * tips.uniform(-0.41, 0.51), w + s * 0.29)
                        tuft("blossom", pos, s * tips.uniform(0.31, 0.48), 0.96)

        cluster(stem[-1][0], 0.91)
        for index, elbow, bend, tip, spur, width in branches:
            a = stem[index][0]
            b, c, d, e = (point(*p) for p in (elbow, bend, tip, spur))
            bough("trunk", [(a, 0.083), (b, 0.067), (c, 0.043), (d, 0)])
            bud = along(c, d, 0.53)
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
            # A third, shorter shoot reaches sideways below the main canopy.
            side = math.copysign(1, c[0] - x)
            reach = min(0.78, abs(c[0]) - 8.39)
            shoot = (c[0] + side * reach, c[1] + tips.uniform(0.29, 0.73), c[2] + 0.26)
            fork(c, along(c, shoot, 0.52), shoot, 0.04)
            tuft(leaves, shoot, 0.31 * width, fringe.uniform(0.66, 1.12))
            cluster(d, width)
            cluster(e, width * rng.uniform(0.61, 0.81))
            crown("canopy_fill", c, (width * 0.77, width * 0.64, width * 0.84), rng, 5)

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
            (3, (0.52, 3.53, 0.68), (1.14, 3.92, 0.98), (0.87, 4.7, 1.49), (0.16, 4.04, 1.86), 0.89),
            (4, (-0.83, 4.25, -0.4), (-1.07, 5.02, -0.93), (-1.39, 5.65, -0.59), (-1.72, 4.72, -1.1), 0.99),
            (4, (0.37, 4.28, -0.71), (0.34, 5, -1.47), (0.68, 5.68, -1.31), (1.26, 4.85, -1.11), 1.08),
            (5, (-0.42, 5.09, 0.46), (-0.86, 5.37, 0.72), (-0.64, 6.14, 0.89), (-1.31, 5.14, 1.16), 1.01),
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
            s = rng.uniform(0.52, 0.79)
            crown("canopy_birch", c, (s, s * 1.21, s), rng, 5)
            # Small pendant sprays on the ends of the paper birch branches.
            for j in (-1, 1):
                tuft("canopy_birch", (c[0] + j * 0.54 * s, c[1] - 0.39 * s, c[2] + 0.24), 0.45 * s, 1.42)
            if i < 2:
                tuft("canopy_birch", b, s * 0.49, 1.47)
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
        mx, my, mz = x + 0.49 * length * dx, y + 0.69 * rise + 0.65 * width, z + 0.49 * length * dz
        tip = (x + length * dx, y + rise, z + length * dz)
        left = (mx - width * dz, my + 0.32 * width, mz + width * dx)
        right = (mx + width * dz, my - 0.32 * width, mz - width * dx)
        blade("bed", base, left, tip, right)

    def spray(a, b, count):
        # Alternate leaves around the shoot, tapering toward the tip.
        phase = between(0, math.tau)
        for j in range(count):
            t = (j + 1) / count
            size = between(0.14, 0.21) * (1.13 - 0.32 * t)
            rise = size * (between(-0.6, 0.35) + 0.4 * t)
            leaf(along(a, b, t), phase + 2.4 * j, size, rise, size * 0.32)

    def fruit(a, b, count):
        # Berries sit tight against the stem in the leaf axils.
        side = rng.choice((-1, 1))
        for j in range(count):
            t = 0.29 + 0.6 * j / (count - 1)
            x, y, z = along(a, b, t)
            r = between(0.028, 0.037)
            x += side * r * 0.53
            z += r * 0.34
            # Turn an octahedron face forward for a rounder silhouette.
            rim = []
            for k in range(6):
                a = math.pi * k / 3 + t
                depth = 0.69 if k % 2 == 0 else -0.69
                rim.append((x + r * math.cos(a), y + r * math.sin(a), z + r * depth))
            tri("bush_berries", rim[0], rim[2], rim[4])
            tri("bush_berries", rim[5], rim[3], rim[1])
            for k in range(6):
                a, b, c = rim[k - 2], rim[k - 1], rim[k]
                if k % 2 == 0:
                    tri("bush_berries", a, b, c)
                else:
                    tri("bush_berries", c, b, a)
            side *= -1

    # Irregular canes rising from a common base. A short spur comes
    # forward from each fork while a longer twig reaches upward behind it.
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
        foot = (-3.53 + (x + 3.53) * 0.22, -0.01, between(-2.86, -2.56) - BORDER_DEPTH)
        fork = (x - sign * between(0.05, 0.14), y * between(0.58, 0.74), z - 0.26)
        u, v, w = along(foot, fork, 0.49)
        elbow = (u + between(-0.09, 0.09), v + 0.04, w - 0.07)
        limb("trunk", foot, elbow, 0.031, 0.022, 4)
        limb("trunk", elbow, fork, 0.024, 0.015, 3)

        spur = (x, y, z)
        bud = (x + sign * between(0.02, 0.1), y + between(0.04, 0.065), z + 0.07)
        whip = (x - sign * 0.17, y + between(-0.06, 0.04), z - 0.32)
        tip = (whip[0] + sign * 0.09, whip[1] + between(0.065, 0.12) * (1.52 - y), z - 0.36)
        limb("trunk", fork, spur, 0.014, 0.008, 3)
        limb("trunk", spur, bud, 0.009, 0.002, 3)
        limb("trunk", fork, whip, 0.016, 0.009, 3)
        limb("trunk", whip, tip, 0.01, 0.003, 3)
        limb("trunk", along(fork, whip, 0.65), (whip[0] - sign * 0.1, whip[1], z - 0.43), 0.008, 0.002, 3)
        side = (x - sign * 0.03, y * 0.66, z - 0.41)
        end = (x + sign * 0.005, y * 0.79, z - 0.58)
        limb("trunk", elbow, side, 0.016, 0.009, 3)
        limb("trunk", side, end, 0.01, 0.002, 3)

        snow = (fork[0], fork[1] + 0.014, fork[2])
        limb("branch_snow", snow, along(snow, spur, 0.67), 0.027, 0.009, 3)
        fruit(fork, spur, 3 + i % 2)
        fruit(whip, tip, 2)
        if i % 3:
            fruit(side, end, 2)
        # A shadowed heart of overlapping foliage behind the fine sprays.
        crown("bed", fork, (spread, 0.74 * spread, 0.24), rng, 5)
        spray(fork, spur, 6)
        spray(spur, bud, 3)
        spray(fork, whip, 4)
        spray(whip, tip, 3)
        spray(side, end, 3)
    for x, y, z, r in (
        (-4, 0.31, -2.66, 0.31),
        (-3.62, 0.47, -2.78, 0.42),
        (-3.47, 0.28, -2.44, 0.35),
        (-3.05, 0.35, -2.73, 0.33),
    ):
        crown("bed", (x, y, z - BORDER_DEPTH), (r, r * 0.66, r * 0.73), rng, 5)
        spray((x, y, z - BORDER_DEPTH + r * 0.54), (x + 0.05, y - 0.04, z - BORDER_DEPTH + r), 4)

    rng.seed(468)

    def flower(x, y, z, radius, yaw, tilt, sunflower=False):
        z -= BORDER_DEPTH
        base = (max(2.67, x + between(-0.12, 0.12)), -0.01, z + between(-0.09, 0.09))
        head = (x, y, z)
        bend = (x - 0.07 * math.sin(yaw), 0.77 * y, z - 0.06)
        limb("bed", base, bend, 0.017 if sunflower else 0.011, 0.01, 3)
        limb("bed", bend, head, 0.011, 0.007, 3)
        for j in range(5 if sunflower else 3):
            leaf(
                along(base, bend, 0.23 + 0.18 * j),
                j * 2.4 + x,
                radius * between(1, 1.48),
                between(0.025, 0.14),
                radius * (0.48 if sunflower else 0.36),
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
            curl = 0.05 if sunflower else -0.17
            depth = between(0.09, 0.26) if sunflower else between(-0.57, -0.36)
            end = point(a, between(0.90, 1.04), depth)
            left = point(a - step * 0.48, 0.73, curl)
            right = point(a + step * 0.48, 0.73, curl)
            blade("petals" if sunflower else "flowers", head, left, end, right)
        if sunflower:
            ball("bed", head, (0.03, 0.04, 0.027))
            for a in (-0.55, 3.92):
                leaf(along(bend, head, 0.72), a, 0.093, 0.12, 0.036)
        else:
            ball("flowers", head, (radius * 0.25,) * 3)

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
    if count > 18000 or len(batches) > 24:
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
