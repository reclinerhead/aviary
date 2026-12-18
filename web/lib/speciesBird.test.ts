// The bird on a species page (#812): which way each species is shown, the
// turn by hand and its easing back, the preen, and the framing.

import { describe, expect, it } from "vitest";
import {
  PREEN_S,
  SETTLE_AFTER_S,
  TILT_MAX,
  TILT_MIN,
  TURN_PER_WIDTH,
  dragTurn,
  fitBox,
  preenPose,
  settleTurn,
  wheelZoom,
  wrapAngle,
  ZOOM_MAX,
  ZOOM_MIN,
} from "./speciesBird";
import { birdShow } from "./feederSpecies";

describe("birdShow", () => {
  it("perches a songbird, stands a turkey or duck, and flies a hawk or goose", () => {
    expect(birdShow("Sitta carolinensis")).toEqual({ kind: "perch" });
    expect(birdShow("Meleagris gallopavo")).toEqual({ kind: "ground", ground: "turkey" });
    expect(birdShow("Anas platyrhynchos")).toEqual({ kind: "ground", ground: "duck" });
    const hawk = birdShow("Buteo jamaicensis");
    expect(hawk.kind).toBe("flier");
    if (hawk.kind === "flier") expect(hawk.fly.shape).toBe("hawk");
    const goose = birdShow("Branta canadensis");
    expect(goose.kind === "flier" && goose.fly.shape).toBe("goose");
  });

  it("perches a species the feeder has no look for", () => {
    expect(birdShow("Nonesuch imaginarius")).toEqual({ kind: "perch" });
  });
});

describe("dragTurn", () => {
  it("turns by the drag's share of the stage's width", () => {
    const t = dragTurn({ yaw: 0, tilt: 0 }, 200, 0, 400);
    expect(t.yaw).toBeCloseTo(TURN_PER_WIDTH / 2);
    expect(t.tilt).toBe(0);
  });

  it("holds the tilt between its limits", () => {
    expect(dragTurn({ yaw: 0, tilt: 0 }, 0, 10_000, 300).tilt).toBe(TILT_MAX);
    expect(dragTurn({ yaw: 0, tilt: 0 }, 0, -10_000, 300).tilt).toBe(TILT_MIN);
  });

  it("does not divide by a stage with no width", () => {
    expect(Number.isFinite(dragTurn({ yaw: 0, tilt: 0 }, 5, 5, 0).yaw)).toBe(true);
  });
});

describe("settleTurn", () => {
  it("holds the hand's turn for a moment after it lets go", () => {
    const turn = { yaw: 1.2, tilt: 0.4 };
    expect(settleTurn(turn, SETTLE_AFTER_S - 0.1, 0.016)).toBe(turn);
  });

  it("then eases back to nothing", () => {
    let turn = { yaw: 2.5, tilt: 0.5 };
    for (let i = 0; i < 600; i++) turn = settleTurn(turn, SETTLE_AFTER_S + i / 60, 1 / 60);
    expect(turn).toEqual({ yaw: 0, tilt: 0 });
  });

  it("goes back the short way round after a few whole turns", () => {
    const turn = settleTurn({ yaw: Math.PI * 6 + 0.3, tilt: 0 }, SETTLE_AFTER_S + 1, 1 / 60);
    expect(turn.yaw).toBeGreaterThan(0);
    expect(turn.yaw).toBeLessThan(0.3);
  });
});

describe("wrapAngle", () => {
  it("folds any angle into -PI..PI", () => {
    expect(wrapAngle(0.5)).toBeCloseTo(0.5);
    expect(wrapAngle(Math.PI * 2 + 0.5)).toBeCloseTo(0.5);
    expect(wrapAngle(-Math.PI * 2 - 0.5)).toBeCloseTo(-0.5);
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
  });
});

describe("preenPose", () => {
  it("turns the head round to the wing on its side, and back", () => {
    const left = preenPose(1, 1);
    const right = preenPose(1, -1);
    expect(left.headYaw).toBeGreaterThan(1.5);
    expect(right.headYaw).toBeLessThan(-1.5);
    expect(left.wing).toBeGreaterThan(0.4);
    expect(preenPose(PREEN_S - 0.01, 1).headYaw).toBeCloseTo(0);
  });

  it("shakes its feathers at the end and is done", () => {
    const shakes = [0.05, 0.1, 0.15, 0.2].map((d) => preenPose(PREEN_S - 0.4 + d, 1));
    expect(shakes.some((p) => Math.abs(p.shake) > 0.03)).toBe(true);
    expect(shakes.some((p) => p.fluff > 0.3)).toBe(true);
    expect(preenPose(PREEN_S, 1).done).toBe(true);
  });

  it("is still before it starts", () => {
    expect(preenPose(-1, 1)).toMatchObject({ headYaw: 0, wing: 0, done: false });
  });
});

describe("fitBox", () => {
  it("stands further back for a narrow stage than a wide one", () => {
    const half = { w: 1, h: 0.6, d: 0.3 };
    expect(fitBox(half, 24, 0.6)).toBeGreaterThan(fitBox(half, 24, 1.5));
  });

  it("fits a square box's height exactly in a square picture", () => {
    const d = fitBox({ w: 1, h: 1, d: 0 }, 30, 1);
    expect(Math.atan(1 / d)).toBeCloseTo((15 * Math.PI) / 180);
  });

  it("is set by the width on a tall picture", () => {
    const tall = fitBox({ w: 1, h: 0.5, d: 0 }, 30, 0.5);
    expect(tall).toBeCloseTo(1 / (Math.tan((15 * Math.PI) / 180) * 0.5));
  });
});

describe("wheelZoom", () => {
  it("steps in rolling away and back rolling toward, by even steps", () => {
    const inward = wheelZoom(1, -100);
    expect(inward).toBeLessThan(1);
    expect(wheelZoom(inward, 100)).toBeCloseTo(1);
  });

  it("holds the zoom between its limits", () => {
    expect(wheelZoom(1, -100_000)).toBe(ZOOM_MIN);
    expect(wheelZoom(1, 100_000)).toBe(ZOOM_MAX);
  });
});
