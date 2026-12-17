import { describe, expect, it } from "vitest";
import { SOLAR_NOON, dayOfYear, daylight, skyAt, skyAtHour } from "./feederSky";

const DEC_17 = 351;
const JUN_21 = 172;

describe("daylight", () => {
  it("gives short winter days and long summer ones, centred on solar noon", () => {
    const winter = daylight(DEC_17);
    const summer = daylight(JUN_21);
    expect(winter.set - winter.rise).toBeGreaterThan(8.5);
    expect(winter.set - winter.rise).toBeLessThan(9.6);
    expect(summer.set - summer.rise).toBeGreaterThan(14.8);
    expect(summer.set - summer.rise).toBeLessThan(15.6);
    expect((winter.rise + winter.set) / 2).toBeCloseTo(SOLAR_NOON);
  });

  it("is twelve hours at the equinox, and survives the poles", () => {
    const equinox = daylight(80);
    expect(equinox.set - equinox.rise).toBeCloseTo(12, 0);
    expect(daylight(DEC_17, 89).set - daylight(DEC_17, 89).rise).toBe(0);
    expect(daylight(JUN_21, 89).set - daylight(JUN_21, 89).rise).toBe(24);
  });
});

describe("dayOfYear", () => {
  it("counts from January 1", () => {
    expect(dayOfYear(new Date(2026, 0, 1, 9))).toBe(1);
    expect(dayOfYear(new Date(2026, 11, 17, 15))).toBe(DEC_17);
  });
});

describe("skyAtHour", () => {
  it("puts the sun highest at solar noon and below the horizon at midnight", () => {
    const noon = skyAtHour(SOLAR_NOON, DEC_17);
    expect(noon.night).toBe(false);
    expect(noon.elevation).toBeCloseTo(1);
    expect(noon.across).toBeCloseTo(0.5);
    const midnight = skyAtHour(0.4, DEC_17);
    expect(midnight.night).toBe(true);
    expect(midnight.elevation).toBeCloseTo(-1, 1);
  });

  it("moves the light from the viewer's left in the morning to their right by evening", () => {
    expect(skyAtHour(9, DEC_17).light[0]).toBeLessThan(-0.3);
    expect(skyAtHour(16, DEC_17).light[0]).toBeGreaterThan(0.3);
  });

  it("always lights the birds from above and in front, with a unit vector", () => {
    for (let h = 0; h < 24; h += 0.5) {
      const [x, y, z] = skyAtHour(h, DEC_17).light;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
      expect(y).toBeGreaterThan(0.15);
      expect(z).toBeGreaterThan(0.4);
    }
  });

  it("is warm and strong at golden hour, blue at dusk, dim at night, plain at midday", () => {
    const { set } = daylight(DEC_17);
    const golden = skyAtHour(set - 0.5, DEC_17);
    const dusk = skyAtHour(set + 0.15, DEC_17);
    const night = skyAtHour(23, DEC_17);
    const midday = skyAtHour(12.4, DEC_17);
    const blue = (hex: string) => parseInt(hex.slice(5, 7), 16) - parseInt(hex.slice(1, 3), 16);
    expect(blue(golden.sunColor)).toBeLessThan(-80);
    expect(golden.rimStrength).toBeGreaterThan(midday.rimStrength);
    expect(blue(dusk.skyTop)).toBeGreaterThan(40);
    expect(night.sunStrength).toBeLessThan(midday.sunStrength / 2);
    expect(midday.skyTop).toBe("#8fbbe0");
  });

  it("changes smoothly: no jump in strength or colour across sunrise or sunset", () => {
    const red = (hex: string) => parseInt(hex.slice(1, 3), 16);
    let prev = skyAtHour(0, DEC_17);
    for (let h = 0.05; h <= 24; h += 0.05) {
      const sky = skyAtHour(h, DEC_17);
      expect(Math.abs(sky.sunStrength - prev.sunStrength)).toBeLessThan(0.45);
      expect(Math.abs(red(sky.skyLow) - red(prev.skyLow))).toBeLessThan(60);
      expect(sky.sunColor).toMatch(/^#[0-9a-f]{6}$/);
      prev = sky;
    }
  });

  it("wraps the clock", () => {
    expect(skyAtHour(25, DEC_17)).toEqual(skyAtHour(1, DEC_17));
    expect(skyAtHour(-1, DEC_17)).toEqual(skyAtHour(23, DEC_17));
  });
});

describe("skyAt", () => {
  it("reads the viewer's own clock", () => {
    expect(skyAt(new Date(2026, 11, 17, 12, 30))).toEqual(skyAtHour(12.5, DEC_17));
  });
});
