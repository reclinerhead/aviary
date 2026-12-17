"""Build the feeder scene's songbird (#725) and export it as a .glb.

    blender --background --python tools/blender/bird.py -- \
        --out web/public/models/songbird.glb

A desk-machine tool: no box runs it, because the exported model is committed.
Everything here is generated from the numbers below, so the model rebuilds
the same way every time and a change to the bird is a change to this file.

The bird is RIGID PARTS, not a skinned mesh: no armature, no weights, no
keyframes. Each part is its own node with its origin at its joint, parented
so a rotation carries what hangs off it, and the browser animates the nodes
in code (web/components/FeederScene.tsx):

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
tailtip, leg. The colours here are only the plain bird's. (`glint`, the
light in the eye, is the one material no species recolours.)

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
    "tail": (0.33, 0.27, 0.21),
    "tailtip": (0.26, 0.21, 0.17),
    "leg": (0.32, 0.26, 0.22),
}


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
            point[2] = max(point[2], 0.01)
            point[3] = max(point[3], 0.01)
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

    def loft(self, stations, sides, material):
        """A closed hull through cross-sections along Y, nose to tail.

        Each station is (y, z, rx, rz): an ellipse of `sides` points centred
        at height z. A zero radius closes the hull to a point. `material` is
        a name, or a function of a face's centre (x, y, z) returning one.
        """
        rings = []
        for y, z, rx, rz in refine(stations, LENGTH_STEPS):
            if rx == 0 and rz == 0:
                rings.append([(0.0, y, z)])
                continue
            ring = []
            for i in range(sides):
                a = 2 * math.pi * (i + 0.5) / sides
                ring.append((rx * math.sin(a), y, z + rz * math.cos(a)))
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
        """A thin slab: `outline` is (x, y) points, anticlockwise from above."""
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


def make_materials():
    out = {}
    for name, (r, g, b) in MATERIALS.items():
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
            (-0.40, 0.03, 0, 0),
            (-0.36, 0.03, 0.09, 0.10),
            (-0.29, 0.02, 0.17, 0.18),
            (-0.18, 0.00, 0.235, 0.245),
            (-0.05, -0.01, 0.26, 0.265),
            (0.08, 0.00, 0.25, 0.25),
            (0.20, 0.025, 0.205, 0.20),
            (0.31, 0.055, 0.14, 0.13),
            (0.41, 0.08, 0.075, 0.065),
            (0.49, 0.10, 0, 0),
        ],
        BODY_SIDES,
        region,
    )
    return m


def head_mesh():
    # Local to the neck joint; the skull sits forward of and above it.
    cy, cz, r = -0.09, 0.13, 0.19

    def region(c):
        _, y, z = c
        if z > cz + 0.035:
            return "crown"
        if y < cy - 0.02 and z < cz - 0.04:
            return "throat"
        return "cheek"

    m = Mesh()
    m.loft(
        [
            (cy - r, cz - 0.01, 0, 0),
            (cy - 0.165, cz - 0.005, 0.094, 0.096),
            (cy - 0.11, cz, 0.155, 0.157),
            (cy - 0.03, cz, 0.188, 0.19),
            (cy + 0.06, cz, 0.18, 0.182),
            (cy + 0.13, cz, 0.139, 0.142),
            (cy + r, cz - 0.01, 0, 0),
        ],
        HEAD_SIDES,
        region,
    )
    for side in (1, -1):
        m.gem((side * 0.155, cy - 0.085, cz + 0.035), (0.028, 0.038, 0.038), "eye")
        m.gem((side * 0.178, cy - 0.098, cz + 0.05), (0.008, 0.011, 0.011), "glint")
    return m


def beak_mesh(length, depth):
    """Half a beak, local to the gape hinge: a wedge running forward (-Y)."""
    w, back = 0.062, 0.05
    tip = (0.0, -length, 0.0)
    left, right = (w, back, 0.0), (-w, back, 0.0)
    ridge = (0.0, back, depth)
    m = Mesh()
    if depth > 0:
        m.face([tip, right, ridge], "beak")
        m.face([tip, ridge, left], "beak")
        m.face([tip, left, right], "beak")
        m.face([left, ridge, right], "beak")
    else:
        m.face([tip, ridge, right], "beak")
        m.face([tip, left, ridge], "beak")
        m.face([tip, right, left], "beak")
        m.face([right, ridge, left], "beak")
    return m


def crest_mesh():
    # Local to its base on the back of the crown; it sweeps up and back.
    w = 0.055
    tip = (0.0, 0.20, 0.17)
    front, left, right, rear = (0, -0.13, 0.0), (w, 0.0, -0.02), (-w, 0.0, -0.02), (0, 0.07, -0.05)
    m = Mesh()
    m.face([front, right, tip], "crest")
    m.face([front, tip, left], "crest")
    m.face([left, tip, rear], "crest")
    m.face([rear, tip, right], "crest")
    m.face([front, left, rear, right], "crest")
    return m


def wing_meshes():
    """The left wing, spread: an inner and an outer plate, each local to its
    own joint (shoulder, wrist), spanning +X with the leading edge at -Y."""
    inner = Mesh()
    # The trailing edges are notched: a run of feather tips, not a board.
    inner.plate(
        [
            (0.0, -0.11), (0.0, 0.25), (0.10, 0.27), (0.13, 0.235), (0.23, 0.26),
            (0.26, 0.225), (0.36, 0.25), (0.40, 0.22), (0.40, -0.09),
        ],
        0.022,
        "wing",
    )
    outer = Mesh()
    outer.plate(
        [
            (0.0, -0.09), (0.0, 0.22), (0.08, 0.25), (0.11, 0.21), (0.20, 0.245),
            (0.23, 0.205), (0.32, 0.23), (0.35, 0.185), (0.43, 0.20), (0.45, 0.15),
            (0.52, 0.14), (0.53, 0.07), (0.30, -0.05),
        ],
        0.018,
        "wingtip",
    )
    return inner, outer


def tail_mesh():
    m = Mesh()
    m.plate([(-0.07, -0.02), (-0.11, 0.40), (0.11, 0.40), (0.07, -0.02)], 0.02, "tail")
    m.plate(
        [
            (-0.11, 0.40), (-0.115, 0.52), (-0.06, 0.50), (-0.04, 0.535), (0.0, 0.51),
            (0.04, 0.535), (0.06, 0.50), (0.115, 0.52), (0.11, 0.40),
        ],
        0.02,
        "tailtip",
    )
    return m


def leg_mesh():
    # Local to the hip; the foot's sole is the perch point's height.
    m = Mesh()
    m.box((-0.016, -0.016, -0.17), (0.016, 0.016, 0.0), "leg")
    m.box((-0.035, -0.10, -0.17), (0.035, 0.04, -0.145), "leg")
    return m


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()

    bird = make_object("bird", None, (0, 0, 0), None, mats)
    # The body's middle stands this far above the perch.
    body = make_object("body", body_mesh(), (0, 0, 0.38), bird, mats)

    head = make_object("head", head_mesh(), (0, -0.25, 0.12), body, mats)
    gape = (0, -0.09 - 0.19 + 0.025, 0.12)
    make_object("beak_upper", beak_mesh(0.20, 0.05), gape, head, mats)
    make_object("beak_lower", beak_mesh(0.17, -0.04), gape, head, mats)
    make_object("crest", crest_mesh(), (0, 0.0, 0.31), head, mats)

    make_object("tail", tail_mesh(), (0, 0.40, 0.09), body, mats)

    inner, outer = wing_meshes()
    shoulder = (0.19, -0.13, 0.13)
    wing_l = make_object("wing_L_1", inner, shoulder, body, mats)
    make_object("wing_L_2", outer, (0.40, 0, 0), wing_l, mats)
    wing_r = make_object(
        "wing_R_1", inner.mirrored(), (-shoulder[0], shoulder[1], shoulder[2]), body, mats
    )
    make_object("wing_R_2", outer.mirrored(), (-0.40, 0, 0), wing_r, mats)

    leg = leg_mesh()
    make_object("leg_L", leg, (0.085, 0.06, 0.17), bird, mats)
    make_object("leg_R", leg.mirrored(), (-0.085, 0.06, 0.17), bird, mats)


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=False,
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
    export(args.out)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
