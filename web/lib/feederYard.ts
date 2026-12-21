// The feeder's yard through the year (#918): which colours the ground, the
// ridge and the trees wear on a given day, and which of the parts that come
// and go (snow caps, blossom, fallen leaves) are showing. Pure numbers and
// colours; the stage (components/feederStage.ts) puts them on the yard.
//
// A season's look is HELD between two days of the year and blended into
// the next one across the days between them, so the live feeder is plainly
// winter from December to early March and turns by degrees after that. A
// part has no half way: it switches in the middle of a blend.
//
// Two yards read this. The one the stage draws in code (snow, a line of
// firs, a far ridge) wears `BUILT_IN_SEASONS`. A modelled yard
// (web/public/models/yard.glb) brings a table of its own beside it,
// yard-seasons.json, checked by `seasonsFrom()`; its parts and materials
// are found by the names that table uses.

import type { Sky } from "./feederSky";

export type SeasonName = "winter" | "spring" | "summer" | "fall";

export const SEASON_NAMES: readonly SeasonName[] = ["winter", "spring", "summer", "fall"];

/** The day of the year a season asked for by name is shown on: January 15,
 * May 10, July 15, October 15. Fixed here, not read from a table, so "fall"
 * is the same day for the yard and for the sun whichever yard is drawn; a
 * table's entry for a season must be holding its look on that day. */
export const SEASON_DAYS: Readonly<Record<SeasonName, number>> = { winter: 15, spring: 130, summer: 196, fall: 288 };

export const YEAR_DAYS = 365;

/** Listed in a season's `show` to keep the snow that lies on the feeder's
 * roof and on top of the suet cage. It is the stage's, not the yard's. */
export const FEEDER_SNOW = "feeder_snow";

export type SeasonLook = {
  name: string;
  /** The first and last day of the year (1 to 365) the look is held on. A
   * range may run through New Year, as winter's does. */
  from: number;
  to: number;
  /** A colour for every named material, "#rrggbb". */
  colors: Readonly<Record<string, string>>;
  /** The parts that come and go which are showing. */
  show: readonly string[];
};

/** Checked looks, in the order their ranges come round the year. */
export type SeasonTable = { seasons: readonly SeasonLook[] };

export type YardLook = { colors: Record<string, string>; show: Set<string> };

const HEX = /^#[0-9a-f]{6}$/i;
const NAME = /^[a-z][a-z0-9_]*$/;

/** Days from `a` forward round the year to `b`, 0 to 364. */
function ahead(a: number, b: number): number {
  return (((b - a) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
}

/** A day number brought into 1 to 365. A leap year's last day is the
 * first: nothing in a yard turns on that. */
function dayIn(day: number): number {
  return ahead(1, day) + 1;
}

function holds(look: SeasonLook, day: number): boolean {
  return ahead(look.from, day) <= ahead(look.from, look.to);
}

export function seasonIn(raw: string | null | undefined): SeasonName | null {
  return (SEASON_NAMES as readonly string[]).includes(raw ?? "") ? (raw as SeasonName) : null;
}

/** The day a review switch asks for: `?day=` (1 to 365) wins over
 * `?season=`; null when neither says anything usable. */
export function yardDayIn(day: string | null | undefined, season: string | null | undefined): number | null {
  const n = /^\d{1,3}$/.test(day ?? "") ? Number(day) : 0;
  if (n >= 1 && n <= YEAR_DAYS) return n;
  const named = seasonIn(season);
  return named ? SEASON_DAYS[named] : null;
}

/** A table as it came out of a file, checked, or null when it cannot be
 * used. What makes one usable:
 *
 *  - every look has a name, a range of whole days in 1 to 365, a colour
 *    ("#rrggbb") for each material and a list of parts;
 *  - every look colours the same materials, so a blend never lacks a side;
 *  - no two ranges share a day;
 *  - the four seasons are each there once, holding their look on the day
 *    the season is shown on by name (`SEASON_DAYS`). */
export function seasonsFrom(raw: unknown): SeasonTable | null {
  const list = (raw as { seasons?: unknown } | null)?.seasons;
  if (!Array.isArray(list) || list.length === 0) return null;
  const looks: SeasonLook[] = [];
  let materials: string | null = null;
  for (const item of list as Partial<SeasonLook>[]) {
    if (!item || typeof item.name !== "string" || !NAME.test(item.name)) return null;
    for (const day of [item.from, item.to]) {
      if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > YEAR_DAYS) return null;
    }
    if (!item.colors || typeof item.colors !== "object" || Array.isArray(item.colors)) return null;
    const colors = Object.entries(item.colors);
    if (colors.length === 0) return null;
    if (!colors.every(([name, hex]) => NAME.test(name) && typeof hex === "string" && HEX.test(hex))) return null;
    const these = colors.map(([name]) => name).sort().join(" ");
    if (materials !== null && these !== materials) return null;
    materials = these;
    if (!Array.isArray(item.show) || !item.show.every((part) => typeof part === "string" && NAME.test(part))) return null;
    looks.push({
      name: item.name,
      from: item.from as number,
      to: item.to as number,
      colors: Object.fromEntries(colors),
      show: [...item.show],
    });
  }
  if (new Set(looks.map((look) => look.name)).size !== looks.length) return null;
  looks.sort((a, b) => a.from - b.from);
  for (let i = 0; i < looks.length && looks.length > 1; i++) {
    const next = looks[(i + 1) % looks.length];
    if (ahead(looks[i].from, looks[i].to) >= ahead(looks[i].from, next.from)) return null;
  }
  for (const name of SEASON_NAMES) {
    const look = looks.find((l) => l.name === name);
    if (!look || !holds(look, SEASON_DAYS[name])) return null;
  }
  return { seasons: looks };
}

/** Every part some look shows: the ones that come and go. A part of the
 * yard no look names is there all year. */
export function partsThatSwitch(table: SeasonTable): Set<string> {
  return new Set(table.seasons.flatMap((look) => look.show));
}

function mixHex(a: string, b: string, t: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const from = parseInt(a.slice(i, i + 2), 16);
    const to = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(from + (to - from) * t).toString(16).padStart(2, "0");
  }
  return out;
}

/** The yard on a day of the year: a season's own look while it is held,
 * and between two, the colours part way from the one just past to the one
 * coming, with the parts of whichever is nearer. */
export function yardOn(table: SeasonTable, day: number): YardLook {
  const d = dayIn(day);
  const looks = table.seasons;
  const held = looks.find((look) => holds(look, d));
  if (held) return { colors: { ...held.colors }, show: new Set(held.show) };
  // Between two: the look whose range ended most recently, and the next.
  let last = 0;
  for (let i = 1; i < looks.length; i++) {
    if (ahead(looks[i].to, d) < ahead(looks[last].to, d)) last = i;
  }
  const a = looks[last];
  const b = looks[(last + 1) % looks.length];
  const t = ahead(a.to, d) / ahead(a.to, b.from);
  const colors: Record<string, string> = {};
  for (const [name, hex] of Object.entries(a.colors)) colors[name] = mixHex(hex, b.colors[name] ?? hex, t);
  return { colors, show: new Set(t < 0.5 ? a.show : b.show) };
}

/** A fair day's temperature for a day of the year, degrees F: about 24 in
 * the third week of January and 80 in the third week of July. For made-up
 * weather only (the demo, `?wx=`, a scene someone composes), so a summer
 * yard is not shown at a winter sample's 24 degrees. The real weather has
 * its own reading. */
export function seasonTempF(day: number): number {
  return Math.round(52 - 28 * Math.cos((2 * Math.PI * (dayIn(day) - 20)) / YEAR_DAYS));
}

/** What the thermometer reads on a made-up day outside the snowy season:
 * the season's temperature, 6 degrees under it when the sun is not out
 * (cloud, fog), and never under 34, because at 33 the thermometer wears a
 * cap of snow (lib/feederWeather.ts) and the yard has none. */
export function madeUpTempF(day: number, dull: boolean): number {
  return Math.max(34, seasonTempF(day) - (dull ? 6 : 0));
}

// --- The yard the stage draws in code ---------------------------------------
//
// Its materials are `ground`, the ridge's two (`ridge_a`, `ridge_b`), the
// firs' two (`fir_a`, `fir_b`) and `snow`; its one part that comes and goes
// is the firs' snow caps, `fir_snow`. Winter is the yard as it was drawn
// before it had seasons, colour for colour. The other looks are plain on
// purpose: the modelled yard is where a season gets its trees in leaf.

const FIRS = { fir_a: "#2f5d4a", fir_b: "#3a6b55", snow: "#f4f7fb" };

export const BUILT_IN_SEASONS: SeasonTable = seasonsFrom({
  seasons: [
    {
      // December 1 to March 5.
      name: "winter",
      from: 335,
      to: 64,
      colors: { ground: "#eef3f8", ridge_a: "#dfe8f1", ridge_b: "#d3dfeb", ...FIRS },
      show: ["fir_snow", FEEDER_SNOW],
    },
    {
      // The last week of March: the snow gone, nothing green yet.
      name: "thaw",
      from: 85,
      to: 92,
      colors: { ground: "#b9b58d", ridge_a: "#b7bfa6", ridge_b: "#a9b39c", ...FIRS },
      show: [],
    },
    {
      // April 20 to May 31.
      name: "spring",
      from: 110,
      to: 151,
      colors: { ground: "#a3c97f", ridge_a: "#b6d09e", ridge_b: "#a5c490", fir_a: "#2f6149", fir_b: "#3c7257", snow: FIRS.snow },
      show: [],
    },
    {
      // June 20 to September 5.
      name: "summer",
      from: 171,
      to: 248,
      colors: { ground: "#79aa5c", ridge_a: "#88b172", ridge_b: "#76a264", fir_a: "#2a5a41", fir_b: "#35694e", snow: FIRS.snow },
      show: [],
    },
    {
      // October 1 to November 5.
      name: "fall",
      from: 274,
      to: 309,
      colors: { ground: "#b7a763", ridge_a: "#cc8743", ridge_b: "#b56a35", ...FIRS },
      show: [],
    },
    {
      // Mid November: the leaves down, the snow not yet come.
      name: "bare",
      from: 316,
      to: 324,
      colors: { ground: "#b5a37c", ridge_a: "#aa9d88", ridge_b: "#9c9181", ...FIRS },
      show: [],
    },
  ],
})!;

// --- The season's light (#921) ------------------------------------------------
//
// The sky (lib/feederSky.ts) is one sky all year: its fill from below is
// the bounce off snow, and its sun and haze know only the hour. This table
// tints it by the season, on the same dial as the yard. Each colour is a
// multiplier, channel by channel, so white is no change, and winter is all
// white: the snowy yard is lit exactly as it was.
//
// - `bounce` tints the fill from below. Grass and fallen leaves send up
//   less light than snow does, and a warmer one.
// - `sun` tints the sun and the glow on a bird's edges, `haze` the low sky
//   and the fog, `top` the high sky. These three belong to the day: they
//   fade out through dusk, and the night is the same night all year.

const NO_TINT = { sun: "#ffffff", haze: "#ffffff", top: "#ffffff", bounce: "#ffffff" };

export const LIGHT_SEASONS: SeasonTable = seasonsFrom({
  seasons: [
    { name: "winter", from: 335, to: 64, colors: NO_TINT, show: [] },
    { name: "thaw", from: 85, to: 92, colors: { ...NO_TINT, bounce: "#ece4cf" }, show: [] },
    // Soft and new: a clean sun, a faintly green haze.
    { name: "spring", from: 110, to: 151, colors: { sun: "#fffcf5", haze: "#f5fbf3", top: "#f3f8ff", bounce: "#dcecc9" }, show: [] },
    // Lush and warm: a deeper sky over a warm haze.
    { name: "summer", from: 171, to: 248, colors: { sun: "#fff7e8", haze: "#fbf6ea", top: "#e9f1ff", bounce: "#d0e2b9" }, show: [] },
    // Golden.
    { name: "fall", from: 274, to: 309, colors: { sun: "#ffedd0", haze: "#fff1de", top: "#f1f4fc", bounce: "#ead8ac" }, show: [] },
    { name: "bare", from: 316, to: 324, colors: { sun: "#fff7ec", haze: "#fbf7f0", top: "#ffffff", bounce: "#e4d9bf" }, show: [] },
  ],
})!;

/** `hex` with each channel multiplied by `tint`'s, `amount` of the way
 * (0 leaves it alone). */
function tintHex(hex: string, tint: string, amount: number): string {
  let out = "#";
  for (let i = 1; i < 7; i += 2) {
    const k = 1 + (parseInt(tint.slice(i, i + 2), 16) / 255 - 1) * amount;
    out += Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0");
  }
  return out;
}

/** A sky in the light of a day of the year. In winter it is the sky it
 * was given, untouched. */
export function seasonSky(sky: Sky, day: number): Sky {
  const tint = yardOn(LIGHT_SEASONS, day).colors;
  if (Object.values(tint).every((hex) => hex === "#ffffff")) return sky;
  // All of it from golden hour up, none of it by blue dusk.
  const byDay = Math.min(1, Math.max(0, (sky.elevation + 0.04) / 0.2));
  return {
    ...sky,
    sunColor: tintHex(sky.sunColor, tint.sun, byDay),
    rimColor: tintHex(sky.rimColor, tint.sun, byDay),
    skyLow: tintHex(sky.skyLow, tint.haze, byDay),
    fog: tintHex(sky.fog, tint.haze, byDay),
    skyTop: tintHex(sky.skyTop, tint.top, byDay),
    fillGround: tintHex(sky.fillGround, tint.bounce, 1),
  };
}
