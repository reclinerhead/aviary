// The feeder's small sounds (#782): how loud and how often. No audio here:
// the page's synthesizer (components/feederAmbient.ts) asks these.
import type { SceneWeather } from "./feederWeather";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** How strongly it is raining for the ear, 0 (not) to 1 (a downpour). A
 * drizzle is already plainly heard. Snow is silent. */
export function rainLevel(weather: SceneWeather): number {
  if (weather.falling !== "rain" || weather.amount <= 0) return 0;
  return 0.3 + 0.7 * clamp01(weather.amount);
}

/** Single drops heard over the rain's hiss, per second. */
export function patterPerS(level: number): number {
  return level <= 0 ? 0 : 3 + 15 * clamp01(level);
}

/** How long the roof board drips after the rain has stopped, seconds. */
export const DRIP_AFTER_S = 240;

/** Drips per second, `sinceS` seconds after the rain stopped: about one a
 * second at first, thinning out to none. */
export function dripsPerS(sinceS: number): number {
  if (sinceS < 0 || sinceS >= DRIP_AFTER_S) return 0;
  const left = 1 - sinceS / DRIP_AFTER_S;
  return 0.05 + 1.1 * left * left;
}

/** A push on the suet cage softer than this makes no sound: a bird's peck
 * at the cake does not rattle the chain. */
export const CLINK_MIN_PUSH = 0.15;

/** The chain is heard at most this often, ms. */
export const CLINK_GAP_MS = 220;

/** How loud the chain clinks for a push on the cage, 0 (silent) to 1. */
export function clinkLevel(push: number): number {
  const p = Math.abs(push);
  if (p < CLINK_MIN_PUSH) return 0;
  return 0.3 + 0.7 * clamp01((p - CLINK_MIN_PUSH) / 0.95);
}

/** How many events fall in a stretch of `dtS` seconds at `perS` a second,
 * given a random `r` in 0 to 1: the whole part, and one more with the
 * odds of the remainder. */
export function countIn(perS: number, dtS: number, r: number): number {
  const mean = Math.max(0, perS * dtS);
  const whole = Math.floor(mean);
  return whole + (r < mean - whole ? 1 : 0);
}
