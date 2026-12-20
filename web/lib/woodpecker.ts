import { BufferGeometry, Mesh, type Object3D } from "three";
import { FLICKER, RED_BELLIED } from "./feederSpecies";

// Pitch offsets from the shared songbird, in radians. The Red-bellied
// Woodpecker needs less of a forward dip to reach the seed with its bill.
const flicker = { body: -0.12, head: 0.08, peck: 0 };
const redBellied = { body: -0.21, head: 0.155, peck: -0.25 };

export function woodpeckerPose(species: string) {
  if (species === RED_BELLIED) return redBellied;
  if (species === FLICKER) return flicker;
}

// Keep the shared GLB and other species untouched. These copies are made
// once per source mesh, never on a wingbeat or a change of plumage.
const flickerCache = new WeakMap<BufferGeometry, BufferGeometry>();
const barredCache = new WeakMap<BufferGeometry, BufferGeometry>();
const extensions = new WeakMap<Object3D, { value: number; barred: boolean }>();

/** Shared by a single bird's two shoulders and its wing materials. */
export function wingExtension(model: Object3D) {
  return extensions.get(model);
}

/** The shared side projection stretches spots into bars across the breast.
 * Wrap across the breast, placing the seam down the spine. Only the
 * narrow strip crossing that seam needs UVs beyond the last half-turn. */
export function wrapBreast(source: BufferGeometry, longNeck: boolean): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  const { position: p, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const centre = Math.max(0, -0.25 * z - 0.023, 0.21 * z - 0.026);
    const angle = Math.atan2(p.getX(i), centre - p.getY(i));
    let x = 374 - z * 255;
    if (longNeck) {
      const length = Math.asin(Math.max(-1, Math.min(1, (z + 0.045) / 0.445)));
      // Carry the shoulder into the longer neck, tapering towards the head.
      const neck = Math.max(0, (z - 0.18) / 0.22);
      p.setXYZ(i, p.getX(i) * (1 - neck * 0.16), p.getY(i) + neck * 0.03, z + neck * 0.067);
      x = 384 - length * 77;
    }
    uv.setXY(i, x / 512, (128 + angle * 116 / Math.PI) / 512);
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

// bird.py's feather(): seven perimeter points in order, joined to
// the ridge at (0, .58). Expressed as half-widths and fractions of length.
const outline = [[0, -0.5], [0.65, -1], [0.95, -0.68], [1, 0], [0.95, 0.68], [0.65, 1], [0, 0.5]];
const ridge = [0.58, 0];

// Fan the nine primaries from the wrist, narrowing the ends so daylight
// comes through between them. Same triangle count as the shared songbird.
const tips = [[0.11, 0.32], [0.23, 0.35], [0.36, 0.35], [0.48, 0.32], [0.59, 0.27],
  [0.68, 0.19], [0.72, 0.09], [0.69, -0.01], [0.58, -0.073]];

// In bird.py the primaries run from the innermost to the wingtip,
// while the seven tail feathers run from left to right. Give the
// outer flights a white window and leave the middle tail vane pied.
function barredColumn(name: string, feather: number, secondary: boolean): number {
  if (name === "tail" || name === "tailtip") {
    const distance = Math.abs(feather - 3);
    return distance === 0 ? 5 : distance === 3 ? 7 : 6;
  }
  if (name === "wingtip") return feather < 3 ? 2 : feather < 5 ? 3 : 4;
  return secondary ? 1 : 0;
}

/** Each vane gets its own shaft all the way from root to tip. The atlas
 * repeats each column on the right for the lighter underside. */
function feathers(mesh: Mesh, name: string, barred: boolean): BufferGeometry {
  const g = mesh.geometry.clone();
  const uv = g.attributes.uv;
  const index = g.index;
  if (!index || index.count % 42 !== 0) return g;
  const right = mesh.parent?.name.startsWith("wing_R");
  const tail = name === "tail" || name === "tailtip";
  const pitch = barred ? 32 : 64;
  for (let start = 0; start < index.count; start += 42) {
    // On the inner arm, seven secondaries precede the overlapping coverts.
    const secondary = mesh.parent?.name.endsWith("_1") === true && name === "wing" && start < 7 * 42;
    const feather = start / 42;
    const tip = name === "wingtip" && tips[feather];
    const column = barred
      ? barredColumn(name, feather, secondary)
      : tail ? 3 : name === "wingtip" ? 2 : secondary ? 1 : 0;
    for (let j = 0; j < 7; j++) {
      const triangle = [outline[(j + 6) % 7], outline[j], ridge];
      for (const side of [0, 1]) {
        const under = side === 1;
        const x = (column + 0.5) * pitch + (under ? 256 : 0);
        for (let k = 0; k < 3; k++) {
          const [t, width] = triangle[under !== right ? 2 - k : k];
          const i = index.getX(start + j * 6 + side * 3 + k);
          if (tip) {
            const base = 0.114 - feather * 0.025;
            const [span, chord] = tip;
            // Slender, separated fingers on the outermost primaries.
            const narrow = barred && feather >= 5;
            const halfWidth = t > 0.9 ? (narrow ? 0.016 : 0.028) : 0.061;
            const w = width * halfWidth / Math.hypot(span, chord - base);
            const p = g.attributes.position;
            const reach = narrow ? span + 0.045 : span;
            p.setX(i, (right ? -1 : 1) * (t * reach - w * (chord - base)));
            p.setZ(i, -base - t * (chord - base) - w * span);
          }
          if (barred && tail) {
            const p = g.attributes.position;
            p.setX(i, 1.19 * p.getX(i));
            p.setZ(i, p.getZ(i) + Math.abs(feather - 3) * 0.015 * t);
          }
          uv.setXY(i, (x + pitch * (7 / 16) * width) / 512, (267 + 235 * t) / 512);
        }
      }
    }
  }
  return g;
}

/** The folded songbird rolls its wings around the flank, exposing the
 * opposite face. Keep bars outside until the wing clears the body. */
export function woodpeckerFold(arm: Object3D, wrist: Object3D, fold: number): void {
  const extension = extensions.get(arm);
  if (!extension) return;
  // The Red-bellied Woodpecker carries the folded primaries above the
  // base of its tail, narrowing to a point along each flank.
  if (extension.barred) {
    arm.scale.x *= 1 + 0.13 * fold;
    arm.rotation.y += Math.sign(arm.position.x) * 0.06 * fold;
  }
  arm.scale.z *= 1 - (extension.barred ? 0.084 : 0.23) * fold;
  wrist.scale.x = 1 - 0.09 * fold;
  wrist.scale.z *= 1 - 0.26 * fold;
  extension.value = 1 - fold;
}

export function shapeWoodpecker(model: Object3D, species: string): void {
  const barred = species === RED_BELLIED;
  const cache = barred ? barredCache : flickerCache;
  const extension = { value: 0, barred };
  extensions.set(model, extension);
  for (const name of ["wing_L_1", "wing_R_1"]) {
    const arm = model.getObjectByName(name);
    if (arm) {
      extensions.set(arm, extension);
      if (barred) arm.position.z += 0.02;
    }
  }
  for (const name of ["beak_upper", "beak_lower"]) {
    const bill = model.getObjectByName(name);
    if (barred) bill?.scale.set(1.05, 1.04, 1.83);
    else bill?.scale.set(0.99, 0.83, 1.72);
  }
  const head = model.getObjectByName("head");
  if (head) {
    if (barred) head.scale.set(0.87, 0.945, 1.03);
    else head.scale.set(0.93, 0.97, 1.02);
    head.position.y += barred ? 0.038 : 0.055;
    head.position.z += barred ? 0.08 : 0.058;
  }
  const tail = model.getObjectByName("tail");
  if (tail && !barred) tail.scale.z = 0.9;
  if (barred) {
    for (const part of model.getObjectByName("body")?.children ?? []) {
      if (part instanceof Mesh) part.scale.set(0.94, 0.965, 1);
    }
  }
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !mesh.geometry.hasAttribute("uv")) return;
    const name = mesh.material.name;
    const body = ["back", "breast", "belly"].includes(name);
    const wing = ["wing", "wingtip", "wingedge"].includes(name);
    if (!body && !wing && name !== "tail" && name !== "tailtip") return;
    let geometry = cache.get(mesh.geometry);
    if (!geometry) {
      if (body) geometry = wrapBreast(mesh.geometry, true);
      else geometry = feathers(mesh, name, barred);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      cache.set(mesh.geometry, geometry);
    }
    mesh.geometry = geometry;
  });
}
