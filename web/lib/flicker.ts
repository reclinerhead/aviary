import { BufferGeometry, Mesh, type Object3D } from "three";

// Keep the shared GLB and other species untouched. These copies are made
// once per source mesh, never on a wingbeat or a change of plumage.
const cache = new WeakMap<BufferGeometry, BufferGeometry>();
const extensions = new WeakMap<Object3D, { value: number }>();

/** Shared by a single bird's two shoulders and its wing materials. */
export function wingExtension(model: Object3D) {
  return extensions.get(model);
}

/** The shared side projection stretches spots into bars across the breast.
 * Wrap across the breast, placing the seam down the spine. Only the
 * narrow strip crossing that seam needs UVs beyond the last half-turn. */
function mantle(source: BufferGeometry): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const centre = Math.max(0, -0.25 * z - 0.023, 0.21 * z - 0.026);
    const angle = Math.atan2(p.getX(i), centre - p.getY(i));
    const length = Math.asin(Math.max(-1, Math.min(1, (z + 0.045) / 0.445)));
    // Carry the shoulder into the longer neck, tapering towards the head.
    const neck = Math.max(0, (z - 0.18) / 0.22);
    p.setXYZ(i, p.getX(i) * (1 - neck * 0.16), p.getY(i) + neck * 0.03, z + neck * 0.067);
    uv.setXY(i, (384 - length * 77) / 512, (128 + angle * 116 / Math.PI) / 512);
  }
  for (let i = 0; i < uv.count; i += 3) {
    const a = uv.getY(i), b = uv.getY(i + 1), c = uv.getY(i + 2);
    if (Math.max(a, b, c) - Math.min(a, b, c) < 116 / 512) continue;
    for (let j = i; j < i + 3; j++) {
      if (uv.getY(j) < 128 / 512) uv.setY(j, Math.min(254 / 512, uv.getY(j) + 232 / 512));
    }
  }
  return g;
}

// The gape remains a hinge. Lift the midline a little before the
// downward taper at the tip, with horn colour under the lower mandible.
function bill(source: BufferGeometry): BufferGeometry {
  const g = source.clone();
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getZ(i) / 0.153);
    uv.setXY(i, (30 + t * 190) / 512, (12 - p.getY(i) * 160) / 512);
    p.setY(i, p.getY(i) + 0.038 * t * (0.72 - t));
  }
  g.name = "flickerBill";
  return g;
}

// bird.py's feather(): seven perimeter points in order, joined to
// the ridge at (0, .58). Expressed as half-widths and fractions of length.
const outline = [[0, -0.5], [0.65, -1], [0.95, -0.68], [1, 0], [0.95, 0.68], [0.65, 1], [0, 0.5]];
const ridge = [0.58, 0];

// Fan the nine primaries from the wrist, narrowing the ends so daylight
// comes through between them. Same triangle count as the shared songbird.
const tips = [[0.11, 0.32], [0.23, 0.35], [0.36, 0.35], [0.48, 0.32], [0.59, 0.27],
  [0.68, 0.19], [0.72, 0.09], [0.69, -0.01], [0.58, -0.073]];

/** Each vane gets its own shaft all the way from root to tip, even on the
 * outer primaries that fan out from the wrist. The four columns of the
 * lower atlas repeat on the right for the coloured undersides. */
function feathers(mesh: Mesh, name: string): BufferGeometry {
  const g = mesh.geometry.clone();
  const uv = g.attributes.uv;
  const index = g.index;
  if (!index || index.count % 42 !== 0) return g;
  const right = mesh.parent?.name.startsWith("wing_R");
  const tail = name === "tail" || name === "tailtip";
  for (let start = 0; start < index.count; start += 42) {
    // On the inner arm, seven secondaries precede the overlapping coverts.
    const secondary = mesh.parent?.name.endsWith("_1") && name === "wing" && start < 7 * 42;
    const tip = name === "wingtip" && tips[start / 42];
    const column = tail ? 3 : name === "wingtip" ? 2 : secondary ? 1 : 0;
    for (let j = 0; j < 7; j++) {
      const triangle = [outline[(j + 6) % 7], outline[j], ridge];
      for (const side of [0, 1]) {
        const under = side === 1;
        const x = column * 64 + 32 + (under ? 256 : 0);
        for (let k = 0; k < 3; k++) {
          const [t, width] = triangle[under !== right ? 2 - k : k];
          const i = index.getX(start + j * 6 + side * 3 + k);
          if (tip) {
            const base = 0.114 - (start / 42) * 0.025;
            const [span, chord] = tip;
            const w = width * (t > 0.9 ? 0.028 : 0.061) / Math.hypot(span, chord - base);
            const p = g.attributes.position;
            p.setX(i, (right ? -1 : 1) * (t * span - w * (chord - base)));
            p.setZ(i, -base - t * (chord - base) - w * span);
          }
          uv.setXY(i, (x + 28 * width) / 512, (267 + 235 * t) / 512);
        }
      }
    }
  }
  return g;
}

/** The folded songbird rolls its wings around the flank, exposing the
 * opposite face. Keep bars outside until the wing clears the body. */
export function flickerFold(arm: Object3D, wrist: Object3D, fold: number): void {
  const extension = extensions.get(arm);
  if (!extension) return;
  arm.scale.z *= 1 - 0.23 * fold;
  wrist.scale.x = 1 - 0.09 * fold;
  wrist.scale.z *= 1 - 0.26 * fold;
  extension.value = 1 - fold;
}

export function shapeFlicker(model: Object3D): void {
  const extension = { value: 0 };
  extensions.set(model, extension);
  for (const name of ["wing_L_1", "wing_R_1"]) {
    const arm = model.getObjectByName(name);
    if (arm) extensions.set(arm, extension);
  }
  for (const name of ["beak_upper", "beak_lower"]) {
    model.getObjectByName(name)?.scale.set(0.99, 0.83, 1.72);
  }
  const head = model.getObjectByName("head");
  if (head) {
    head.scale.set(0.93, 0.97, 1.02);
    head.position.y += 0.055;
    head.position.z += 0.058;
  }
  const tail = model.getObjectByName("tail");
  if (tail) tail.scale.z = 0.9;
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !mesh.geometry.hasAttribute("uv")) return;
    const name = mesh.material.name;
    const body = ["back", "breast", "belly"].includes(name);
    const wing = ["wing", "wingtip", "wingedge"].includes(name);
    if (!body && !wing && name !== "beak" && name !== "tail" && name !== "tailtip") return;
    let geometry = cache.get(mesh.geometry);
    if (!geometry) {
      if (body) geometry = mantle(mesh.geometry);
      else if (name === "beak") geometry = bill(mesh.geometry);
      else geometry = feathers(mesh, name);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      cache.set(mesh.geometry, geometry);
    }
    mesh.geometry = geometry;
  });
}
