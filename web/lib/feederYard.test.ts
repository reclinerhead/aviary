import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Mesh, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { skyAtHour } from "./feederSky";
import {
  BUILT_IN_SEASONS,
  FEEDER_SNOW,
  LIGHT_SEASONS,
  SEASON_DAYS,
  SEASON_NAMES,
  madeUpTempF,
  partsThatSwitch,
  seasonIn,
  seasonSky,
  seasonTempF,
  seasonsFrom,
  yardDayIn,
  yardOn,
} from "./feederYard";

// A small table of the four seasons: one material, one part that comes
// and goes, and ranges that are easy to reckon with.
const look = (name: string, from: number, to: number, ground: string, show: string[] = []) => ({
  name,
  from,
  to,
  colors: { ground },
  show,
});
const four = () => [
  look("winter", 335, 64, "#ffffff", ["snow_caps"]),
  look("spring", 110, 151, "#00ff00"),
  look("summer", 171, 248, "#008000"),
  look("fall", 274, 309, "#804000"),
];

describe("seasonsFrom", () => {
  it("takes a table of the four seasons and puts it in the year's order", () => {
    const table = seasonsFrom({ seasons: four() });
    expect(table?.seasons.map((s) => s.name)).toEqual(["spring", "summer", "fall", "winter"]);
  });

  it("refuses what is not a table at all", () => {
    for (const raw of [null, undefined, 7, "seasons", {}, { seasons: [] }, { seasons: "winter" }]) {
      expect(seasonsFrom(raw)).toBeNull();
    }
  });

  it("refuses a table with a season missing, or one given twice", () => {
    expect(seasonsFrom({ seasons: four().filter((s) => s.name !== "fall") })).toBeNull();
    expect(seasonsFrom({ seasons: [...four(), look("fall", 320, 325, "#804000")] })).toBeNull();
  });

  it("refuses a season that is not holding its look on the day it is shown by name", () => {
    // Spring is shown on May 10 (130); this one is over by April 30.
    const seasons = four().map((s) => (s.name === "spring" ? look("spring", 100, 120, "#00ff00") : s));
    expect(seasonsFrom({ seasons })).toBeNull();
  });

  it("refuses two ranges that share a day", () => {
    expect(seasonsFrom({ seasons: [...four(), look("thaw", 60, 70, "#aaaa88")] })).toBeNull();
    expect(seasonsFrom({ seasons: [...four(), look("thaw", 85, 110, "#aaaa88")] })).toBeNull();
    expect(seasonsFrom({ seasons: [...four(), look("thaw", 85, 92, "#aaaa88")] })).not.toBeNull();
  });

  it("refuses a day out of the year, a colour that is not one, and a part that is not a name", () => {
    const bad = (change: (s: ReturnType<typeof look>) => unknown) =>
      seasonsFrom({ seasons: four().map((s) => (s.name === "summer" ? change(s) : s)) });
    expect(bad((s) => ({ ...s, from: 0 }))).toBeNull();
    expect(bad((s) => ({ ...s, to: 366 }))).toBeNull();
    expect(bad((s) => ({ ...s, from: 171.5 }))).toBeNull();
    expect(bad((s) => ({ ...s, colors: { ground: "green" } }))).toBeNull();
    expect(bad((s) => ({ ...s, colors: { ground: "#0f0" } }))).toBeNull();
    expect(bad((s) => ({ ...s, colors: {} }))).toBeNull();
    expect(bad((s) => ({ ...s, show: ["Snow Caps"] }))).toBeNull();
    expect(bad((s) => ({ ...s, show: "snow_caps" }))).toBeNull();
  });

  it("refuses looks that do not colour the same materials", () => {
    const seasons = four().map((s) => (s.name === "fall" ? { ...s, colors: { ground: "#804000", leaves: "#cc5500" } } : s));
    expect(seasonsFrom({ seasons })).toBeNull();
  });
});

describe("yardOn", () => {
  const table = seasonsFrom({ seasons: four() })!;

  it("is a season's own look on every day the season holds", () => {
    for (const day of [335, 355, 365, 1, 15, 64]) {
      expect(yardOn(table, day)).toEqual({ colors: { ground: "#ffffff" }, show: new Set(["snow_caps"]) });
    }
    for (const day of [171, 196, 248]) {
      expect(yardOn(table, day)).toEqual({ colors: { ground: "#008000" }, show: new Set() });
    }
  });

  it("blends the colours evenly between one season's last day and the next one's first", () => {
    // Spring ends on 151 and summer begins on 171: twenty days.
    expect(yardOn(table, 161).colors.ground).toBe("#00c000");
    expect(yardOn(table, 156).colors.ground).toBe("#00df00");
    expect(yardOn(table, 166).colors.ground).toBe("#00a000");
  });

  it("switches a part in the middle of a blend", () => {
    // Winter ends on 64 and spring begins on 110: the middle is day 87.
    expect(yardOn(table, 86).show.has("snow_caps")).toBe(true);
    expect(yardOn(table, 87).show.has("snow_caps")).toBe(false);
    // Fall ends on 309 and winter begins on 335: the middle is day 322.
    expect(yardOn(table, 321).show.has("snow_caps")).toBe(false);
    expect(yardOn(table, 322).show.has("snow_caps")).toBe(true);
  });

  it("blends through New Year when the gap between two seasons lies across it", () => {
    const seasons = [
      look("winter", 10, 64, "#ffffff"),
      look("spring", 110, 151, "#00ff00"),
      look("summer", 171, 248, "#008000"),
      look("fall", 274, 355, "#000000"),
    ];
    const wrapped = seasonsFrom({ seasons })!;
    // Fall ends on 355 and winter begins on 10: twenty days, ten each side.
    expect(yardOn(wrapped, 365).colors.ground).toBe("#808080");
    expect(yardOn(wrapped, 5).colors.ground).toBe("#bfbfbf");
  });

  it("brings any day number into the year", () => {
    expect(yardOn(table, 366)).toEqual(yardOn(table, 1));
    expect(yardOn(table, 0)).toEqual(yardOn(table, 365));
    expect(yardOn(table, 161 + 365).colors.ground).toBe("#00c000");
  });

  it("hands back a look of its own, so a caller cannot spoil the table", () => {
    const first = yardOn(table, 15);
    first.colors.ground = "#000000";
    first.show.clear();
    expect(yardOn(table, 15)).toEqual({ colors: { ground: "#ffffff" }, show: new Set(["snow_caps"]) });
  });
});

describe("the switches", () => {
  it("reads a season by name", () => {
    for (const name of SEASON_NAMES) expect(seasonIn(name)).toBe(name);
    for (const raw of ["Winter", "autumn", "", null, undefined]) expect(seasonIn(raw)).toBeNull();
  });

  it("takes a day of the year first, then a season, then nothing", () => {
    expect(yardDayIn("200", "winter")).toBe(200);
    expect(yardDayIn(undefined, "fall")).toBe(SEASON_DAYS.fall);
    expect(yardDayIn("0", "spring")).toBe(SEASON_DAYS.spring);
    expect(yardDayIn("366", null)).toBeNull();
    expect(yardDayIn("12.5", null)).toBeNull();
    // Whole days in plain digits only.
    for (const odd of ["1e2", "0x10", " 7 ", "+7", "0007"]) expect(yardDayIn(odd, null)).toBeNull();
    expect(yardDayIn("soon", "later")).toBeNull();
    expect(yardDayIn(null, null)).toBeNull();
  });
});

describe("seasonTempF", () => {
  it("is cold in January, warm in July and mild between", () => {
    expect(seasonTempF(SEASON_DAYS.winter)).toBe(24);
    expect(seasonTempF(SEASON_DAYS.summer)).toBe(80);
    expect(seasonTempF(SEASON_DAYS.spring)).toBeGreaterThan(55);
    expect(seasonTempF(SEASON_DAYS.spring)).toBeLessThan(68);
    expect(seasonTempF(SEASON_DAYS.fall)).toBeGreaterThan(48);
    expect(seasonTempF(SEASON_DAYS.fall)).toBeLessThan(62);
  });

  it("never leaves the range of a year, whatever day it is asked", () => {
    for (let day = -10; day <= 400; day++) {
      expect(seasonTempF(day)).toBeGreaterThanOrEqual(24);
      expect(seasonTempF(day)).toBeLessThanOrEqual(80);
    }
  });
});

describe("the built-in yard's seasons", () => {
  it("is a table that checks", () => {
    expect(seasonsFrom({ seasons: BUILT_IN_SEASONS.seasons })).toEqual(BUILT_IN_SEASONS);
  });

  it("is, in winter, the yard as it was drawn before it had seasons", () => {
    const winter = { colors: {
      ground: "#eef3f8",
      ridge_a: "#dfe8f1",
      ridge_b: "#d3dfeb",
      fir_a: "#2f5d4a",
      fir_b: "#3a6b55",
      snow: "#f4f7fb",
    }, show: new Set(["fir_snow", FEEDER_SNOW]) };
    // December 1, the shortest day, New Year, mid January, March 5.
    for (const day of [335, 355, 1, SEASON_DAYS.winter, 64]) expect(yardOn(BUILT_IN_SEASONS, day)).toEqual(winter);
  });

  it("has snow on the firs and on the feeder only in the snowy part of the year", () => {
    for (const name of ["spring", "summer", "fall"] as const) {
      const shown = yardOn(BUILT_IN_SEASONS, SEASON_DAYS[name]).show;
      expect(shown.has("fir_snow")).toBe(false);
      expect(shown.has(FEEDER_SNOW)).toBe(false);
    }
    expect(partsThatSwitch(BUILT_IN_SEASONS)).toEqual(new Set(["fir_snow", FEEDER_SNOW]));
  });

  it("gives every material a colour on every day of the year", () => {
    const materials = ["ground", "ridge_a", "ridge_b", "fir_a", "fir_b", "snow"];
    for (let day = 1; day <= 365; day++) {
      const { colors } = yardOn(BUILT_IN_SEASONS, day);
      expect(Object.keys(colors).sort()).toEqual([...materials].sort());
      for (const hex of Object.values(colors)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe("madeUpTempF", () => {
  it("is the season's temperature, a little under it when the sun is not out", () => {
    expect(madeUpTempF(SEASON_DAYS.summer, false)).toBe(80);
    expect(madeUpTempF(SEASON_DAYS.summer, true)).toBe(74);
  });

  it("never reads cold enough for the thermometer's snow cap on a yard with no snow", () => {
    for (let day = 1; day <= 365; day++) {
      if (yardOn(BUILT_IN_SEASONS, day).show.has(FEEDER_SNOW)) continue;
      expect(madeUpTempF(day, true)).toBeGreaterThanOrEqual(34);
    }
  });
});

describe("ranges that touch, last a day, or leave a day between", () => {
  const table = (extra: ReturnType<typeof look>[]) => seasonsFrom({ seasons: [...four(), ...extra] })!;

  it("takes a look that starts the day after another ends, with nothing blended", () => {
    const t = table([look("thaw", 65, 80, "#aaaa88")]);
    expect(yardOn(t, 64).colors.ground).toBe("#ffffff");
    expect(yardOn(t, 65).colors.ground).toBe("#aaaa88");
    expect(yardOn(t, 64).show.has("snow_caps")).toBe(true);
    expect(yardOn(t, 65).show.has("snow_caps")).toBe(false);
  });

  it("takes a look that lasts one day", () => {
    const t = table([look("first_frost", 320, 320, "#c0c0c0")]);
    expect(yardOn(t, 320).colors.ground).toBe("#c0c0c0");
    expect(yardOn(t, 319).colors.ground).not.toBe("#c0c0c0");
    expect(yardOn(t, 321).colors.ground).not.toBe("#c0c0c0");
  });

  it("blends across a single day left between two looks", () => {
    // Thaw ends on day 108, spring starts on 110: day 109 is half of each.
    const t = table([look("thaw", 80, 108, "#000000")]);
    expect(yardOn(t, 109).colors.ground).toBe("#008000");
  });

  it("blends across the New Year when the gap is there", () => {
    const seasons = [
      look("winter", 5, 64, "#ffffff", ["snow_caps"]),
      look("spring", 110, 151, "#00ff00"),
      look("summer", 171, 248, "#008000"),
      look("fall", 274, 309, "#804000"),
      look("first_snow", 340, 361, "#000000", ["snow_caps"]),
    ];
    const t = seasonsFrom({ seasons })!;
    // Day 361 to day 5 is nine days: 365 is four ninths of the way, 1 five ninths.
    expect(yardOn(t, 361).colors.ground).toBe("#000000");
    expect(yardOn(t, 5).colors.ground).toBe("#ffffff");
    const before = parseInt(yardOn(t, 365).colors.ground.slice(1, 3), 16);
    const after = parseInt(yardOn(t, 1).colors.ground.slice(1, 3), 16);
    expect(before).toBe(Math.round((255 * 4) / 9));
    expect(after).toBe(Math.round((255 * 5) / 9));
  });
});

describe("the season's light", () => {
  const hours = [0, 5.5, 7.5, 9, 13, 16.5, 18, 20.5, 23];

  it("leaves winter's sky exactly as it was, at every hour", () => {
    for (const day of [335, 350, 365, 1, 15, 40, 64]) {
      for (const hour of hours) {
        const sky = skyAtHour(hour, day);
        expect(seasonSky(sky, day)).toBe(sky);
      }
    }
  });

  it("holds its looks on the same days as the built-in yard holds its own", () => {
    const ranges = (t: typeof LIGHT_SEASONS) => t.seasons.map((s) => [s.name, s.from, s.to]);
    expect(ranges(LIGHT_SEASONS)).toEqual(ranges(BUILT_IN_SEASONS));
  });

  it("gives a whole, valid sky on every day of the year", () => {
    for (let day = 1; day <= 365; day++) {
      for (const hour of [1, 8, 13, 19]) {
        const sky = skyAtHour(hour, day);
        const lit = seasonSky(sky, day);
        expect(Object.keys(lit).sort()).toEqual(Object.keys(sky).sort());
        for (const key of ["sunColor", "rimColor", "skyLow", "skyTop", "fog", "fillGround"] as const) {
          expect(lit[key]).toMatch(/^#[0-9a-f]{6}$/);
        }
        expect(lit.elevation).toBe(sky.elevation);
        expect(lit.light).toBe(sky.light);
        expect(lit.sunStrength).toBe(sky.sunStrength);
        expect(lit.fillStrength).toBe(sky.fillStrength);
      }
    }
  });

  it("warms the bounce off summer grass and gilds the fall sun, by day", () => {
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const summer = skyAtHour(13, SEASON_DAYS.summer);
    const [r, g, b] = channels(seasonSky(summer, SEASON_DAYS.summer).fillGround);
    const [r0, g0, b0] = channels(summer.fillGround);
    // Less blue than snow's bounce, and not much dimmer.
    expect(b / g).toBeLessThan(b0 / g0);
    expect(r + g + b).toBeGreaterThan((r0 + g0 + b0) * 0.8);

    const fall = skyAtHour(13, SEASON_DAYS.fall);
    const [, , sunBlue] = channels(seasonSky(fall, SEASON_DAYS.fall).sunColor);
    expect(sunBlue).toBeLessThan(channels(fall.sunColor)[2]);
  });

  it("leaves the night's sun, sky and fog alone, and tints only what comes up off the ground", () => {
    const night = skyAtHour(23.5, SEASON_DAYS.fall);
    const lit = seasonSky(night, SEASON_DAYS.fall);
    expect(lit.sunColor).toBe(night.sunColor);
    expect(lit.skyTop).toBe(night.skyTop);
    expect(lit.skyLow).toBe(night.skyLow);
    expect(lit.fog).toBe(night.fog);
    expect(lit.fillGround).not.toBe(night.fillGround);
  });
});

// The modelled yard (#918) is two files that must agree: every material in
// yard.glb needs a colour from yard-seasons.json, and every part the table
// shows must be a node of the model (or the feeder's own snow). Checked
// here once the files are in the repo; until then there is nothing to hold.
const modelPath = join(__dirname, "../public/models/yard.glb");
const seasonsPath = join(__dirname, "../public/models/yard-seasons.json");

describe.skipIf(!existsSync(modelPath) && !existsSync(seasonsPath))("the modelled yard", () => {
  it("has a table that checks, and a model whose names the table knows", async () => {
    const table = seasonsFrom(JSON.parse(readFileSync(seasonsPath, "utf8")));
    expect(table).not.toBeNull();
    const bytes = readFileSync(modelPath);
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const root = scene.getObjectByName("yard");
    expect(root).toBeDefined();
    const nodes = new Set<string>();
    const materials = new Set<string>();
    root!.traverse((o: Object3D) => {
      if (o !== root && o.name) nodes.add(o.name);
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      expect(Array.isArray(mesh.material)).toBe(false);
      materials.add((mesh.material as { name: string }).name);
    });
    const colored = new Set(Object.keys(table!.seasons[0].colors));
    expect([...materials].filter((name) => !colored.has(name))).toEqual([]);
    const missing = [...partsThatSwitch(table!)].filter((part) => part !== FEEDER_SNOW && !nodes.has(part));
    expect(missing).toEqual([]);
  });
});
