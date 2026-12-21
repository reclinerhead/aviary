import { BufferGeometry, Mesh, type Object3D } from "three";
import { twoFacedWings, wrapBreast } from "./woodpecker";

export const CHICKADEE = "Poecile atricapillus";

// One remapped copy of each shared mesh serves every Chickadee. The
// shared songbird and the other species keep the originals.
const mapped = new WeakMap<BufferGeometry, BufferGeometry>();

// bird.py's feather(): seven points round the rim, as [along, across],
// each pair joined to the ridge.
const rim = [[0, -0.5], [0.65, -1], [0.95, -0.68], [1, 0], [0.95, 0.68], [0.65, 1], [0, 0.5]];
const ridge = [0.58, 0];

// The lower half of the painting. The folded wing keeps bird.py's flat
// layout, moved up this many rows, and the underwing lies half a painting
// to its right. The rows below hold one feather each: the upper faces of
// the wing in 32 px columns on the left, the tail in 12 px rows on the right.
const FOLDED_UP = 31;
const FEATHER_ROWS = 448;

/** The column of the painting an upper wing feather is drawn from, counted
 * from the left: the arm's coverts and the pale rims under their tips, the
 * tertials and secondaries, three groups of primaries and the hand's
 * coverts. bird.py lists an arm's seven secondaries before its coverts,
 * and the nine primaries from the innermost out. */
export function featherColumn(material: string, arm: boolean, feather: number): number {
  if (material === "wingtip") return feather < 3 ? 4 : feather < 6 ? 5 : 6;
  if (material === "wingedge") return 1;
  if (!arm) return 7;
  return feather >= 7 ? 0 : feather < 2 ? 2 : 3;
}

/** The row a tail feather is drawn from, counted down from FEATHER_ROWS:
 * the middle three, the next pair out and the white-edged outermost
 * pair, then two rows for the under faces. bird.py lists the seven from
 * one side of the tail to the other. */
export function tailRow(feather: number, under: boolean): number {
  const out = Math.abs(feather - 3);
  if (under) return out < 3 ? 3 : 4;
  return out < 2 ? 0 : out - 1;
}

/** Lay each feather on the painting. A wing feather's upper face gets a
 * column of its own, shaft down the middle. Its under face keeps the flat
 * layout in the right half: the scene shows the same place in the left
 * half while the wing is folded and the underwing once it opens. */
function feathers(mesh: Mesh, material: string): BufferGeometry {
  const g = mesh.geometry.clone();
  const flat = mesh.geometry.attributes.uv;
  const uv = g.attributes.uv;
  const index = g.index;
  if (!index || index.count % 42 !== 0) return g;
  const right = mesh.parent?.name.startsWith("wing_R") === true;
  const arm = mesh.parent?.name.endsWith("_1") === true;
  const tail = material === "tail" || material === "tailtip";
  for (let start = 0; start < index.count; start += 42) {
    const feather = start / 42;
    // A tail feather's white edge is on the side away from the middle.
    const flip = feather < 3 ? -1 : 1;
    const column = tail ? 0 : featherColumn(material, arm, feather);
    for (let j = 0; j < 7; j++) {
      const triangle = [rim[(j + 6) % 7], rim[j], ridge];
      for (const side of [0, 1]) {
        const under = side === 1;
        for (let k = 0; k < 3; k++) {
          const [along, across] = triangle[under !== right ? 2 - k : k];
          const i = index.getX(start + j * 6 + side * 3 + k);
          if (tail) {
            uv.setXY(i, (262 + 244 * along) / 512, (FEATHER_ROWS + 6 + 12 * tailRow(feather, under) + 4.5 * flip * across) / 512);
          } else if (under) {
            uv.setXY(i, flat.getX(i) + 0.5, flat.getY(i) - FOLDED_UP / 512);
          } else {
            uv.setXY(i, (column * 32 + 16 + 14 * across) / 512, (FEATHER_ROWS + 3 + 58 * along) / 512);
          }
        }
      }
    }
  }
  return g;
}

/** Wrap the painting round the Chickadee's body, lay each feather on its
 * own place and give the bird its own proportions: a short fine bill, a
 * deeper, shorter body and a narrower tail. The body is no wider than the
 * shared bird's, or it would show through the folded wing. */
export function shapeChickadee(model: Object3D): void {
  twoFacedWings(model);
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || !mesh.geometry.hasAttribute("uv")) return;
    const name: string = mesh.material.name;
    const body = ["back", "breast", "belly"].includes(name);
    if (!body && !["wing", "wingtip", "wingedge", "tail", "tailtip"].includes(name)) return;
    let geometry = mapped.get(mesh.geometry);
    if (!geometry) {
      geometry = body ? wrapBreast(mesh.geometry, false) : feathers(mesh, name);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      mapped.set(mesh.geometry, geometry);
    }
    mesh.geometry = geometry;
  });
  for (const name of ["beak_upper", "beak_lower"]) {
    model.getObjectByName(name)?.scale.set(0.74, 0.78, 0.6);
  }
  for (const part of model.getObjectByName("body")?.children ?? []) {
    if (part instanceof Mesh) part.scale.set(1, 1.05, 0.95);
  }
  const tail = model.getObjectByName("tail");
  if (tail) tail.scale.x = 0.9;
  for (const name of ["wing_L_1", "wing_R_1"]) {
    const arm = model.getObjectByName(name);
    if (arm) arm.userData.slimFold = true;
  }
}
