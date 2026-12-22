import { describe, expect, it } from "vitest";
import { PERCHES, SUET_PERCH } from "./feeder";
import type { CritterKind } from "./feederCritter";
import { directScene, type Scene } from "./feederDirector";
import { sampleWeather } from "./feederWeather";
import { sceneConditions, sceneLight, scenePlayer } from "./scenePlayback";
import { SEASON_NAMES } from "./feederYard";

const bird = { sci: "Cyanocitta cristata", common: "Blue Jay", clips: ["jay.wav"] };
const scene: Scene = { birds: [bird.sci], seed: 123, season: "summer", weather: "outside", time: "morning" };
const track = directScene(scene, [bird]);

describe("My scenes playback", () => {
  it("arrives once, leaves, and takes the same place on each loop", () => {
    const play = scenePlayer(track, scene.seed);
    const first = play(0);
    expect(first.changes[0].kind).toBe("arrive");
    expect(first.birds[0].clip).toBe("jay.wav");
    expect(play(500).changes).toEqual([]);
    expect(play(track.presentS * 1000).changes[0].kind).toBe("leave");
    expect(play(track.durationMs)).toEqual(first);
  });

  it("skips missed gatherings when the tab wakes up", () => {
    const play = scenePlayer(track, scene.seed);
    play(0);
    const now = play(3 * track.durationMs + track.cues[4].atMs);
    expect(now.changes.map((c) => c.kind)).toEqual(["leave", "arrive"]);
    expect(now.birds).toHaveLength(1);
  });

  it("starts only the current crossing after sleeping through a flock of swallows", () => {
    const bird = { sci: "Tachycineta bicolor", common: "Tree Swallow", clips: [] };
    const passes = directScene({ ...scene, birds: [bird.sci] }, [bird]);
    const play = scenePlayer(passes, scene.seed);
    expect(play(passes.cues[3].atMs).changes.map((c) => c.kind)).toEqual(["flyover"]);
  });

  it("fills six perches and the suet cage without evicting a bird", () => {
    const names = [
      "Cyanocitta cristata", "Cardinalis cardinalis", "Spinus tristis", "Junco hyemalis",
      "Haemorhous mexicanus", "Zenaida macroura", "Dryobates pubescens",
    ];
    const cues = names.map((species_sci, i) => ({
      atMs: i * 1000, event: { ...track.cues[0].event, species_sci },
    }));
    const play = scenePlayer({ ...track, cues }, scene.seed);
    const step = play(6000);
    expect(step.birds.map(b => b.perch)).toEqual([0, 1, 2, 3, 4, 5, SUET_PERCH]);
    expect(step.changes.filter(c => c.kind === "arrive")).toHaveLength(PERCHES + 1);
  });

  const visit = {
    atMs: 5000, seed: 912,
    calls: [
      { kind: "squirrel" as const, from: -1 as const, afterS: 0 },
      { kind: "chipmunk" as const, from: 1 as const, afterS: 4 },
    ],
  };
  const yard = { dark: false, visiting: false, groundBirds: 0, loaded: ["squirrel", "chipmunk"] as CritterKind[] };
  const withCritters = () => scenePlayer({ ...track, critters: [visit] }, scene.seed);

  it("plays the same animal visit once per loop, waiting briefly for both models", () => {
    const play = withCritters();
    expect(play(4900, yard).critter).toBeUndefined();
    expect(play(5000, { ...yard, loaded: ["squirrel"] }).critter).toBeUndefined();
    expect(play(5400, yard).critter).toEqual(visit);
    expect(play(5800, yard).critter).toBeUndefined();
    expect(play(track.durationMs + 5000, yard).critter).toEqual(visit);
  });

  it("skips missed visits and avoids darkness, ground birds and other animals", () => {
    const play = withCritters();
    expect(play(5000, { ...yard, dark: true }).critter).toBeUndefined();
    expect(play(5400, yard).critter).toBeUndefined();
    expect(play(track.durationMs + 8100, yard).critter).toBeUndefined();
    expect(withCritters()(5000, { ...yard, groundBirds: 1 }).critter).toBeUndefined();
    expect(withCritters()(5000, { ...yard, visiting: true }).critter).toBeUndefined();
  });

  it("uses seasonal daylight and keeps outside snow in winter", () => {
    const snow = sampleWeather("snow");
    for (const season of SEASON_NAMES) {
      const yard = { ...scene, season };
      expect(sceneLight(yard).sky.night).toBe(false);
      expect(sceneLight({ ...yard, time: "night" }).sky.night).toBe(true);
      expect(Math.abs(sceneLight({ ...yard, time: "evening" }).sky.elevation)).toBeLessThan(0.1);
      expect(sceneConditions(yard, snow).falling).toBe(season === "winter" ? "snow" : "rain");
      expect(sceneConditions({ ...yard, weather: "clear" }, snow).cloud).toBe(0);
    }
  });
});
