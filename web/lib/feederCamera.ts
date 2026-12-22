import type { Frame } from "./feeder";

type View = Pick<Frame, "cx" | "cy" | "halfH">;
const axes = ["cx", "cy", "halfH"] as const;

/**
 * Ease the automatic camera into a new composition. The lead approaches
 * the target, and the visible frame follows the lead at the same rate.
 * This is the exact step of a critically damped spring, so a change of
 * target doesn't kick the camera or restart a fixed-length animation.
 * At 1.8/s the view is 95% of the way there in one ordinary flight (2.7s).
 * Both frames are reused by the stage.
 */
export function glideCamera(shown: View, lead: View, target: View, dt: number): void {
  const step = 1.8 * dt;
  const decay = Math.exp(-step);
  for (const axis of axes) {
    const gap = lead[axis] - target[axis];
    shown[axis] = target[axis] + (shown[axis] - target[axis] + step * gap) * decay;
    lead[axis] = target[axis] + gap * decay;
  }
}
