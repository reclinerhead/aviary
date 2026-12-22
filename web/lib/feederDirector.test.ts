import { describe, expect, it } from "vitest";
import { directScene, pickBirds, sceneWeight, surpriseScene, type Scene, type SceneBird, type ScenePools } from "./feederDirector";
import { expireBirds, hearBird, isGround, PERCHES, SUET_PERCH, type FeederBird } from "./feeder";
import { flyKind, groundKind, LOOK_ENTRIES, suetAppeal } from "./feederSpecies";
import { scenePlayer } from "./scenePlayback";

const birds = ["Cyanocitta cristata", "Baeolophus bicolor", "Dryobates pubescens", "Meleagris gallopavo",
  "Anas platyrhynchos", "Phasianus colchicus", "Dryobates villosus", "Buteo jamaicensis", "Cardinalis cardinalis"];
const pool: SceneBird[] = birds.map((sci) => ({ sci, common: sci, clips: [sci + "1", sci + "2"] }));
const scene: Scene = { season: "spring", time: "morning", weather: "clear", birds, seed: 921 };
const pools: ScenePools = { winter: pool.slice(0, 3), spring: pool, summer: [], fall: pool.slice(3) };

describe("the scene director", () => {
  it("writes relative replay cues from the selected species and clips alone", () => {
    const chosen = { ...scene, birds: [birds[1], birds[4], birds[4], birds[6]] };
    const track = directScene(chosen, pool);
    expect(directScene(chosen, [...pool].reverse())).toEqual(track);
    expect(directScene({ ...chosen, seed: 7 }, pool)).not.toEqual(track);
    expect(new Set(track.cues.map(c => c.event.species_sci))).toEqual(new Set(chosen.birds));
    for (const { event } of track.cues) {
      expect(pool.find(b => b.sci === event.species_sci)?.clips).toContain(event.clip);
    }
  });

  it("honours capacity, parts and departures across the loop boundary", () => {
    for (let seed = 0; seed < 25; seed++) {
      const { cues, durationMs, presentS } = directScene({ ...scene, seed }, pool);
      expect(new Set(cues.map(c => c.event.species_sci))).toEqual(new Set(birds));
      let cast: FeederBird[] = [];
      let lastExit = 0;
      for (const lap of [0, durationMs]) {
        for (const { atMs, event } of cues) {
          const ts = (lap + atMs) / 1000;
          expect(ts - lastExit).toBeLessThanOrEqual(7);
          cast = expireBirds(cast, ts, presentS).birds;
          const step = hearBird(cast, { ...event, ts }, PERCHES + 1);
          cast = step.birds;
          expect(step.changes.some(c => c.kind === "leave" || c.kind === "heard")).toBe(false);
          const action = step.changes.at(-1);
          if (flyKind(event.species_sci)) {
            expect(action?.kind).toBe("flyover");
            lastExit = Math.max(lastExit, ts + 25);
          } else {
            expect(action?.kind).toBe("arrive");
            lastExit = Math.max(lastExit, ts + presentS);
          }
          expect(new Set(cast.map(b => b.perch)).size).toBe(cast.length);
          expect(new Set(cast.map(b => b.species_sci)).size).toBe(cast.length);
          for (const bird of cast) {
            expect(isGround(bird.perch)).toBe(!!groundKind(bird.species_sci));
            expect(bird.perch).toBeLessThan(PERCHES);
            if (bird.perch === SUET_PERCH) expect(suetAppeal(bird.species_sci)).toBeGreaterThan(0);
            if (suetAppeal(bird.species_sci) === 2) {
              expect(cast.some(b => b.perch === SUET_PERCH && suetAppeal(b.species_sci) === 2)).toBe(true);
            }
          }
        }
      }
    }
  });

  it("brings the woodpeckers together on the cage and shelves, then varies the gathering", () => {
    const woodpeckers = LOOK_ENTRIES.filter(b => suetAppeal(b.species_sci) === 2)
      .map(b => ({ sci: b.species_sci, common: b.species_common, clips: [] }));
    const names = woodpeckers.map(b => b.sci);
    expect(names.length).toBeGreaterThanOrEqual(PERCHES + 1);
    const sizes = new Set<number>();
    for (let seed = 0; seed < 20; seed++) {
      const track = directScene({ ...scene, seed, birds: names }, woodpeckers);
      const play = scenePlayer(track, seed);
      const first = play(22000);
      expect(first.birds.map(b => b.perch)).toEqual([SUET_PERCH, 0, 1, 2, 3, 4, 5]);
      expect(first.changes.every(c => c.kind === "arrive")).toBe(true);
      expect(new Set(first.birds.map(b => b.species_sci)).size).toBe(PERCHES + 1);
      expect(new Set(track.cues.map(c => c.event.species_sci))).toEqual(new Set(names));
      for (const [i, cue] of track.cues.entries()) {
        if (cue.atMs <= 22000) continue;
        const step = play(cue.atMs);
        const next = track.cues[i + 1]?.atMs ?? track.durationMs;
        if (next - cue.atMs >= track.presentS * 1000) sizes.add(step.birds.length);
      }
      expect(play(track.durationMs + 22000).birds).toEqual(first.birds);
    }
    expect(sizes.has(2)).toBe(true);
    expect(sizes.has(4)).toBe(true);
  });

  it("fills the opening for a smaller woodpecker selection without adding other seasonal birds", () => {
    const chosen = ["Dryobates pubescens", "Dryobates villosus"];
    const track = directScene({ ...scene, birds: chosen }, pool);
    expect(new Set(track.cues.slice(0, 2).map(c => c.event.species_sci))).toEqual(new Set(chosen));
    expect(track.cues[1].atMs).toBeLessThan(track.presentS * 1000);
    expect(new Set(track.cues.map(c => c.event.species_sci))).toEqual(new Set(chosen));
    expect(new Set(pickBirds(pool.filter(b => chosen.includes(b.sci)), 42))).toEqual(new Set(chosen));
  });

  it("allows two solo flyers from a single group to cross together, keeping flocks separate", () => {
    const hawks = [
      { sci: "Accipiter cooperii", common: "Cooper’s Hawk", clips: [] },
      { sci: "Buteo jamaicensis", common: "Red-tailed Hawk", clips: [] },
    ];
    const track = directScene({ ...scene, birds: hawks.map(b => b.sci) }, hawks);
    const play = scenePlayer(track, scene.seed);
    expect(play(0).changes[0]?.kind).toBe("flyover");
    expect(play(8000).changes[0]?.kind).toBe("flyover");
    expect(track.cues[1].event.species_sci).not.toBe(track.cues[0].event.species_sci);
    expect(track.cues[2].atMs).toBeGreaterThanOrEqual(40000);
    expect(track.critters).toEqual([]);
    const geese = [
      { sci: "Branta canadensis", common: "Canada Goose", clips: [] },
      { sci: "Anser caerulescens", common: "Snow Goose", clips: [] },
    ];
    const flocks = directScene({ ...scene, birds: geese.map(b => b.sci) }, geese);
    expect(flocks.cues[1].atMs).toBeGreaterThanOrEqual(23000);
  });

  it("can fill the board, cage, two ground spots and sky at the same time", () => {
    const names = ["Cyanocitta cristata", "Cardinalis cardinalis", "Spinus tristis", "Junco hyemalis",
      "Haemorhous mexicanus", "Zenaida macroura", "Dryobates pubescens", "Meleagris gallopavo",
      "Anas platyrhynchos", "Buteo jamaicensis"];
    const full = names.map(sci => ({ sci, common: sci, clips: [] }));
    expect(Array.from({ length: 50 }, (_, seed) => pickBirds(full, seed)).some(b => b.length === 10)).toBe(true);
    const track = directScene({ ...scene, seed: 362, birds: names }, full);
    const first = track.cues.filter(c => c.atMs < track.presentS * 1000);
    expect(first).toHaveLength(10);
    let cast: FeederBird[] = [];
    for (const { event } of first) {
      const step = hearBird(cast, event, PERCHES + 1);
      expect(step.changes.some(c => c.kind === "leave")).toBe(false);
      cast = step.birds;
    }
    expect(new Set(cast.map(b => b.perch))).toEqual(new Set([-3, -2, -1, 0, 1, 2, 3, 4, 5]));
    expect(flyKind(first.at(-1)!.event.species_sci)).toBeTruthy();
    expect(track.critters.every(visit => visit.atMs > track.presentS * 1000)).toBe(true);
  });

  it("opens with six sparrows and rotates the larger group through the board", () => {
    const shelf = Array.from({length: 15}, (_, i) => ({ sci: "Passer " + i, common: "Sparrow", clips: [] }));
    const track = directScene({ ...scene, seed: 1, birds: shelf.map(b => b.sci) }, shelf);
    expect(track.cues.filter(c => c.atMs < track.presentS * 1000)).toHaveLength(6);
    expect(new Set(track.cues.map(c => c.event.species_sci)).size).toBe(15);
  });

  it("writes repeatable visits for both animals and gives ground birds priority", () => {
    const solo = { ...scene, birds: [birds[0]] };
    const kinds = new Set<string>();
    for (let seed = 0; seed < 20; seed++) {
      const track = directScene({ ...solo, seed }, pool);
      expect(track.critters).toEqual(directScene({ ...solo, seed }, pool).critters);
      for (const [i, visit] of track.critters.entries()) {
        visit.calls.forEach(call => kinds.add(call.kind));
        if (i) expect(visit.atMs - track.critters[i - 1].atMs).toBeGreaterThanOrEqual(120000);
      }
    }
    expect(kinds).toEqual(new Set(["chipmunk", "squirrel"]));
    expect(directScene({ ...scene, birds: ["Meleagris gallopavo"] }, pool).critters).toEqual([]);
  });

  it("keeps a lone visitor coming back, even with no recording", () => {
    for (const sci of birds) {
      const track = directScene({ ...scene, birds: [sci] }, [{ sci, common: sci, clips: [] }]);
      expect(track.cues.length).toBeGreaterThan(1);
      expect(track.cues[0].atMs).toBe(0);
      expect(track.cues.every(c => c.event.clip === null && c.event.species_sci === sci)).toBe(true);
      expect(track.durationMs).toBeGreaterThan(track.cues.at(-1)!.atMs);
    }
    expect(directScene(scene, []).cues).toEqual([]);
  });

  it("favours regulars and refined birds while keeping a place for rarities", () => {
    // Identical parts, no family or company advantage. Compare actual
    // inclusion across many deals, not just the score of the first draw.
    const flock: SceneBird[] = Array.from({ length: 24 }, (_, i) => ({
      sci: "Test " + i, common: "Test", clips: [], visits: 10,
    }));
    Object.assign(flock[0], { visits: 2000 });
    Object.assign(flock[1], { refined: true });
    Object.assign(flock[2], { visits: 3, rare: true });
    Object.assign(flock[3], { visits: 3 });
    const appearances = flock.map(() => 0);
    for (let seed = 0; seed < 2000; seed++) {
      const picked = pickBirds(flock, seed);
      flock.forEach((bird, i) => { if (picked.includes(bird.sci)) appearances[i]++; });
    }
    const usual = appearances.slice(4).reduce((a, b) => a + b) / (flock.length - 4);
    expect(appearances[0]).toBeGreaterThan(usual);
    expect(appearances[0]).toBeLessThan(usual * 2);
    expect(appearances[1]).toBeGreaterThan(usual);
    expect(appearances[2]).toBeGreaterThan(appearances[3]);
    expect(Math.min(...appearances)).toBeGreaterThan(0);
  });

  it("keeps saved tracks stable as new visits change the station favourites", () => {
    const weights = Object.fromEntries(pool.map(b => [b.sci, sceneWeight(b)]));
    const saved = { ...scene, weights };
    expect(directScene(saved, pool.map((b, i) => ({ ...b, visits: 100 * i, refined: i === 3 }))))
      .toEqual(directScene(saved, pool));
  });

  it("only surprises with available seasons, matching species and believable weather", () => {
    expect(surpriseScene({ winter: [], spring: [], summer: [], fall: [] }, 1)).toBeNull();
    for (let seed = 0; seed < 100; seed++) {
      const result = surpriseScene(pools, seed)!;
      expect(result).toEqual(surpriseScene(pools, seed));
      expect(result.birds.length).toBeGreaterThan(0);
      if (result.weather === "snow") expect(result.season).toBe("winter");
      expect(result.birds.every(sci => pools[result.season].some(b => b.sci === sci))).toBe(true);
    }
  });
});
