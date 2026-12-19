import { FLICKER } from "./feederSpecies";
import { shapeFlicker } from "./flicker";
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

let tuft: BufferGeometry | undefined;

/** Adjust the copy without changing the shared songbird. Both plumages
 * use the same geometry and keep their own animated joints. */
export function cloneBird(source: Object3D, species: string): Object3D {
  const model = source.clone(true);
  if (species === FLICKER) shapeFlicker(model);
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
