import { CHICKADEE, shapeChickadee } from "./chickadee";
import { FLICKER, JUNCO, PILEATED } from "./feederSpecies";
import { shapeWoodpecker, woodpeckerPose, wrapBreast } from "./woodpecker";
import { BufferGeometry, Float32BufferAttribute, MathUtils, Mesh, type Object3D } from "three";
import { shapeJunco } from "./junco";

// Three staggered rows of narrow vanes sharing a single material and
// draw call. The strip below the head in the atlas runs from root to tip.
function cardinalCrest() {
  const xyz: number[] = [];
  const uv: number[] = [];
  const triangles: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.041;
      const z = 0.07 - row * 0.06;
      const h = 0.166 - Math.abs(i) * 0.032 - [0.04, 0, 0.05][row];
      const start = xyz.length / 3;
      for (const t of [0, 0.54, 1]) {
        const y = -0.095 + (h + 0.095) * t;
        const back = z - (0.151 - row * 0.028) * t;
        const w = 0.054 * (1 - t);
        xyz.push(x - w, y, back, x, y, back + w, x + w, y, back, x, y, back - w);
        for (let j = 0; j < 4; j++) uv.push((155 + t * 85) / 512, (242 + i * 2) / 512);
      }
      for (let k = 0; k < 8; k++) {
        const a = start + k;
        const b = k % 4 === 3 ? a - 3 : a + 1;
        triangles.push(a, b, a + 4);
        if (k < 4) triangles.push(b, b + 4, a + 4);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  geometry.name = "cardinalCrest";
  return geometry;
}

// The Pileated's crest, from the crest's joint on top of the crown: a
// hood over the whole crown that runs back to a point behind the nape,
// and a few loose blades that roughen the point. Each section of the
// hood is [forward, ridge height, foot height, half-width]. Each blade
// is [side, base forward, base height, tip forward, tip height].
const HOOD: readonly (readonly number[])[] = [
  [0.14, -0.02, -0.08, 0.08],
  [0.05, 0.02, -0.08, 0.098],
  [-0.04, 0.05, -0.1, 0.095],
  [-0.12, 0.07, -0.15, 0.075],
  [-0.2, 0.085, -0.035, 0.048],
  [-0.28, 0.092, 0.035, 0.026],
];
const HOOD_ENDS = [[0.24, -0.085], [-0.365, 0.09]];
const BLADES: readonly (readonly number[])[] = [
  [0, -0.15, 0.07, -0.335, 0.135],
  [0, -0.16, -0.005, -0.315, 0.03],
  [1, -0.1, 0.02, -0.29, 0.078],
];

function pileatedCrest() {
  const xyz: number[] = [];
  const uv: number[] = [];
  const triangles: number[] = [];
  // The strip along the foot of the head's painting runs from the front
  // of the crest to its tip, a few rows deep.
  const paint = (z: number, row: number) => uv.push((20 + 216 * (0.24 - z) / 0.605) / 512, (238 + row * 3.5) / 512);
  const [front, tip] = HOOD_ENDS;
  xyz.push(0, front[1], front[0]);
  paint(front[0], 1);
  for (const [z, top, foot, w] of HOOD) {
    const h = top - foot;
    for (const [i, [across, down]] of [[0, 0], [0.7, 0.25], [1, 0.6], [0, 1], [-1, 0.6], [-0.7, 0.25]].entries()) {
      xyz.push(across * w, top - down * h, z);
      paint(z, [0, 2, 1, 3, 1, 2][i]);
    }
  }
  xyz.push(0, tip[1], tip[0]);
  paint(tip[0], 2);
  const last = 1 + HOOD.length * 6;
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    triangles.push(0, 1 + i, 1 + j, last, last - 6 + j, last - 6 + i);
    for (let ring = 0; ring < HOOD.length - 1; ring++) {
      const a = 1 + ring * 6;
      triangles.push(a + i, a + 6 + i, a + j, a + j, a + 6 + i, a + 6 + j);
    }
  }
  for (const [side, z0, y0, z1, y1] of BLADES) {
    for (const sign of side ? [-1, 1] : [1]) {
      const x = sign * side * 0.03;
      const length = Math.hypot(z1 - z0, y1 - y0);
      // Across the blade, at right angles to its length.
      const ny = -(z1 - z0) / length, nz = (y1 - y0) / length;
      const start = xyz.length / 3;
      for (const [t, wide] of [[0, 0.7], [0.45, 1], [1, 0]]) {
        const y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
        const w = 0.026 * wide, d = 0.018 * wide;
        xyz.push(x - w, y, z, x, y + ny * d, z + nz * d, x + w, y, z, x, y - ny * d, z - nz * d);
        for (let j = 0; j < 4; j++) paint(z, (start + j) % 4);
      }
      for (let k = 0; k < 8; k++) {
        const a = start + k;
        const b = k % 4 === 3 ? a - 3 : a + 1;
        triangles.push(a, b, a + 4);
        if (k < 4) triangles.push(b, b + 4, a + 4);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  geometry.name = "pileatedCrest";
  return geometry;
}

const GOLDFINCH = "Spinus tristis";
const HOUSE_FINCH = "Haemorhous mexicanus";
const HOUSE_SPARROW = "Passer domesticus";
let tuft: BufferGeometry | undefined;
let plume: BufferGeometry | undefined;

// Painted bills reserve a strip above the crown for the two halves of the
// bill. Cache separately so a Junco never inherits the Flicker's curve.
const straight = new WeakMap<BufferGeometry, BufferGeometry>();
const curved = new WeakMap<BufferGeometry, BufferGeometry>();

function paintBill(mesh: Mesh, curve: boolean) {
  const cache = curve ? curved : straight;
  const source = mesh.geometry;
  if (!source.hasAttribute("uv")) return;
  let g = cache.get(source);
  if (!g) {
    g = source.clone();
    const { position: p, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, p.getZ(i) / 0.153);
      uv.setXY(i, (30 + t * 190) / 512, (12 - p.getY(i) * 160) / 512);
      if (curve) p.setY(i, p.getY(i) + 0.038 * t * (0.72 - t));
    }
    g.name = "paintedBill";
    g.computeBoundingBox();
    g.computeBoundingSphere();
    cache.set(source, g);
  }
  mesh.geometry = g;
}

const wrappedBodies = new WeakMap<BufferGeometry, BufferGeometry>();
const finchTails = new WeakMap<BufferGeometry, BufferGeometry>();

// Extend the outer vanes just past the middle pair for the finch's
// shallow tail notch. Each painted layer keeps its UVs and triangle count.
function shapeFinchTail(model: Object3D) {
  const tail = model.getObjectByName("tail");
  if (!tail) return;
  tail.scale.z = 0.92;
  for (const mesh of tail.children) {
    if (!(mesh instanceof Mesh) || !["tail", "tailtip"].includes(mesh.material.name)) continue;
    const source: BufferGeometry = mesh.geometry;
    let g = finchTails.get(source);
    if (!g) {
      g = source.clone();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const along = Math.max(0, -p.getZ(i) - 0.22);
        p.setZ(i, p.getZ(i) - along * (3 * Math.abs(p.getX(i)) - 0.08));
      }
      g.computeBoundingBox();
      g.computeBoundingSphere();
      finchTails.set(source, g);
    }
    mesh.geometry = g;
  }
}

const goldfinchHeads = new WeakMap<BufferGeometry, BufferGeometry>();

// Carry the cheek down into the breast, straightening the slope below
// the bill. Leave the eyes, gape and crown where they were painted.
function goldfinchThroat(source: BufferGeometry) {
  const cached = goldfinchHeads.get(source);
  if (cached) return cached;
  const g = source.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    const low = 1 - MathUtils.smoothstep(y, -0.05, 0.08);
    p.setXYZ(i, p.getX(i) * (1 + 0.16 * low), y - 0.064 * low, z - 0.028 * low);
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  goldfinchHeads.set(source, g);
  return g;
}

// Lift the shoulders clear of the flanks and bring the breast up under
// the Goldfinch's small, round head. Both bill halves pivot at the gape.
function shapeGoldfinch(model: Object3D) {
  for (const part of model.getObjectByName("body")?.children ?? []) {
    if (part.name === "wing_L_1" || part.name === "wing_R_1") part.position.y += 0.036;
    if (part instanceof Mesh) {
      part.scale.z = 1.035;
      part.position.z += 0.02;
    }
  }
  const head = model.getObjectByName("head");
  if (!head) return;
  head.position.y += 0.028;
  head.position.z -= 0.018;
  head.scale.setScalar(0.9);
  for (const part of head.children) {
    if (part.name === "beak_upper" || part.name === "beak_lower") part.scale.set(1.24, 1.28, 0.88);
    if (!(part instanceof Mesh)) continue;
    if (["cheek", "throat"].includes(part.material.name)) {
      part.geometry = goldfinchThroat(part.geometry);
    }
    if (part.material.name === "glint") part.scale.set(0.98, 0.99, 0.99);
  }
}

// A low crown and a full breast that reaches the chin. Cover the upper
// legs with the belly, leaving the toes planted on the perch.
function shapeHouseSparrow(model: Object3D) {
  for (const part of model.getObjectByName("body")?.children ?? []) {
    if (part.name === "wing_L_1" || part.name === "wing_R_1") part.position.y += 0.052;
    if (!(part instanceof Mesh)) continue;
    part.scale.set(1, 1.16, 1.07);
    part.position.z += 0.017;
  }
  const head = model.getObjectByName("head");
  if (!head) return;
  head.position.y -= 0.006;
  head.position.z -= 0.047;
  head.scale.set(1, 0.96, 0.98);
  for (const part of head.children) {
    if (part.name === "beak_upper" || part.name === "beak_lower") part.scale.set(1.36, 1.4, 0.9);
    // Seat the catchlights in the domes so the far one stays behind the face.
    if (part instanceof Mesh && part.material.name === "glint") part.scale.set(0.98, 0.99, 0.99);
  }
}

/** A quick lift and flash of the white outer tail feathers at rest. */
export function juncoFlick(species: string, time: number): number {
  if (species !== JUNCO) return 0;
  const t = time % 5.8;
  return t < 0.6 ? Math.sin(t * Math.PI / 0.6) ** 2 : 0;
}

/** Adjust the copy without changing the shared songbird. All plumages
 * use the same geometry and keep their own animated joints. */
export function cloneBird(source: Object3D, species: string): Object3D {
  const model = source.clone(true);
  const woodpecker = woodpeckerPose(species);
  if (woodpecker) shapeWoodpecker(model, species);
  const finch = species === HOUSE_FINCH || species === GOLDFINCH;
  if (finch) shapeFinchTail(model);
  if (species === CHICKADEE) shapeChickadee(model);
  const wrapped = finch || species === HOUSE_SPARROW;
  if (species === JUNCO || woodpecker || wrapped) {
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = model.getObjectByName(name);
      if (species === HOUSE_FINCH) bill?.scale.set(1.46, 1.60, 0.84);
      if (bill instanceof Mesh) paintBill(bill, species === FLICKER);
    }
  }
  if (species === JUNCO || wrapped) {
    for (const part of model.getObjectByName("body")?.children ?? []) {
      if (part.name === "wing_L_1" || part.name === "wing_R_1") part.userData.slimFold = true;
      if (!(part instanceof Mesh)) continue;
      part.scale.y = 1.10;
      if (wrapped && part.geometry.hasAttribute("uv") && ["back", "breast", "belly"].includes(part.material.name)) {
        const geometry: BufferGeometry = part.geometry;
        const mapped = wrappedBodies.get(geometry) ?? wrapBreast(geometry, false);
        wrappedBodies.set(geometry, mapped);
        part.geometry = mapped;
      }
    }
    const head = model.getObjectByName("head");
    if (head && species === HOUSE_FINCH) {
      head.position.y -= 0.032;
      head.position.z -= 0.012;
      head.scale.set(1.08, 1.12, 1.02);
    }
    if (species === GOLDFINCH) shapeGoldfinch(model);
    if (species === HOUSE_SPARROW) shapeHouseSparrow(model);
    if (species === JUNCO) shapeJunco(model);
  }
  if (species === "Cardinalis cardinalis") {
    for (const name of ["beak_upper", "beak_lower"]) {
      model.getObjectByName(name)?.scale.set(1.5, 1.75, 0.87);
    }
    const tail = model.getObjectByName("tail");
    if (tail) tail.scale.z = 1.04;
    const crest = model.getObjectByName("crest");
    if (crest instanceof Mesh) {
      tuft ??= cardinalCrest();
      crest.geometry = tuft;
      crest.position.z += 0.102;
    }
  }
  if (species === PILEATED) {
    const crest = model.getObjectByName("crest");
    if (crest instanceof Mesh) {
      plume ??= pileatedCrest();
      crest.geometry = plume;
    }
  }
  if (species === "Sitta carolinensis") {
    // The bill and tail run along local Z. Both halves of the bill still
    // pivot at the gape, and the tail can spread along X during flight.
    for (const name of ["beak_upper", "beak_lower"]) {
      model.getObjectByName(name)?.scale.set(0.78, 0.61, 1.35);
    }
    const tail = model.getObjectByName("tail");
    if (tail) tail.scale.z = 0.52;
    const head = model.getObjectByName("head");
    if (head) {
      head.position.y -= 0.052;
      head.position.z -= 0.015;
      head.scale.y = 0.92;
    }
  }
  return model;
}

/** On the way down the cage a White-breasted Nuthatch pauses to look
 * away from the food. Leave time to turn back before pecking or moving. */
export function looksOut(species: string, hold: string, peckIn: number, holdIn: number): boolean {
  return species === "Sitta carolinensis" && hold === "head-down" &&
    peckIn > 0.55 && peckIn < 2.5 && holdIn > 0.55;
}

/** A brief alert lift followed by a longer, relaxed sweep back. */
export function crestPitch(species: string, time: number): number {
  // The Pileated's long crest lifts less often, and not as far.
  if (species === PILEATED) return 0.22 * Math.max(0, Math.sin(time * 0.7)) ** 8;
  if (species !== "Cardinalis cardinalis") return 0;
  return 0.025 + 0.39 * Math.max(0, Math.sin(time * 1.1)) ** 4;
}
