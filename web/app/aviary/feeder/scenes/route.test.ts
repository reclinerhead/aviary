import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import type { SceneBird } from "../../../../lib/feederDirector";

let dir: string;
let record: string;
const scene = { name: "  Spring song ", season: "spring", weather: "rain", time: "morning", birds: ["A"], seed: 8 };
const post = (value: unknown) => POST(new Request("http://localhost/aviary/feeder/scenes", {
  method: "POST", body: JSON.stringify(value),
}));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "scenes-"));
  record = join(dir, "earl.db");
  vi.stubEnv("MERLE_EARL_DB", record);
  vi.stubEnv("MERLE_QUIZ_DB", join(dir, "quiz.db"));
  const db = new DatabaseSync(record);
  db.exec(`
    CREATE TABLE life_list(species_sci, species_common, first_clip);
    INSERT INTO life_list VALUES ('A','A','first'), ('B','B',NULL), ('C','C',NULL), ('D','D',NULL);
    CREATE TABLE species_showcase(species_sci, slot, clip);
    INSERT INTO species_showcase VALUES ('A',2,'second'), ('A',1,'best');
    CREATE TABLE region_prior(species_sci, week, geo);
    INSERT INTO region_prior VALUES ('A',9,.03), ('B',45,.5), ('C',32,.029), ('D',44,.31);
    CREATE TABLE sightings(species_sci, ts);
    INSERT INTO sightings VALUES ('B',unixepoch('2026-04-12 12:00')), ('B',unixepoch('2026-04-13 12:00')),
      ('B',unixepoch('2026-04-12 12:01')), ('D',unixepoch('2026-04-12 12:04')), ('D',unixepoch('2026-04-13 12:04'));
  `);
  db.close();
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

it("combines BirdNET weeks with station days, company and showcase order", async () => {
  const { pools } = await (await GET()).json();
  expect(pools.winter.map((b: SceneBird) => b.sci)).toEqual(["B"]);
  expect(pools.spring.map((b: SceneBird) => b.sci)).toEqual(["B", "D", "A"]);
  expect(pools.spring[0].visits).toBe(2);
  expect(pools.spring[0].company).toEqual(["D"]);
  expect(pools.spring[2].clips).toEqual(["best", "second"]);
  expect(pools.fall[0].sci).toBe("D");
  expect(pools.summer).toEqual([]);
});

it("saves once by name across requests, never changing the record", async () => {
  const before = readFileSync(record);
  expect((await post(scene)).status).toBe(201);
  expect((await post({ ...scene, name: "spring SONG" })).status).toBe(409);
  expect((await (await GET()).json()).saved).toEqual([{ ...scene, name: "Spring song", weights: { A: 1 } }]);
  expect(readFileSync(record)).toEqual(before);
});

it("rejects malformed settings, empty and out-of-season selections", async () => {
  for (const bad of [{ name: " " }, { name: "a".repeat(61) }, { time: null }, { season: "winter" },
    { seed: -1 }, { seed: 1.1 }, { birds: [] }, { birds: ["A", "A"] }, { weather: "snow" }, { birds: ["C"] }]) {
    expect((await post({ ...scene, ...bad })).status).toBe(400);
  }
  expect((await POST(new Request("http://localhost", { method: "POST", body: "{" }))).status).toBe(400);
  expect((await post("a".repeat(33000))).status).toBe(400);
});

it("keeps playing without a store or enrichment tables", async () => {
  vi.stubEnv("MERLE_QUIZ_DB", "");
  const db = new DatabaseSync(record);
  db.exec("DROP TABLE region_prior; DROP TABLE species_showcase");
  db.close();
  const result = await (await GET()).json();
  expect(result.writable).toBe(false);
  expect(result.saved).toEqual([]);
  expect(result.pools.spring).toHaveLength(2);
  expect((await post(scene)).status).toBe(503);
  vi.stubEnv("MERLE_EARL_DB", "");
  expect((await (await GET()).json()).pools.spring).toEqual([]);
});

it("recognizes refined models and holds a saved preference steady as the record grows", async () => {
  const db = new DatabaseSync(record);
  try {
    db.exec(`INSERT INTO life_list VALUES ('Meleagris gallopavo','Wild Turkey',NULL);
      INSERT INTO region_prior VALUES ('Meleagris gallopavo',10,.5);
      INSERT INTO sightings VALUES ('Meleagris gallopavo',unixepoch('2020-04-10 12:00'))`);
    const entry = { ...scene, birds: ["Meleagris gallopavo"], weights: { "Meleagris gallopavo": 999 } };
    expect((await post(entry)).status).toBe(201);
    const before = await (await GET()).json();
    const turkey = before.pools.spring.find((b: SceneBird) => b.sci === entry.birds[0]);
    expect(turkey).toMatchObject({ rare: true, refined: true, visits: 1 });
    expect(before.saved[0].weights[entry.birds[0]]).toBeLessThan(2);
    db.exec("INSERT INTO sightings VALUES ('Meleagris gallopavo',unixepoch('2020-04-12 12:00'))");
    expect((await (await GET()).json()).saved).toEqual(before.saved);
  } finally {
    db.close();
  }
});
