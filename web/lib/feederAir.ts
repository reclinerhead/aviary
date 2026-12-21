// What is in the air besides the weather (#921): blossom petals in spring,
// butterflies by day and fireflies after dusk in summer, leaves coming down
// in fall. Pure numbers; the stage (components/feederStage.ts) draws them.
//
// Everything here goes by the day the yard is shown on (lib/feederYard.ts),
// the light (lib/feederSky.ts) and the weather (lib/feederWeather.ts), so
// the live feeder gets the real season's and a made-up day its own. Winter
// has nothing: its air is the snow's.

import type { Sky } from "./feederSky";
import type { SceneWeather } from "./feederWeather";

/** How much of each thing there is, 0 (none) to 1. */
export type Air = {
  /** Blossom petals drifting down. */
  petals: number;
  /** Leaves coming down. */
  leaves: number;
  /** Leaves lying on the feeder and on the ground by the post. */
  lying: number;
  butterflies: number;
  fireflies: number;
};

export const STILL_AIR: Air = { petals: 0, leaves: 0, lying: 0, butterflies: 0, fireflies: 0 };

/** The most of each the stage draws; a small screen gets half. */
export const PETAL_MAX = 380;
export const LEAF_MAX = 200;
export const FIREFLY_MAX = 44;
export const BUTTERFLY_MAX = 2;

/** Into 0 to 1; anything that is not a number is 0. */
const clamp01 = (v: number) => (v > 0 ? Math.min(1, v) : 0);

/** The days each thing has, 1 to 365: all of it from `from` to `to`,
 * coming in over the `rise` days before and going over the `fall` days
 * after. None of these runs over the New Year. */
type Window = { from: number; to: number; rise: number; fall: number };

export const AIR_DAYS = {
  // Late April to the end of May: the blossom.
  petals: { from: 112, to: 148, rise: 8, fall: 8 },
  // May's end to mid September.
  butterflies: { from: 145, to: 258, rise: 15, fall: 15 },
  // The second week of June to the second of August.
  fireflies: { from: 158, to: 222, rise: 10, fall: 10 },
  // The first of them in late September, the last in mid November.
  leaves: { from: 280, to: 312, rise: 12, fall: 10 },
  // They pile up through October and lie through most of November. They
  // are gone by the day the built-in yard's first snow shows (day 330).
  lying: { from: 306, to: 324, rise: 30, fall: 6 },
} as const satisfies Record<keyof Air, Window>;

function wrapDay(day: number): number {
  return ((((Math.round(day) - 1) % 365) + 365) % 365) + 1;
}

function inWindow(day: number, w: Window): number {
  const d = wrapDay(day);
  if (d >= w.from && d <= w.to) return 1;
  if (d < w.from) return clamp01(1 - (w.from - d) / w.rise);
  return clamp01(1 - (d - w.to) / w.fall);
}

/** What is in the air on a day of the year, under this light and weather.
 *
 * - Petals and falling leaves go by the season, and the wind shakes more
 *   of them loose: a still day has under half. Rain beats them down, and
 *   there are none in falling snow.
 * - Butterflies want daylight, a fair and fairly still day, and warmth.
 * - Fireflies want dusk or the dark, a warm dry evening and little wind,
 *   and are fewer once the night is a third gone.
 * - Lying leaves go by the season alone. */
export function airOn(day: number, sky: Pick<Sky, "elevation" | "across" | "night">, weather: SceneWeather): Air {
  const dry = weather.falling === "none";
  const snowing = weather.falling === "snow";
  const wind = clamp01(weather.wind);
  const temp = weather.tempF;

  const beaten = snowing ? 0 : dry ? 1 : 0.35;
  const petals = inWindow(day, AIR_DAYS.petals) * (0.45 + 0.55 * clamp01(wind * 2.5)) * beaten;
  const leaves = inWindow(day, AIR_DAYS.leaves) * (0.4 + 0.6 * clamp01(wind * 2)) * (snowing ? 0.25 : dry ? 1 : 0.6);

  const daylight = clamp01((sky.elevation - 0.1) / 0.15);
  const still = clamp01((0.5 - wind) / 0.25);
  const warm = temp === null ? 1 : clamp01((temp - 55) / 8);
  const bright = (1 - 0.5 * clamp01(weather.cloud)) * (weather.haze > 0.5 ? 0.3 : 1);
  const butterflies = dry ? inWindow(day, AIR_DAYS.butterflies) * daylight * still * warm * bright : 0;

  const dusk = clamp01((0.06 - sky.elevation) / 0.12);
  // Theirs is the evening. Once the night is a third gone there are fewer,
  // and the few left at dawn go as it lightens: none come out for it.
  const late = sky.night
    ? sky.across > 0.3
      ? Math.max(0.25, 1 - (sky.across - 0.3) / 0.4)
      : 1
    : sky.across < 0.5
      ? 0.25
      : 1;
  const balmy = temp === null ? 1 : clamp01((temp - 58) / 8);
  const calm = clamp01((0.6 - wind) / 0.3);
  const fireflies = dry ? inWindow(day, AIR_DAYS.fireflies) * dusk * late * balmy * calm : 0;

  return { petals, leaves, lying: inWindow(day, AIR_DAYS.lying), butterflies, fireflies };
}

// --- Petals and leaves: how one of them comes down --------------------------

export type FlutterKind = "petals" | "leaves";

/** How fast they fall (units a second), how wide they swing and how often,
 * how fast they turn, how far a gust carries them, and how big they are. */
export const FLUTTER: Record<FlutterKind, { fall: number; sway: number; swayHz: number; spin: number; blow: number; size: number }> = {
  petals: { fall: 0.5, sway: 0.28, swayHz: 0.42, spin: 2.4, blow: 5, size: 0.085 },
  leaves: { fall: 0.9, sway: 0.55, swayHz: 0.3, spin: 1.5, blow: 6, size: 0.17 },
};

export type FlutterPose = { dx: number; pitch: number; yaw: number; roll: number };

/** One petal's or leaf's swing at time `t`: side to side like a falling
 * leaf, banked into each swing, turning slowly as it goes. `pace` (near 1)
 * and `phase` are its own. Written into `out`, which is returned. */
export function flutterAt(kind: FlutterKind, t: number, pace: number, phase: number, out: FlutterPose): FlutterPose {
  const f = FLUTTER[kind];
  const swing = 2 * Math.PI * f.swayHz * pace * t + phase * 6.283;
  out.dx = f.sway * Math.sin(swing);
  // Banked the way it is moving: flat at the ends of the swing.
  out.roll = 0.95 * Math.cos(swing);
  out.pitch = 0.5 * Math.sin(swing * 0.5 + phase * 9) + (kind === "petals" ? f.spin * pace * t * 0.35 : 0);
  out.yaw = f.spin * pace * t * 0.4 + phase * 12;
  return out;
}

// --- Butterflies --------------------------------------------------------------

/** How far to either side a butterfly comes in from and leaves by: past
 * the edge of the widest view. */
export const BUTTERFLY_EDGE = 11;
/** The nearest it comes to the viewer: behind the post (z = -0.22) and
 * everything on it. */
export const BUTTERFLY_NEAR_Z = -1.0;
/** Its lowest and highest. */
export const BUTTERFLY_LOW = 0.35;
export const BUTTERFLY_HIGH = 3.2;
/** Seconds before the first one once the air is right, and between one
 * coming and the next when the air is as right as it gets. */
export const BUTTERFLY_FIRST_S = 4;
export const BUTTERFLY_GAP_S = 16;

export type ButterflyPlan = {
  /** The side it comes in from: -1 the viewer's left, 1 the right. */
  from: -1 | 1;
  /** Seconds from one edge to the other. */
  life: number;
  /** The height and the depth it keeps to. */
  height: number;
  depth: number;
  /** Which of the three it is: orange, yellow or white. */
  kind: 0 | 1 | 2;
  size: number;
  a: number;
  b: number;
  c: number;
};

function rand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A butterfly's visit, from a seed: seeded, so the same one flies the
 * same way. */
export function butterflyPlan(seed: number): ButterflyPlan {
  const rnd = rand(seed * 2654435761 + 921);
  rnd();
  return {
    from: rnd() < 0.5 ? -1 : 1,
    life: 26 + rnd() * 18,
    height: 0.9 + rnd() * 1.3,
    depth: -3.8 + rnd() * 2.0,
    kind: Math.floor(rnd() * 3) as 0 | 1 | 2,
    size: 0.52 + rnd() * 0.12,
    a: rnd() * 6.283,
    b: rnd() * 6.283,
    c: rnd() * 6.283,
  };
}

export type ButterflyPose = { x: number; y: number; z: number; yaw: number; flap: number; gone: boolean };

function butterflyPlace(p: ButterflyPlan, t: number, out: { x: number; y: number; z: number }): void {
  const u = clamp01(t / p.life);
  // Brisk in and out, slow in the middle, where it is on show.
  const s = u + 0.13 * Math.sin(2 * Math.PI * u);
  out.x = p.from * BUTTERFLY_EDGE * (1 - 2 * s) + 1.5 * Math.sin(0.69 * t + p.a) + 0.6 * Math.sin(1.95 * t + p.b);
  const y = p.height + 0.45 * Math.sin(1.07 * t + p.c) + 0.2 * Math.sin(3.3 * t + p.a);
  out.y = Math.min(BUTTERFLY_HIGH, Math.max(BUTTERFLY_LOW, y));
  out.z = Math.min(BUTTERFLY_NEAR_Z, p.depth + 0.9 * Math.sin(0.44 * t + p.b));
}

const ahead = { x: 0, y: 0, z: 0 };

/** Where a butterfly is `t` seconds into its visit, which way it is
 * heading, and how far its wings are up (radians from flat: it beats about
 * seven times a second, never quite down to flat, and holds them in a V in
 * a short glide now and then). `beatT` is the clock its wings keep, for a
 * visit that is being hurried along: they beat no faster for it. Written
 * into `out`, which is returned. */
export function butterflyAt(p: ButterflyPlan, t: number, out: ButterflyPose, beatT: number = t): ButterflyPose {
  butterflyPlace(p, t, out);
  butterflyPlace(p, t + 0.08, ahead);
  out.yaw = Math.atan2(ahead.x - out.x, ahead.z - out.z);
  const gliding = (beatT * 0.31 + p.c) % 1 < 0.16;
  const beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * 7 * beatT + p.a);
  out.flap = gliding ? 0.75 : 0.25 + 1.1 * beat;
  // Each beat lifts it a little: the bobbing flight.
  if (!gliding) out.y += 0.03 * Math.sin(2 * Math.PI * 7 * beatT + p.a + 1.2);
  out.gone = t >= p.life;
  return out;
}

/** Whether another butterfly should come: there is room for one at this
 * level, and it has been long enough since the last (longer the thinner
 * the air's welcome). */
export function butterflyDue(level: number, present: number, sinceLast: number, any: boolean): boolean {
  if (!(level > 0.05)) return false;
  if (present >= Math.max(1, Math.round(level * BUTTERFLY_MAX))) return false;
  return sinceLast >= (any ? BUTTERFLY_GAP_S / level : BUTTERFLY_FIRST_S);
}

// --- Fireflies ------------------------------------------------------------------

/** Seconds a firefly's light takes to come up, and that it is lit at all. */
const FLASH_RISE_S = 0.18;
const FLASH_S = 1;

/** One firefly's light at time `t`, 0 to 1, and how far it has risen with
 * it: it flashes once every `period` seconds, up fast and down slow, and
 * lifts as it does (the J a real one draws). `phase` (0 to 1) is where in
 * its beat it started. */
export function fireflyAt(t: number, period: number, phase: number, out: { glow: number; lift: number }): { glow: number; lift: number } {
  const into = ((((t / period + phase) % 1) + 1) % 1) * period;
  if (into >= FLASH_S) {
    out.glow = 0;
    out.lift = 0;
    return out;
  }
  const glow = into < FLASH_RISE_S ? into / FLASH_RISE_S : 1 - (into - FLASH_RISE_S) / (FLASH_S - FLASH_RISE_S);
  out.glow = glow * glow * (3 - 2 * glow);
  out.lift = 0.22 * Math.sin((Math.PI * into) / FLASH_S / 2);
  return out;
}
