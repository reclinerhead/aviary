import { BufferGeometry, MathUtils, Mesh, type Object3D } from "three";
import { DOWNY, FLICKER, HAIRY, PILEATED, RED_BELLIED } from "./feederSpecies";

// Pitch offsets from the shared songbird, in radians. The Red-bellied
// Woodpecker needs less of a forward dip to reach the seed with its bill.
const flicker = { body: -0.12, head: 0.08, peck: 0 };
const redBellied = { body: -0.21, head: 0.155, peck: -0.25 };
// The Pileated stands taller still, on a long neck behind a longer bill.
const pileated = { body: -0.3, head: 0.2, peck: -0.3 };

// The Downy stands like the Red-bellied, but behind a bill so short that
// it needs the shared songbird's whole dip to reach the seed.
const downy = { body: -0.21, head: 0.155, peck: 0 };

// The Hairy is the Downy with a spike of a bill, longer for its head than
// the Red-bellied's, so it dips less than either to reach the seed.
const hairy = { body: -0.21, head: 0.155, peck: -0.3 };

export function woodpeckerPose(species: string) {
  if (species === RED_BELLIED) return redBellied;
  if (species === PILEATED) return pileated;
  if (species === DOWNY) return downy;
  if (species === HAIRY) return hairy;
  if (species === FLICKER) return flicker;
}

// Keep the shared GLB and other species untouched. These copies are made
// once per source mesh, never on a wingbeat or a change of plumage.
const flickerCache = new WeakMap<BufferGeometry, BufferGeometry>();
const barredCache = new WeakMap<BufferGeometry, BufferGeometry>();
const pileatedCache = new WeakMap<BufferGeometry, BufferGeometry>();
const extensions = new WeakMap<Object3D, { value: number; barred: boolean; songbird?: boolean }>();

const headSize = 0.9;
const faceFront = 0.305; // -HEAD_Y + FACE_FRONT in bird.py

// Lower edge of each cross-section in bird.py's head_mesh, from nape
// to bill. Pairs of (forward, height) for the songbird, the Red-bellied
// and the Flicker. The Flicker's throat meets a fuller breast. Interpolate
// for fallback marks between sections.
const throat = [
  [-0.110, 0.080, -0.153, -0.020, -0.161, -0.025],
  [-0.09875, 0.02818, -0.145, -0.046, -0.151, -0.050],
  [-0.080, -0.02789, -0.122, -0.082, -0.128, -0.080],
  [-0.053125, -0.05104, -0.088, -0.115, -0.084, -0.119],
  [-0.020, -0.06193, -0.043, -0.132, -0.037, -0.144],
  [0.018125, -0.06952, 0.015, -0.149, 0.020, -0.164],
  [0.060, -0.07164, 0.061, -0.145, 0.079, -0.171],
  [0.105, -0.06947, 0.116, -0.122, 0.115, -0.151],
  [0.150, -0.06183, 0.134, -0.085, 0.149, -0.113],
  [0.1925, -0.04720, 0.164, -0.045, 0.183, -0.062],
  [0.230, -0.02769, 0.197, -0.010, 0.205, -0.021],
  [0.258438, -0.00482, 0.227, 0.014, 0.236, 0.010],
  [0.280, 0.02115, 0.257, 0.031, 0.264, 0.030],
  [0.295625, 0.05363, 0.287, 0.055, 0.286, 0.047],
  [faceFront, 0.080, faceFront, 0.080, faceFront, 0.080],
];

function shapeHead(source: BufferGeometry, barred: boolean): BufferGeometry {
  const column = barred ? 2 : 4;
  const g = source.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let j = 1;
    while (j < throat.length - 1 && z > throat[j][0]) j++;
    const a = throat[j - 1], b = throat[j];
    const t = MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    const low = MathUtils.lerp(a[1], b[1], t);
    const forward = MathUtils.lerp(a[column], b[column], t);
    const height = MathUtils.lerp(a[column + 1], b[column + 1], t);
    const under = 1 - MathUtils.smoothstep(y, low, barred ? 0.103 : 0.105);
    if (!barred) {
      // Sweep the nape into the shoulders and lower the dome behind the
      // eye. Keep the lores and both hinges in place.
      const nape = (1 - MathUtils.smoothstep(z, -0.12, 0.113)) * (1 - under);
      const top = MathUtils.smoothstep(y, 0.166, 0.253);
      p.setXYZ(i,
        x * (1 - 0.1 * under - 0.06 * top),
        y + (height - low) * under - 0.021 * top - 0.094 * nape,
        z + (forward - z) * under - 0.056 * nape);
      continue;
    }
    // Ease the throat into the cheeks below the eyes. Carry the red
    // nape down to the shoulder and flatten the top of the crown.
    const nape = (1 - MathUtils.smoothstep(z, -0.117, -0.004)) * (1 - under);
    const top = MathUtils.smoothstep(y, 0.142, 0.244);
    p.setXYZ(i,
      x * (1 - 0.075 * under - 0.03 * top),
      y + (height - low) * under - 0.014 * top - 0.067 * nape,
      z + (forward - z) * under - 0.033 * nape);
  }
  return g;
}

// Recess the top of the breast where it meets the new throat.
function taperNeck(g: BufferGeometry): void {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const neck = MathUtils.smoothstep(z, 0.285, 0.459);
    const inset = 0.0605 * neck * (1 - 0.32 * MathUtils.smoothstep(z, 0.411, 0.448))
      * (1 - MathUtils.smoothstep(y, 0, 0.214));
    p.setXYZ(i, x * (1 - 0.14 * neck), y + inset * 0.665, z - inset * 0.767);
  }
}

// bird.py's EYE from the neck joint: out to the side, up and forward.
const eyeAt = [0.14, 0.129, 0.185];

// Shrink both domes about their painted irises. Stand the Pileated's
// small pupil clear of the face and tuck the Flicker's glint into its eye.
function smallEyes(source: BufferGeometry, crested: boolean, glint: boolean): BufferGeometry {
  const pupil = crested ? 0.56 : 0.85;
  const offset = crested ? 0.004 : glint ? -0.003 : 0;
  const g = source.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setXYZ(i,
      Math.sign(x) * (eyeAt[0] + offset + (Math.abs(x) - eyeAt[0]) * pupil),
      eyeAt[1] + (p.getY(i) - eyeAt[1]) * pupil,
      eyeAt[2] + (p.getZ(i) - eyeAt[2]) * pupil);
  }
  return g;
}

/** Shared by a single bird's two shoulders and its wing materials. */
export function wingExtension(model: Object3D) {
  return extensions.get(model);
}

/** A songbird whose feathers are painted on both faces. Its underwing
 * shows as the wing opens, like a woodpecker's, but it keeps its own fold. */
export function twoFacedWings(model: Object3D): void {
  const extension = { value: 0, barred: false, songbird: true };
  extensions.set(model, extension);
  for (const name of ["wing_L_1", "wing_R_1"]) {
    const arm = model.getObjectByName(name);
    if (arm) extensions.set(arm, extension);
  }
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
  extension.value = 1 - fold;
  if (extension.songbird) return;
  // The Red-bellied Woodpecker carries the folded primaries above the
  // base of its tail, narrowing to a point along each flank.
  if (extension.barred) {
    arm.scale.x *= 1 + 0.13 * fold;
    arm.rotation.y += Math.sign(arm.position.x) * 0.06 * fold;
  }
  arm.scale.z *= 1 - (extension.barred ? 0.084 : 0.23) * fold;
  wrist.scale.x = 1 - 0.09 * fold;
  wrist.scale.z *= 1 - 0.26 * fold;
}

export function shapeWoodpecker(model: Object3D, species: string): void {
  const crested = species === PILEATED;
  const small = species === DOWNY;
  const spiked = species === HAIRY;
  // The Pileated, the Downy and the Hairy are built like the Red-bellied
  // Woodpecker: the same eight columns of feather, the same reshaped head
  // and the same fold. The Downy and the Hairy share its cached meshes
  // outright.
  const barred = species === RED_BELLIED || crested || small || spiked;
  const cache = crested ? pileatedCache : barred ? barredCache : flickerCache;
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
    if (!bill) continue;
    if (barred) {
      // The bill inherits the head scale. Preserve both its dimensions
      // and the distance from the hinge to the front of the face.
      if (crested) bill.scale.set(1.2, 1.3, 1.95).divideScalar(headSize);
      // The Downy's is a dainty chisel, a third the length of its head.
      else if (small) bill.scale.set(0.85, 0.85, 0.92).divideScalar(headSize);
      // The Hairy's is a spike almost as long as its head.
      else if (spiked) bill.scale.set(1.14, 1.2, 1.9).divideScalar(headSize);
      else bill.scale.set(1.05, 1.04, 1.83).divideScalar(headSize);
      bill.position.z = faceFront - (faceFront - bill.position.z) / headSize;
    } else bill.scale.set(0.99, 0.83, 1.72);
  }
  const head = model.getObjectByName("head");
  if (head) {
    if (barred) head.scale.set(0.87, 0.945, 1.03).multiplyScalar(headSize);
    else head.scale.set(0.86, 0.97, 1.02);
    head.position.y += barred ? 0.038 : 0.055;
    head.position.z += barred ? 0.08 : 0.058;
  }
  const tail = model.getObjectByName("tail");
  if (tail && (!barred || small)) tail.scale.z = 0.9;
  if (barred) {
    for (const part of model.getObjectByName("body")?.children ?? []) {
      if (!(part instanceof Mesh)) continue;
      // The Pileated is the longest and leanest of them.
      if (crested) part.scale.set(0.9, 0.92, 1.06);
      else part.scale.set(0.94, 0.965, 1);
    }
  }
  // The marks each species falls back on follow its head's new shape.
  const marks = crested ? ["mark_eyestripe", "mark_eyebrow", "mark_moustache"]
    : barred ? ["mark_forehead", "mark_nape"] : ["mark_moustache", "mark_nape"];
  const headParts = ["crown", "cheek", "throat", ...marks];
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const name = mesh.material.name;
    const profile = headParts.includes(name);
    const eye = (crested || !barred) && (name === "eye" || name === "glint");
    if (!profile && !eye && !mesh.geometry.hasAttribute("uv")) return;
    const body = ["back", "breast", "belly"].includes(name);
    const wing = ["wing", "wingtip", "wingedge"].includes(name);
    if (!profile && !eye && !body && !wing && name !== "tail" && name !== "tailtip") return;
    let geometry = cache.get(mesh.geometry);
    if (!geometry) {
      if (eye) geometry = smallEyes(mesh.geometry, crested, name === "glint");
      else if (profile) geometry = shapeHead(mesh.geometry, barred);
      else if (body) {
        geometry = wrapBreast(mesh.geometry, true);
        if (barred) taperNeck(geometry);
      } else geometry = feathers(mesh, name, barred);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      cache.set(mesh.geometry, geometry);
    }
    mesh.geometry = geometry;
  });
}
