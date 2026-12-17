// Snow that gathers on the feeder (#786): where it lies, how fast it builds
// and goes, and when a patch slides off an edge. Pure numbers; the stage
// (components/feederStage.ts) draws them.

import type { SceneWeather } from "./feederWeather";

/** A flat top that snow can lie on: a shelf, or a ledge of the roof board.
 * `keep` is where along it something stands (a bird's perch), `clear` how
 * far either side of that stays open. */
export type Surface = {
  x0: number;
  x1: number;
  y: number;
  z0: number;
  z1: number;
  keep: number[];
  clear: number;
};

/** One patch of snow. `wide`, `deep` and `tall` are its size when full.
 * `pace` is how fast it builds beside its neighbours. A patch with a `way`
 * lies by an edge and slides off it that way when it is full. */
export type Drift = {
  x: number;
  y: number;
  z: number;
  wide: number;
  deep: number;
  tall: number;
  pace: number;
  way: { x: number; z: number } | null;
};

function rand(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** How near an edge a patch must lie to slide off it. */
const EDGE_REACH = 0.2;

/** The patches on one surface: a broken line of them, never a blanket.
 * Seeded, so a surface keeps its patches from one visit to the next. Where
 * a bird stands only a thin ridge lies, along the back, out from under its
 * feet and its seed. */
export function surfaceDrifts(seed: number, s: Surface): Drift[] {
  const rnd = rand(seed);
  const out: Drift[] = [];
  const depth = s.z1 - s.z0;
  let x = s.x0 + 0.06 + rnd() * 0.12;
  while (x < s.x1 - 0.06) {
    const gap = rnd() < 0.32;
    let wide = Math.min(0.11 + rnd() * 0.13, depth * 0.48);
    const pace = 0.65 + rnd() * 0.7;
    const zr = rnd();
    const tallr = rnd();
    const step = wide * 1.5 + 0.06 + rnd() * 0.3;
    if (!gap) {
      const crowded = s.keep.some((k) => Math.abs(x - k) < s.clear);
      let z: number;
      let deep: number;
      let tall: number;
      if (crowded) {
        wide = Math.min(wide, 0.13);
        deep = Math.min(0.07, depth * 0.3);
        z = s.z0 + deep;
        tall = 0.025 + tallr * 0.02;
      } else {
        deep = Math.min(wide * (0.7 + tallr * 0.3), depth * 0.42);
        z = s.z0 + deep + zr * Math.max(0, depth - 2 * deep);
        tall = wide * (0.3 + tallr * 0.22);
      }
      let way: Drift["way"] = null;
      if (!crowded) {
        if (x - s.x0 < EDGE_REACH) way = { x: -1, z: 0 };
        else if (s.x1 - x < EDGE_REACH) way = { x: 1, z: 0 };
        else if (s.z1 - z < EDGE_REACH) way = { x: 0, z: 1 };
      }
      out.push({ x, y: s.y, z, wide, deep, tall, pace, way });
    }
    x += step;
  }
  return out;
}

/** Seconds for a patch of pace 1 to fill in snow falling as hard as it can;
 * lighter snow takes that much longer. */
export const DRIFT_FILL_S = 90;
/** Seconds for a full patch to go once the snow stops: settling away in the
 * cold, melting in a thaw, washed off by rain. */
export const DRIFT_GONE_S = { cold: 240, thaw: 70, rain: 35 };

/** How fast a patch's level (0 to 1) changes, per second, in this weather. */
export function driftRate(weather: SceneWeather): number {
  if (weather.falling === "snow") return Math.max(0.15, weather.amount) / DRIFT_FILL_S;
  if (weather.falling === "rain") return -1 / DRIFT_GONE_S.rain;
  const thaw = weather.tempF !== null && weather.tempF > 33;
  return -1 / (thaw ? DRIFT_GONE_S.thaw : DRIFT_GONE_S.cold);
}

/** A patch's level `dt` seconds on. It builds at its own pace and goes at
 * everyone's. */
export function driftStep(level: number, dt: number, weather: SceneWeather, pace = 1): number {
  const rate = driftRate(weather);
  return Math.min(1, Math.max(0, level + rate * (rate > 0 ? pace : 1) * dt));
}

/** The level at which a patch by an edge lets go: full in still air, sooner
 * the harder the wind shoves it. */
export function shedLevel(weather: SceneWeather): number {
  return 1 - 0.35 * Math.min(1, Math.max(0, weather.wind));
}

/** What is left of a patch that has just slid off. */
export const DRIFT_LEFT = 0.12;
/** Seconds a patch takes to slide to the edge before it drops. */
export const DRIFT_SLIDE_S = 0.7;

/** The level patch `i` opens at when the page comes up in falling snow: it
 * has been snowing for a while, so some is already there, unevenly. */
export function driftStart(seed: number, i: number): number {
  const rnd = rand(seed + i * 7919);
  rnd();
  return 0.3 + rnd() * 0.5;
}

/** A patch's size at `level`: it spreads as well as rises, and is nothing at
 * all until there is something to see. */
export function driftShape(d: Drift, level: number): { wide: number; deep: number; tall: number } {
  if (level < 0.03) return { wide: 0, deep: 0, tall: 0 };
  const spread = 0.45 + 0.55 * Math.sqrt(level);
  return { wide: d.wide * spread, deep: d.deep * spread, tall: d.tall * level };
}
