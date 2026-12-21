import { describe, expect, it } from "vitest";
import {
  LAND_FIRST_S,
  SHIFT_S,
  SHIFT_WAIT_S,
  TOUCH_S,
  VEER_CLEAR,
  VEER_TURN_RATE,
  arrivalProgress,
  giveWay,
  halfTurn,
  landingShare,
  landingTurn,
  veerBack,
  veerHeading,
  veerLeft,
} from "./feederGiveWay";

/** The shortest flight in the stage gives an arriving bird (`FLY_IN_S`). */
const SHORTEST_ARRIVAL_S = 2.7;

describe("arrivalProgress", () => {
  it("starts where the bird takes off and ends on the perch", () => {
    expect(arrivalProgress(0)).toBe(0);
    expect(arrivalProgress(1)).toBe(1);
    expect(arrivalProgress(-1)).toBe(0);
    expect(arrivalProgress(2)).toBe(1);
  });

  it("only ever goes forward, and brakes into the perch", () => {
    let last = 0;
    for (let raw = 0.01; raw <= 1; raw += 0.01) {
      const u = arrivalProgress(raw);
      expect(u).toBeGreaterThan(last);
      last = u;
    }
    // Most of the way there with half the time gone.
    expect(arrivalProgress(0.5)).toBeGreaterThan(0.8);
    // The last tenth of the time covers very little of the path.
    expect(1 - arrivalProgress(0.9)).toBeLessThan(0.01);
  });
});

describe("giveWay", () => {
  it("sends a bird that has not taken off straight to the shelf", () => {
    expect(giveWay(-0.6, 2.7)).toEqual({ kind: "aim" });
    expect(giveWay(0, 2.7)).toEqual({ kind: "aim" });
  });

  it("bends the flight of a bird still well out", () => {
    const plan = giveWay(0.5, 2.9);
    expect(plan.kind).toBe("veer");
    if (plan.kind !== "veer") return;
    // The bend begins where the bird is and is over before the perch.
    expect(plan.from).toBeCloseTo(arrivalProgress(0.5 / 2.9), 10);
    expect(plan.to).toBeGreaterThan(plan.from);
    expect(plan.to).toBeLessThan(1);
    expect(1 - plan.to).toBeCloseTo((1 - arrivalProgress(0.5 / 2.9)) * VEER_CLEAR, 10);
  });

  it("lets a bird nearly at the cage land on it first", () => {
    const durationS = 3;
    const plan = giveWay(durationS - 0.4, durationS);
    expect(plan.kind).toBe("land");
    if (plan.kind !== "land") return;
    // It lets go when a bird already on the cage would.
    expect(0.4 + plan.holdS).toBeCloseTo(SHIFT_WAIT_S, 10);
  });

  it("holds the cage a moment even when it lands late", () => {
    const durationS = 3;
    const plan = giveWay(durationS - LAND_FIRST_S, durationS);
    expect(plan).toEqual({ kind: "land", holdS: TOUCH_S });
    expect(giveWay(durationS - LAND_FIRST_S - 0.01, durationS).kind).toBe("veer");
  });

  it("is off the cage and on its shelf before a woodpecker can land", () => {
    for (const durationS of [2.7, 2.95, 3.2, 5.2, 5.7]) {
      for (let tS = 0.05; tS < durationS; tS += 0.05) {
        const plan = giveWay(tS, durationS);
        if (plan.kind !== "land") continue;
        expect(plan.holdS).toBeGreaterThanOrEqual(TOUCH_S);
        expect(durationS - tS + plan.holdS + SHIFT_S).toBeLessThan(SHORTEST_ARRIVAL_S);
      }
    }
  });

  it("always has time for the bend, however long the flight", () => {
    /** The share of its flight time gone when a bird is at `u` of its path. */
    const timeAt = (u: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (arrivalProgress(mid) < u) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    };
    // An ordinary arrival, and a special visitor's long swoop.
    for (const durationS of [2.7, 3.2, 5.2, 5.7]) {
      for (let tS = 0.01; tS < durationS; tS += 0.01) {
        const plan = giveWay(tS, durationS);
        if (plan.kind !== "veer") continue;
        const leftS = durationS - tS;
        expect(leftS).toBeGreaterThan(LAND_FIRST_S);
        // The bend takes a good half of the time the bird has left, and is
        // over well before it lands.
        const bendS = (timeAt(plan.to) - timeAt(plan.from)) * durationS;
        expect(bendS).toBeGreaterThan(leftS * 0.55);
        expect(bendS).toBeGreaterThan(0.7);
        expect((1 - timeAt(plan.to)) * durationS).toBeGreaterThan(leftS * 0.3);
      }
    }
  });
});

describe("veerLeft", () => {
  it("is all of the first landing place before the bend and none after", () => {
    expect(veerLeft(0.2, 0.4, 0.9)).toBe(1);
    expect(veerLeft(0.4, 0.4, 0.9)).toBe(1);
    expect(veerLeft(0.9, 0.4, 0.9)).toBe(0);
    expect(veerLeft(1, 0.4, 0.9)).toBe(0);
    expect(veerLeft(0.65, 0.4, 0.9)).toBeCloseTo(0.5, 10);
  });

  it("falls steadily, and gently at both ends", () => {
    let last = 1;
    for (let u = 0.41; u <= 0.9; u += 0.01) {
      const k = veerLeft(u, 0.4, 0.9);
      expect(k).toBeLessThanOrEqual(last);
      last = k;
    }
    expect(1 - veerLeft(0.41, 0.4, 0.9)).toBeLessThan(0.002);
    expect(veerLeft(0.89, 0.4, 0.9)).toBeLessThan(0.002);
  });

  it("copes with a bend that has no length", () => {
    expect(veerLeft(0.5, 0.7, 0.7)).toBe(1);
    expect(veerLeft(0.8, 0.7, 0.7)).toBe(0);
  });
});

describe("a bent flight", () => {
  // A flight in from the right to the cage, bent over to a shelf perch
  // down and to the left of it, as the stage draws it: the path to the new
  // perch, and `veerBack` of the way back to the first one.
  const from = { x: 12, y: 8 };
  const ctrl = { x: 3, y: 6 };
  const cage = { x: 0.7, y: 4.1 };
  const shelf = { x: -1.15, y: 3 };
  const curve = (u: number, to: { x: number; y: number }) => ({
    x: (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * ctrl.x + u * u * to.x,
    y: (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * ctrl.y + u * u * to.y,
  });
  const veer = (tS: number, durationS: number) => {
    const plan = giveWay(tS, durationS);
    if (plan.kind !== "veer") throw new Error("expected a veer");
    return plan;
  };
  const bentBy = (plan: { from: number; to: number }) => (u: number) => {
    const p = curve(u, shelf);
    const k = veerBack(u, plan.from, plan.to);
    return { x: p.x + (cage.x - shelf.x) * k, y: p.y + (cage.y - shelf.y) * k };
  };
  const plan = veer(1.2, 2.9);
  const bent = bentBy(plan);

  it("is the flight to the cage until the bend begins", () => {
    for (let u = 0; u <= plan.from; u += 0.01) {
      expect(bent(u).x).toBeCloseTo(curve(u, cage).x, 10);
      expect(bent(u).y).toBeCloseTo(curve(u, cage).y, 10);
    }
  });

  it("is the flight to the shelf once the bend is over, and ends on the perch", () => {
    for (let u = plan.to; u <= 1; u += 0.001) {
      expect(bent(u).x).toBeCloseTo(curve(u, shelf).x, 10);
      expect(bent(u).y).toBeCloseTo(curve(u, shelf).y, 10);
    }
    expect(bent(1).x).toBeCloseTo(shelf.x, 10);
    expect(bent(1).y).toBeCloseTo(shelf.y, 10);
  });

  /** How far a bird on path `at` moves in one frame of sixty a second. */
  const step = (at: (u: number) => { x: number; y: number }, tS: number, durationS: number) => {
    const a = at(arrivalProgress(tS / durationS));
    const b = at(arrivalProgress((tS + 1 / 60) / durationS));
    return Math.hypot(b.x - a.x, b.y - a.y);
  };

  it("never jumps: frame by frame it moves about as far as an ordinary arrival", () => {
    // The flight from the moment the woodpecker is heard.
    const durationS = 2.9;
    const plain = step((u) => curve(u, cage), 1.2, durationS);
    let most = 0;
    for (let tS = 1.2; tS < durationS; tS += 1 / 60) most = Math.max(most, step(bent, tS, durationS));
    // Never much faster than it was already flying.
    expect(most).toBeLessThan(plain * 2);
    // Before #908 the landing place moved at a stroke, and the bird went
    // with it: over half the way between the two perches in one frame.
    const u = arrivalProgress(1.2 / durationS);
    const jumped = Math.hypot(curve(u, cage).x - curve(u, shelf).x, curve(u, cage).y - curve(u, shelf).y);
    expect(jumped).toBeGreaterThan(1);
    expect(most).toBeLessThan(jumped / 10);
  });

  it("never darts either, whenever the woodpecker is heard and however long the flight", () => {
    for (const durationS of [2.7, 3.2, 5.2, 5.7]) {
      for (let heardS = 0.1; durationS - heardS > LAND_FIRST_S; heardS += 0.1) {
        const path = bentBy(veer(heardS, durationS));
        // No faster through the bend than it was flying when it began, or
        // than the flutter down from the cage is at its quickest.
        const was = step((u) => curve(u, cage), heardS, durationS);
        let most = 0;
        for (let tS = heardS; tS < durationS; tS += 1 / 60) most = Math.max(most, step(path, tS, durationS));
        expect(most).toBeLessThan(Math.max(was * 1.05, 0.12));
      }
    }
  });

  it("moves the whole landing place only at the perch", () => {
    expect(landingShare(0)).toBe(0);
    expect(landingShare(0.5)).toBe(0.25);
    expect(landingShare(1)).toBe(1);
  });
});

describe("veerHeading", () => {
  it("comes round to a level path's heading in a fraction of a second", () => {
    let heading = 0.4;
    for (let i = 0; i < 18; i++) heading = veerHeading(heading, 1.4, 1, 1 / 60);
    // Three tenths of a second: nearly all the way.
    expect(1.4 - heading).toBeLessThan(1 * Math.exp(-VEER_TURN_RATE * 0.3) * 1.2);
    expect(heading).toBeLessThan(1.4);
  });

  it("holds its heading where the path drops straight down", () => {
    expect(veerHeading(0.4, 2.9, 0, 1 / 60)).toBeCloseTo(0.4, 12);
    // Dropping steeply, it barely turns however far round the path's heading is.
    expect(Math.abs(veerHeading(0.4, 2.9, 0.3, 1 / 60) - 0.4)).toBeLessThan(0.02);
  });

  it("never turns further in a frame than the path's heading is from its own", () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 20, 0.5]) {
      const to = veerHeading(0.4, 1.4, 1, dt);
      expect(to).toBeGreaterThan(0.4);
      expect(to).toBeLessThanOrEqual(1.4);
    }
  });

  it("turns the short way round", () => {
    const to = veerHeading(3, -3, 1, 1 / 60);
    // From 3 to -3 the short way is on past half a turn, not back through zero.
    expect(to).toBeGreaterThan(3);
    expect(Math.abs(to)).toBeLessThanOrEqual(Math.PI);
  });
});

describe("halfTurn", () => {
  it("brings an angle to within half a turn of zero", () => {
    expect(halfTurn(0.4)).toBeCloseTo(0.4, 12);
    expect(halfTurn(Math.PI * 2 + 0.4)).toBeCloseTo(0.4, 12);
    expect(halfTurn(-Math.PI * 2 - 0.4)).toBeCloseTo(-0.4, 12);
    expect(halfTurn(Math.PI + 0.1)).toBeCloseTo(-Math.PI + 0.1, 12);
    expect(halfTurn(-Math.PI - 0.1)).toBeCloseTo(Math.PI - 0.1, 12);
    expect(Math.abs(halfTurn(7 * Math.PI))).toBeCloseTo(Math.PI, 12);
  });
});

describe("landingTurn", () => {
  /** How far apart two facings are, the short way round. */
  const apart = (a: number, b: number) => Math.abs(halfTurn(a - b));
  const facing = 0.95;

  it("is the short way round until the bird flares", () => {
    expect(landingTurn(undefined, 0.2, facing, false)).toBeCloseTo(0.75, 12);
    expect(landingTurn(undefined, 0.2, facing, true)).toBeCloseTo(0.75, 12);
    // Whatever it was the frame before: nothing of it shows yet.
    expect(landingTurn(-2, 3, facing, false)).toBeCloseTo(halfTurn(facing - 3), 12);
    expect(Math.abs(landingTurn(-2, 3, facing, false))).toBeLessThanOrEqual(Math.PI);
  });

  it("keeps to one way round when heading and perch come to face opposite ways", () => {
    // Half way through the flare, the heading swings through the point
    // straight opposite the way the perch faces, a little each frame.
    const flare = 0.5;
    const yaw = (turn: number, heading: number) => halfTurn(heading + turn * flare);
    let heading = facing - Math.PI + 0.3;
    let turn = landingTurn(undefined, heading, facing, false);
    let last = yaw(turn, heading);
    let most = 0;
    let mostFresh = 0;
    let lastFresh = last;
    for (let i = 0; i < 60; i++) {
      heading -= 0.01;
      turn = landingTurn(turn, heading, facing, true);
      const now = yaw(turn, heading);
      most = Math.max(most, apart(now, last));
      last = now;
      // The way it was: the short way round, chosen again each frame.
      const fresh = yaw(halfTurn(facing - heading), heading);
      mostFresh = Math.max(mostFresh, apart(fresh, lastFresh));
      lastFresh = fresh;
    }
    // The bird turns no more in a frame than its heading does.
    expect(most).toBeLessThan(0.011);
    // Chosen afresh it spun half round in one frame.
    expect(mostFresh).toBeGreaterThan(3);
  });

  it("does not mind where a heading wraps from one half turn to the other", () => {
    // Flying away from the viewer, a heading reads just under half a turn
    // one frame and just over minus half a turn the next.
    const flare = 0.6;
    const before = Math.PI - 0.005;
    const after = -Math.PI + 0.005;
    const t0 = landingTurn(undefined, before, facing, false);
    const t1 = landingTurn(t0, after, facing, true);
    expect(apart(halfTurn(before + t0 * flare), halfTurn(after + t1 * flare))).toBeLessThan(0.011);
  });

  it("ends on the way the perch faces, within half a turn of zero", () => {
    for (const from of [-3, -2.2, -0.4, 0.3, 1.9, 3.1]) {
      for (const side of [1, -1]) {
        let heading = from;
        let turn = landingTurn(undefined, heading, side * facing, false);
        for (let i = 0; i < 40; i++) {
          heading = halfTurn(heading + 0.07);
          turn = landingTurn(turn, heading, side * facing, true);
        }
        const yaw = halfTurn(heading + turn);
        expect(yaw).toBeCloseTo(side * facing, 9);
      }
    }
  });
});
