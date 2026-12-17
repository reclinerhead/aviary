import { describe, expect, it } from "vitest";
import {
  CLINK_MIN_PUSH,
  clinkLevel,
  countIn,
  DRIP_AFTER_S,
  dripsPerS,
  patterPerS,
  rainLevel,
} from "./feederAmbient";
import { sampleWeather } from "./feederWeather";

describe("the sound of rain", () => {
  it("is silent unless it is raining", () => {
    for (const name of ["clear", "cloudy", "snow", "blizzard", "fog", "drips"] as const) {
      expect(rainLevel(sampleWeather(name))).toBe(0);
    }
  });
  it("is heard in rain and louder in a storm", () => {
    const rain = rainLevel(sampleWeather("rain"));
    const storm = rainLevel(sampleWeather("storm"));
    expect(rain).toBeGreaterThan(0.3);
    expect(storm).toBeGreaterThan(rain);
    expect(storm).toBeLessThanOrEqual(1);
  });
  it("has more single drops the harder it rains", () => {
    expect(patterPerS(0)).toBe(0);
    expect(patterPerS(1)).toBeGreaterThan(patterPerS(0.4));
  });
});

describe("drips after the rain", () => {
  it("start at about one a second and thin out", () => {
    expect(dripsPerS(0)).toBeGreaterThan(0.8);
    expect(dripsPerS(0)).toBeLessThan(1.5);
    expect(dripsPerS(60)).toBeLessThan(dripsPerS(0));
    expect(dripsPerS(200)).toBeLessThan(dripsPerS(60));
  });
  it("stop after a few minutes, and never run before the rain ends", () => {
    expect(dripsPerS(DRIP_AFTER_S)).toBe(0);
    expect(dripsPerS(DRIP_AFTER_S + 100)).toBe(0);
    expect(dripsPerS(-1)).toBe(0);
  });
});

describe("the suet cage's chain", () => {
  it("is silent for a peck at the cake", () => {
    expect(clinkLevel(0.09)).toBe(0);
    expect(clinkLevel(-0.09 * 1.3)).toBe(0);
    expect(clinkLevel(CLINK_MIN_PUSH - 0.01)).toBe(0);
  });
  it("clinks for a landing and louder for a hard tap, either way round", () => {
    expect(clinkLevel(0.6)).toBeGreaterThan(0.3);
    expect(clinkLevel(1.25)).toBeGreaterThan(clinkLevel(0.6));
    expect(clinkLevel(-0.6)).toBe(clinkLevel(0.6));
    expect(clinkLevel(5)).toBe(1);
  });
});

describe("counting events in a tick", () => {
  it("gives the whole part, and one more by the remainder's odds", () => {
    expect(countIn(5, 0.4, 0.99)).toBe(2);
    expect(countIn(6, 0.4, 0.3)).toBe(3);
    expect(countIn(6, 0.4, 0.5)).toBe(2);
    expect(countIn(0, 0.4, 0)).toBe(0);
    expect(countIn(1, 0.4, 0.39)).toBe(1);
    expect(countIn(1, 0.4, 0.41)).toBe(0);
  });
});
