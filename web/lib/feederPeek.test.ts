import { describe, expect, it } from "vitest";
import {
  PEEK_BLINK_S,
  PEEK_CHANCE,
  PEEK_FLEE_S,
  PEEK_GAP_S,
  PEEK_IN_S,
  PEEK_MAX_BIRDS,
  PEEK_TAP_S,
  fleePeek,
  peekChance,
  peekDue,
  peekPlace,
  peekPose,
  planPeek,
} from "./feederPeek";

const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 1);

describe("peekDue", () => {
  const ok = {
    nowMs: 10_000_000,
    lastMs: 0,
    species_sci: "Poecile atricapillus",
    birds: 1,
    dark: false,
    covered: false,
    peeking: false,
    roll: 0,
  };

  it("lets a bird look in when the scene is quiet and nothing is open", () => {
    expect(peekDue(ok)).toBe(true);
  });

  it("never at night, over a card, the tour or the list, or twice at once", () => {
    expect(peekDue({ ...ok, dark: true })).toBe(false);
    expect(peekDue({ ...ok, covered: true })).toBe(false);
    expect(peekDue({ ...ok, peeking: true })).toBe(false);
  });

  it("not on a busy feeder", () => {
    expect(peekDue({ ...ok, birds: PEEK_MAX_BIRDS })).toBe(true);
    expect(peekDue({ ...ok, birds: PEEK_MAX_BIRDS + 1 })).toBe(false);
  });

  it("is rare: a long wait after the last one", () => {
    const lastMs = ok.nowMs - (PEEK_GAP_S - 1) * 1000;
    expect(peekDue({ ...ok, lastMs })).toBe(false);
    expect(peekDue({ ...ok, lastMs: ok.nowMs - PEEK_GAP_S * 1000 })).toBe(true);
    expect(peekDue({ ...ok, lastMs, gapS: 10 })).toBe(true);
  });

  it("is a matter of chance, and likelier for the curious species", () => {
    expect(peekChance("Poecile atricapillus")).toBe(PEEK_CHANCE.curious);
    expect(peekChance("Baeolophus bicolor")).toBe(PEEK_CHANCE.curious);
    expect(peekChance("Cardinalis cardinalis")).toBe(PEEK_CHANCE.other);
    const roll = (PEEK_CHANCE.curious + PEEK_CHANCE.other) / 2;
    expect(peekDue({ ...ok, roll })).toBe(true);
    expect(peekDue({ ...ok, roll, species_sci: "Cardinalis cardinalis" })).toBe(false);
    expect(peekDue({ ...ok, roll: 0.99 })).toBe(false);
  });
});

describe("planPeek", () => {
  it("is the same peek for the same seed", () => {
    expect(planPeek(42)).toEqual(planPeek(42));
  });

  it("comes in from either side, or the side asked for", () => {
    const edges = new Set(seeds.map((s) => planPeek(s).edge));
    expect(edges).toEqual(new Set(["left", "right"]));
    for (const s of seeds.slice(0, 20)) expect(planPeek(s, "left").edge).toBe("left");
  });

  it("stays only a moment, with everything in order", () => {
    for (const s of seeds) {
      const p = planPeek(s);
      expect(p.endS).toBeGreaterThan(4);
      expect(p.endS).toBeLessThan(8.5);
      expect(p.looks[0].at).toBe(0);
      for (let i = 1; i < p.looks.length; i++) expect(p.looks[i].at).toBeGreaterThan(p.looks[i - 1].at);
      expect(p.closeAt).toBeGreaterThan(PEEK_IN_S);
      expect(p.closeEnd).toBeGreaterThan(p.closeAt);
      expect(p.outAt).toBeGreaterThan(p.closeEnd);
      if (p.tapAt !== null) {
        expect(p.tapAt).toBeGreaterThan(p.closeAt);
        expect(p.tapAt + PEEK_TAP_S).toBeLessThan(p.closeEnd);
      }
      for (const b of p.blinks) {
        expect(b).toBeGreaterThan(0);
        expect(b + PEEK_BLINK_S).toBeLessThan(p.outAt);
      }
    }
  });

  it("cocks its head one way and then the other", () => {
    for (const s of seeds) {
      const [a, b] = planPeek(s).looks;
      expect(Math.sign(a.tilt)).toBe(-Math.sign(b.tilt));
      expect(Math.abs(a.tilt)).toBeGreaterThan(0.3);
    }
  });

  it("taps the glass more often than not, but not always", () => {
    const taps = seeds.filter((s) => planPeek(s).tapAt !== null).length;
    expect(taps).toBeGreaterThan(seeds.length * 0.5);
    expect(taps).toBeLessThan(seeds.length * 0.85);
  });
});

describe("peekPose", () => {
  const plan = planPeek(12345);

  it("is out of sight before it starts and when it is over", () => {
    expect(peekPose(plan, -0.1).show).toBe(0);
    expect(peekPose(plan, 0).show).toBeCloseTo(0);
    const end = peekPose(plan, plan.endS);
    expect(end.show).toBeCloseTo(0);
    expect(end.done).toBe(true);
    expect(peekPose(plan, plan.endS - 0.01).done).toBe(false);
  });

  it("pops in past its place and settles there", () => {
    let top = 0;
    for (let t = 0; t <= PEEK_IN_S; t += 0.01) top = Math.max(top, peekPose(plan, t).show);
    expect(top).toBeGreaterThan(1.02);
    expect(top).toBeLessThan(1.2);
    expect(peekPose(plan, PEEK_IN_S).show).toBeCloseTo(1);
    expect(peekPose(plan, plan.outAt - 0.01).show).toBeCloseTo(1);
  });

  it("holds each look until the next", () => {
    const [a, b] = plan.looks;
    expect(peekPose(plan, b.at - 0.01).tilt).toBe(a.tilt);
    expect(peekPose(plan, b.at).tilt).toBe(b.tilt);
  });

  it("leans in and sits back", () => {
    expect(peekPose(plan, plan.closeAt).close).toBe(0);
    expect(peekPose(plan, (plan.closeAt + plan.closeEnd) / 2).close).toBeCloseTo(1);
    expect(peekPose(plan, plan.outAt).close).toBeCloseTo(0);
  });

  it("puts its beak on the glass at the tap, and only then", () => {
    const tapper = planPeek(seeds.find((s) => planPeek(s).tapAt !== null)!);
    expect(peekPose(tapper, tapper.tapAt!).tap).toBeCloseTo(1);
    expect(peekPose(tapper, tapper.tapAt! - PEEK_TAP_S).tap).toBe(0);
    expect(peekPose(tapper, tapper.tapAt! + PEEK_TAP_S).tap).toBe(0);
    const quiet = planPeek(seeds.find((s) => planPeek(s).tapAt === null)!);
    for (let t = 0; t < quiet.endS; t += 0.02) expect(peekPose(quiet, t).tap).toBe(0);
  });

  it("blinks", () => {
    const b = plan.blinks[0];
    expect(peekPose(plan, b + PEEK_BLINK_S / 2).blink).toBeCloseTo(1);
    expect(peekPose(plan, b - 0.01).blink).toBe(0);
  });
});

describe("fleePeek", () => {
  const plan = planPeek(12345);

  it("ducks out at once, from wherever it had got to", () => {
    const t = plan.closeAt + 0.2;
    const fled = fleePeek(plan, t);
    expect(fled.outAt).toBe(t);
    expect(fled.endS).toBeCloseTo(t + PEEK_FLEE_S);
    expect(peekPose(fled, t).show).toBeCloseTo(1);
    expect(peekPose(fled, fled.endS).done).toBe(true);
    // No tap and no new look once it is going.
    for (let u = t; u < fled.endS; u += 0.01) expect(peekPose(fled, u).tap).toBe(0);
    expect(fled.looks.every((l) => l.at <= t)).toBe(true);
  });

  it("leaves a bird already going alone", () => {
    expect(fleePeek(plan, plan.outAt + 0.05)).toBe(plan);
  });
});

describe("peekPlace", () => {
  it("is at the side asked for, in the upper half, leaning in", () => {
    const l = peekPlace("left");
    const r = peekPlace("right");
    expect(l.x).toBe(-1);
    expect(r.x).toBe(1);
    expect(l.y).toBeGreaterThan(0);
    expect(l.y).toBeLessThan(0.5);
    expect(r.y).toBe(l.y);
    expect(l.turn).toBe(-r.turn);
  });
});
