// The feeder scene's light (#725): where the sun is and what colour the day
// is, from the viewer's own clock. Pure numbers and colours; the stage
// (components/feederStage.ts) turns them into lights.
//
// This is a mood, not an almanac. Sunrise and sunset come from the day of
// the year at a mid-northern latitude, with no longitude, no daylight
// saving and no terrain, so the scene's golden hour can sit half an hour
// off the real one. Nothing reads a station's position.

export type Sky = {
  /** Sun height, as the sine of its arc: 1 at noon, 0 on the horizon,
   * negative through the night (-1 at its middle). */
  elevation: number;
  /** How far the light has crossed the sky, 0 (viewer's left) to 1. By day
   * this is the sun; by night, the moon. */
  across: number;
  night: boolean;
  /** Unit vector from the feeder toward the light. */
  light: [number, number, number];
  sunColor: string;
  sunStrength: number;
  /** The soft fill: sky from above, snow-bounce from below. */
  fillSky: string;
  fillGround: string;
  fillStrength: number;
  /** The glow on a bird's edges. */
  rimColor: string;
  rimStrength: number;
  skyTop: string;
  skyLow: string;
  fog: string;
  /** The sun's or moon's disc. */
  discColor: string;
};

/** Mid-northern: the Great Lakes, give or take. */
export const SKY_LATITUDE = 42;

/** The clock hour the sun stands highest. A little after twelve: most
 * places sit west of their time zone's meridian. */
export const SOLAR_NOON = 12.4;

/** 1 for January 1. */
export function dayOfYear(date: Date): number {
  // Calendar days, counted in UTC so the hour and daylight saving cannot
  // tip the count.
  const y = date.getFullYear();
  return (Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 0)) / 86400000;
}

/** Sunrise and sunset as clock hours, for a day of the year. */
export function daylight(day: number, latitude: number = SKY_LATITUDE): { rise: number; set: number } {
  const rad = Math.PI / 180;
  const declination = -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const cosH = -Math.tan(latitude * rad) * Math.tan(declination * rad);
  const half = Math.acos(Math.min(1, Math.max(-1, cosH))) / rad / 15;
  return { rise: SOLAR_NOON - half, set: SOLAR_NOON + half };
}

type Mood = Omit<Sky, "elevation" | "across" | "night" | "light">;

// The day's four moods, each pinned to a sun height. Between two pins the
// sky is a blend of them.
const MOODS: [number, Mood][] = [
  [
    -0.3, // night
    {
      sunColor: "#9db4e6", sunStrength: 0.7,
      fillSky: "#6176a8", fillGround: "#2c3856", fillStrength: 1.0,
      rimColor: "#a9c4ff", rimStrength: 0.3,
      skyTop: "#0f1a33", skyLow: "#24365a", fog: "#2a3a5c", discColor: "#e8edf7",
    },
  ],
  [
    -0.04, // blue dusk, and the blue before dawn
    {
      sunColor: "#ffb08a", sunStrength: 0.7,
      fillSky: "#8d9dd4", fillGround: "#4c5880", fillStrength: 1.25,
      rimColor: "#ffb48a", rimStrength: 0.55,
      skyTop: "#33477d", skyLow: "#d49a8e", fog: "#8f8aa6", discColor: "#ff9a6a",
    },
  ],
  [
    0.16, // golden hour
    {
      sunColor: "#ffc27a", sunStrength: 2.3,
      fillSky: "#cfe0ff", fillGround: "#a89a90", fillStrength: 1.1,
      rimColor: "#ffb060", rimStrength: 0.95,
      skyTop: "#7fa6d6", skyLow: "#ffd9a8", fog: "#f2d6b8", discColor: "#ffe2a8",
    },
  ],
  [
    0.5, // full day
    {
      sunColor: "#fff3e0", sunStrength: 2.0,
      fillSky: "#ffffff", fillGround: "#9fb4cc", fillStrength: 1.45,
      rimColor: "#fff1d6", rimStrength: 0.45,
      skyTop: "#8fbbe0", skyLow: "#d3e4f0", fog: "#cfdfea", discColor: "#fffbe8",
    },
  ],
];

function mixHex(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16);
    const y = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  }
  return out;
}

function moodAt(elevation: number): Mood {
  if (elevation <= MOODS[0][0]) return MOODS[0][1];
  for (let i = 1; i < MOODS.length; i++) {
    const [e1, b] = MOODS[i];
    if (elevation > e1) continue;
    const [e0, a] = MOODS[i - 1];
    const t = (elevation - e0) / (e1 - e0);
    const out = {} as Record<string, string | number>;
    for (const key of Object.keys(a) as (keyof Mood)[]) {
      const x = a[key];
      const y = b[key];
      out[key] = typeof x === "number" ? x + ((y as number) - x) * t : mixHex(x, y as string, t);
    }
    return out as unknown as Mood;
  }
  return MOODS[MOODS.length - 1][1];
}

/** The sky at a clock hour (0 to 24, fractions welcome) on a day of the year. */
export function skyAtHour(hour: number, day: number, latitude: number = SKY_LATITUDE): Sky {
  const h = ((hour % 24) + 24) % 24;
  const { rise, set } = daylight(day, latitude);
  const night = h < rise || h >= set;
  let elevation: number;
  let across: number;
  if (!night) {
    across = (h - rise) / (set - rise);
    elevation = Math.sin(Math.PI * across);
  } else {
    const length = 24 - (set - rise);
    across = (h >= set ? h - set : h + 24 - set) / length;
    elevation = -Math.sin(Math.PI * across);
  }
  // The light arcs from the viewer's left to their right, always a little
  // toward the viewer so it falls on the birds' faces, and never so low
  // that shadows run off across the yard.
  const x = -Math.cos(Math.PI * across) * 0.9;
  const y = night ? 0.6 : Math.max(0.2, elevation * 0.95);
  const z = 0.62;
  const len = Math.hypot(x, y, z);
  return {
    elevation,
    across,
    night,
    light: [x / len, y / len, z / len],
    ...moodAt(elevation),
  };
}

/** The sky right now, by the viewer's clock. */
export function skyAt(date: Date): Sky {
  return skyAtHour(date.getHours() + date.getMinutes() / 60, dayOfYear(date));
}
