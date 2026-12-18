"""Build the feeder scene's outdoor thermometer (#737) and export it as a .glb.

    blender --background --python tools/blender/thermometer.py -- \
        --out web/public/models/thermometer.glb

A desk-machine tool, like bird.py beside it: no box runs it, because the
exported model is committed. Everything is generated from the numbers below.

It is the wooden garden kind: a pale board with an arched top, a glass tube
down the middle, degrees Fahrenheit on the left and Celsius on the right.
ONE model shows every temperature, because the red column is its own part:

    thermometer             the snow line, at the foot of the board
      board                 the wood, its grain, the hole it hangs by
      print                 the tick marks and the numbers
      tube                  the glass
      bulb                  the red bulb at the foot of the tube
      column                the red column: ONE UNIT TALL, origin at its foot
      glint                 the light along the glass
      snowcap               snow sitting on the top, for the page to show or hide
      drift                 snow at its foot, for a thermometer stood in the ground

The page (web/components/feederStage.ts) stretches `column` along its height
to the reading. How far is written into the file, as custom properties on the
`thermometer` node, so the page and the model cannot disagree:

    c_min, c_max            the scale's ends, degrees Celsius
    column_at_min           the column's height at c_min
    column_per_c            how much taller for each degree

Blender is Z up and the face of this thermometer looks toward -Y, so in the
exported file (Y up) it faces +Z, the way the feeder scene's camera looks.
"""

import argparse
import math
import os
import sys

try:
    import bpy
except ImportError:  # The numbers below are tested without Blender.
    bpy = None

MATERIALS = {
    "wood": (0.80, 0.64, 0.42),
    "wood_edge": (0.62, 0.47, 0.29),
    "grain": (0.72, 0.56, 0.36),
    "hole": (0.16, 0.12, 0.09),
    "print": (0.07, 0.06, 0.06),
    "glass": (0.86, 0.91, 0.94),
    "red": (0.80, 0.07, 0.05),
    "glint": (1.0, 1.0, 1.0),
    "snow": (0.95, 0.96, 0.98),
}

# --- The scale ----------------------------------------------------------------

C_MIN = -40.0
C_MAX = 50.0
# Heights above the snow line.
Z_AT_MIN = 0.34
Z_PER_C = 0.02
# The foot of the column, inside the bulb.
COLUMN_FOOT_Z = 0.17

BOARD_HALF_W = 0.27
BOARD_TOP_Z = 2.42  # where the arch begins
BOARD_FOOT_Z = 0.0  # the drift covers it
BOARD_HALF_T = 0.03
FACE_Y = -BOARD_HALF_T

C_LABELS = (50, 40, 30, 20, 10, 0, -10, -20, -30, -40)
F_LABELS = (120, 100, 80, 60, 40, 20, 0, -20, -40)


def z_of_c(celsius):
    """How high on the board a temperature sits."""
    return Z_AT_MIN + (celsius - C_MIN) * Z_PER_C


def f_to_c(fahrenheit):
    return (fahrenheit - 32.0) * 5.0 / 9.0


def column_height(celsius):
    """The red column's height at a temperature, held to the scale's ends."""
    c = min(C_MAX, max(C_MIN, celsius))
    return z_of_c(c) - COLUMN_FOOT_Z


def column_properties():
    """What the page needs to set the column, as it is written into the file."""
    return {
        "c_min": C_MIN,
        "c_max": C_MAX,
        "column_at_min": round(column_height(C_MIN), 6),
        "column_per_c": Z_PER_C,
    }


# --- Shapes -------------------------------------------------------------------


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
            self.face([c[i] for i in quad], material)

    def slab(self, outline, y_front, y_back, front, edge):
        """A board standing up: `outline` is (x, z) points, anticlockwise as
        seen from the front (-Y)."""
        near = [(x, y_front, z) for x, z in outline]
        far = [(x, y_back, z) for x, z in outline]
        self.face(near, front)
        self.face(far[::-1], edge)
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            self.face([near[j], near[i], far[i], far[j]], edge)

    def mark(self, x0, x1, z0, z1, y, material):
        """A flat rectangle on the face, looking toward -Y."""
        self.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], material)

    def prism(self, x, y, z0, z1, radius, sides, material, depth=1.0):
        """An upright rod, capped. `depth` squashes it front to back."""
        ring = [
            (
                x + radius * math.sin(2 * math.pi * (i + 0.5) / sides),
                y - radius * depth * math.cos(2 * math.pi * (i + 0.5) / sides),
            )
            for i in range(sides)
        ]
        for i in range(sides):
            j = (i + 1) % sides
            (ax, ay), (bx, by) = ring[i], ring[j]
            self.face([(ax, ay, z0), (ax, ay, z1), (bx, by, z1), (bx, by, z0)], material)
        self.face([(px, py, z1) for px, py in ring][::-1], material)
        self.face([(px, py, z0) for px, py in ring], material)

    def blob(self, centre, radii, rings, sides, material, bumps=0.0, seed=1):
        """A faceted ball. `bumps` pushes each point in or out a little, by a
        fixed pattern, so snow is lumpy the same way every build."""
        cx, cy, cz = centre
        rx, ry, rz = radii

        def bump(i, k):
            if not bumps:
                return 1.0
            n = (i * 7919 + k * 104729 + seed * 31337) % 1000 / 1000.0
            return 1.0 + (n - 0.5) * 2 * bumps

        top = (cx, cy, cz + rz)
        bottom = (cx, cy, cz - rz)
        rows = []
        for k in range(1, rings):
            lat = math.pi * k / rings
            row = []
            for i in range(sides):
                lon = 2 * math.pi * (i + 0.5 * (k % 2)) / sides
                s = bump(i, k)
                row.append(
                    (
                        cx + rx * s * math.sin(lat) * math.sin(lon),
                        cy - ry * s * math.sin(lat) * math.cos(lon),
                        cz + rz * s * math.cos(lat),
                    )
                )
            rows.append(row)
        for i in range(sides):
            j = (i + 1) % sides
            self.face([top, rows[0][j], rows[0][i]], material)
            self.face([bottom, rows[-1][i], rows[-1][j]], material)
        for a, b in zip(rows, rows[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                self.face([a[i], a[j], b[j]], material)
                self.face([a[i], b[j], b[i]], material)


def arch(half_w, foot_z, spring_z, steps=10):
    """The board's outline: straight sides and a round top."""
    pts = [(-half_w, foot_z), (half_w, foot_z)]
    for k in range(steps + 1):
        a = math.pi * k / steps
        pts.append((half_w * math.cos(a), spring_z + half_w * math.sin(a)))
    return pts


def board_mesh():
    m = Mesh()
    m.slab(arch(BOARD_HALF_W, BOARD_FOOT_Z, BOARD_TOP_Z), FACE_Y, BOARD_HALF_T, "wood", "wood_edge")
    y = FACE_Y - 0.002
    # A few long streaks of grain, off the scale's columns.
    for x, z0, z1, w in (
        (-0.235, 0.05, 1.55, 0.008), (-0.215, 1.2, 2.5, 0.006), (0.225, 0.3, 2.2, 0.008),
        (0.245, 1.5, 2.45, 0.005), (-0.06, 2.36, 2.6, 0.006), (0.085, 2.3, 2.56, 0.007),
    ):
        m.mark(x, x + w, z0, z1, y, "grain")
    # The hole it would hang by.
    cx, cz, r = 0.0, BOARD_TOP_Z + 0.12, 0.028
    ring = [
        (cx + r * math.cos(2 * math.pi * i / 10), y - 0.001, cz + r * math.sin(2 * math.pi * i / 10))
        for i in range(10)
    ]
    m.face(ring, "hole")
    return m


def text_faces(body, size):
    """A word as flat faces in the XZ plane, centred on the origin: lists of
    (x, z) points. Blender's own built-in face, so every machine sets the
    same glyphs."""
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = body
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    obj = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(obj)
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    out = []
    for poly in mesh.polygons:
        out.append([(mesh.vertices[i].co.x, mesh.vertices[i].co.y) for i in poly.vertices])
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    return out


def print_mesh():
    m = Mesh()
    y = FACE_Y - 0.004

    def word(body, size, x, z):
        for poly in text_faces(body, size):
            pts = [(x + px, y, z + pz) for px, pz in poly]
            # Text is anticlockwise from its own front, which is our -Y: as built.
            m.face(pts, "print")

    tick = 0.007
    # Fahrenheit, left of the tube (Todd's choice, #808): a mark each five
    # degrees, longer on the twenties.
    f = -40
    while f <= 120:
        z = z_of_c(f_to_c(f))
        long = f % 20 == 0
        m.mark(-0.115 if long else -0.085, -0.045, z - tick / 2, z + tick / 2, y, "print")
        f += 5
    # Celsius, right: a mark each two degrees, longer on the tens.
    c = int(C_MIN)
    while c <= C_MAX:
        z = z_of_c(c)
        long = c % 10 == 0
        m.mark(0.045, 0.115 if long else 0.085, z - tick / 2, z + tick / 2, y, "print")
        c += 2
    for f in F_LABELS:
        word(str(abs(f)), 0.092, -0.19, z_of_c(f_to_c(f)))
    for c in C_LABELS:
        word(str(abs(c)), 0.105, 0.185, z_of_c(c))
    word("°F", 0.14, -0.15, BOARD_TOP_Z - 0.06)
    word("°C", 0.14, 0.14, BOARD_TOP_Z - 0.06)
    return m


TUBE_Y = FACE_Y - 0.022
TUBE_TOP_Z = z_of_c(C_MAX) + 0.09


def tube_mesh():
    m = Mesh()
    m.prism(0.0, TUBE_Y, COLUMN_FOOT_Z - 0.02, TUBE_TOP_Z, 0.04, 8, "glass", depth=0.6)
    return m


def bulb_mesh():
    m = Mesh()
    m.blob((0.0, TUBE_Y - 0.004, COLUMN_FOOT_Z - 0.035), (0.058, 0.038, 0.066), 5, 8, "red")
    return m


def column_mesh():
    # One unit tall, from its own origin up.
    m = Mesh()
    m.prism(0.0, -0.006, 0.0, 1.0, 0.024, 6, "red", depth=0.6)
    return m


def glint_mesh():
    m = Mesh()
    y = TUBE_Y - 0.03
    m.mark(-0.034, -0.027, COLUMN_FOOT_Z + 0.02, TUBE_TOP_Z - 0.02, y, "glint")
    return m


def snowcap_mesh():
    m = Mesh()
    top = BOARD_TOP_Z + BOARD_HALF_W
    m.blob((0.0, -0.005, top - 0.03), (0.27, 0.09, 0.11), 6, 12, "snow", bumps=0.05, seed=3)
    m.blob((-0.17, -0.008, top - 0.13), (0.12, 0.08, 0.075), 5, 9, "snow", bumps=0.05, seed=5)
    m.blob((0.18, -0.008, top - 0.14), (0.11, 0.075, 0.07), 5, 9, "snow", bumps=0.05, seed=8)
    return m


def drift_mesh():
    """The snow it stands in: a low mound that runs out flat at its edge."""
    m = Mesh()
    rings, sides = 5, 14
    rx, ry, height = 1.25, 0.6, 0.2

    def point(k, i):
        if k == 0:
            return (0.04, -0.08, height)
        t = k / rings
        a = 2 * math.pi * (i + 0.5 * (k % 2)) / sides
        n = (i * 7919 + k * 104729) % 1000 / 1000.0
        wobble = 1.0 + (n - 0.5) * 0.22
        z = height * (math.cos(t * math.pi) * 0.5 + 0.5) * (0.85 + n * 0.3) if k < rings else 0.0
        return (0.04 + rx * t * wobble * math.sin(a), -0.08 - ry * t * wobble * math.cos(a), z)

    for i in range(sides):
        j = (i + 1) % sides
        m.face([point(0, 0), point(1, i), point(1, j)], "snow")
    for k in range(1, rings):
        for i in range(sides):
            j = (i + 1) % sides
            a0, a1, b0, b1 = point(k, i), point(k, j), point(k + 1, i), point(k + 1, j)
            m.face([a0, b0, b1], "snow")
            m.face([a0, b1, a1], "snow")
    return m


# --- Blender ------------------------------------------------------------------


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


def make_object(name, mesh, origin, parent, mats):
    data = None
    if mesh is not None:
        data = bpy.data.meshes.new(name)
        data.from_pydata(mesh.verts, [], mesh.faces)
        used = sorted(set(mesh.mats))
        for mat in used:
            data.materials.append(mats[mat])
        for poly, mat in zip(data.polygons, mesh.mats):
            poly.material_index = used.index(mat)
            poly.use_smooth = False
        data.update()
    obj = bpy.data.objects.new(name, data)
    obj.location = origin
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_materials()
    root = make_object("thermometer", None, (0, 0, 0), None, mats)
    for key, value in column_properties().items():
        root[key] = value
    make_object("board", board_mesh(), (0, 0, 0), root, mats)
    make_object("print", print_mesh(), (0, 0, 0), root, mats)
    make_object("tube", tube_mesh(), (0, 0, 0), root, mats)
    make_object("bulb", bulb_mesh(), (0, 0, 0), root, mats)
    make_object("column", column_mesh(), (0, TUBE_Y, COLUMN_FOOT_Z), root, mats)
    make_object("glint", glint_mesh(), (0, 0, 0), root, mats)
    make_object("snowcap", snowcap_mesh(), (0, 0, 0), root, mats)
    make_object("drift", drift_mesh(), (0, 0, 0), root, mats)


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
        export_extras=True,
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
