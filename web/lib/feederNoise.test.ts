import { describe, expect, it } from "vitest";
import { BEEP_MIN_PULSES, bestOrder, chooseClip, clipFault, findBeeper } from "./feederNoise";

const RATE = 48000;
const SECONDS = 9;

/** Repeatable noise, so a test never fails on a roll of the dice. */
function noise(seed: number, level: number): Float32Array {
  const out = new Float32Array(RATE * SECONDS);
  let s = seed >>> 0;
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = (s / 2 ** 32 - 0.5) * 2 * level;
  }
  return out;
}

/** Add a tone from `fromS` for `lengthS`, gliding from hz to hzEnd. */
function tone(x: Float32Array, fromS: number, lengthS: number, hz: number, level: number, hzEnd = hz) {
  const start = Math.floor(fromS * RATE);
  const n = Math.floor(lengthS * RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < x.length; i++) {
    const f = hz + ((hzEnd - hz) * i) / n;
    phase += (2 * Math.PI * f) / RATE;
    // A short ramp at each end: a real alarm does not click.
    const edge = Math.min(1, i / 480, (n - i) / 480);
    x[start + i] += Math.sin(phase) * level * edge;
  }
}

/** A backup alarm: `onS` of tone every `everyS`. */
function alarm(hz: number, everyS: number, onS: number, level = 0.05, seed = 1): Float32Array {
  const x = noise(seed, 0.02);
  for (let t = 0.3; t + onS < SECONDS; t += everyS) tone(x, t, onS, hz, level);
  return x;
}

describe("findBeeper", () => {
  it("hears the two alarms measured in the yard", () => {
    const slow = findBeeper(alarm(1050, 1.0, 0.5), RATE);
    expect(slow.pulses).toBeGreaterThanOrEqual(7);
    expect(Math.abs(slow.hz - 1050)).toBeLessThan(40);
    const fast = findBeeper(alarm(1450, 0.7, 0.35), RATE);
    expect(fast.pulses).toBeGreaterThanOrEqual(9);
    expect(Math.abs(fast.hz - 1450)).toBeLessThan(40);
  });

  it("hears an alarm under a singing bird", () => {
    const x = alarm(1050, 1.0, 0.5);
    for (let t = 0.5; t < 8; t += 1.3) tone(x, t, 0.4, 3500, 0.2, 5200);
    expect(findBeeper(x, RATE).pulses).toBeGreaterThanOrEqual(BEEP_MIN_PULSES);
  });

  it("hears it at the rate a phone decodes to as well", () => {
    const x = alarm(1050, 1.0, 0.5);
    const half = new Float32Array(x.length / 2);
    // 24 kHz: every other sample of a signal with little above 12 kHz to fold.
    for (let i = 0; i < half.length; i++) half[i] = (x[2 * i] + x[2 * i + 1]) / 2;
    expect(findBeeper(half, RATE / 2).pulses).toBeGreaterThanOrEqual(7);
  });

  it("is not fooled by plain noise or silence", () => {
    expect(findBeeper(noise(7, 0.05), RATE).pulses).toBe(0);
    expect(findBeeper(new Float32Array(RATE * SECONDS), RATE).pulses).toBe(0);
    expect(findBeeper(new Float32Array(100), RATE).pulses).toBe(0);
  });

  it("is not fooled by a steady hum", () => {
    const x = noise(3, 0.02);
    tone(x, 0, SECONDS, 1050, 0.05);
    expect(findBeeper(x, RATE).pulses).toBe(0);
  });

  it("is not fooled by whistles that come at uneven times", () => {
    const x = noise(4, 0.02);
    for (const t of [0.4, 1.0, 2.9, 3.3, 5.6, 7.9]) tone(x, t, 0.4, 1200, 0.05);
    expect(findBeeper(x, RATE).pulses).toBe(0);
  });

  it("is not fooled by an even run of notes that slide in pitch", () => {
    const x = noise(5, 0.02);
    for (let t = 0.3; t < 8; t += 1.0) tone(x, t, 0.5, 1000, 0.05, 1900);
    expect(findBeeper(x, RATE).pulses).toBe(0);
  });

  it("leaves an even, steady song above the alarm band alone", () => {
    const x = noise(6, 0.02);
    for (let t = 0.3; t < 8; t += 1.0) tone(x, t, 0.5, 3200, 0.05);
    expect(findBeeper(x, RATE).pulses).toBe(0);
  });

  it("wants three pulses before it calls it an alarm", () => {
    const x = noise(8, 0.02);
    tone(x, 1, 0.5, 1050, 0.05);
    tone(x, 2, 0.5, 1050, 0.05);
    expect(findBeeper(x, RATE).pulses).toBe(0);
  });
});

describe("clipFault", () => {
  it("names the alarm first, then a clip with no song to follow", () => {
    expect(clipFault(alarm(1050, 1.0, 0.5), RATE, true)).toBe("beeper");
    expect(clipFault(alarm(1050, 1.0, 0.5), RATE, false)).toBe("beeper");
    expect(clipFault(noise(9, 0.03), RATE, false)).toBe("faint");
    expect(clipFault(noise(9, 0.03), RATE, true)).toBeNull();
  });
});

describe("chooseClip", () => {
  it("sings the visit's own clip when it is fine", () => {
    expect(chooseClip(null, [null, null])).toBe("own");
    expect(chooseClip(null, [])).toBe("own");
  });

  it("swaps a spoiled clip for the first best clip that is fine", () => {
    expect(chooseClip("beeper", [null, null])).toBe(0);
    expect(chooseClip("faint", ["beeper", "faint", null])).toBe(2);
  });

  it("still plays a faint clip when there is nothing better", () => {
    expect(chooseClip("faint", [])).toBe("own");
    expect(chooseClip("faint", ["faint", "beeper"])).toBe("own");
  });

  it("keeps the bird quiet rather than play an alarm", () => {
    expect(chooseClip("beeper", [])).toBe("silent");
    expect(chooseClip("beeper", ["beeper", "faint"])).toBe("silent");
  });
});

describe("bestOrder (#772)", () => {
  it("plays the clean best clips in their own order", () => {
    expect(bestOrder([null, null, null])).toEqual([0, 1, 2]);
    expect(bestOrder([null, "beeper", null])).toEqual([0, 2]);
    expect(bestOrder(["missing", null])).toEqual([1]);
  });

  it("plays a faint one only when nothing is clean, and never an alarm", () => {
    expect(bestOrder(["faint", null])).toEqual([1]);
    expect(bestOrder(["beeper", "faint", "missing"])).toEqual([1]);
    expect(bestOrder(["beeper", "missing"])).toEqual([]);
    expect(bestOrder([])).toEqual([]);
  });
});
