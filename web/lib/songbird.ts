import type { Object3D } from "three";

/** Adjust only the copy's joints. Geometry, plumage and the animated
 * rotations stay independent, including when a species has several looks. */
export function cloneBird(source: Object3D, species: string): Object3D {
  const model = source.clone(true);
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
