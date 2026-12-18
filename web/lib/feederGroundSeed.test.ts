// Seed on the ground under the feeder (#835): where it lies, and which seed
// a beak or a snout takes.

import { describe, expect, it } from "vitest";
import { EAT_REACH, PATCH_SEEDS, SPILL_SEEDS, groundScatter, nearestSeed } from "./feederGroundSeed";

const SPOTS = [
  { x: -1.55, z: 0.95 },
  { x: 1.55, z: 1.4 },
];

describe("groundScatter", () => {
  const seeds = groundScatter(4241, 1.9, -0.22, SPOTS, 0.4);

  it("is the same every time for the same seed", () => {
    expect(groundScatter(4241, 1.9, -0.22, SPOTS, 0.4)).toEqual(seeds);
  });

  it("lays the spill and a patch for each ground spot", () => {
    expect(seeds.length).toBe(SPILL_SEEDS + PATCH_SEEDS * SPOTS.length);
  });

  it("is thickest round the foot of the post", () => {
    const spill = seeds.slice(0, SPILL_SEEDS);
    const near = spill.filter((s) => Math.abs(s.x) < 0.7).length;
    const far = spill.filter((s) => Math.abs(s.x) > 1.4).length;
    expect(near).toBeGreaterThan(far * 2);
  });

  it("puts seed where each ground bird strolls", () => {
    for (const spot of SPOTS) {
      for (const x of [spot.x - 0.4, spot.x, spot.x + 0.4]) {
        expect(nearestSeed(seeds, x, spot.z, new Set(), 0.35)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("has seed where the squirrel looks for it", () => {
    for (const side of [-1, 1]) {
      expect(nearestSeed(seeds, side * 0.45, -0.22 + 0.42)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("nearestSeed", () => {
  const seeds = [
    { x: 0, z: 0 },
    { x: 0.1, z: 0 },
    { x: 1, z: 1 },
  ];

  it("takes the nearest in reach, and none out of it", () => {
    expect(nearestSeed(seeds, 0.08, 0)).toBe(1);
    expect(nearestSeed(seeds, 0.5, 0.5)).toBe(-1);
    expect(nearestSeed(seeds, 1, 1 + EAT_REACH * 0.9)).toBe(2);
  });

  it("passes over a seed already eaten", () => {
    expect(nearestSeed(seeds, 0.08, 0, new Set([1]))).toBe(0);
    expect(nearestSeed(seeds, 0.08, 0, new Set([0, 1]))).toBe(-1);
  });
});
