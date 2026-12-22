// A squirrel at the feeder (#826), and a chipmunk (#851): when one comes,
// and how a visit is planned and posed. The drawing is components/feederStage.ts; the model is
// tools/blender/critter.py's.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHIP_POUCH_EMPTY,
  CRITTER_BUSY_GAP_S,
  CRITTER_BUSY_MEAN_S,
  CRITTER_GAP_S,
  CRITTER_IDLE_S,
  CRITTER_MODEL_URLS,
  CRITTER_REACH,
  REPLAY_CRITTER_CHANCE,
  REPLAY_CRITTER_FROM,
  REPLAY_CRITTER_GAP_S,
  REPLAY_CRITTER_MIN_MS,
  REPLAY_CRITTER_TO,
  beatAt,
  critterCast,
  critterDue,
  canFlee,
  feedingAt,
  pouchScale,
  critterPose,
  planFlee,
  planVisit,
  replayCritterAt,
  topOfClimb,
  type PostGeometry,
} from "./feederCritter";

const POST: PostGeometry = { half: 0.1, z: -0.22, shelf: 1.64, edge: 3.4 };
const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 3);

describe("critterDue", () => {
  const quiet = {
    nowMs: 1_000_000_000,
    quietSinceMs: 1_000_000_000 - (CRITTER_IDLE_S + 1) * 1000,
    lastGoneMs: 0,
    live: true,
    birds: 0,
    dark: false,
    visiting: false,
  };

  it("comes to an empty live feeder by day after the idle wait", () => {
    expect(critterDue(quiet)).toBe(true);
    expect(critterDue({ ...quiet, quietSinceMs: quiet.nowMs - (CRITTER_IDLE_S - 1) * 1000 })).toBe(false);
  });

  it("never comes at night, with a ground bird there, or twice at once", () => {
    expect(critterDue({ ...quiet, dark: true })).toBe(false);
    expect(critterDue({ ...quiet, groundBirds: 1 })).toBe(false);
    expect(critterDue({ ...quiet, birds: 1, groundBirds: 1, roll: 0 })).toBe(false);
    expect(critterDue({ ...quiet, visiting: true })).toBe(false);
  });

  it("comes now and then with birds at the feeder too (#838)", () => {
    const busy = { ...quiet, birds: 3, quietSinceMs: quiet.nowMs, tickS: 0.4 };
    // Not on a timetable: only on a lucky roll, a tick's share of the mean.
    expect(critterDue({ ...busy, roll: 0 })).toBe(true);
    expect(critterDue({ ...busy, roll: 0.4 / CRITTER_BUSY_MEAN_S - 1e-9 })).toBe(true);
    expect(critterDue({ ...busy, roll: 0.4 / CRITTER_BUSY_MEAN_S })).toBe(false);
    expect(critterDue({ ...busy })).toBe(false);
    // And not soon after the last one: a longer gap than an empty feeder's.
    expect(CRITTER_BUSY_GAP_S).toBeGreaterThan(CRITTER_GAP_S);
    expect(critterDue({ ...busy, roll: 0, lastGoneMs: busy.nowMs - (CRITTER_BUSY_GAP_S - 1) * 1000 })).toBe(false);
    expect(critterDue({ ...busy, roll: 0, lastGoneMs: busy.nowMs - CRITTER_BUSY_GAP_S * 1000 })).toBe(true);
  });

  it("leaves a gap after the last one went", () => {
    expect(critterDue({ ...quiet, lastGoneMs: quiet.nowMs - (CRITTER_GAP_S - 1) * 1000 })).toBe(false);
    expect(critterDue({ ...quiet, lastGoneMs: quiet.nowMs - CRITTER_GAP_S * 1000 })).toBe(true);
  });

  it("takes a shorter wait for testing", () => {
    const soon = { ...quiet, quietSinceMs: quiet.nowMs - 6000 };
    expect(critterDue(soon)).toBe(false);
    expect(critterDue({ ...soon, idleS: 5, gapS: 30 })).toBe(true);
  });

  describe("in a replay (#901)", () => {
    // A replay under way, its birds on the stage, its animal picked for now.
    const replay = { ...quiet, live: false, birds: 3, quietSinceMs: quiet.nowMs, replayAtMs: quiet.nowMs };

    it("comes at the moment picked for it, not before", () => {
      expect(critterDue(replay)).toBe(true);
      expect(critterDue({ ...replay, replayAtMs: replay.nowMs + 1 })).toBe(false);
      expect(critterDue({ ...replay, replayAtMs: replay.nowMs - 20_000 })).toBe(true);
      // With its birds gone too: the replay waits for nobody.
      expect(critterDue({ ...replay, birds: 0 })).toBe(true);
    });

    it("stays away from a replay that was given none, or has had its one", () => {
      expect(critterDue({ ...replay, replayAtMs: null })).toBe(false);
      expect(critterDue({ ...replay, replayAtMs: undefined })).toBe(false);
      // The live feeder's rules do not let one in by another door.
      expect(critterDue({ ...quiet, live: false })).toBe(false);
      expect(critterDue({ ...quiet, live: false, birds: 3, roll: 0 })).toBe(false);
    });

    it("is held back by the dark, a ground bird, or one already here", () => {
      expect(critterDue({ ...replay, dark: true })).toBe(false);
      expect(critterDue({ ...replay, groundBirds: 1 })).toBe(false);
      expect(critterDue({ ...replay, visiting: true })).toBe(false);
    });

    it("leaves a short gap after the last one, live or replayed", () => {
      expect(REPLAY_CRITTER_GAP_S).toBeLessThan(CRITTER_GAP_S);
      expect(critterDue({ ...replay, lastGoneMs: replay.nowMs - (REPLAY_CRITTER_GAP_S - 1) * 1000 })).toBe(false);
      expect(critterDue({ ...replay, lastGoneMs: replay.nowMs - REPLAY_CRITTER_GAP_S * 1000 })).toBe(true);
      expect(critterDue({ ...replay, lastGoneMs: replay.nowMs - 1000, replayGapS: 0 })).toBe(true);
    });
  });
});

describe("replayCritterAt (#901)", () => {
  /** The same numbers every time: the roll, then where in the replay. */
  const dealt = (...values: number[]) => {
    let i = 0;
    return () => values[i++ % values.length];
  };

  it("gives about every other replay a visit", () => {
    expect(replayCritterAt(dealt(REPLAY_CRITTER_CHANCE - 0.01, 0.5), 60_000)).not.toBeNull();
    expect(replayCritterAt(dealt(REPLAY_CRITTER_CHANCE, 0.5), 60_000)).toBeNull();
    let seed = 20261221;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let came = 0;
    for (let i = 0; i < 1000; i++) if (replayCritterAt(rnd, 60_000) !== null) came++;
    expect(came).toBeGreaterThan(400);
    expect(came).toBeLessThan(600);
  });

  it("picks a moment while the replay's birds are arriving", () => {
    for (const where of [0, 0.25, 0.5, 0.75, 0.999]) {
      const at = replayCritterAt(dealt(0, where), 100_000)!;
      expect(at).toBeGreaterThanOrEqual(100_000 * REPLAY_CRITTER_FROM);
      expect(at).toBeLessThanOrEqual(100_000 * REPLAY_CRITTER_TO);
    }
    expect(replayCritterAt(dealt(0, 0), 100_000)).toBeLessThan(replayCritterAt(dealt(0, 0.9), 100_000)!);
  });

  it("lets the first birds land in a replay of a few seconds", () => {
    expect(replayCritterAt(dealt(0, 0), 600)).toBe(REPLAY_CRITTER_MIN_MS);
    expect(replayCritterAt(dealt(0, 0.999), 4000)).toBe(REPLAY_CRITTER_MIN_MS);
    expect(replayCritterAt(dealt(0, 0), 0)).toBe(REPLAY_CRITTER_MIN_MS);
  });

  it("can be made certain, or never, for review", () => {
    expect(replayCritterAt(dealt(0.999, 0.5), 60_000, 1)).not.toBeNull();
    expect(replayCritterAt(dealt(0, 0.5), 60_000, 0)).toBeNull();
  });
});

describe("planFlee (#838, #839)", () => {
  const where = (plan: ReturnType<typeof planVisit>, kind: string) => {
    const b = plan.beats.find((x) => x.kind === kind)!;
    return b.t0 + b.dur / 2;
  };

  it("bolts off the post and away, faster than it ever runs on a visit", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = planVisit(seed, POST);
      const t = where(plan, "reach");
      const flee = planFlee(plan, POST, t)!;
      expect(flee.beats.map((b) => b.kind)).toEqual(["down", "hopoff", "run"]);
      // Off the post quickly, and out of view in a few seconds.
      expect(flee.total).toBeLessThan(4);
      // It starts where it was.
      const from = critterPose(plan, POST, t)!;
      const at0 = critterPose(flee, POST, 0)!;
      expect(at0.y).toBeCloseTo(from.y, 1);
      // And ends past the edge of the view.
      const last = flee.beats[flee.beats.length - 1] as { x1: number };
      expect(Math.abs(last.x1)).toBeGreaterThan(POST.edge);
    }
  });

  it("runs away from what startled it", () => {
    const plan = planVisit(7, POST);
    const t = where(plan, "sit");
    const x = critterPose(plan, POST, t)!.x;
    const right = planFlee(plan, POST, t, x - 1)!;
    const left = planFlee(plan, POST, t, x + 1)!;
    expect(right.beats.map((b) => b.kind)).toEqual(["run"]);
    expect((right.beats[0] as { x1: number }).x1).toBeGreaterThan(POST.edge);
    expect((left.beats[0] as { x1: number }).x1).toBeLessThan(-POST.edge);
  });

  it("waits to land when it is in mid air", () => {
    const plan = planVisit(3, POST);
    const t = where(plan, "leap");
    expect(canFlee(plan, t)).toBe(false);
    expect(planFlee(plan, POST, t)).toBeNull();
    expect(planFlee(plan, POST, plan.total + 1)).toBeNull();
  });
});

describe("planVisit", () => {
  it("is the same visit for the same seed", () => {
    expect(planVisit(42, POST)).toEqual(planVisit(42, POST));
  });

  it("comes from either side", () => {
    const sides = new Set(SEEDS.map((s) => planVisit(s, POST).side));
    expect(sides).toEqual(new Set([-1, 1]));
  });

  it("tries for about half a minute, and the whole visit stays short", () => {
    for (const seed of SEEDS) {
      const plan = planVisit(seed, POST);
      expect(plan.trying).toBeGreaterThanOrEqual(17);
      expect(plan.trying).toBeLessThan(34);
      expect(plan.total).toBeLessThan(60);
    }
  });

  it("opens with the plain try and falls off at most once", () => {
    for (const seed of SEEDS) {
      const kinds = planVisit(seed, POST).beats.map((b) => b.kind);
      const firstTry = kinds.findIndex((k) => !["run", "sit", "leap", "climb"].includes(k));
      expect(kinds[firstTry]).toBe("reach");
      expect(kinds.filter((k) => k === "fall").length).toBeLessThanOrEqual(1);
      expect(kinds.slice(0, 2)).toEqual(["run", "sit"]);
      expect(kinds[kinds.length - 1]).toBe("run");
    }
  });

  it("some visits have a fall in them", () => {
    expect(SEEDS.some((s) => planVisit(s, POST).beats.some((b) => b.kind === "fall"))).toBe(true);
  });

  it("often settles for the seed on the ground when it gives up (#835)", () => {
    const plans = SEEDS.map((s) => planVisit(s, POST));
    const foraging = plans.filter((p) => p.beats.some((b) => b.kind === "nibble"));
    expect(foraging.length).toBeGreaterThan(plans.length * 0.4);
    expect(foraging.length).toBeLessThan(plans.length * 0.8);
    for (const plan of foraging) {
      const kinds = plan.beats.map((b) => b.kind);
      // After its tries, never before them; and it leaves with one.
      expect(kinds.indexOf("nibble")).toBeGreaterThan(kinds.lastIndexOf("hopoff"));
      expect(kinds.slice(-2)).toEqual(["grab", "run"]);
    }
  });

  it("eats a seed at each nibble and the grab, and runs off carrying one", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const plan = planVisit(seed, POST);
      const bites = plan.beats.filter((b) => b.kind === "nibble" || b.kind === "grab").length;
      if (!bites) continue;
      let eats = 0;
      let was = false;
      for (let t = 0; t < plan.total; t += 1 / 60) {
        const p = critterPose(plan, POST, t)!;
        if (p.eat && !was) eats++;
        was = p.eat;
        // On the ground, under the shelf's front, when it eats.
        if (p.eat) expect(p.y).toBe(0);
      }
      expect(eats).toBe(bites);
      expect(critterPose(plan, POST, plan.total - 0.5)!.carry).toBe(true);
      expect(critterPose(plan, POST, plan.beats[0].dur / 2)!.carry).toBe(false);
    }
  });

  it("lays its beats end to end", () => {
    const plan = planVisit(9, POST);
    let t = 0;
    for (const b of plan.beats) {
      expect(b.t0).toBeCloseTo(t, 9);
      expect(b.dur).toBeGreaterThan(0);
      t += b.dur;
    }
    expect(plan.total).toBeCloseTo(t, 9);
  });
});

describe("critterPose", () => {
  it("starts and ends out of view at ground level", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = planVisit(seed, POST);
      const first = critterPose(plan, POST, 0)!;
      expect(Math.abs(first.x)).toBeCloseTo(POST.edge, 5);
      expect(first.y).toBeLessThan(0.06);
      const last = critterPose(plan, POST, plan.total - 1e-3)!;
      expect(Math.abs(last.x)).toBeGreaterThan(POST.edge);
      expect(Math.sign(first.x)).toBe(plan.side);
      expect(critterPose(plan, POST, plan.total)).toBeNull();
      expect(critterPose(plan, POST, -0.1)).toBeNull();
    }
  });

  it("never gets past the shelf, and never through the ground", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = planVisit(seed, POST);
      for (let t = 0; t < plan.total; t += 1 / 30) {
        const p = critterPose(plan, POST, t)!;
        expect(p.y + (p.pitch < -1 ? CRITTER_REACH : 0)).toBeLessThanOrEqual(POST.shelf + 0.03);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });

  it("is on the post, nose up and on its own side, while it tries", () => {
    const plan = planVisit(5, POST);
    for (const b of plan.beats) {
      if (!["reach", "bonk", "peek"].includes(b.kind)) continue;
      const p = critterPose(plan, POST, b.t0 + b.dur / 2)!;
      expect(p.pitch).toBeCloseTo(-Math.PI / 2, 5);
      expect(Math.sign(p.x)).toBe(plan.side);
      expect(Math.abs(p.x)).toBeLessThan(POST.half);
      expect(p.y).toBeGreaterThan(topOfClimb(POST) - 0.1);
    }
  });

  it("never jumps from one frame to the next", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = planVisit(seed, POST);
      let was = critterPose(plan, POST, 0)!;
      for (let t = 1 / 60; t < plan.total; t += 1 / 60) {
        const p = critterPose(plan, POST, t)!;
        const b = beatAt(plan, t)!;
        // Running is the fastest it moves: about two units a second.
        const fast = b.kind === "run" ? 0.12 : 0.09;
        expect(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)).toBeLessThan(fast);
        expect(Math.abs(p.pitch - was.pitch)).toBeLessThan(0.25);
        expect(Math.abs(p.yaw - was.yaw)).toBeLessThan(0.25);
        was = p;
      }
    }
    // Every frame of 40 visits: about 3 s at a desk and over Vitest's 5 s
    // on a slow CI runner, where it has timed out without failing a check.
  }, 30_000);
});

describe("the model", () => {
  it("is in the web app's public folder", () => {
    for (const url of Object.values(CRITTER_MODEL_URLS)) {
      expect(existsSync(join(__dirname, "..", "public", url))).toBe(true);
    }
  });

  it("has the parts the stage turns", () => {
    const file = readFileSync(join(__dirname, "..", "public", CRITTER_MODEL_URLS.squirrel));
    const size = file.readUInt32LE(12);
    const json = JSON.parse(file.subarray(20, 20 + size).toString("utf8"));
    const names = new Set(json.nodes.map((n: { name: string }) => n.name));
    for (const part of ["critter", "body", "head", "arm_L", "arm_R", "leg_L", "leg_R", "tail_1", "tail_2", "tail_3"]) {
      expect(names.has(part)).toBe(true);
    }
  });

  it("gives the chipmunk its cheek pouches", () => {
    const file = readFileSync(join(__dirname, "..", "public", CRITTER_MODEL_URLS.chipmunk));
    const size = file.readUInt32LE(12);
    const json = JSON.parse(file.subarray(20, 20 + size).toString("utf8"));
    const names = new Set(json.nodes.map((n: { name: string }) => n.name));
    for (const part of ["critter", "body", "head", "pouch_L", "pouch_R", "tail_3"]) {
      expect(names.has(part)).toBe(true);
    }
  });
});

describe("the chipmunk (#851)", () => {
  const chip = (seed: number, from?: -1 | 1) => planVisit(seed, POST, "chipmunk", from);
  const kinds = (seed: number) => chip(seed).beats.map((b) => b.kind);

  it("is the same visit for the same seed, from either side, or the side it is sent", () => {
    expect(chip(42)).toEqual(chip(42));
    expect(new Set(SEEDS.map((s) => chip(s).side))).toEqual(new Set([-1, 1]));
    for (const seed of SEEDS.slice(0, 20)) {
      expect(chip(seed, 1).side).toBe(1);
      expect(chip(seed, -1).side).toBe(-1);
      expect(planVisit(seed, POST, "squirrel", -1).side).toBe(-1);
    }
  });

  it("never goes up the post: it stays on the ground", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = chip(seed);
      expect(plan.beats.some((b) => ["leap", "climb", "reach", "bonk", "fall"].includes(b.kind))).toBe(false);
      for (let t = 0; t < plan.total; t += 1 / 30) {
        const p = critterPose(plan, POST, t)!;
        expect(p.pitch).toBe(0);
        expect(p.y).toBeGreaterThanOrEqual(-1e-9);
        expect(p.y).toBeLessThan(0.06);
      }
    }
  });

  it("comes in from just out of view and goes out of it", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = chip(seed);
      expect(Math.abs(critterPose(plan, POST, 0)!.x)).toBeCloseTo(POST.edge, 5);
      expect(Math.abs(critterPose(plan, POST, plan.total - 1e-3)!.x)).toBeGreaterThan(POST.edge);
      expect(plan.total).toBeLessThan(45);
    }
  });

  it("feeds in the spill under the shelves, on its own side of the post", () => {
    for (const seed of SEEDS) {
      const plan = chip(seed);
      for (const b of plan.beats) {
        if (b.kind !== "stuff") continue;
        expect(Math.sign(b.x)).toBe(plan.side);
        expect(Math.abs(b.x)).toBeGreaterThan(POST.half + 0.15);
        expect(Math.abs(b.x)).toBeLessThan(1);
        expect(b.z).toBeGreaterThan(POST.z);
        expect(b.z).toBeLessThan(POST.z + 0.75);
      }
      expect(Math.sign(feedingAt(plan))).toBe(plan.side);
    }
  });

  it("darts faster than the squirrel runs, in spurts with dead stops", () => {
    const top = (plan: ReturnType<typeof planVisit>) => {
      let best = 0;
      for (const b of plan.beats) {
        if (b.kind !== "run") continue;
        best = Math.max(best, Math.abs(b.x1 - b.x0) / (b.dur - b.turn));
      }
      return best;
    };
    for (const seed of SEEDS.slice(0, 40)) {
      expect(top(chip(seed))).toBeGreaterThan(top(planVisit(seed, POST)) * 1.4);
      // In: a dash, a stop, a dash.
      expect(kinds(seed).slice(0, 3)).toEqual(["run", "alert", "run"]);
    }
  });

  it("fills its cheeks a seed at a time, shows them off full, and goes", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const plan = chip(seed);
      const loads = plan.beats.filter((b) => b.kind === "full").length;
      expect(loads).toBeGreaterThanOrEqual(1);
      expect(loads).toBeLessThanOrEqual(2);
      // Five to seven seeds the first time.
      const k = kinds(seed);
      const first = k.slice(0, k.indexOf("full")).filter((x) => x === "stuff").length;
      expect(first).toBeGreaterThanOrEqual(5);
      expect(first).toBeLessThanOrEqual(7);
      let was = critterPose(plan, POST, 0)!.pouch;
      expect(was).toBe(0);
      let eats = 0;
      let eating = false;
      for (let t = 1 / 60; t < plan.total; t += 1 / 60) {
        const p = critterPose(plan, POST, t)!;
        const b = beatAt(plan, t)!;
        expect(p.pouch).toBeGreaterThanOrEqual(0);
        expect(p.pouch).toBeLessThanOrEqual(1 + 1e-9);
        // Only ever filling, until it is out of view emptying them.
        if (b.kind !== "away" && b.kind !== "run") expect(p.pouch).toBeGreaterThanOrEqual(was - 1e-9);
        if (b.kind === "full") expect(p.pouch).toBeCloseTo(1, 5);
        if (b.kind === "away") expect(Math.abs(p.x)).toBeGreaterThan(POST.edge);
        if (p.eat && !eating) eats++;
        eating = p.eat;
        was = p.pouch;
      }
      expect(eats).toBe(plan.beats.filter((b) => b.kind === "stuff").length);
    }
  });

  it("runs off full, and comes back empty when it comes back", () => {
    let back = 0;
    for (const seed of SEEDS) {
      const plan = chip(seed);
      const full = plan.beats.findIndex((b) => b.kind === "full");
      const after = plan.beats[full + 1];
      expect(after.kind).toBe("run");
      expect(critterPose(plan, POST, after.t0 + after.dur / 2)!.pouch).toBeCloseTo(1, 5);
      const away = plan.beats.find((b) => b.kind === "away");
      if (!away) continue;
      back++;
      expect(critterPose(plan, POST, away.t0 + away.dur + 0.3)!.pouch).toBe(0);
    }
    // As often as not.
    expect(back).toBeGreaterThan(SEEDS.length * 0.35);
    expect(back).toBeLessThan(SEEDS.length * 0.75);
  });

  it("never jumps from one frame to the next", () => {
    for (const seed of SEEDS.slice(0, 40)) {
      const plan = chip(seed);
      let was = critterPose(plan, POST, 0)!;
      for (let t = 1 / 60; t < plan.total; t += 1 / 60) {
        const p = critterPose(plan, POST, t)!;
        const b = beatAt(plan, t)!;
        if (b.kind !== "away" && beatAt(plan, t - 1 / 60)?.kind !== "away") {
          // A dash is the fastest it goes: over three units a second.
          expect(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z)).toBeLessThan(b.kind === "run" ? 0.12 : 0.09);
          // It spins round on the spot faster than the squirrel does.
          expect(Math.abs(p.yaw - was.yaw)).toBeLessThan(0.5);
          expect(Math.abs(p.pouch - was.pouch)).toBeLessThan(0.1);
        }
        was = p;
      }
    }
  });

  it("bolts with its cheeks as they were, faster than the squirrel", () => {
    for (const seed of SEEDS.slice(0, 30)) {
      const plan = chip(seed);
      const stuffs = plan.beats.filter((b) => b.kind === "stuff");
      const b = stuffs[3];
      const t = b.t0 + b.dur - 0.05;
      const flee = planFlee(plan, POST, t, b.x - 1)!;
      expect(flee.beats.map((x) => x.kind)).toEqual(["run"]);
      expect(critterPose(flee, POST, 0.2)!.pouch).toBeCloseTo(critterPose(plan, POST, t)!.pouch, 5);
      expect(flee.total).toBeLessThan(2);
      // Out of view emptying its cheeks, it can't be startled.
      const away = plan.beats.find((x) => x.kind === "away");
      if (away) expect(planFlee(plan, POST, away.t0 + 0.5)).toBeNull();
    }
  });
});

describe("pouchScale (#851)", () => {
  it("is small when empty, whole when full, and only grows between", () => {
    expect(pouchScale(0)).toEqual(CHIP_POUCH_EMPTY);
    expect(pouchScale(1)).toEqual([1, 1, 1]);
    let was = pouchScale(0);
    for (let f = 0.05; f <= 1; f += 0.05) {
      const s = pouchScale(f);
      for (let i = 0; i < 3; i++) expect(s[i]).toBeGreaterThanOrEqual(was[i]);
      was = s;
    }
  });
});

describe("critterCast (#851)", () => {
  const roll = (...v: number[]) => {
    let i = 0;
    return () => v[i++ % v.length];
  };
  const BOTH = ["squirrel", "chipmunk"] as const;

  it("sends whichever kinds have come", () => {
    expect(critterCast(roll(0.9), [])).toEqual([]);
    expect(critterCast(roll(0.1, 0.2, 0.9), ["squirrel"]).map((c) => c.kind)).toEqual(["squirrel"]);
    expect(critterCast(roll(0.9, 0.2, 0.9), ["chipmunk"]).map((c) => c.kind)).toEqual(["chipmunk"]);
  });

  it("is as often the chipmunk as the squirrel, and now and then both", () => {
    let chip = 0;
    let both = 0;
    const n = 4000;
    const rnd = (() => {
      let s = 12345;
      return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
    })();
    for (let i = 0; i < n; i++) {
      const cast = critterCast(rnd, BOTH);
      if (cast[0].kind === "chipmunk") chip++;
      if (cast.length === 2) both++;
    }
    expect(chip / n).toBeGreaterThan(0.45);
    expect(chip / n).toBeLessThan(0.55);
    expect(both / n).toBeGreaterThan(0.25);
    expect(both / n).toBeLessThan(0.35);
  });

  it("sends the two from opposite sides, the second a few seconds later", () => {
    const cast = critterCast(roll(0.2, 0.7, 0.1, 0.5), BOTH);
    expect(cast.map((c) => c.kind)).toEqual(["chipmunk", "squirrel"]);
    expect(cast[1].from).toBe(-cast[0].from);
    expect(cast[0].afterS).toBe(0);
    expect(cast[1].afterS).toBeGreaterThanOrEqual(3);
    expect(cast[1].afterS).toBeLessThanOrEqual(10);
  });

  it("does as ?critter= says", () => {
    expect(critterCast(roll(0.1), BOTH, "squirrel").map((c) => c.kind)).toEqual(["squirrel"]);
    expect(critterCast(roll(0.9), BOTH, "chipmunk").map((c) => c.kind)).toEqual(["chipmunk"]);
    expect(critterCast(roll(0.9), BOTH, "both")).toHaveLength(2);
    expect(critterCast(roll(0.9), ["squirrel"], "chipmunk")).toEqual([]);
  });
});
