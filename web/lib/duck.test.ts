import { describe, expect, it } from "vitest";
import { duckWingPose } from "./duck";

describe("duck wings", () => {
  it("rests against the flanks and presents the upper wings when open", () => {
    const folded = duckWingPose(0);
    expect(folded.spread).toBe(0);
    expect(folded.lift).toBe(0);
    expect(folded.pitch).toBeCloseTo(0);
    const open = duckWingPose(1);
    expect(open.spread).toBe(1);
    expect(open.lift).toBeGreaterThan(0);
    expect(open.pitch).toBeLessThan(0);
    expect(duckWingPose(0.5).lift).toBeGreaterThan(open.lift * 0.5);
  });

  it("folds along the same path when interrupted", () => {
    let previous = duckWingPose(0);
    for (let tick = 1; tick <= 60; tick++) {
      const pose = duckWingPose(Math.min(tick, 60 - tick) / 40);
      for (const key of ["lift", "pitch", "spread"] as const) {
        expect(Math.abs(pose[key] - previous[key])).toBeLessThan(0.03);
      }
      previous = pose;
    }
  });
});
