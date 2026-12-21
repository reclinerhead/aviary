import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Mesh, Object3D } from "three";
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_SEASONS,
  FEEDER_SNOW,
  SEASON_DAYS,
  SEASON_NAMES,
  partsThatSwitch,
  seasonIn,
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
