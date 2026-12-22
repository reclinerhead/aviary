"""Build the feeder scene's songbird (#725) and export it as a .glb.

    blender --background --python tools/blender/bird.py -- \
        --out web/public/models/songbird.glb

A desk-machine tool: no box runs it, because the exported model is committed.
Everything here is generated from the numbers below, so the model rebuilds
the same way every time and a change to the bird is a change to this file.

The bird is RIGID PARTS, not a skinned mesh: no armature, no weights, no
keyframes. Each part is its own node with its origin at its joint, parented
so a rotation carries what hangs off it, and the browser animates the nodes
in code (web/components/feederStage.ts):

    bird                    the perch point, under the feet
      body                  pitches about its middle
        head                turns and nods about the neck
          beak_upper
          beak_lower        opens about the gape; the clip's loudness drives it
          crest             hidden unless the species has one
        tail                fans down about the rump
        wing_L_1            flaps and folds about the shoulder
          wing_L_2          ... and about the wrist
        wing_R_1
          wing_R_2
      leg_L                 tucks back in flight
      leg_R

Colour is by NAMED MATERIAL, one flat colour each. The names are the contract
with web/lib/feederSpecies.ts, which recolours them per species: back,
breast, belly, crown, cheek, throat, eye, beak, crest, wing, wingtip, tail,
tailtip, leg. The colours here are only the plain bird's. Two materials are
not a species' choice: `glint`, the light in the eye, and `wingedge`, the
pale edging on the wing feathers, which the scene works out from the
species' wing colour.

MARKS (#801) are what a flat colour per region cannot say: an eye stripe, a
nape patch, spots on the wing. Each is its own material, `mark_<name>`
(MARKS below), and its own geometry lying a hair proud of the part it
marks, in that part's mesh, so it moves with it. The scene hides every
mark and shows the ones a species names, in the colour it gives. On the
head and body a mark is cut from the hull's own facets (Mesh.overlay), so
it stays as flat as the facet under it; on the wings and tail it is a
thin plate a step thicker than the one it lies on.

Blender is Z up and this bird faces -Y, so in the exported file (Y up) it
faces +Z with its left wing toward +X.
"""

import argparse
import math
import os
import sys

import bpy

# One flat colour per region: the plain bird, before any species recolours it.
MATERIALS = {
    "back": (0.45, 0.36, 0.27),
    "breast": (0.80, 0.72, 0.62),
    "belly": (0.86, 0.82, 0.76),
    "crown": (0.40, 0.31, 0.23),
    "cheek": (0.74, 0.66, 0.56),
    "throat": (0.84, 0.78, 0.70),
    "eye": (0.03, 0.03, 0.03),
    "glint": (0.95, 0.95, 0.95),
    "beak": (0.30, 0.27, 0.24),
    "crest": (0.40, 0.31, 0.23),
    "wing": (0.36, 0.29, 0.22),
    "wingtip": (0.26, 0.21, 0.17),
    "wingedge": (0.62, 0.55, 0.46),
    "tail": (0.33, 0.27, 0.21),
    "tailtip": (0.26, 0.21, 0.17),
    "leg": (0.32, 0.26, 0.22),
}

# The marks, in the order the looks table writes them: the contract with
# web/lib/feederSpecies.ts's MARKS and tools/feeder_looks.py's MARKS
# (test_feeder_looks.py holds the three together). The material is
# "mark_" + the name. The colours are only what Blender shows; no bird
# wears a mark its species did not colour.
MARK_PREFIX = "mark_"
MARKS = {
    "eyestripe": (0.08, 0.08, 0.09),
    "eyebrow": (0.95, 0.94, 0.90),
    "moustache": (0.08, 0.08, 0.09),
    "eyering": (0.95, 0.94, 0.90),
    "crownstripe": (0.95, 0.94, 0.90),
    "forehead": (0.78, 0.13, 0.16),
    "frontlet": (0.08, 0.08, 0.09),
    "nape": (0.78, 0.13, 0.16),
    "bib": (0.08, 0.08, 0.09),
    "backstripe": (0.95, 0.94, 0.90),
    "backbars": (0.08, 0.08, 0.09),
    "rump": (0.95, 0.94, 0.90),
    "flanks": (0.72, 0.36, 0.16),
    "streaks": (0.30, 0.22, 0.16),
    "spots": (0.08, 0.08, 0.09),
    "wingbars": (0.95, 0.94, 0.90),
    "wingspots": (0.95, 0.94, 0.90),
    "wingpatch": (0.78, 0.13, 0.16),
    "tailsides": (0.95, 0.94, 0.90),
}

# How far a mark cut from a hull stands off it, and how much further each
# layer stands off the one below where two marks cross (an eye ring over an
# eye stripe). Small against a facet, so the mark reads as paint, not as a
# shell; the scene also draws marks with a depth offset.
MARK_LIFT = 0.0035
MARK_LAYER = 0.0015
# How finely a facet is cut before a mark's edge is traced across it.
MARK_CUTS = 5


# The bird's "resolution": how many flat facets go round the body and the
# head, and how many rings each stretch between two cross-sections is cut
# into along the bird's length. Raise them for a rounder bird, lower for a
# chunkier one. The look stays faceted either way; nothing is smooth-shaded.
BODY_SIDES = 20
HEAD_SIDES = 16
LENGTH_STEPS = 2


def refine(stations, steps):
    """Cut each stretch between cross-sections into `steps`, along a smooth
    curve through them (Catmull-Rom), so more rings means rounder, not just
    more facets on the same corners. The two end points stay points."""
    if steps <= 1:
        return list(stations)
    n = len(stations)
    out = []
    for i in range(n - 1):
        p0 = stations[max(0, i - 1)]
        p1, p2 = stations[i], stations[i + 1]
        p3 = stations[min(n - 1, i + 2)]
        for k in range(steps):
            t = k / steps
            if k == 0:
                out.append(tuple(p1))
                continue
            point = []
            for a, b, c, d in zip(p0, p1, p2, p3):
                v = 0.5 * (
                    2 * b
                    + (c - a) * t
                    + (2 * a - 5 * b + 4 * c - d) * t * t
                    + (3 * b - a - 3 * c + d) * t * t * t
                )
                point.append(v)
            # A radius never dips below nothing beside a pointed end.
            for r in range(2, len(point)):
                point[r] = max(point[r], 0.01)
            out.append(tuple(round(v, 6) for v in point))
    out.append(tuple(stations[-1]))
    return out


class Mesh:
    """Vertices and faces gathered shape by shape, each face with a material."""

    def __init__(self):
        self.verts = []
        self.faces = []
        self.mats = []

    def face(self, points, material):
        start = len(self.verts)
        self.verts.extend(points)
        self.faces.append(tuple(range(start, start + len(points))))
        self.mats.append(material)

    def loft(self, stations, sides, material, *, offset=0.5):
        """A closed hull through cross-sections along Y, nose to tail.

        Each station is (y, z, rx, rz): an ellipse of `sides` points centred
        at height z. Set offset=0 to put a vertex on the spine for a UV
        seam, instead of a face there. A fifth station number makes it
        egg-shaped: rz is then the
        radius above the centre and the fifth the radius below (a flatter
        crown over a fuller chin). A zero radius closes the hull to a point.
        `material` is a name, or a function of a face's centre (x, y, z)
        returning one.
        """
        rings = []
        for y, z, rx, rz, *rest in refine(stations, LENGTH_STEPS):
            down = rest[0] if rest else rz
            if rx == 0 and rz == 0:
                rings.append([(0.0, y, z)])
                continue
            ring = []
            for i in range(sides):
                a = 2 * math.pi * (i + offset) / sides
                c = math.cos(a)
                ring.append((rx * math.sin(a), y, z + (rz if c > 0 else down) * c))
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                if len(a) == 1:
                    pts = [a[0], b[j], b[i]]
                elif len(b) == 1:
                    pts = [a[i], a[j], b[0]]
                else:
                    pts = [a[i], a[j], b[j], b[i]]
                self._add(pts, material)

    def plate(self, outline, thickness, material):
        """A thin slab: `outline` is (x, y) points, in either direction round."""
        area = sum(
            x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(outline, outline[1:] + outline[:1])
        )
        if area < 0:
            # Wound so that every face looks outward, whichever way it came.
            outline = outline[::-1]
        h = thickness / 2
        top = [(x, y, h) for x, y in outline]
        bottom = [(x, y, -h) for x, y in outline]
        self._add(top, material)
        self._add(bottom[::-1], material)
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            self._add([bottom[i], bottom[j], top[j], top[i]], material)

    def box(self, lo, hi, material):
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        c = [
            (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
            (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1),
        ]
        for quad in (
            (3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4),
            (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
        ):
            self._add([c[i] for i in quad], material)

    def spindle(self, start, end, radius, tip, material, sides=6):
        """Tapered shaft between joints, also used for the toes."""
        from mathutils import Vector
        axis = (Vector(end) - Vector(start)).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        rings = []
        for centre, r in [(start, radius), (end, tip)]:
            rings.append([tuple(Vector(centre) + r * (u * math.cos(a) + v * math.sin(a)))
                          for a in (math.tau * i / sides for i in range(sides))])
        a, b = rings
        self.face(a[::-1], material)
        self.face(b, material)
        for i in range(sides):
            self.face([a[i-1], a[i], b[i], b[i-1]], material)

    def gem(self, centre, radii, material):
        """An octahedron: the eye."""
        cx, cy, cz = centre
        rx, ry, rz = radii
        px, nx = (cx + rx, cy, cz), (cx - rx, cy, cz)
        py, ny = (cx, cy + ry, cz), (cx, cy - ry, cz)
        pz, nz = (cx, cy, cz + rz), (cx, cy, cz - rz)
        for tri in (
            (px, py, pz), (py, nx, pz), (nx, ny, pz), (ny, px, pz),
            (py, px, nz), (nx, py, nz), (ny, nx, nz), (px, ny, nz),
        ):
            self._add(list(tri), material)

    def overlay(self, hull, field, material, layer=0, cuts=MARK_CUTS):
        """A mark on `hull`: the part of its surface where field(x, y, z)
        is positive, lifted a hair off it.

        Every facet is cut into a grid of small cells and the mark's edge
        is traced across them where the field crosses nothing, so the edge
        is smooth at any facet count and the mark lies as flat as the
        facet under it. Cells wholly inside are joined into rectangles.

        NO CRACKS. A mark must be one skin or the colour under it shows
        through as hairlines. So a point is lifted along a direction that
        depends only on where it is (the hull's corner normals, blended
        across the facet), which lifts a point on an edge the same way
        from both facets; every point is shared by position; and a joined
        rectangle keeps the grid's points along its sides, so no face
        ends halfway along its neighbour's edge."""
        lift = MARK_LIFT + layer * MARK_LAYER
        corner = {}
        for face in hull.faces:
            pts = [hull.verts[i] for i in face]
            n = _normal(pts)
            for p in pts:
                acc = corner.setdefault(_key(p), [0.0, 0.0, 0.0])
                for k in range(3):
                    acc[k] += n[k]
        seen = {}

        def put(poly):
            ids = []
            for p in poly:
                key = _key(p)
                if key not in seen:
                    length = math.sqrt(sum(c * c for c in p[3:])) or 1.0
                    seen[key] = len(self.verts)
                    self.verts.append(tuple(p[k] + lift * p[3 + k] / length for k in range(3)))
                if seen[key] not in ids:
                    ids.append(seen[key])
            if len(ids) >= 3:
                self.faces.append(tuple(ids))
                self.mats.append(material)

        def value(p):
            return field(p[0], p[1], p[2])

        for face in hull.faces:
            # Each point carries its lift direction with it: x, y, z, then
            # the normal, blended like the position.
            pts = [tuple(hull.verts[i]) + tuple(corner[_key(hull.verts[i])]) for i in face]
            if len(pts) == 4:
                at = _quad_points(pts, cuts)
                inside = [[value(at[i][j]) for j in range(cuts + 1)] for i in range(cuts + 1)]
                if all(v <= 0 for row in inside for v in row):
                    continue
                whole = [
                    [
                        min(inside[i][j], inside[i + 1][j], inside[i][j + 1], inside[i + 1][j + 1]) >= 0
                        for j in range(cuts)
                    ]
                    for i in range(cuts)
                ]
                # Cells wholly inside, joined into the fewest rectangles:
                # runs along a row, and a run repeated in the next row
                # grows the rectangle instead of starting one.
                growing = {}
                for i in range(cuts + 1):
                    runs, j = set(), 0
                    while i < cuts and j < cuts:
                        if not whole[i][j]:
                            j += 1
                            continue
                        k = j
                        while k < cuts and whole[i][k]:
                            k += 1
                        runs.add((j, k))
                        j = k
                    for j, k in [r for r in growing if r not in runs]:
                        i0 = growing.pop((j, k))
                        put(
                            [at[a][j] for a in range(i0, i)]
                            + [at[i][b] for b in range(j, k)]
                            + [at[a][k] for a in range(i, i0, -1)]
                            + [at[i0][b] for b in range(k, j, -1)]
                        )
                    for r in runs:
                        growing.setdefault(r, i)
                for i in range(cuts):
                    for j in range(cuts):
                        if whole[i][j]:
                            continue
                        for tri in (
                            ((i, j), (i + 1, j), (i + 1, j + 1)),
                            ((i, j), (i + 1, j + 1), (i, j + 1)),
                        ):
                            values = [inside[a][b] for a, b in tri]
                            if max(values) > 0:
                                put(_clip([at[a][b] for a, b in tri], values))
                continue
            for tri in _grid(pts, cuts):
                values = [value(p) for p in tri]
                if max(values) > 0:
                    put(tri if min(values) >= 0 else _clip(tri, values))

    def _add(self, pts, material):
        if callable(material):
            n = len(pts)
            centre = tuple(sum(p[k] for p in pts) / n for k in range(3))
            material = material(centre)
        self.face(pts, material)

    def mirrored(self):
        """The same shape across the YZ plane (the other wing, the other leg)."""
        out = Mesh()
        for face, mat in zip(self.faces, self.mats):
            pts = [self.verts[i] for i in face]
            out.face([(-x, y, z) for x, y, z in pts][::-1], mat)
        return out


def _normal(pts):
    """A face's unit normal (Newell's method: a quad need not be flat)."""
    n = [0.0, 0.0, 0.0]
    for (x0, y0, z0), (x1, y1, z1) in zip(pts, pts[1:] + pts[:1]):
        n[0] += (y0 - y1) * (z0 + z1)
        n[1] += (z0 - z1) * (x0 + x1)
        n[2] += (x0 - x1) * (y0 + y1)
    length = math.sqrt(sum(c * c for c in n)) or 1.0
    return tuple(c / length for c in n)


def _key(p):
    """A point's place, rounded: two points this close are one point."""
    return (round(p[0], 6), round(p[1], 6), round(p[2], 6))


def _mix(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def _quad_points(pts, cuts):
    """A quad's grid of points, `cuts` cells to an edge: [i][j] runs from
    its first corner toward its second (i) and toward its fourth (j)."""
    a, b, c, d = pts
    return [
        [_mix(_mix(a, b, i / cuts), _mix(d, c, i / cuts), j / cuts) for j in range(cuts + 1)]
        for i in range(cuts + 1)
    ]


def _grid(pts, cuts):
    """A triangle as small triangles, `cuts` to an edge, wound the way the
    face is."""
    a, b, c = pts

    def at(i, j):
        return _mix(_mix(a, b, i / cuts), _mix(a, c, i / cuts), j / i if i else 0.0)

    out = []
    for i in range(cuts):
        for j in range(i + 1):
            out.append((at(i, j), at(i + 1, j), at(i + 1, j + 1)))
            if j < i:
                out.append((at(i, j), at(i + 1, j + 1), at(i, j + 1)))
    return out


def _clip(tri, values):
    """The part of a triangle where a field, given at its corners, is
    positive: the corners kept, and the points where an edge crosses."""
    out = []
    for i in range(3):
        p, q = tri[i], tri[(i + 1) % 3]
        fp, fq = values[i], values[(i + 1) % 3]
        if fp >= 0:
            out.append(p)
        if (fp >= 0) != (fq >= 0):
            out.append(_mix(p, q, fp / (fp - fq)))
    return out


def make_materials():
    out = {}
    colours = dict(MATERIALS)
    colours.update({MARK_PREFIX + name: rgb for name, rgb in MARKS.items()})
    for name, (r, g, b) in colours.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (r, g, b, 1.0)
        bsdf.inputs["Roughness"].default_value = 1.0
        bsdf.inputs["Metallic"].default_value = 0.0
        out[name] = m
    return out


def make_object(name, mesh, location, parent, materials):
    """One part: a node at its joint, holding `mesh` (or nothing)."""
    data = None
    if mesh is not None:
        data = bpy.data.meshes.new(name)
        data.from_pydata(mesh.verts, [], mesh.faces)
        used = sorted(set(mesh.mats))
        for mat in used:
            data.materials.append(materials[mat])
        for poly, mat in zip(data.polygons, mesh.mats):
            poly.material_index = used.index(mat)
            poly.use_smooth = False
        # Shared 512px plumage layout (see blue_jay.py). Both sides use
        # the same paint. Blender's UV origin is the lower left.
        uv = data.uv_layers.new(name="Plumage")
        for loop in data.loops:
            x, y, z = mesh.verts[loop.vertex_index]
            if name == "head":
                u, v = 180 + 540*y, 180 - 600*z
            elif name == "body":
                u, v = 374 + 255*y, 128 - 420*z
            elif name.startswith("wing_"):
                span = abs(x) + (0.4 if name.endswith("_2") else 0)
                u, v = 14 + 235*span, 337 + 430*y
            elif name == "tail":
                u, v = 384 + 690*x, 276 + 373*y
            else:
                continue
            uv.data[loop.index].uv = (u / 512, 1 - v / 512)
        data.update()
    obj = bpy.data.objects.new(name, data)
    obj.location = location
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


def body_mesh():
    def region(c):
        _, y, z = c
        if z > 0.03:
            return "back"
        return "breast" if y < 0.02 else "belly"

    m = Mesh()
    m.loft(
        [
            # The shoulders stand high, so the head sits into the body with
            # no neck showing, and the rump runs out long toward the tail.
            (-0.40, 0.05, 0, 0),
            (-0.36, 0.05, 0.10, 0.11),
            (-0.29, 0.04, 0.18, 0.19),
            (-0.18, 0.015, 0.235, 0.24),
            (-0.05, -0.005, 0.25, 0.25),
            (0.08, 0.00, 0.235, 0.23),
            (0.20, 0.025, 0.19, 0.18),
            (0.31, 0.055, 0.13, 0.12),
            (0.41, 0.08, 0.07, 0.06),
            (0.49, 0.10, 0, 0),
        ],
        BODY_SIDES,
        region,
    )
    body_marks(m)
    return m


def _mark(mesh, hull, name, field, layer=0):
    mesh.overlay(hull, field, MARK_PREFIX + name, layer)


def _hull_of(mesh):
    """The faces a mesh holds so far, as a hull for marks to be cut from."""
    hull = Mesh()
    hull.verts, hull.faces = list(mesh.verts), list(mesh.faces)
    return hull


def _round(y, x, z):
    """Where a point of the body is, going round it: 0 under the belly,
    a quarter turn (pi/2) at the side, in radians."""
    return math.atan2(abs(x), -(z - 0.02))


# Where the breast's streaks and spots run: lines along the body, this far
# round from the belly's midline, and the girth a radian is worth there.
BREAST_LINES = (0.20, 0.50, 0.80, 1.10, 1.38)
BREAST_GIRTH = 0.23


def body_marks(m):
    """The marks cut from the body's hull. Each field is positive inside
    its mark and falls to nothing at its edge; x is across, y runs back
    from the breast (about -0.40) to the rump (0.49), z is up."""
    hull = _hull_of(m)

    def bib(x, y, z):
        # A crescent on the chest, under the throat.
        return min(1 - (x / 0.105) ** 2 - ((z - 0.03) / 0.07) ** 2, -0.21 - y)

    def backstripe(x, y, z):
        return min(0.06 - abs(x), z - 0.03, y + 0.17, 0.27 - y)

    def backbars(x, y, z):
        beat = (y + 0.21) % 0.064
        return min(z - 0.085, 0.014 - abs(beat - 0.032), y + 0.21, 0.37 - y)

    def rump(x, y, z):
        return min(y - 0.21, z - 0.035)

    def flanks(x, y, z):
        # The sides, from under the wing down toward the belly.
        return min((_round(y, x, z) - 0.72) * BREAST_GIRTH, 0.03 - z, y + 0.27, 0.30 - y)

    def streaks(x, y, z):
        if z > 0.03 or not -0.37 < y < 0.16:
            return -1.0
        a = _round(y, x, z)
        best = -1.0
        for k, line in enumerate(BREAST_LINES):
            beat = (y + 0.40 + 0.055 * (k % 2)) % 0.11
            best = max(best, min(0.011 - abs(a - line) * BREAST_GIRTH, 0.036 - abs(beat - 0.045)))
        return best

    def spots(x, y, z):
        if z > 0.03 or not -0.37 < y < 0.18:
            return -1.0
        a = _round(y, x, z)
        best = -1.0
        for k, line in enumerate(BREAST_LINES):
            beat = (y + 0.40 + 0.0425 * (k % 2)) % 0.085
            best = max(best, 0.02 - math.hypot((a - line) * BREAST_GIRTH, beat - 0.0425))
        return best

    _mark(m, hull, "flanks", flanks)
    _mark(m, hull, "streaks", streaks, 1)
    _mark(m, hull, "spots", spots, 1)
    _mark(m, hull, "bib", bib, 2)
    _mark(m, hull, "backbars", backbars)
    _mark(m, hull, "backstripe", backstripe, 1)
    _mark(m, hull, "rump", rump, 2)


# The skull's middle, local to the neck joint: forward of it and a little up.
HEAD_Y, HEAD_Z = -0.09, 0.10
# Where the face ends and the beak begins, ahead of the skull's middle.
FACE_FRONT = 0.215


# The eye, from the skull's middle: out to the side, forward, and up.
EYE = (0.14, -0.095, 0.029)
# The frontlet mark, a rounded patch from the face back: how far back of
# the skull's middle it reaches (the face is at -FACE_FRONT) and how far
# to each side.
FRONTLET_BACK, FRONTLET_HALF = -0.15, 0.055


def _to_line(u, v, a, b):
    """How far (u, v) is from the stretch a to b, and how far along it."""
    du, dv = b[0] - a[0], b[1] - a[1]
    t = ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv)
    t = min(1.0, max(0.0, t))
    return math.hypot(u - a[0] - t * du, v - a[1] - t * dv), t


def head_marks(m):
    """The marks cut from the head's hull. Each field works in u, v: how far
    back of the skull's middle (the face is at -FACE_FRONT, the nape near
    0.2) and how far above it (the eye is at EYE)."""
    hull = _hull_of(m)
    eu, ev = EYE[1], EYE[2]
    beak = (-FACE_FRONT + 0.012, -0.012)

    def stripe_line(u):
        """The eye stripe's middle height and half-width at u: from the
        beak's root up through the eye, then level, widening, to the ear."""
        if u < eu:
            t = min(1.0, max(0.0, (u - beak[0]) / (eu - beak[0])))
            return beak[1] + (ev - beak[1]) * t, 0.010 + 0.018 * t
        t = min(1.0, (u - eu) / 0.22)
        return ev - 0.012 * t, 0.028 + 0.008 * t

    def eyestripe(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        mid, half = stripe_line(u)
        return min(half - abs(v - mid), 0.125 - u, abs(x) - 0.012)

    def eyebrow(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        mid, half = stripe_line(u)
        # It starts a little back from the beak, thin, and fills out over
        # the eye; in front it would close over the forehead.
        taper = min(1.0, max(0.0, (u - beak[0] - 0.035) / 0.07))
        wide = 0.004 + 0.012 * taper
        return min(wide - abs(v - (mid + half + wide + 0.003)), 0.135 - u, u - beak[0] - 0.03)

    def moustache(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        d, t = _to_line(u, v, (beak[0], -0.035), (0.03, -0.115))
        return min(0.012 + 0.012 * t - d, abs(x) - 0.02)

    def eyering(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        d = math.hypot(u - eu, v - ev)
        return min(d - 0.028, 0.044 - d, abs(x) - 0.05)

    def crownstripe(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        return min(0.036 - abs(x), v - 0.03, u + 0.175, 0.15 - u)

    def forehead(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        mid, half = stripe_line(u)
        return min(-0.075 - u, v - (mid + half + 0.002))

    def frontlet(x, y, z):
        # A small patch just above the beak's root, not reaching the eye:
        # a titmouse's black spot, where `forehead` would be a whole cap.
        u, v = y - HEAD_Y, z - HEAD_Z
        round_ = 1.0 - math.hypot(x / FRONTLET_HALF, (u + FACE_FRONT) / (FRONTLET_BACK + FACE_FRONT))
        return min(round_, v - beak[1] - 0.012)

    def nape(x, y, z):
        u, v = y - HEAD_Y, z - HEAD_Z
        return min(u - 0.085, v + 0.005, 0.118 - v, 0.135 - abs(x))

    _mark(m, hull, "nape", nape)
    _mark(m, hull, "forehead", forehead)
    _mark(m, hull, "frontlet", frontlet, 1)
    _mark(m, hull, "crownstripe", crownstripe, 1)
    _mark(m, hull, "eyebrow", eyebrow, 1)
    _mark(m, hull, "moustache", moustache, 1)
    _mark(m, hull, "eyestripe", eyestripe, 2)
    _mark(m, hull, "eyering", eyering, 3)


def head_mesh():
    """Not a ball: the crown is flatter than the chin is full, and the face
    draws forward to the beak, the way a songbird's does."""
    cy, cz = HEAD_Y, HEAD_Z

    def region(c):
        _, y, z = c
        # The cap comes down to the eye, and the cheek between cap and
        # throat narrows to nothing where the face meets the beak.
        open_ = min(1.0, max(0.0, (y - (cy - FACE_FRONT)) / 0.14))
        if z > cz - 0.02 + 0.04 * open_:
            return "crown"
        if y < cy - 0.02 and z < cz - 0.02 - 0.03 * open_:
            return "throat"
        return "cheek"

    m = Mesh()
    m.loft(
        [
            (cy - FACE_FRONT, cz - 0.02, 0, 0, 0),
            (cy - 0.19, cz - 0.02, 0.06, 0.05, 0.06),
            (cy - 0.14, cz - 0.01, 0.125, 0.10, 0.12),
            (cy - 0.06, cz, 0.175, 0.14, 0.165),
            (cy + 0.03, cz, 0.185, 0.15, 0.175),
            (cy + 0.11, cz - 0.005, 0.16, 0.135, 0.16),
            (cy + 0.17, cz - 0.02, 0.10, 0.09, 0.11),
            (cy + 0.20, cz - 0.02, 0, 0, 0),
        ],
        HEAD_SIDES,
        region,
    )
    head_marks(m)
    for side in (1, -1):
        # Domed eyes with a small catchlight facing forward.
        centre = (side * EYE[0], cy + EYE[1], cz + EYE[2])
        rings = []
        for t in (-0.9, -0.5, 0, 0.5, 0.9):
            r = 0.033 * math.sqrt(1 - t*t)
            rings.append([(centre[0] + r*math.cos(a), centre[1] + r*math.sin(a),
                           centre[2] + 0.033*t) for a in (i*math.tau/10 for i in range(10))])
        m.face(rings[0][::-1], "eye")
        m.face(rings[-1], "eye")
        for a, b in zip(rings, rings[1:]):
            for i in range(10):
                m.face([a[i-1], a[i], b[i], b[i-1]], "eye")
        m.gem((side * 0.165, cy - 0.114, cz + 0.041), (0.009, 0.009, 0.009), "glint")
    return m


def beak_mesh(length, depth):
    """Curved ridge and flat gape, hinged at the face."""
    m = Mesh()
    rings = []
    for y, w, h in [(0.064, 0.063, 1), (-length*0.42, 0.036, 0.71),
                    (-length, 0.003, 0.04)]:
        rings.append([(w*math.cos(a), y, depth*h*math.sin(a))
                      for a in (i*math.pi/4 for i in range(5))])
    for a, b in zip(rings, rings[1:]):
        for i in range(5):
            pts = [a[i-1], a[i], b[i], b[i-1]]
            m.face(pts if depth > 0 else pts[::-1], "beak")
    m.face(rings[0][::-1] if depth > 0 else rings[0], "beak")
    m.face(rings[-1] if depth > 0 else rings[-1][::-1], "beak")
    return m


def crest_mesh():
    m = Mesh()
    for i in range(-2, 3):
        x = i * 0.038
        tip = (x*1.2, 0.146 - abs(i)*0.026, 0.095 - abs(i)*0.022)
        base = [(x, -0.156, -0.032), (x+0.053, -0.045, -0.049),
                (x, 0.065, -0.079), (x-0.053, -0.045, -0.049)]
        for j in range(4):
            m.face([base[j-1], base[j], tip], "crest")
        m.face(base[::-1], "crest")
    return m


def feather(mesh, root, tip, width, height, material):
    """Overlapping vanes with a rounded end and a slight ridge."""
    x, y = root
    dx, dy = tip[0]-x, tip[1]-y
    k = width / math.hypot(dx, dy)
    outline = [(x + t*dx - w*dy*k, y + t*dy + w*dx*k)
               for t, w in [(0,-0.5), (0.65,-1), (0.95,-0.68), (1,0),
                            (0.95,0.68), (0.65,1), (0,0.5)]]
    edge = [(a,b,height) for a,b in outline]
    for i in range(len(edge)):
        for side in (1, -1):
            centre = (x+dx*0.58, y+dy*0.58, height + side*0.014)
            pts = [edge[i-1], edge[i], centre]
            mesh.face(pts if side > 0 else pts[::-1], material)


def strip(mesh, x0, x1, y_in, y_out, width, thickness, material):
    """A feather's pale edge: a narrow band along the span from (x0, y_in)
    to (x1, y_out), a little thicker than the wing so it stands proud of
    both faces."""
    h = width / 2
    mesh.plate(
        [(x0, y_in - h), (x0, y_in + h), (x1, y_out + h), (x1, y_out - h)],
        thickness,
        material,
    )


# Where the flight feathers' pale edges run, as distances back from the
# shoulder line, and where the covert row ends in its pale bar.
COVERT_EDGE = 0.02


def wing_meshes():
    inner, outer = Mesh(), Mesh()
    # The broad secondaries trail the arm. The primaries radiate from
    # the wrist, so the entire fan follows its bend on recovery.
    for i in range(7):
        feather(inner, (0.012+i*0.052, -0.045),
                (0.055+i*0.064, 0.309-0.006*(i-3)**2), 0.057, i*0.003, "wing")
    for i, tip in enumerate([(0.105,0.29), (0.205,0.3), (0.303,0.29),
                             (0.389,0.263), (0.46,0.221), (0.52,0.156),
                             (0.55,0.084), (0.526,0.014), (0.45,-0.045)]):
        feather(outer, (0,0.114-i*0.025), tip, 0.061, (8-i)*0.0025, "wingtip")
    for mesh, end in [(inner, 0.405), (outer, 0.225)]:
        count = 6 if mesh is inner else 3
        for i in range(count):
            x = end*i/count
            feather(mesh, (x,-0.09), (x+0.085,0.107), 0.066, 0.034+i*0.002, "wing")
            feather(mesh, (x,-0.085), (x+0.082,0.113), 0.059, 0.03+i*0.002, "wingedge")
    # Centre the mark plates on the raised vanes. Both sides show in flight.
    starts = [len(mesh.verts) for mesh in (inner, outer)]
    wing_marks(inner, outer)
    for mesh, start in zip((inner, outer), starts):
        for i in range(start, len(mesh.verts)):
            x, y, z = mesh.verts[i]
            mesh.verts[i] = (x, y, z + 0.04 if z > 0 else z - 0.005)
    return inner, outer


def wing_marks(inner, outer):
    """The wing's marks: plates a step thicker than what they lie on, so
    they show on both faces of the wing."""
    # The patch is the shoulder: the coverts nearest the body.
    inner.plate(
        [(0.06, -0.11), (0.0, -0.05), (0.0, COVERT_EDGE + 0.026), (0.21, COVERT_EDGE + 0.026), (0.24, -0.10)],
        0.042,
        MARK_PREFIX + "wingpatch",
    )
    # Two bars: the pale tips of two rows of coverts. A covert row runs
    # out along the span, parallel to the leading edge, so on the folded
    # wing the bars lie along the bird, one above the other, the way they
    # show on a goldfinch or a sparrow. (Bars across the span would stand
    # upright on the folded wing, which no bird has.) The lower bar, the
    # greater coverts', is the longer: it runs on past the wrist.
    bars = MARK_PREFIX + "wingbars"
    strip(inner, 0.0, 0.40, COVERT_EDGE + 0.006, COVERT_EDGE + 0.006, 0.036, 0.05, bars)
    strip(outer, 0.0, 0.16, COVERT_EDGE + 0.006, COVERT_EDGE - 0.002, 0.034, 0.046, bars)
    strip(inner, 0.05, 0.40, -0.052, -0.048, 0.03, 0.05, bars)
    # Spots in rows across the flight feathers, each row set off from the
    # last, closing up toward the tip as the feathers do.
    spots = MARK_PREFIX + "wingspots"
    rows = (0.072, 0.124, 0.178, 0.228)
    for r, y in enumerate(rows):
        for i in range(6):
            x = 0.035 + 0.066 * i + (0.033 if r % 2 else 0.0)
            # The last row lies on the notched trailing edge: only where
            # there is feather under it.
            if x > 0.385 or (y > 0.2 and (x < 0.05 or 0.1 < x < 0.14 or 0.22 < x < 0.27 or x > 0.35)):
                continue
            inner.plate(
                [(x - 0.019, y - 0.015), (x - 0.019, y + 0.015), (x + 0.019, y + 0.015), (x + 0.019, y - 0.015)],
                0.027,
                spots,
            )
    for r, y in enumerate(rows[:3]):
        for i in range(6):
            x = 0.03 + 0.066 * i + (0.033 if r % 2 else 0.0)
            if x > 0.40:
                continue
            # The rows draw together toward the tip, with the feathers.
            at = y + (0.063 + (y - 0.02) * 0.33 - y) * (x / 0.47)
            outer.plate(
                [(x - 0.018, at - 0.012), (x - 0.018, at + 0.012), (x + 0.018, at + 0.012), (x + 0.018, at - 0.012)],
                0.023,
                spots,
            )


def tail_mesh():
    m = Mesh()
    for i in range(-3, 4):
        y = 0.57 - abs(i)*0.019
        z = -abs(i)*0.005
        feather(m, (i*0.015,-0.023), (i*0.034,y), 0.032, z, "tailtip")
        feather(m, (i*0.015,-0.023), (i*0.032,y-0.056), 0.033, z+0.005, "tail")
    # The outer feathers, one each side, a step thicker than the tail.
    for side in (1, -1):
        m.plate(
            [(side * 0.036, 0.0), (side * 0.07, -0.02), (side * 0.11, 0.40), (side * 0.115, 0.52),
             (side * 0.07, 0.505)],
            0.062,
            MARK_PREFIX + "tailsides",
        )
    return m


def leg_mesh():
    m = Mesh()
    ankle = (0, 0.053, -0.044)
    ball = (0, -0.014, -0.147)
    m.spindle((0,0,0.08), ankle, 0.021, 0.016, "leg")
    m.spindle(ankle, ball, 0.016, 0.012, "leg")
    for x, y in [(-0.045,-0.096), (0,-0.12), (0.05,-0.09), (0,0.06)]:
        joint = (x*0.8, y*0.8, -0.143)
        m.spindle(ball, joint, 0.012, 0.009, "leg", 5)
        m.spindle(joint, (x,y,-0.17), 0.009, 0.002, "leg", 5)
    return m


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()

    bird = make_object("bird", None, (0, 0, 0), None, mats)
    # The body's middle stands this far above the perch.
    body = make_object("body", body_mesh(), (0, 0, 0.38), bird, mats)

    head = make_object("head", head_mesh(), (0, -0.25, 0.12), body, mats)
    # Both halves turn about the same gape.
    gape = (0, HEAD_Y - FACE_FRONT + 0.03, HEAD_Z - 0.02)
    make_object("beak_upper", beak_mesh(0.153, 0.054), gape, head, mats)
    make_object("beak_lower", beak_mesh(0.143, -0.037), gape, head, mats)
    make_object("crest", crest_mesh(), (0, 0.0, HEAD_Z + 0.15), head, mats)

    make_object("tail", tail_mesh(), (0, 0.40, 0.09), body, mats)

    inner, outer = wing_meshes()
    shoulder = (0.155, -0.13, 0.112)
    wing_l = make_object("wing_L_1", inner, shoulder, body, mats)
    make_object("wing_L_2", outer, (0.40, 0, 0), wing_l, mats)
    wing_r = make_object(
        "wing_R_1", inner.mirrored(), (-shoulder[0], shoulder[1], shoulder[2]), body, mats
    )
    make_object("wing_R_2", outer.mirrored(), (-0.40, 0, 0), wing_r, mats)

    leg = leg_mesh()
    make_object("leg_L", leg, (0.085, 0.06, 0.17), bird, mats)
    make_object("leg_R", leg.mirrored(), (-0.085, 0.06, 0.17), bird, mats)


def export(path, normals=True, texcoords=False, extras=False):
    """Write the scene as a .glb. `normals=False` leaves the normals out:
    the scene shades every face flat from the face itself and never reads
    them, and without them the points a mark's small faces share are
    written once, which is most of the songbird's file."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=normals,
        export_texcoords=texcoords,
        export_extras=extras,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", required=True, help="where to write the .glb")
    args = parser.parse_args(argv)
    build()
    export(args.out, normals=False, texcoords=True)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
