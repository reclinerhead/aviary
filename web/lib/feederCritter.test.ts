// A squirrel at the feeder (#826): when one comes, and how a visit is
// planned and posed. The drawing is components/feederStage.ts; the model is
// tools/blender/critter.py's.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CRITTER_BUSY_GAP_S,
  CRITTER_BUSY_MEAN_S,
  CRITTER_GAP_S,
  CRITTER_IDLE_S,
  CRITTER_MODEL_URLS,
  CRITTER_REACH,
  beatAt,
  critterDue,
  canFlee,
  critterPose,
  planFlee,
  planVisit,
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

  it("never comes to a replay, at night, with a ground bird there, or twice at once", () => {
    expect(critterDue({ ...quiet, live: false })).toBe(false);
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
  });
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
});
