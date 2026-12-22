import { describe, expect, it } from "vitest";
import { perchLayout, sceneFrame, SUET_PERCH } from "./feeder";
import { glideCamera } from "./feederCamera";

const wide = { cx: 0, cy: 3, halfH: 4 };
const bird = { cx: -1, cy: 1, halfH: 1 };

describe("automatic feeder camera", () => {
  it("starts gently, settles by landing and never zooms past a fixed target", () => {
    const shown = { ...wide };
    const lead = { ...shown };
    glideCamera(shown, lead, bird, 0.05);
    expect(shown.halfH).toBeGreaterThan(3.98);
    for (let i = 1; i < 200; i++) {
      const previous = shown.halfH;
      glideCamera(shown, lead, bird, 0.05);
      expect(shown.halfH).toBeLessThanOrEqual(previous);
      expect(shown.halfH).toBeGreaterThanOrEqual(1);
      if (i === 53) expect(shown.halfH).toBeLessThan(1.15);
    }
    expect(shown.cx).toBeCloseTo(bird.cx, 5);
    expect(shown.cy).toBeCloseTo(bird.cy, 5);
  });

  it("carries motion through a change of direction instead of reversing on the next frame", () => {
    const shown = { ...wide };
    const lead = { ...shown };
    glideCamera(shown, lead, bird, 0.6);
    const prior = { ...shown };
    glideCamera(shown, lead, wide, 1 / 60);
    expect(shown.cx).toBeLessThan(prior.cx);
    expect(shown.halfH).toBeLessThan(prior.halfH);
    glideCamera(shown, lead, wide, 1);
    expect(shown.halfH).toBeGreaterThan(prior.halfH);
  });

  it("pans and zooms at the same speed at different frame rates", () => {
    function follow(fps: number) {
      const shown = { ...wide };
      const lead = { ...shown };
      for (const goal of [bird, wide, bird]) {
        for (let i = 0; i < fps; i++) glideCamera(shown, lead, goal, 1 / fps);
      }
      return shown;
    }
    const slow = follow(20);
    const fast = follow(120);
    expect(slow.cx).toBeCloseTo(fast.cx, 10);
    expect(slow.cy).toBeCloseTo(fast.cy, 10);
    expect(slow.halfH).toBeCloseTo(fast.halfH, 10);
  });

  it("holds the scene steady when a second bird joins on the same board", () => {
    const layout = perchLayout(1.6);
    const first = sceneFrame(layout, [0], 1.6, true);
    expect(first.cx).toBe(0);
    expect(sceneFrame(layout, [0, 1], 1.6, true)).toEqual(first);
    expect(sceneFrame(layout, [0, 2], 1.6, true)).toEqual(first);
    expect(sceneFrame(layout, [0], 1.6).cx).toBe(layout.perches[0].x);
  });

  it("fits the outer perches, cage and ground on both sides of the post", () => {
    for (const aspect of [0.46, 1, 1.6, 2.2]) {
      const layout = perchLayout(aspect);
      for (const perches of [[0], [1, 5], [SUET_PERCH], [-2, -3], [0, 5, -2, SUET_PERCH]]) {
        const view = sceneFrame(layout, perches, aspect, true);
        expect(view.cx).toBe(0);
        expect(view.halfW / view.halfH).toBeCloseTo(aspect);
        for (const index of perches) {
          const p = index === SUET_PERCH ? layout.suet : index < 0 ? layout.ground[-index - 2] : layout.perches[index];
          expect(view.halfW).toBeGreaterThan(Math.abs(p.x));
          expect(view.halfH).toBeGreaterThan(Math.abs(view.cy - ("y" in p ? p.y : 0)));
        }
      }
    }
  });
});
