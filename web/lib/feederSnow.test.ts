import { describe, expect, it } from "vitest";
import {
  DRIFT_FILL_S,
  DRIFT_GONE_S,
  driftRate,
  driftShape,
  driftStart,
  driftStep,
  shedLevel,
  surfaceDrifts,
  type Surface,
} from "./feederSnow";
import { sampleWeather } from "./feederWeather";

const shelf: Surface = { x0: -1.9, x1: 1.9, y: 3, z0: -0.17, z1: 0.45, keep: [-1.15, 0, 1.15], clear: 0.34 };

describe("where snow lies on the feeder (#786)", () => {
  it("lies in patches, not a blanket, and inside the surface", () => {
    const drifts = surfaceDrifts(11, shelf);
    expect(drifts.length).toBeGreaterThanOrEqual(4);
    const covered = drifts.reduce((sum, d) => sum + 2 * d.wide, 0);
    expect(covered).toBeLessThan((shelf.x1 - shelf.x0) * 0.75);
    for (const d of drifts) {
      expect(d.x).toBeGreaterThan(shelf.x0);
      expect(d.x).toBeLessThan(shelf.x1);
      expect(d.z - d.deep).toBeGreaterThanOrEqual(shelf.z0 - 1e-9);
      expect(d.z + d.deep).toBeLessThanOrEqual(shelf.z1 + 1e-9);
      expect(d.y).toBe(shelf.y);
    }
  });

  it("is the same every time for the same surface", () => {
    expect(surfaceDrifts(11, shelf)).toEqual(surfaceDrifts(11, shelf));
    expect(surfaceDrifts(12, shelf)).not.toEqual(surfaceDrifts(11, shelf));
  });

  it("leaves only a low ridge at the back where a bird stands", () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const d of surfaceDrifts(seed, shelf)) {
        if (!shelf.keep.some((k) => Math.abs(d.x - k) < shelf.clear)) continue;
        expect(d.z + d.deep).toBeLessThan(0);
        expect(d.tall).toBeLessThan(0.05);
        expect(d.way).toBeNull();
      }
    }
  });

  it("lets patches by an edge slide off that edge", () => {
    let ends = 0;
    let front = 0;
    for (let seed = 1; seed < 40; seed++) {
      for (const d of surfaceDrifts(seed, shelf)) {
        if (!d.way) continue;
        if (d.way.x < 0) expect(d.x - shelf.x0).toBeLessThan(0.2);
        if (d.way.x > 0) expect(shelf.x1 - d.x).toBeLessThan(0.2);
        if (d.way.z > 0) expect(shelf.z1 - d.z).toBeLessThan(0.2);
        if (d.way.x !== 0) ends++;
        else front++;
      }
    }
    expect(ends).toBeGreaterThan(0);
    expect(front).toBeGreaterThan(0);
  });
});

describe("how the snow builds and goes (#786)", () => {
  const snow = sampleWeather("snow");
  const blizzard = sampleWeather("blizzard");

  it("builds while it snows, faster the harder it snows", () => {
    expect(driftRate(snow)).toBeGreaterThan(0);
    expect(driftRate(blizzard)).toBeGreaterThan(driftRate(snow));
    expect(driftStep(0, DRIFT_FILL_S, blizzard)).toBe(1);
    expect(driftStep(0, DRIFT_FILL_S, snow)).toBeLessThan(1);
    expect(driftStep(0.2, 10, snow, 1.3)).toBeGreaterThan(driftStep(0.2, 10, snow, 0.7));
  });

  it("settles away when the snow stops, and goes quicker in a thaw or rain", () => {
    const cold = sampleWeather("clear");
    const thaw = sampleWeather("drips");
    const rain = sampleWeather("rain");
    expect(driftStep(1, 10, cold)).toBeLessThan(1);
    expect(driftStep(1, DRIFT_GONE_S.cold, cold)).toBe(0);
    expect(driftRate(thaw)).toBeLessThan(driftRate(cold));
    expect(driftRate(rain)).toBeLessThan(driftRate(thaw));
    // Going does not depend on a patch's own pace.
    expect(driftStep(0.8, 10, cold, 1.3)).toBe(driftStep(0.8, 10, cold, 0.7));
  });

  it("lets go sooner in wind", () => {
    expect(shedLevel({ ...snow, wind: 0 })).toBe(1);
    expect(shedLevel(blizzard)).toBeLessThan(shedLevel(snow));
    expect(shedLevel(blizzard)).toBeGreaterThan(0.5);
  });

  it("opens with some snow already down, unevenly", () => {
    const levels = Array.from({ length: 12 }, (_, i) => driftStart(5, i));
    for (const l of levels) {
      expect(l).toBeGreaterThanOrEqual(0.3);
      expect(l).toBeLessThanOrEqual(0.8);
    }
    expect(new Set(levels.map((l) => l.toFixed(2))).size).toBeGreaterThan(6);
  });

  it("shows nothing until there is something, then spreads as it rises", () => {
    const d = surfaceDrifts(11, shelf)[0];
    expect(driftShape(d, 0.01).tall).toBe(0);
    const half = driftShape(d, 0.5);
    const full = driftShape(d, 1);
    expect(half.tall).toBeLessThan(full.tall);
    expect(half.wide).toBeLessThan(full.wide);
    expect(full).toEqual({ wide: d.wide, deep: d.deep, tall: d.tall });
  });
});
