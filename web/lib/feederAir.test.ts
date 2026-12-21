import { describe, expect, it } from "vitest";
import {
  AIR_DAYS,
  BUTTERFLY_EDGE,
  BUTTERFLY_FIRST_S,
  BUTTERFLY_GAP_S,
  BUTTERFLY_HIGH,
  BUTTERFLY_LOW,
  BUTTERFLY_NEAR_Z,
  FLUTTER,
  airOn,
  butterflyAt,
  butterflyDue,
  butterflyPlan,
  fireflyAt,
  flutterAt,
  type ButterflyPose,
} from "./feederAir";
import { skyAtHour } from "./feederSky";
import { FAIR, sampleWeather, type SceneWeather } from "./feederWeather";
import { BUILT_IN_SEASONS, FEEDER_SNOW, SEASON_DAYS, yardOn } from "./feederYard";

const noon = (day: number) => skyAtHour(13, day);
const dusk = (day: number) => skyAtHour(20.6, day);
const breezy: SceneWeather = { ...FAIR, wind: 0.4, tempF: 70 };
const warm: SceneWeather = { ...FAIR, tempF: 74 };

describe("airOn: the seasons", () => {
  it("has nothing in the air, and nothing lying, while the yard is under snow", () => {
    for (let day = 1; day <= 365; day++) {
      if (!yardOn(BUILT_IN_SEASONS, day).show.has(FEEDER_SNOW)) continue;
      for (const sky of [skyAtHour(13, day), skyAtHour(17.5, day), skyAtHour(23, day)]) {
        for (const weather of [FAIR, breezy, sampleWeather("snow"), sampleWeather("rain")]) {
          const air = airOn(day, sky, weather);
          expect(Object.values(air).every((v) => v === 0), `day ${day}`).toBe(true);
        }
      }
    }
  });

  it("gives each season its own on the day the season is shown by name", () => {
    const spring = airOn(SEASON_DAYS.spring, noon(SEASON_DAYS.spring), breezy);
    expect(spring.petals).toBeGreaterThan(0.9);
    expect(spring.leaves).toBe(0);
    expect(spring.butterflies).toBe(0);

    const summer = airOn(SEASON_DAYS.summer, noon(SEASON_DAYS.summer), warm);
    expect(summer.butterflies).toBe(1);
    expect(summer.petals).toBe(0);
    expect(summer.leaves).toBe(0);
    expect(summer.fireflies).toBe(0);

    const fall = airOn(SEASON_DAYS.fall, noon(SEASON_DAYS.fall), breezy);
    expect(fall.leaves).toBeGreaterThan(0.85);
    expect(fall.lying).toBeGreaterThan(0.2);
    expect(fall.lying).toBeLessThan(0.7);
    expect(fall.petals).toBe(0);
    expect(fall.butterflies).toBe(0);
  });

  it("brings each in and takes it away over days, never at a stroke", () => {
    for (const kind of ["petals", "leaves", "lying"] as const) {
      let last = airOn(1, noon(1), breezy)[kind];
      for (let day = 2; day <= 365; day++) {
        const now = airOn(day, noon(day), breezy)[kind];
        expect(Math.abs(now - last), `${kind} on day ${day}`).toBeLessThan(0.2);
        last = now;
      }
    }
  });

  it("keeps every level between 0 and 1 for any day, hour and weather", () => {
    const weathers = [FAIR, breezy, { ...FAIR, wind: 1, tempF: 100 }, sampleWeather("storm"), sampleWeather("fog")];
    for (let day = -5; day <= 370; day += 3) {
      for (let hour = 0; hour < 24; hour += 1.5) {
        for (const weather of weathers) {
          for (const v of Object.values(airOn(day, skyAtHour(hour, day), weather))) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it("makes nothing of a reading that is not a number", () => {
    const broken = { ...FAIR, wind: Number.NaN, tempF: Number.NaN, cloud: Number.NaN };
    for (const day of [SEASON_DAYS.winter, SEASON_DAYS.spring, SEASON_DAYS.summer, SEASON_DAYS.fall, Number.NaN]) {
      for (const sky of [skyAtHour(13, 196), skyAtHour(21, 196)]) {
        for (const v of Object.values(airOn(day, sky, broken))) expect(Number.isFinite(v)).toBe(true);
      }
    }
    expect(butterflyDue(Number.NaN, 0, 999, false)).toBe(false);
  });

  it("lays the leaves through October and keeps them till the snow", () => {
    const lying = (day: number) => airOn(day, noon(day), FAIR).lying;
    expect(lying(270)).toBe(0);
    expect(lying(290)).toBeGreaterThan(lying(280));
    expect(lying(AIR_DAYS.lying.from)).toBe(1);
    expect(lying(324)).toBe(1);
    expect(lying(330)).toBe(0);
  });
});

describe("airOn: the weather and the hour", () => {
  it("shakes more petals and leaves loose in a wind, and still has some on a calm day", () => {
    const day = SEASON_DAYS.spring;
    const calm = airOn(day, noon(day), FAIR).petals;
    const windy = airOn(day, noon(day), breezy).petals;
    expect(calm).toBeGreaterThan(0.3);
    expect(calm).toBeLessThan(0.6);
    expect(windy).toBeGreaterThan(calm);
    const fall = SEASON_DAYS.fall;
    expect(airOn(fall, noon(fall), breezy).leaves).toBeGreaterThan(airOn(fall, noon(fall), FAIR).leaves);
  });

  it("thins them in rain and stops the petals in snow", () => {
    const day = SEASON_DAYS.spring;
    const rain = { ...sampleWeather("rain"), wind: 0.4 };
    expect(airOn(day, noon(day), rain).petals).toBeLessThan(airOn(day, noon(day), breezy).petals * 0.5);
    expect(airOn(day, noon(day), { ...sampleWeather("snow"), wind: 0.4 }).petals).toBe(0);
  });

  it("sends butterflies only by day, in fair, still, warm weather", () => {
    const day = SEASON_DAYS.summer;
    const at = (hour: number, weather: SceneWeather) => airOn(day, skyAtHour(hour, day), weather).butterflies;
    expect(at(13, warm)).toBe(1);
    expect(at(22, warm)).toBe(0);
    expect(at(20.2, warm)).toBe(0);
    expect(at(13, { ...sampleWeather("rain"), tempF: 74 })).toBe(0);
    expect(at(13, { ...warm, wind: 0.6 })).toBe(0);
    expect(at(13, { ...warm, tempF: 50 })).toBe(0);
    expect(at(13, { ...warm, cloud: 1 })).toBeCloseTo(0.5);
    // No thermometer reading is no objection.
    expect(at(13, FAIR)).toBe(1);
  });

  it("lights fireflies from dusk, on warm dry evenings, and fewer late in the night", () => {
    const day = SEASON_DAYS.summer;
    const at = (hour: number, weather: SceneWeather) => airOn(day, skyAtHour(hour, day), weather).fireflies;
    expect(at(13, warm)).toBe(0);
    expect(at(18, warm)).toBe(0);
    expect(at(20.6, warm)).toBe(1);
    expect(at(21.5, warm)).toBe(1);
    expect(at(2, warm)).toBeLessThan(0.5);
    expect(at(2, warm)).toBeGreaterThan(0);
    expect(at(21.5, { ...sampleWeather("rain"), tempF: 70 })).toBe(0);
    expect(at(21.5, { ...warm, tempF: 52 })).toBe(0);
    expect(at(21.5, { ...warm, wind: 0.7 })).toBe(0);
    // None come out for the dawn: the few left from the night go as it lightens.
    const beforeDawn = at(4.9, warm);
    for (let hour = 5; hour <= 8; hour += 0.05) expect(at(hour, warm)).toBeLessThanOrEqual(beforeDawn + 1e-9);
    expect(at(7.5, warm)).toBe(0);
    // Not in May, and not in September.
    expect(airOn(130, dusk(130), warm).fireflies).toBe(0);
    expect(airOn(250, skyAtHour(20, 250), warm).fireflies).toBe(0);
  });
});

describe("flutterAt", () => {
  it("swings a leaf side to side within its sway, banked into the swing", () => {
    const out = { dx: 0, pitch: 0, yaw: 0, roll: 0 };
    let widest = 0;
    for (let t = 0; t < 20; t += 0.05) {
      flutterAt("leaves", t, 1, 0.3, out);
      widest = Math.max(widest, Math.abs(out.dx));
      expect(Math.abs(out.dx)).toBeLessThanOrEqual(FLUTTER.leaves.sway + 1e-9);
      expect(Math.abs(out.roll)).toBeLessThanOrEqual(0.95 + 1e-9);
      expect(Number.isFinite(out.pitch) && Number.isFinite(out.yaw)).toBe(true);
    }
    expect(widest).toBeGreaterThan(FLUTTER.leaves.sway * 0.95);
  });

  it("gives two leaves of different pace and phase different swings", () => {
    const a = flutterAt("leaves", 3, 0.8, 0.1, { dx: 0, pitch: 0, yaw: 0, roll: 0 });
    const b = flutterAt("leaves", 3, 1.2, 0.7, { dx: 0, pitch: 0, yaw: 0, roll: 0 });
    expect(a.dx).not.toBeCloseTo(b.dx, 3);
  });

  it("drops a petal more slowly than a leaf", () => {
    expect(FLUTTER.petals.fall).toBeLessThan(FLUTTER.leaves.fall);
    expect(FLUTTER.petals.size).toBeLessThan(FLUTTER.leaves.size);
  });
});

describe("butterflies", () => {
  const pose = (): ButterflyPose => ({ x: 0, y: 0, z: 0, yaw: 0, flap: 0, gone: false });

  it("plans the same visit from the same seed", () => {
    expect(butterflyPlan(7)).toEqual(butterflyPlan(7));
    expect(butterflyPlan(7)).not.toEqual(butterflyPlan(8));
  });

  it("comes in from beyond one edge and leaves beyond the other", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const plan = butterflyPlan(seed);
      const start = butterflyAt(plan, 0, pose());
      const end = butterflyAt(plan, plan.life, pose());
      expect(Math.sign(start.x)).toBe(plan.from);
      expect(Math.abs(start.x)).toBeGreaterThan(BUTTERFLY_EDGE - 2.2);
      expect(Math.sign(end.x)).toBe(-plan.from);
      expect(Math.abs(end.x)).toBeGreaterThan(BUTTERFLY_EDGE - 2.2);
      expect(end.gone).toBe(true);
      expect(butterflyAt(plan, plan.life * 0.5, pose()).gone).toBe(false);
    }
  });

  it("stays behind the feeder, off the ground and under the hawks", () => {
    const out = pose();
    for (let seed = 1; seed <= 40; seed++) {
      const plan = butterflyPlan(seed);
      for (let t = 0; t <= plan.life; t += 0.1) {
        butterflyAt(plan, t, out);
        expect(out.z).toBeLessThanOrEqual(BUTTERFLY_NEAR_Z);
        expect(out.z).toBeGreaterThan(-6);
        expect(out.y).toBeGreaterThanOrEqual(BUTTERFLY_LOW - 0.04);
        expect(out.y).toBeLessThanOrEqual(BUTTERFLY_HIGH + 0.04);
        expect(out.flap).toBeGreaterThan(0.2);
        expect(out.flap).toBeLessThan(1.4);
      }
    }
  });

  it("is on show in the middle of the view for a good part of its visit", () => {
    const out = pose();
    const plan = butterflyPlan(3);
    let inView = 0;
    for (let t = 0; t <= plan.life; t += 0.25) if (Math.abs(butterflyAt(plan, t, out).x) < 5) inView += 0.25;
    expect(inView).toBeGreaterThan(plan.life * 0.4);
  });

  it("beats its wings no faster when its visit is hurried along", () => {
    const plan = butterflyPlan(5);
    const unhurried = butterflyAt(plan, 6, pose(), 6).flap;
    expect(butterflyAt(plan, 15, pose(), 6).flap).toBe(unhurried);
    expect(butterflyAt(plan, 15, pose(), 6).x).not.toBe(butterflyAt(plan, 6, pose(), 6).x);
  });

  it("moves without jumps", () => {
    const plan = butterflyPlan(11);
    const a = pose();
    const b = pose();
    for (let t = 0; t < plan.life; t += 1 / 30) {
      butterflyAt(plan, t, a);
      butterflyAt(plan, t + 1 / 30, b);
      expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)).toBeLessThan(0.2);
    }
  });

  it("sends the first soon, the next after a gap, and never more than there is room for", () => {
    expect(butterflyDue(0, 0, 999, false)).toBe(false);
    expect(butterflyDue(1, 0, BUTTERFLY_FIRST_S - 1, false)).toBe(false);
    expect(butterflyDue(1, 0, BUTTERFLY_FIRST_S, false)).toBe(true);
    expect(butterflyDue(1, 1, BUTTERFLY_GAP_S - 1, true)).toBe(false);
    expect(butterflyDue(1, 1, BUTTERFLY_GAP_S, true)).toBe(true);
    expect(butterflyDue(1, 2, 999, true)).toBe(false);
    // Half as welcome: one at a time, and twice the wait.
    expect(butterflyDue(0.5, 1, 999, true)).toBe(false);
    expect(butterflyDue(0.5, 0, BUTTERFLY_GAP_S * 1.5, true)).toBe(false);
    expect(butterflyDue(0.5, 0, BUTTERFLY_GAP_S * 2, true)).toBe(true);
  });
});

describe("fireflyAt", () => {
  it("is dark most of the time, and flashes once a period", () => {
    const out = { glow: 0, lift: 0 };
    let lit = 0;
    let flashes = 0;
    let was = 0;
    const period = 5;
    for (let t = 0; t < period * 6; t += 0.02) {
      const now = fireflyAt(t, period, 0.25, out).glow;
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
      if (now > 0) lit += 0.02;
      if (was === 0 && now > 0) flashes++;
      was = now;
    }
    expect(flashes).toBe(6);
    expect(lit / (period * 6)).toBeLessThan(0.25);
  });

  it("comes up faster than it fades, and rises as it glows", () => {
    const out = { glow: 0, lift: 0 };
    expect(fireflyAt(0.18, 5, 0, out).glow).toBeCloseTo(1);
    expect(fireflyAt(0.09, 5, 0, out).glow).toBeGreaterThan(fireflyAt(0.91, 5, 0, out).glow);
    expect(fireflyAt(0.9, 5, 0, out).lift).toBeGreaterThan(fireflyAt(0.1, 5, 0, out).lift);
    expect(fireflyAt(2, 5, 0, out).lift).toBe(0);
  });

  it("starts each one at its own place in the beat", () => {
    const a = fireflyAt(2, 5, 0, { glow: 0, lift: 0 }).glow;
    const b = fireflyAt(2, 5, 0.65, { glow: 0, lift: 0 }).glow;
    expect(a).toBe(0);
    expect(b).toBeGreaterThan(0.5);
  });
});
