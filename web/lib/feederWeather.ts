// The feeder scene's weather (#737): what the real conditions mean for the
// picture. Pure numbers; the stage (components/feederStage.ts) draws them.
//
// The source is `weather/current`, the weather post's retained reading
// (lib/weather.ts), exactly as it already is. The scene only reads it.

import { STALE_AFTER_S, type CurrentWeather } from "./weather";
import type { Sky } from "./feederSky";

export type SceneWeather = {
  falling: "none" | "snow" | "rain";
  /** How much is falling, 0 to 1: a flurry or a drizzle to a downpour. */
  amount: number;
  /** How hard the wind pushes what falls, 0 (calm) to 1 (a gale). */
  wind: number;
  /** Which way it pushes on screen: -1 toward the viewer's left, 1 right. */
  windAcross: number;
  /** Cloud over the sun, 0 (clear) to 1 (overcast). */
  cloud: number;
  /** Mist or fog, 0 to 1. */
  haze: number;
  /** The temperature, or null when nobody has read one lately. */
  tempF: number | null;
};

/** No weather post, or no recent reading: the scene as it was before #737. */
export const FAIR: SceneWeather = {
  falling: "none",
  amount: 0,
  wind: 0,
  windAcross: 1,
  cloud: 0,
  haze: 0,
  tempF: null,
};

/** The wind that counts as a gale in the scene, mph. */
export const GALE_MPH = 30;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function howMuch(description: string, plain: number): number {
  if (/heavy|extreme|violent/.test(description)) return 1;
  if (/light|slight/.test(description)) return 0.3;
  return plain;
}

function cloudCover(description: string): number {
  if (/few/.test(description)) return 0.2;
  if (/scattered/.test(description)) return 0.4;
  if (/broken/.test(description)) return 0.7;
  return 1;
}

/** The scene's weather for a reading. A reading older than the weather
 * tab's own staleness limit is no reading: the scene never shows an hour-old
 * squall, or an hour-old temperature, as now. */
export function sceneWeather(current: CurrentWeather | null, nowS: number): SceneWeather {
  if (!current || nowS - current.ts > STALE_AFTER_S) return FAIR;
  const condition = (current.condition ?? "").toLowerCase();
  const description = (current.description ?? "").toLowerCase();

  let falling: SceneWeather["falling"] = "none";
  let amount = 0;
  let cloud = 0;
  let haze = 0;
  if (condition === "snow") {
    // Sleet reads as snow: it is white and it is falling.
    falling = "snow";
    amount = howMuch(description, 0.6);
    cloud = 1;
  } else if (condition === "rain" || condition === "thunderstorm") {
    falling = "rain";
    amount = howMuch(description, condition === "thunderstorm" ? 0.85 : 0.6);
    cloud = 1;
  } else if (condition === "drizzle") {
    falling = "rain";
    amount = 0.2;
    cloud = 0.9;
  } else if (condition === "clouds") {
    cloud = cloudCover(description);
  } else if (condition === "fog") {
    haze = 0.9;
    cloud = 0.7;
  } else if (condition === "clear" || condition === "") {
    cloud = 0;
  } else {
    // Mist, haze, smoke, dust and the rest of the thin ones.
    haze = 0.5;
    cloud = 0.5;
  }

  // The post's own rain gauge outranks the forecast service's word: it is in
  // the yard. It feels only liquid water, so it can say "rain", never "snow".
  if (current.raining === 1 && falling !== "snow") {
    const rate = current.rain_rate_inhr;
    const measured = rate === null ? 0.4 : clamp01(0.2 + rate / 0.4);
    amount = falling === "rain" ? Math.max(amount, measured) : measured;
    falling = "rain";
    cloud = Math.max(cloud, 0.9);
  }

  const mph = Math.max(current.wind_mph ?? 0, (current.wind_gust_mph ?? 0) * 0.6);
  // The compass says where the wind comes FROM. The scene looks north, near
  // enough: a west wind blows toward the viewer's right.
  const from = ((current.wind_deg ?? 270) * Math.PI) / 180;
  const across = -Math.sin(from);
  return {
    falling,
    amount,
    wind: windFromMph(mph),
    windAcross: Math.abs(across) < 0.2 ? (across < 0 ? -0.2 : 0.2) : across,
    cloud,
    haze,
    tempF: current.temp_f,
  };
}

function mixHex(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16);
    const y = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  }
  return out;
}

/** A colour's own grey: what is left of it under cloud. */
function greyOf(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const l = Math.round(0.3 * r + 0.55 * g + 0.15 * b);
  // A cold grey, a touch blue.
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${to(l * 0.96)}${to(l * 0.99)}${to(l * 1.04)}`;
}

/** The time of day's light with the weather over it. Cloud takes the sun
 * down and the colour out of the sky, and gives a little back as soft fill;
 * it never makes anything brighter than the clear day. Clear weather returns
 * the sky untouched. */
export function skyUnder(sky: Sky, weather: SceneWeather): Sky {
  const veil = clamp01(Math.max(weather.cloud, weather.haze));
  if (veil === 0) return sky;
  const grey = (hex: string, t: number) => mixHex(hex, greyOf(hex), t);
  const fog = mixHex(grey(sky.fog, veil * 0.85), grey(sky.skyLow, 1), weather.haze * 0.5);
  return {
    ...sky,
    sunStrength: sky.sunStrength * (1 - 0.72 * veil),
    sunColor: grey(sky.sunColor, veil * 0.7),
    fillStrength: sky.fillStrength * (1 - 0.12 * veil),
    fillSky: grey(sky.fillSky, veil * 0.6),
    rimStrength: sky.rimStrength * (1 - 0.6 * veil),
    skyTop: mixHex(grey(sky.skyTop, veil * 0.85), "#000000", veil * 0.12),
    skyLow: grey(sky.skyLow, veil * 0.8),
    fog,
  };
}

/** How far the eye sees, as the fog's near and far distances in the scene's
 * units. A clear day is the scene's own 30 and 90. */
export function visibility(weather: SceneWeather): { near: number; far: number } {
  const thick = clamp01(
    Math.max(weather.haze, weather.falling === "none" ? 0 : weather.amount * (weather.falling === "snow" ? 0.75 : 0.5)),
  );
  return { near: 30 - 24 * thick, far: 90 - 48 * thick };
}

/** How visible the sun's or moon's disc is through the cloud, 0 to 1. */
export function discThrough(weather: SceneWeather): number {
  return clamp01(1 - Math.max(weather.cloud, weather.haze) * 1.15);
}

// --- The wind on the suet cage (#806) ---------------------------------------

/** The scene's wind for a speed in mph, as `sceneWeather` reckons it. */
export function windFromMph(mph: number): number {
  return clamp01(mph / GALE_MPH);
}

/** Below this the wind barely stirs the cage; above it the sway builds fast. */
export const CAGE_WINDY_MPH = 10;

/** How far the wind swings the cage either way at its gusts' height,
 * degrees: a fifth of a degree a mph up to 10 mph (2 degrees, a stir), then
 * three fifths of a degree a mph more, to 10 degrees from about 23 mph up.
 * The strongest gusts carry it a fifth further now and then. */
export function cageSwayDeg(wind: number): number {
  const mph = clamp01(wind) * GALE_MPH;
  if (mph <= CAGE_WINDY_MPH) return 0.2 * mph;
  return Math.min(10, 0.2 * CAGE_WINDY_MPH + 0.6 * (mph - CAGE_WINDY_MPH));
}

// The cage's own swing is near 4 radians a second (lib/feeder.ts), so the
// wind shoves it at two rates either side of that: they beat, so the sway
// comes and goes instead of ticking like a clock. `CAGE_DRIVE` turns degrees
// of sway into that shove, found by running the pendulum (feederWeather.test).
const CAGE_DRIVE = 0.073;

/** The wind's shove on the cage at clock time `t`, seconds: radians a second
 * per second, to hand to `swingStep` as its drive. Gusts swell and lull over
 * half a minute or so, and a lull never quite stills a windy day. */
export function cageBuffet(wind: number, t: number): number {
  const sway = cageSwayDeg(wind);
  if (sway === 0) return 0;
  const gusts = 0.6 + 0.25 * Math.sin(t * 0.21 + 0.4) + 0.15 * Math.sin(t * 0.53 + 2.1);
  const shove = Math.sin(t * 3.7) + 0.7 * Math.sin(t * 4.45 + 1.3);
  return CAGE_DRIVE * sway * gusts * shove;
}

/** The ambient wind bed's level against its calm-day level. A breeze leaves
 * it where it was tuned by ear; from there it rises with the wind. */
export function bedForWind(wind: number): number {
  return 1 + 1.4 * clamp01((wind - 0.25) / 0.75);
}

// --- The thermometer ---------------------------------------------------------

/** The scale, as the model carries it (tools/blender/thermometer.py writes
 * these onto the model's root node, and the stage reads them from there). */
export type ThermometerScale = {
  c_min: number;
  c_max: number;
  /** The column's height at c_min, in the model's units. */
  column_at_min: number;
  column_per_c: number;
};

export const fToC = (f: number) => ((f - 32) * 5) / 9;

/** How tall the red column stands for a temperature. Off the scale's ends
 * it stops at the end: a thermometer reads its limit, it does not burst. */
export function columnHeight(tempF: number, scale: ThermometerScale): number {
  const c = Math.min(scale.c_max, Math.max(scale.c_min, fToC(tempF)));
  return scale.column_at_min + (c - scale.c_min) * scale.column_per_c;
}

/** The reading in plain type: whole degrees, never "-0". */
export function readingText(tempF: number): string {
  const whole = Math.round(tempF);
  return `${whole === 0 ? 0 : whole}°F`;
}

/** Cold enough for snow to sit on things. */
export function isFreezing(weather: SceneWeather): boolean {
  return weather.tempF !== null && weather.tempF <= 33;
}

// --- Looking at it -----------------------------------------------------------

/** Made-up weather by name, for the demo and for `?wx=` on the live page. */
/** "drips" is the weather just after rain: nothing falling, and the page
 * lets the roof board drip for as long as it is asked for (#782). */
export const WEATHER_SAMPLES = ["clear", "cloudy", "snow", "blizzard", "rain", "storm", "fog", "drips"] as const;
export type WeatherSample = (typeof WEATHER_SAMPLES)[number];

export function sampleWeather(name: WeatherSample, tempF: number | null = null): SceneWeather {
  const base: Record<WeatherSample, SceneWeather> = {
    clear: { ...FAIR, wind: 0.15, tempF: 24 },
    cloudy: { ...FAIR, cloud: 1, wind: 0.2, tempF: 30 },
    snow: { ...FAIR, falling: "snow", amount: 0.6, cloud: 1, wind: 0.2, tempF: 27 },
    blizzard: { ...FAIR, falling: "snow", amount: 1, cloud: 1, wind: 0.9, tempF: 9 },
    rain: { ...FAIR, falling: "rain", amount: 0.6, cloud: 1, wind: 0.3, windAcross: -1, tempF: 41 },
    storm: { ...FAIR, falling: "rain", amount: 1, cloud: 1, wind: 0.8, windAcross: -1, tempF: 58 },
    fog: { ...FAIR, haze: 0.9, cloud: 0.7, wind: 0.05, tempF: 35 },
    drips: { ...FAIR, cloud: 0.8, wind: 0.1, haze: 0.2, tempF: 44 },
  };
  const w = base[name];
  return tempF === null ? w : { ...w, tempF };
}
