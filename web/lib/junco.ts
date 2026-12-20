import { BufferGeometry, MathUtils, Mesh, type Object3D } from "three";

const shapes = new WeakMap<BufferGeometry, BufferGeometry>();
const headScale = 0.9;
const faceFront = 0.305; // -HEAD_Y + FACE_FRONT in bird.py

// Both plumages use the same silhouette. Copy each source mesh once
// and move only its vertices, keeping the painting and joints aligned.
function contour(source: BufferGeometry, head: boolean): BufferGeometry {
  const cached = shapes.get(source);
  if (cached) return cached;
  const g = source.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (head) {
      // Carry the slope of the crown down the nape. Let the throat
      // fall almost vertically from the bill into the breast.
      const crown = MathUtils.smoothstep(y, 0.145, 0.24);
      const nape = 1 - MathUtils.smoothstep(z, -0.052, 0.123);
      const neck = 1 - MathUtils.smoothstep(z, -0.092, 0.012);
      const chin = (1 - MathUtils.smoothstep(y, -0.038, 0.062)) * MathUtils.smoothstep(z, 0.055, 0.22);
      p.setXYZ(i, x,
        y - 0.010 * crown - 0.044 * chin - 0.030 * nape + 0.018 * neck,
        z + 0.019 * crown - 0.018 * nape + 0.034 * chin);
    } else {
      // Fill the small steps where the moving head meets the body.
      const chest = MathUtils.smoothstep(z, 0.1, 0.352) * (1 - MathUtils.smoothstep(y, 0, 0.115));
      const shoulder = MathUtils.smoothstep(z, 0.115, 0.295) * MathUtils.smoothstep(y, 0.115, 0.23);
      p.setXYZ(i, x, y - 0.028 * chest + 0.014 * shoulder, z + 0.059 * chest);
    }
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  shapes.set(source, g);
  return g;
}

export function shapeJunco(model: Object3D): void {
  const head = model.getObjectByName("head");
  if (!head) return;
  head.position.y -= 0.028;
  head.position.z -= 0.035;
  head.scale.set(1.06, 1.16, 1.01).multiplyScalar(headScale);
  for (const part of head.children) {
    if (part.name === "beak_upper" || part.name === "beak_lower") {
      // Counter the inherited scale, including the hinge's inset in the face.
      part.scale.set(1.22, 1.2, 0.77).divideScalar(headScale);
      part.position.z = faceFront - (faceFront - part.position.z) / headScale;
    } else if (part instanceof Mesh && ["crown", "cheek", "throat", "mark_eyestripe"].includes(part.material.name)) {
      part.geometry = contour(part.geometry, true);
    }
  }
  for (const part of model.getObjectByName("body")?.children ?? []) {
    if (part instanceof Mesh && ["back", "breast"].includes(part.material.name)) {
      part.geometry = contour(part.geometry, false);
    }
  }
}
