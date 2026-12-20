import { FLICKER, JUNCO } from "./feederSpecies";
import { shapeWoodpecker, woodpeckerPose, wrapBreast } from "./woodpecker";
import { BufferGeometry, Float32BufferAttribute, Mesh, type Object3D } from "three";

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

const HOUSE_FINCH = "Haemorhous mexicanus";
let tuft: BufferGeometry | undefined;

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

const finchBodies = new WeakMap<BufferGeometry, BufferGeometry>();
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
  if (species === HOUSE_FINCH) shapeFinchTail(model);
  if (species === JUNCO || woodpecker || species === HOUSE_FINCH) {
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = model.getObjectByName(name);
      if (species === JUNCO) bill?.scale.set(1.22, 1.2, 0.77);
      if (species === HOUSE_FINCH) bill?.scale.set(1.46, 1.60, 0.84);
      if (bill instanceof Mesh) paintBill(bill, species === FLICKER);
    }
  }
  if (species === JUNCO || species === HOUSE_FINCH) {
    for (const part of model.getObjectByName("body")?.children ?? []) {
      if (part.name === "wing_L_1" || part.name === "wing_R_1") part.userData.slimFold = true;
      if (!(part instanceof Mesh)) continue;
      part.scale.y = 1.10;
      if (species === HOUSE_FINCH && part.geometry.hasAttribute("uv") && ["back", "breast", "belly"].includes(part.material.name)) {
        const geometry: BufferGeometry = part.geometry;
        const mapped = finchBodies.get(geometry) ?? wrapBreast(geometry, false);
        finchBodies.set(geometry, mapped);
        part.geometry = mapped;
      }
    }
    const head = model.getObjectByName("head");
    if (head && species === HOUSE_FINCH) {
      head.position.y -= 0.032;
      head.position.z -= 0.012;
      head.scale.set(1.08, 1.12, 1.02);
    } else if (head) {
      head.position.y -= 0.045;
      head.position.z -= 0.009;
      head.scale.set(1.06, 1.16, 1.01);
    }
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
  if (species !== "Cardinalis cardinalis") return 0;
  return 0.025 + 0.39 * Math.max(0, Math.sin(time * 1.1)) ** 4;
}
