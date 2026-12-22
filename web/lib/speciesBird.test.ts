// The bird on a species page (#812): which way each species is shown, the
// turn by hand and its easing back, the preen, and the framing.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PREEN_S,
  QUIET,
  SETTLE_AFTER_S,
  POLE,
  RESTING_TILT,
  DRAW_BUDGET_PX,
  canEnlarge,
  drawRatio,
  enlargedSize,
  tiltLimits,
  TURN_PER_WIDTH,
  ENTRANCE_S,
  dragTurn,
  entranceAt,
  entrancePlan,
  BEAT_ROOM,
  entranceSide,
  fitBox,
  fitTipped,
  tippedBox,
  flutterBeats,
  nextCall,
  pinchZoom,
  preenPose,
  restingWings,
  settleTurn,
  songPauseMs,
  songPose,
  wheelZoom,
  wingExtension,
  wingStretch,
  wrapAngle,
  ZOOM_MAX,
  ZOOM_MIN,
} from "./speciesBird";
import { birdShow, DRESSED_SPECIES } from "./feederSpecies";
import cards from "../data/species-cards.json";

describe("Sing to Me", () => {
  const calls = ["best", "second", "third"];

  it("starts with the best call and can take either alternate next", () => {
    const start = nextCall(calls, [], 0.9);
    expect(start).toEqual(["best"]);
    expect(nextCall(calls, start, 0)[0]).toBe("second");
    expect(nextCall(calls, start, 0.9)[0]).toBe("third");
  });

  it("uses every call once a round without repeating across the boundary", () => {
    let round: string[] = [];
    for (const draw of [0.1, 0.8, 0.4, 0.7]) {
      const previous = round[0];
      for (let i = 0; i < calls.length; i++) {
        round = nextCall(calls, round, draw);
        if (i === 0) expect(round[0]).not.toBe(previous);
      }
      expect(new Set(round)).toEqual(new Set(calls));
    }
  });

  it("can repeat a lone recording and drops unavailable calls", () => {
    expect(nextCall(["best"], ["best"], 0.7)).toEqual(["best"]);
    expect(nextCall(["second", "third"], ["best"], 0)[0]).toBe("second");
    expect(nextCall([], ["best"], 0)).toEqual([]);
  });

  it("varies the gap between finished calls", () => {
    expect(songPauseMs(0)).toBe(1500);
    expect(songPauseMs(0.5)).toBe(3250);
    expect(songPauseMs(1)).toBe(5000);
  });
});

describe("singing posture", () => {
  it("opens the bill on the note but eases up from the interrupted pose", () => {
    const first = songPose(QUIET, 1, 1 / 30);
    expect(first.beak).toBe(1);
    expect(first.lift).toBeGreaterThan(0);
    expect(first.lift).toBeLessThan(0.03);
    expect(first.accent).toBeLessThan(1);
    const up = songPose(first, 1, 0.5);
    expect(up.lift).toBe(1);
    // A breath within the recording keeps the posture.
    expect(songPose(up, 0, 0.1)).toMatchObject({ lift: 1, beak: 0 });
  });

  it("settles after playback even if the last note was loud", () => {
    const up = songPose(QUIET, 1, 1);
    const release = songPose(up, null, 1 / 30);
    expect(release.beak).toBeNull();
    expect(release.lift).toBeGreaterThan(0.98);
    expect(release.accent * release.lift).toBeGreaterThan(0.98);
    expect(songPose(release, null, 0.6)).toEqual(QUIET);
  });

  it("reverses from the current position on early stop and quick restart", () => {
    const rising = songPose(QUIET, 0.6, 0.2);
    const falling = songPose(rising, null, 0.01);
    expect(falling.lift).toBeLessThan(rising.lift);
    expect(falling.lift).toBeGreaterThan(rising.lift - 0.04);
    const again = songPose(falling, 1, 0.01);
    expect(again.lift).toBeGreaterThan(falling.lift);
    expect(again.lift).toBeLessThan(falling.lift + 0.04);
    expect(again.beak).toBe(1);
  });

  it("moves at the same speed across frame rates", () => {
    const run = (fps: number) => {
      let pose = QUIET;
      for (let i = 0; i < fps / 5; i++) pose = songPose(pose, 0.7, 1 / fps);
      return pose;
    };
    expect(run(30).lift).toBeCloseTo(run(120).lift, 6);
    expect(run(30).accent).toBeCloseTo(run(120).accent, 6);
  });
});

describe("idle wing stretches", () => {
  it("waits 14 to 30 seconds, opens, holds for three seconds and folds before the next wait", () => {
    expect(restingWings(0, 1).until).toBe(30);
    const rest = restingWings(0, 0);
    const draw = () => 0.5;
    expect(wingStretch(rest, 13.99, true, draw)).toBe(rest);
    const opening = wingStretch(rest, 14, true, draw);
    expect(opening.out).toBe(true);
    expect(wingExtension(0, opening.out, 0.7)).toBe(1);
    expect(wingStretch(opening, 17.69, true, draw)).toBe(opening);
    const folding = wingStretch(opening, 17.7, true, draw);
    expect(folding.out).toBe(false);
    expect(wingExtension(1, folding.out, 0.7)).toBe(0);
    expect(folding.until).toBeCloseTo(17.7 + 0.7 + 22);
  });

  it("waits for other poses to finish and gives way if a recording starts", () => {
    const rest = restingWings(0, 0);
    const draw = () => 0;
    expect(wingStretch(rest, 19, false, draw)).toBe(rest);
    const opening = wingStretch(rest, 20, true, draw);
    expect(opening.out).toBe(true);
    const folding = wingStretch(opening, 20.35, false, draw);
    expect(folding.out).toBe(false);
    expect(folding.until).toBeCloseTo(20.35 + 0.7 + 14);
  });

  it("keeps both manual positions indefinitely and reverses smoothly mid-fold", () => {
    const manual = { out: true, until: null };
    const half = wingExtension(1, false, 0.35);
    expect(half).toBeCloseTo(0.5);
    expect(wingExtension(half, manual.out, 0.07)).toBeCloseTo(0.6);
    expect(wingStretch(manual, 100, false, () => 0)).toBe(manual);
    const folded = { out: false, until: null };
    expect(wingStretch(folded, 200, true, () => 0)).toBe(folded);
  });
});

describe("species card downloads", () => {
  const folder = join(__dirname, "../public/species-cards");

  it("lists each downloadable card exactly once", () => {
    expect(Object.values(cards).sort()).toEqual(readdirSync(folder).sort());
  });

  it.each(Object.entries(cards))("has a JPEG for %s", (sci, file) => {
    expect(DRESSED_SPECIES).toContain(sci);
    expect(file).toMatch(/^[a-z0-9-]+\.jpg$/);
    const image = readFileSync(join(folder, file));
    expect(image.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });
});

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
  const perch = tiltLimits("perch");

  it("turns by the drag's share of the stage's width", () => {
    const t = dragTurn({ yaw: 0, tilt: 0 }, 200, 0, 400, perch);
    expect(t.yaw).toBeCloseTo(TURN_PER_WIDTH / 2);
    expect(t.tilt).toBe(0);
  });

  it("holds the tilt between its limits", () => {
    expect(dragTurn({ yaw: 0, tilt: 0 }, 0, 10_000, 300, perch).tilt).toBe(perch.max);
    expect(dragTurn({ yaw: 0, tilt: 0 }, 0, -10_000, 300, perch).tilt).toBe(perch.min);
  });

  it("does not divide by a stage with no width", () => {
    expect(Number.isFinite(dragTurn({ yaw: 0, tilt: 0 }, 5, 5, 0, perch).yaw)).toBe(true);
  });
});

describe("tiltLimits (#917)", () => {
  const kinds = ["perch", "ground", "flier"] as const;

  it("reaches straight above for every kind, and stops short of the pole", () => {
    for (const kind of kinds) {
      const above = RESTING_TILT[kind] + tiltLimits(kind).max;
      expect(above).toBeCloseTo(POLE);
      expect(above).toBeLessThan(Math.PI / 2);
      expect(above).toBeGreaterThan((88 * Math.PI) / 180);
    }
  });

  it("reaches straight below a perched bird and a flier, never past it", () => {
    for (const kind of ["perch", "flier"] as const) {
      const below = RESTING_TILT[kind] + tiltLimits(kind).min;
      expect(below).toBeCloseTo(-POLE);
      expect(below).toBeGreaterThan(-Math.PI / 2);
    }
  });

  it("stops a ground bird level with its ground", () => {
    expect(RESTING_TILT.ground + tiltLimits("ground").min).toBeCloseTo(0);
  });

  it("leaves the resting view inside the limits", () => {
    for (const kind of kinds) {
      expect(tiltLimits(kind).min).toBeLessThan(0);
      expect(tiltLimits(kind).max).toBeGreaterThan(0);
    }
  });
});

describe("fitTipped (#917)", () => {
  // A hawk in the air: wide, flat, and deep with its wings.
  const hawk = { w: 0.9, h: 0.25, d: 0.8 };

  it("leaves the resting picture as fitBox frames it", () => {
    for (const aspect of [0.74, 1.9]) {
      expect(fitTipped(hawk, 24, aspect, RESTING_TILT.flier, RESTING_TILT.flier)).toBe(fitBox(hawk, 24, aspect));
    }
  });

  it("steps back in a wide picture so the wings stay whole from below", () => {
    const below = -POLE;
    expect(tippedBox(hawk, below).h).toBeGreaterThan(0.79);
    expect(fitTipped(hawk, 24, 1.9, RESTING_TILT.flier, below)).toBeGreaterThan(fitBox(hawk, 24, 1.9) * 1.2);
  });

  it("never comes closer than the resting picture", () => {
    const tall = { w: 0.3, h: 0.9, d: 0.3 };
    expect(fitTipped(tall, 24, 1.9, RESTING_TILT.perch, POLE)).toBe(fitBox(tall, 24, 1.9));
  });

  it("stays put in a tall picture, where the width is what holds the bird", () => {
    expect(fitTipped(hawk, 24, 0.5, RESTING_TILT.flier, -POLE)).toBeCloseTo(fitBox(hawk, 24, 0.5), 1);
  });

  it("counts the footprint as round from overhead, where a turn spins the bird in the picture", () => {
    const long = { w: 0.3, h: 0.2, d: 0.9 };
    const above = tippedBox(long, POLE);
    expect(above.w).toBeGreaterThan(0.89);
    expect(above.h).toBeGreaterThan(0.89);
    // Level, it is the box itself.
    expect(tippedBox(long, 0)).toEqual(long);
    // A box that stands off the upright it turns about sweeps wider still.
    expect(tippedBox(long, POLE, 0.2).h).toBeGreaterThan(above.h + 0.19);
  });

  it("keeps a wingbeat inside a short, wide picture and leaves a tall one alone", () => {
    const beat = hawk.w * BEAT_ROOM;
    const rest = RESTING_TILT.flier;
    // The rail: the width holds the bird, with the beat's room to spare.
    expect(fitTipped(hawk, 24, 0.74, rest, rest, beat)).toBe(fitBox(hawk, 24, 0.74));
    // A short window's big panel: the beat would pass the top and bottom.
    const wide = fitTipped(hawk, 24, 2.8, rest, rest, beat);
    expect(wide).toBeGreaterThan(fitBox(hawk, 24, 2.8));
    const tanV = Math.tan((24 * Math.PI) / 360);
    expect((wide - hawk.d) * tanV).toBeGreaterThan((hawk.h + beat) * Math.cos(rest));
    // From overhead the beat is toward the camera and asks for nothing.
    expect(fitTipped(hawk, 24, 2.8, rest, POLE, beat)).toBe(fitTipped(hawk, 24, 2.8, rest, POLE));
  });
});

describe("the enlarged panel (#917)", () => {
  it("takes most of a small window and is capped on a large one", () => {
    expect(enlargedSize(1024, 768)).toEqual({ w: 942, h: 645 });
    expect(enlargedSize(1440, 900)).toEqual({ w: 1180, h: 756 });
    expect(enlargedSize(2560, 1440)).toEqual({ w: 1180, h: 860 });
  });

  it("is offered on a desktop and a tablet either way up", () => {
    expect(canEnlarge({ w: 382, h: 517 }, 1440, 900)).toBe(true);
    expect(canEnlarge({ w: 320, h: 480 }, 1024, 768)).toBe(true);
    expect(canEnlarge({ w: 718, h: 400 }, 768, 1024)).toBe(true);
  });

  it("is not offered on a phone, upright or on its side", () => {
    expect(canEnlarge({ w: 356, h: 340 }, 390, 844)).toBe(false);
    expect(canEnlarge({ w: 800, h: 400 }, 844, 390)).toBe(false);
  });

  it("is not offered before the stage has a size", () => {
    expect(canEnlarge({ w: 0, h: 0 }, 1440, 900)).toBe(false);
  });
});

describe("drawRatio (#917)", () => {
  it("is the screen's own ratio, never more than 2x", () => {
    expect(drawRatio(382, 517, 1)).toBe(1);
    expect(drawRatio(382, 517, 2)).toBe(2);
    expect(drawRatio(382, 517, 3)).toBe(2);
    expect(drawRatio(216, 144, 2)).toBe(2);
  });

  it("comes down until the picture fits the budget", () => {
    const ratio = drawRatio(1178, 754, 2);
    expect(ratio).toBeLessThan(2);
    expect(1178 * 754 * ratio * ratio).toBeCloseTo(DRAW_BUDGET_PX, -1);
    expect(drawRatio(1178, 754, 1)).toBe(1);
  });

  it("survives a picture with no size or a screen with no ratio", () => {
    expect(drawRatio(0, 0, 2)).toBe(2);
    expect(drawRatio(300, 300, 0)).toBe(1);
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

describe("pinchZoom", () => {
  it("moves back as the fingers come together and reverses from the current zoom", () => {
    const back = pinchZoom(0.8, 150, 100);
    expect(back).toBeCloseTo(1.2);
    expect(pinchZoom(back, 100, 150)).toBeCloseTo(0.8);
  });

  it("uses the wheel limits and ignores coincident fingers", () => {
    expect(pinchZoom(1, 100, 10)).toBe(ZOOM_MAX);
    expect(pinchZoom(1, 10, 100)).toBe(ZOOM_MIN);
    expect(pinchZoom(0.8, 100, 0)).toBe(0.8);
    expect(pinchZoom(0.8, 0, 100)).toBe(0.8);
  });
});

describe("the entrance (#874)", () => {
  const view = { halfW: 2, top: 1.5, reach: 0.5 };

  it("takes about a second, whatever the bird", () => {
    for (const s of Object.values(ENTRANCE_S)) {
      expect(s).toBeGreaterThanOrEqual(0.8);
      expect(s).toBeLessThanOrEqual(1.3);
    }
  });

  it("picks the left, the right or the top in equal shares", () => {
    const seen = { left: 0, right: 0, top: 0 };
    for (let i = 0; i < 300; i++) seen[entranceSide("perch", (i + 0.5) / 300)]++;
    expect(seen).toEqual({ left: 100, right: 100, top: 100 });
    expect(entranceSide("flier", 0.9)).toBe("top");
  });

  it("never brings a bird on foot in from the top", () => {
    for (let i = 0; i < 100; i++) expect(entranceSide("ground", i / 100)).not.toBe("top");
    expect(entranceSide("ground", 0.2)).toBe("left");
    expect(entranceSide("ground", 0.8)).toBe("right");
  });

  it("starts out of the picture on the side it comes from", () => {
    for (const kind of ["perch", "ground", "flier"] as const) {
      const left = entrancePlan(kind, "left", view, 0.3);
      expect(left.from.x).toBeLessThanOrEqual(-(view.halfW + view.reach));
      expect(left.dir).toBe(1);
      const right = entrancePlan(kind, "right", view, 0.3);
      expect(right.from.x).toBeGreaterThanOrEqual(view.halfW + view.reach);
      expect(right.dir).toBe(-1);
    }
    for (const kind of ["perch", "flier"] as const) {
      const top = entrancePlan(kind, "top", view, 0.3);
      expect(top.from.y).toBeGreaterThanOrEqual(view.top + view.reach);
      expect(Math.abs(top.from.x)).toBeLessThan(view.halfW);
    }
  });

  it("comes down either half of the picture from the top, heading for the middle", () => {
    const a = entrancePlan("perch", "top", view, 0.1);
    const b = entrancePlan("perch", "top", view, 0.9);
    expect(a.from.x).toBeLessThan(0);
    expect(a.dir).toBe(1);
    expect(b.from.x).toBeGreaterThan(0);
    expect(b.dir).toBe(-1);
  });

  it("keeps a walker on the ground the whole way", () => {
    const plan = entrancePlan("ground", "left", view, 0.5);
    for (let t = 0; t <= ENTRANCE_S.ground; t += 0.05) expect(entranceAt(plan, t).y).toBe(0);
  });

  it("begins at the start, ends at rest, and is done exactly on time", () => {
    for (const kind of ["perch", "ground", "flier"] as const) {
      for (const side of ["left", "right", "top"] as const) {
        if (kind === "ground" && side === "top") continue;
        const plan = entrancePlan(kind, side, view, 0.7);
        const first = entranceAt(plan, 0);
        expect(first.x).toBeCloseTo(plan.from.x);
        expect(first.y).toBeCloseTo(plan.from.y);
        expect(first.done).toBe(false);
        expect(entranceAt(plan, ENTRANCE_S[kind] - 0.01).done).toBe(false);
        const last = entranceAt(plan, ENTRANCE_S[kind]);
        expect(last.x).toBeCloseTo(0);
        expect(last.y).toBeCloseTo(0);
        expect(last.flare).toBeCloseTo(1);
        expect(last.done).toBe(true);
        // Long after, it is still simply there.
        expect(entranceAt(plan, 60).x).toBeCloseTo(0);
      }
    }
  });

  it("only ever closes on its place, braking as it gets there", () => {
    const plan = entrancePlan("perch", "left", view, 0.5);
    let before = entranceAt(plan, 0);
    const steps: number[] = [];
    for (let t = 0.1; t <= ENTRANCE_S.perch + 1e-9; t += 0.1) {
      const now = entranceAt(plan, t);
      expect(now.x).toBeGreaterThan(before.x);
      expect(now.dir).toBe(1);
      steps.push(now.x - before.x);
      before = now;
    }
    expect(steps[steps.length - 1]).toBeLessThan(steps[0] / 4);
  });

  it("heads the way it is going from either side", () => {
    expect(entranceAt(entrancePlan("flier", "right", view, 0.5), 0.3).dir).toBe(-1);
    expect(entranceAt(entrancePlan("ground", "right", view, 0.5), 0.3).dir).toBe(-1);
    // Coming down from the top it is falling, then levels off.
    const top = entrancePlan("perch", "top", view, 0.2);
    expect(entranceAt(top, 0.05).climb).toBeLessThan(-0.5);
  });

  it("glides only in mid-approach, and only a songbird", () => {
    const plan = entrancePlan("perch", "left", view, 0.5);
    expect(entranceAt(plan, 0).glide).toBe(0);
    expect(entranceAt(plan, 0.4).glide).toBeGreaterThan(0.9);
    expect(entranceAt(plan, 0.9).glide).toBe(0);
    expect(entranceAt(entrancePlan("flier", "left", view, 0.5), 0.5).glide).toBe(0);
  });
});

describe("flutterBeats (#874)", () => {
  it("is a handful of soft beats that end before the bird is down", () => {
    const beats = flutterBeats(ENTRANCE_S.perch);
    expect(beats.length).toBeGreaterThanOrEqual(6);
    expect(beats.length).toBeLessThanOrEqual(10);
    for (const b of beats) {
      expect(b.at).toBeGreaterThan(0);
      expect(b.at).toBeLessThan(ENTRANCE_S.perch - 0.08);
      expect(b.gain).toBeGreaterThan(0);
      expect(b.gain).toBeLessThanOrEqual(1);
    }
  });

  it("starts quietly and is fullest toward the landing", () => {
    const beats = flutterBeats(1);
    const loudest = beats.reduce((a, b) => (b.gain > a.gain ? b : a));
    expect(beats[0].gain).toBeLessThan(0.4);
    expect(loudest.at).toBeGreaterThan(0.5);
  });

  it("has nothing to play for no flight", () => {
    expect(flutterBeats(0)).toEqual([]);
  });
});
