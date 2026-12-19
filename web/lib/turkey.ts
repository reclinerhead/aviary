import type * as THREE from "three";

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** How long a turkey holds its tail fanned, seconds, and how long the fan
 * takes to rise or fall. */
export const STRUT_S = 7.5;
export const STRUT_EASE_S = 1.25;
// A display occupies roughly one fifth of a visit. Count ordinary feeding
// and walking towards the pause, but wait for a quiet moment to start.
export const strutRest = (random: number) => STRUT_S * 4 + (random - 0.5) * 8;

/** One continuous fan from folded to raised, shared by both stages.
 * The intermediate shape keeps the outer feathers long as they swing out. */
export function poseTurkey(
  parts: Record<"body" | "head" | "tail" | "wingL1" | "wingR1", THREE.Object3D>,
  neck: THREE.Object3D, fan: THREE.Object3D, strut: number,
): void {
  // Add the strut to the standing pose set by each stage this frame.
  const { body, head, tail, wingL1: left, wingR1: right } = parts;
  const puff = smooth(clamp01(strut * 1.25));
  body.rotation.x += 0.13 * puff;
  body.scale.x *= 1 + 0.27 * puff;
  body.scale.y *= 1 + 0.34 * puff;
  body.scale.z *= 1 + 0.09 * puff;
  neck.rotation.x += 0.26 * puff;
  neck.scale.y = 1 - 0.39 * puff;
  neck.position.y = 0.15 - 0.095 * puff;
  head.rotation.x -= 0.33 * puff;
  // Keep the skull round as the neck draws down into the ruff.
  head.scale.set(1 / body.scale.x, 1 / (neck.scale.y * body.scale.y), 1 / body.scale.z);
  const snood = head.getObjectByName("snood");
  if (snood) snood.scale.y = 0.42 + 0.72 * puff;
  const mesh = fan as THREE.Mesh;
  const weights = mesh.morphTargetInfluences;
  const keys = mesh.morphTargetDictionary;
  if (weights && keys && keys.Folded !== undefined && keys.Half !== undefined) {
    fan.visible = true;
    const spread = smooth(clamp01((strut - 0.12) / 0.88));
    weights[keys.Folded] = Math.max(0, 1 - 2 * spread);
    weights[keys.Half] = 1 - Math.abs(2 * spread - 1);
    fan.rotation.x = lerp(tail.rotation.x - Math.PI / 2, -0.23, strut);
    fan.scale.set(1 - 0.12 * puff, 1 - 0.17 * puff, 1);
  } else {
    // Browsers with the previous two-piece turkey cached.
    fan.visible = strut > 0.02;
    tail.visible = strut < 0.5;
    fan.rotation.x = lerp(-1.35, -0.22, strut);
    fan.scale.set(lerp(0.2, 1, strut), lerp(0.55, 1, strut), 1);
  }
  const drop = smooth(strut);
  left.rotation.set(-0.88 * drop, -0.19 * drop, 0.26 * drop);
  right.rotation.set(-0.88 * drop, 0.19 * drop, -0.26 * drop);
}
