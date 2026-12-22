// The feeder scene's pure pieces (#725): who is at the feeder, where each
// bird sits, how a clip becomes a beak, and when to ask for the clip. No
// three.js, no Web Audio and no DOM in here, so all of it is under vitest;
// the drawing lives in components/feederStage.ts.

import {
  RARE_RETURN_MATURITY_S,
  RARE_RETURN_MAX_VISITS,
  ordinal,
  type RosterEntry,
} from "./aviary";
import type { BirdEvent } from "./bus";
import { flyKind, groundKind, suetAppeal, type GroundKind } from "./feederSpecies";

// --- Who is at the feeder ---------------------------------------------------

/** A bird stays in the scene this long after it was last heard. The bus
 * carries one event per visit OPENING, so "heard again" means a new visit. */
export const PRESENT_S = 300;

/** How many birds the feeder holds. One perch each; see perchLayout. */
export const PERCHES = 6;

/** The suet cage (#762), as a perch: one bird clings there. It is not one
 * of the shelf perches and does not add to how many birds the feeder holds. */
export const SUET_PERCH = -1;

/** The ground under the feeder (#794), as perches: a turkey or a pheasant
 * stands there. The first spot is `GROUND_PERCH` and the next one below
 * it, so every ground spot is an index at or under `GROUND_PERCH`. Like
 * the suet cage they are no part of the shelves, and a bird on the ground
 * does not count toward how many the feeder holds. */
export const GROUND_PERCH = -2;
export const GROUND_SPOTS = 2;

/** Whether a perch index is a spot on the ground. */
export function isGround(perch: number): boolean {
  return perch <= GROUND_PERCH;
}

export type FeederBird = {
  species_sci: string;
  species_common: string;
  /** A shelf perch's index, `SUET_PERCH`, or a ground spot. */
  perch: number;
  /** Epoch seconds, like every ts in the audio namespace. */
  arrived_ts: number;
  last_heard_ts: number;
  /** The newest visit's clip, relative to MERLE_EARL_CLIPS, if it has one. */
  clip: string | null;
};

export type FeederChange =
  | { kind: "arrive"; bird: FeederBird }
  /** A bird already here gives up the suet cage for a shelf perch. */
  | { kind: "move"; bird: FeederBird }
  | { kind: "heard"; bird: FeederBird }
  | { kind: "leave"; species_sci: string }
  /** A bird heard passing over (#803): it crosses the sky and is gone. It
   * takes no perch and is never one of `birds`. */
  | { kind: "flyover"; bird: Overhead };

/** A bird heard flying over the yard (#803), as the scene keeps it. */
export type Overhead = {
  species_sci: string;
  species_common: string;
  /** Epoch seconds: when it was heard. */
  ts: number;
  clip: string | null;
};

export type FeederStep = { birds: FeederBird[]; changes: FeederChange[] };

/** One detection lands on the scene. A species already here is heard again
 * (its clock restarts and it takes the newer clip); a new one takes the
 * lowest free perch. A full feeder gives up the bird heard longest ago.
 * A bird that eats suet takes the cage instead when it is free, and a
 * woodpecker takes it from any bird but another woodpecker, which hops
 * down to the lowest free shelf perch (#762).
 * A bird that flies over (#803) changes nothing on the feeder: the step
 * says it passed, and the scene draws it crossing the sky.
 * A ground bird (#794) takes the first free spot on the ground instead,
 * and when both are taken, the place of the ground bird heard longest ago:
 * it never costs a bird on the feeder its perch, nor the other way about.
 * An event no newer than what the bird already has changes nothing, which
 * makes hydration and the live topic delivering the same moment a no-op. */
export function hearBird(
  birds: readonly FeederBird[],
  event: BirdEvent,
  perches: number = PERCHES,
): FeederStep {
  // A bird passing over (#803) is not at the feeder at all.
  if (flyKind(event.species_sci)) {
    const bird: Overhead = {
      species_sci: event.species_sci,
      species_common: event.species_common,
      ts: event.ts,
      clip: event.clip ?? null,
    };
    return { birds: [...birds], changes: [{ kind: "flyover", bird }] };
  }
  const here = birds.find((b) => b.species_sci === event.species_sci);
  if (here) {
    if (event.ts <= here.last_heard_ts) return { birds: [...birds], changes: [] };
    const bird = { ...here, last_heard_ts: event.ts, clip: event.clip ?? here.clip };
    return {
      birds: birds.map((b) => (b === here ? bird : b)),
      changes: [{ kind: "heard", bird }],
    };
  }
  const changes: FeederChange[] = [];
  let rest = [...birds];
  const walks = groundKind(event.species_sci) !== null;
  // The birds it shares a limit with: the ground's, or the feeder's.
  const peers = rest.filter((b) => isGround(b.perch) === walks);
  if (peers.length >= (walks ? GROUND_SPOTS : perches)) {
    const oldest = peers.reduce((a, b) => (b.last_heard_ts < a.last_heard_ts ? b : a));
    // A stale event never evicts a bird heard more recently than it.
    if (event.ts <= oldest.last_heard_ts) return { birds: rest, changes: [] };
    rest = rest.filter((b) => b !== oldest);
    changes.push({ kind: "leave", species_sci: oldest.species_sci });
  }
  const lowestFree = (among: readonly FeederBird[]) => {
    const taken = new Set(among.map((b) => b.perch));
    let free = 0;
    while (taken.has(free)) free++;
    return free;
  };
  const appeal = suetAppeal(event.species_sci);
  const holder = rest.find((b) => b.perch === SUET_PERCH);
  let perch: number;
  if (walks) {
    const taken = new Set(rest.map((b) => b.perch));
    perch = GROUND_PERCH;
    while (taken.has(perch)) perch--;
  } else if (appeal > 0 && !holder) {
    perch = SUET_PERCH;
  } else if (appeal === 2 && holder && suetAppeal(holder.species_sci) < 2) {
    const moved = { ...holder, perch: lowestFree(rest) };
    rest = rest.map((b) => (b === holder ? moved : b));
    changes.push({ kind: "move", bird: moved });
    perch = SUET_PERCH;
  } else {
    perch = lowestFree(rest);
  }
  const bird: FeederBird = {
    species_sci: event.species_sci,
    species_common: event.species_common,
    perch,
    arrived_ts: event.ts,
    last_heard_ts: event.ts,
    clip: event.clip,
  };
  changes.push({ kind: "arrive", bird });
  return { birds: [...rest, bird], changes };
}

/** Birds not heard for `presentS` leave. */
export function expireBirds(
  birds: readonly FeederBird[],
  now: number,
  presentS: number = PRESENT_S,
): FeederStep {
  const stay = birds.filter((b) => now - b.last_heard_ts < presentS);
  return {
    birds: stay,
    changes: birds
      .filter((b) => !stay.includes(b))
      .map((b) => ({ kind: "leave" as const, species_sci: b.species_sci })),
  };
}

/** The scene as it should open: the recent record (any order) replayed
 * oldest first, then everything already gone taken out. */
export function birdsFromRecent(
  events: readonly BirdEvent[],
  now: number,
  presentS: number = PRESENT_S,
  perches: number = PERCHES,
): FeederBird[] {
  let birds: FeederBird[] = [];
  const fresh = events
    .filter((e) => now - e.ts < presentS)
    .sort((a, b) => a.ts - b.ts);
  for (const e of fresh) birds = hearBird(birds, e, perches).birds;
  return birds;
}

// --- Earlier visits: busy periods and their replay ---------------------------

/** A run of visits close together: what an "earlier visits" tile replays. */
export type BusyPeriod = {
  start: number;
  end: number;
  /** Oldest first. */
  events: BirdEvent[];
  /** Who came, most visits first. */
  species: { species_sci: string; species_common: string; visits: number }[];
};

export type BusyOptions = {
  /** A quiet stretch this long ends a period, seconds. */
  gapS: number;
  /** A period never runs longer than this; a busy morning becomes several. */
  maxSpanS: number;
  /** Fewer visits than this is not "busy". */
  minVisits: number;
  /** At most this many periods are offered, the newest ones. */
  max: number;
};

// No limit on how many (#899): the panel shows them a page at a time, so
// every busy spell of the record is offered, back to its first.
export const BUSY_DEFAULTS: BusyOptions = { gapS: 15 * 60, maxSpanS: 45 * 60, minVisits: 3, max: Infinity };

/** The record (any order) as busy periods, newest first. On a day too slow
 * to have any, the smaller gatherings are offered instead: something to
 * watch beats a strict definition of busy. */
export function busyPeriods(
  events: readonly BirdEvent[],
  options: Partial<BusyOptions> = {},
): BusyPeriod[] {
  const o = { ...BUSY_DEFAULTS, ...options };
  const sorted = [...events].sort((a, b) => a.ts - b.ts);
  const runs: BirdEvent[][] = [];
  for (const e of sorted) {
    const run = runs[runs.length - 1];
    if (run && e.ts - run[run.length - 1].ts <= o.gapS && e.ts - run[0].ts <= o.maxSpanS) run.push(e);
    else runs.push([e]);
  }
  const busy = runs.filter((r) => r.length >= o.minVisits);
  return (busy.length ? busy : runs)
    .slice(-o.max)
    .reverse()
    .map((run) => {
      const tally = new Map<string, { species_sci: string; species_common: string; visits: number }>();
      for (const e of run) {
        const t = tally.get(e.species_sci);
        if (t) t.visits++;
        else tally.set(e.species_sci, { species_sci: e.species_sci, species_common: e.species_common, visits: 1 });
      }
      return {
        start: run[0].ts,
        end: run[run.length - 1].ts,
        events: run,
        species: [...tally.values()].sort(
          (a, b) => b.visits - a.visits || a.species_common.localeCompare(b.species_common),
        ),
      };
    });
}

// --- Earlier visits, a page at a time (#899) ---------------------------------
//
// The panel offers every busy spell of the last day, which is more tiles
// than fit on a screen: it shows a page of them, newest first, and two
// buttons turn the page back through the day.

/** A page never holds fewer tiles than this: what the panel showed before
 * it had pages. */
export const SPELLS_PER_PAGE = 6;
/** A tall screen shows up to this many rows of tiles on a page. */
export const SPELL_ROWS_MAX = 5;

/** How many tiles make a page: as many rows as there is room for, in
 * however many columns the tiles stand in, and never fewer than
 * `SPELLS_PER_PAGE`. A phone's single column gets that many and scrolls.
 * A measurement that came to nothing (a panel not laid out yet) is the
 * same as no room. */
export function spellsPerPage(columns: number, rows: number): number {
  if (!Number.isFinite(columns) || !Number.isFinite(rows)) return SPELLS_PER_PAGE;
  const fit = Math.max(1, Math.floor(columns)) * Math.min(SPELL_ROWS_MAX, Math.max(1, Math.floor(rows)));
  return Math.max(SPELLS_PER_PAGE, fit);
}

export type Paged<T> = {
  items: T[];
  /** The page shown, from 0. */
  page: number;
  /** How many pages there are, at least one. */
  pages: number;
};

/** One page of a list. A page the list no longer reaches is its last one,
 * so a list that shrinks under the reader never shows an empty page. */
export function pageOf<T>(items: readonly T[], page: number, per: number): Paged<T> {
  const size = Math.max(1, Math.floor(per));
  const pages = Math.max(1, Math.ceil(items.length / size));
  const at = Math.min(pages - 1, Math.max(0, Math.floor(page) || 0));
  return { items: items.slice(at * size, (at + 1) * size), page: at, pages };
}

/** The record is fetched newest first, at most this many detections at a
 * time (the route's own ceiling)... */
export const RECORD_PAGE = 200;
/** ...and at most this many times: a dawn chorus in May is thousands of
 * detections, and the scene is not held up reading all of them. */
export const RECORD_PAGES_MAX = 15;

/** Where the next, older page of the record starts, or null when the page
 * just read was the last: it came back short, or it got no further back
 * than the one before it. `got` is how many rows the route sent, which is
 * what says whether it had more to send, whatever became of them here. The
 * route's `before` is an inclusive ceiling, so the oldest row is asked for
 * again and dropped as a duplicate, and two detections in the same second
 * are never split across pages. */
export function olderCursor(
  page: readonly { ts: number }[],
  before: number | null,
  got: number = page.length,
  limit: number = RECORD_PAGE,
): number | null {
  if (got < limit || page.length === 0) return null;
  const oldest = page.reduce((min, e) => Math.min(min, e.ts), Infinity);
  return before !== null && oldest >= before ? null : oldest;
}

/** One visit of a replay, and when it enters, ms from the replay's start. */
export type ReplayCue = { atMs: number; event: BirdEvent };

export type ReplayOptions = {
  /** Real time is shortened by this factor... */
  speed: number;
  /** ...but two arrivals are never closer or further apart than these, ms. */
  minGapMs: number;
  maxGapMs: number;
  /** A longer period is cut to its first this-many visits. */
  maxCues: number;
};

export const REPLAY_DEFAULTS: ReplayOptions = { speed: 30, minGapMs: 2500, maxGapMs: 7000, maxCues: 30 };

/** A bird in a replay stays this long after its cue, seconds. */
export const REPLAY_PRESENT_S = 45;

/** A live feeder this quiet for this long starts a replay by itself, seconds. */
export const QUIET_BEFORE_REPLAY_S = 600;

/** A period as a replay: the visits in their real order, the waits between
 * them shortened so forty minutes of feeder plays in a couple. */
export function replayCues(period: BusyPeriod, options: Partial<ReplayOptions> = {}): ReplayCue[] {
  const o = { ...REPLAY_DEFAULTS, ...options };
  const cues: ReplayCue[] = [];
  let at = 600;
  let prev: BirdEvent | null = null;
  for (const event of period.events.slice(0, o.maxCues)) {
    if (prev) {
      at += Math.min(o.maxGapMs, Math.max(o.minGapMs, ((event.ts - prev.ts) * 1000) / o.speed));
    }
    cues.push({ atMs: Math.round(at), event });
    prev = event;
  }
  return cues;
}

// --- Special visitors (#759) -------------------------------------------------
//
// A rare bird or a brand-new species is often one detection (an owl heard
// once at night), so it never makes a busy period and its model is never
// seen. These get a replay tile each. The rules are the Aviary's own: New
// Arrivals (#224) and the rare visitor notice (#549), read off the roster
// the scene already fetches, on a week's window so a bird heard on Monday
// night can still be watched on Thursday.

export type SpecialKind = "new" | "rare";

export type SpecialVisit = {
  kind: SpecialKind;
  /** The moment the tile replays: the first hearing of a new bird, the
   * latest visit of a rare one. */
  event: BirdEvent;
  /** Visits in the whole record, this one included. */
  visits: number;
  first_ts: number;
};

/** A special visitor keeps its tile this long, seconds. */
export const SPECIAL_WINDOW_S = 7 * 86400;
/** How many tiles to offer. */
export const SPECIAL_MAX = 4;
/** A special visitor stays this long in its replay, seconds: longer than a
 * busy spell's bird, because it is alone and it is the whole show. */
export const SPECIAL_PRESENT_S = 75;

export type SpecialOptions = {
  windowS: number;
  max: number;
  /** A bird heard this recently is at the feeder, not an earlier visit. */
  presentS: number;
};

/** The roster as special visitors, newest first. A new bird is a species
 * first heard inside the window. A rare visitor is one with few visits in
 * the whole record whose latest came inside the window, first heard before
 * the window (so no bird is both) on a record old enough to be rare
 * against. `record` is the scene's own last day of detections: a rare
 * bird's latest visit is taken from it when it is there, since the roster
 * knows when that visit was but not its clip. */
export function specialVisits(
  entries: readonly RosterEntry[],
  record: readonly BirdEvent[],
  now: number,
  options: Partial<SpecialOptions> = {},
): SpecialVisit[] {
  const o = { windowS: SPECIAL_WINDOW_S, max: SPECIAL_MAX, presentS: PRESENT_S, ...options };
  const windowStart = now - o.windowS;
  const since = entries.reduce<number | null>(
    (min, e) => (min === null || e.first_ts < min ? e.first_ts : min),
    null,
  );
  const mature = since !== null && now - since >= RARE_RETURN_MATURITY_S;
  const out: SpecialVisit[] = [];
  for (const e of entries) {
    const base = {
      source: e.first_source,
      kind: "detection" as const,
      species_sci: e.species_sci,
      species_common: e.species_common,
      confidence: 1,
      wind_suspect: false,
      rms: null,
    };
    if (e.first_ts >= windowStart) {
      out.push({
        kind: "new",
        event: { ...base, ts: e.first_ts, clip: e.first_clip },
        visits: e.visits,
        first_ts: e.first_ts,
      });
      continue;
    }
    const last = e.last_ts ?? null;
    if (!mature || last === null || last < windowStart) continue;
    if (e.visits < 1 || e.visits > RARE_RETURN_MAX_VISITS) continue;
    const heard = record
      .filter((r) => r.species_sci === e.species_sci)
      .reduce<BirdEvent | null>((a, b) => (a === null || b.ts > a.ts ? b : a), null);
    out.push({
      kind: "rare",
      event: heard ?? { ...base, ts: last, clip: e.best_clip ?? e.first_clip },
      visits: e.visits,
      first_ts: e.first_ts,
    });
  }
  return out
    .filter((v) => now - v.event.ts > o.presentS)
    .sort(
      (a, b) =>
        b.event.ts - a.event.ts || a.event.species_common.localeCompare(b.event.species_common),
    )
    .slice(0, o.max);
}

/** The tile's label, in plain words. */
export function specialLabel(kind: SpecialKind): string {
  return kind === "new" ? "New bird" : "Rare visitor";
}

/** The one line that says why this bird is special. */
export function specialReason(visit: SpecialVisit): string {
  if (visit.kind === "new") return "First time heard here";
  return `Only its ${ordinal(Math.max(1, visit.visits))} visit ever`;
}

/** A special visit as a replay: a period of one, so the same replay that
 * runs a busy spell runs it. */
export function specialPeriod(visit: SpecialVisit): BusyPeriod {
  const { event } = visit;
  return {
    start: event.ts,
    end: event.ts,
    events: [event],
    species: [{ species_sci: event.species_sci, species_common: event.species_common, visits: 1 }],
  };
}

// --- What one bird is doing -------------------------------------------------

export type BirdPhase = "arriving" | "perched" | "singing" | "leaving" | "gone";

export type BirdSignal = "landed" | "sing" | "song_over" | "depart" | "departed";

/** From facing `a` toward `b` the short way round, by `t` (radians).
 *
 * The answer is kept within half a turn of zero, so one facing can be
 * compared with another as a number (#906). Left to run on, a bird whose
 * landing turned it across its back came to rest a whole turn off its
 * perch's facing: drawn the same, but read as facing the wrong way, so it
 * hopped round for ever and never ate. */
export function lerpAngle(a: number, b: number, t: number): number {
  const turn = Math.PI * 2;
  let d = (b - a) % turn;
  if (d > Math.PI) d -= turn;
  if (d < -Math.PI) d += turn;
  let to = (a + d * t) % turn;
  if (to > Math.PI) to -= turn;
  if (to <= -Math.PI) to += turn;
  return to;
}

/** The bird's state machine. A bird in the air cannot sing (the stage holds
 * the song until it lands), and nothing calls back a bird that is leaving. */
export function nextPhase(phase: BirdPhase, signal: BirdSignal): BirdPhase {
  switch (phase) {
    case "arriving":
      if (signal === "landed") return "perched";
      if (signal === "depart") return "leaving";
      return phase;
    case "perched":
      if (signal === "sing") return "singing";
      if (signal === "depart") return "leaving";
      return phase;
    case "singing":
      if (signal === "song_over") return "perched";
      if (signal === "depart") return "leaving";
      return phase;
    case "leaving":
      return signal === "departed" ? "gone" : phase;
    case "gone":
      return phase;
  }
}

// --- Where the birds sit ----------------------------------------------------

export type Perch = {
  x: number;
  y: number;
  /** Which way the bird turns: 1 faces screen right, -1 screen left. */
  facing: 1 | -1;
};

/** A spot on the ground: where a ground bird stands when it is not
 * strolling, how far in front of the post, and which way it faces. */
export type GroundSpot = { x: number; z: number; facing: 1 | -1 };

export type PerchLayout = {
  perches: Perch[];
  cols: number;
  rows: number;
  /** The suet cage's middle, and where the bird on it holds on. */
  cage: { x: number; y: number };
  suet: Perch;
  /** The spots on the ground, `GROUND_PERCH` first. */
  ground: GroundSpot[];
};

// Where the ground birds stand (#794): either side of the post, out in
// front of it where the knocked seed falls, one a little nearer the viewer
// than the other so that two can pass. Closer in on a tall screen.
const GROUND_X = { 3: 1.55, 2: 1.0 } as const;
const GROUND_Z = [0.95, 1.4] as const;
/** A ground bird's size, in scene units, as its model is built
 * (tools/blender/gamebird.py; a test holds these to the committed files):
 * how tall it stands, how far it reaches from its middle, tail and all,
 * and how long its leg is, which sets its stride. */
export type GroundShape = { tall: number; reach: number; leg: number };

export const GROUND_SHAPES: Readonly<Record<GroundKind, GroundShape>> = {
  turkey: { tall: 1.31, reach: 0.95, leg: 0.44 },
  pheasant: { tall: 0.8, reach: 1.25, leg: 0.27 },
  duck: { tall: 0.64, reach: 0.5, leg: 0.15 },
};

/** How far either side of its spot a ground bird strolls. */
export const GROUND_WANDER = 0.4;
/** How much taller than a songbird the frame allows a ground bird to be. */
const GROUND_HEADROOM = 0.8;
/** Room under its feet, which must clear the page's two buttons. */
const GROUND_FOOTROOM = 0.3;

// The suet cage (#762) hangs from the roof board, right of the post and
// above the top shelf: how far right, how far its middle is above that
// shelf, and its size (a cake of suet is a square about as tall as a small
// bird, and thin).
export const CAGE_X = 0.46;
export const CAGE_UP = 1.27;
export const CAGE_SIZE = 0.46;
export const CAGE_THICK = 0.15;

/** The cage on its chain, as a pendulum: its angle from hanging straight,
 * radians (positive swings it toward screen right), and how fast that is
 * changing. */
export type Swing = { angle: number; vel: number };

// How the cage swings (#768): a period of about a second and a half, dying
// away over a few seconds, and never further than `max` whatever pushes it.
export const SWING_STIFFNESS = 16;
export const SWING_DAMPING = 1.25;
export const SWING_MAX = 0.3;

/** The swing `dt` seconds on. `lean` is the angle it would rest at (wind
 * holds a cage off plumb); a push is given by adding to `vel` beforehand.
 * `drive` is a steady shove through the whole step, radians a second per
 * second: the wind buffeting it (#806). Stable for any frame time a browser
 * produces: long gaps are cut into short steps. */
export function swingStep(swing: Swing, dt: number, lean = 0, drive = 0): Swing {
  let { angle, vel } = swing;
  let left = Math.min(Math.max(dt, 0), 0.25);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120);
    vel += (drive - SWING_STIFFNESS * (angle - lean) - SWING_DAMPING * vel) * h;
    angle += vel * h;
    left -= h;
  }
  if (Math.abs(angle) > SWING_MAX) {
    angle = Math.sign(angle) * SWING_MAX;
    vel = 0;
  }
  return { angle, vel };
}

// A seed knocked off the shelf (#767): how often a bout of pecking sends
// one over the edge, how hard it falls (slower than life, so it can be
// seen), and how long before the shelf has a seed there again, seconds.
export const SEED_KNOCK_CHANCE = 0.3;
export const SEED_GRAVITY = 5.5;
export const SEED_BACK_S = { min: 45, more: 45 };

// A visitor's tap on the cage (#769): the least and the most push it gives,
// radians a second, and the push at or above which a bird on the cage lets
// go and flutters beside it for a moment.
export const TAP_PUSH = { min: 0.7, more: 0.55 };
export const TAP_PUSH_BIG = 1.05;

/** The push a tap gives the cage, from two random numbers in [0, 1): one
 * for how hard, one for which way when the tap lands on its middle. A tap
 * left of the cage's middle sends it right, and the other way about. */
export function tapPush(side: number, hard: number, coin: number): number {
  const way = Math.abs(side) < 0.04 ? (coin < 0.5 ? -1 : 1) : side < 0 ? 1 : -1;
  return way * (TAP_PUSH.min + hard * TAP_PUSH.more);
}

// Snow knocked off the thermometer (#770) is back in this long, seconds:
// sooner while it is snowing.
export const SNOW_BACK_S = { fair: 180, snowing: 75 };

/** How much of the thermometer's snow cap has built back, 0 to 1, `sinceS`
 * seconds after it was knocked off: nothing for the first tenth of the
 * wait, then steadily. */
export function snowBack(sinceS: number, snowing: boolean): number {
  const total = snowing ? SNOW_BACK_S.snowing : SNOW_BACK_S.fair;
  const u = Math.min(1, Math.max(0, sinceS / total));
  return u < 0.1 ? 0 : (u - 0.1) / 0.9;
}

export type Vec3 = { x: number; y: number; z: number };

/** How often a bird leaving the feeder heads straight for the viewer and
 * passes just over their head, rather than off to a side or away (#848). */
export const OVERHEAD_EXIT_SHARE = 0.3;

/** A departure straight at the viewer (#848): from `perch` toward `eye`
 * (the camera), climbing a little, to a point just above the eye and
 * behind it, so the bird grows until it fills the screen and leaves over
 * the top edge. `to` is given from the eye, so the stage can keep it there
 * while the camera moves. `ctrl` bends the path: the bird gets clear of
 * the shelf, then swings in toward the middle of the picture and comes
 * on nearly in line with the eye, which is what makes it look like it is
 * coming at you. The stage holds the camera still while it does. */
export function overheadExit(
  perch: Vec3,
  eye: Vec3,
  rnd: () => number,
): { ctrl: Vec3; toFromEye: Vec3 } {
  const toFromEye = {
    x: (rnd() - 0.5) * 0.8,
    y: 0.3 + rnd() * 0.3,
    z: 1.5,
  };
  const ctrl = {
    x: perch.x + (eye.x - perch.x) * 0.7,
    y: perch.y + 0.25 + (eye.y - perch.y) * 0.6,
    z: perch.z + (eye.z - perch.z) * 0.45,
  };
  return { ctrl, toFromEye };
}

/** Where a knocked seed is `t` seconds after it left `from` at `vel`. */
export function seedFlight(from: Vec3, vel: Vec3, t: number): Vec3 {
  return {
    x: from.x + vel.x * t,
    y: from.y + vel.y * t - 0.5 * SEED_GRAVITY * t * t,
    z: from.z + vel.z * t,
  };
}

/** One way of holding on to the suet cage: where the feet are from the
 * cage's middle, which way the bird is turned (as `Perch.facing`), and how
 * far it is rolled over as the viewer sees it, radians (0 is upright,
 * a quarter turn is hanging under the cage on its back, a half turn is
 * head down). */
export type SuetHold = { name: string; dx: number; dy: number; facing: 1 | -1; roll: number };

const CAGE_HALF = CAGE_SIZE / 2;

/** The holds a bird works through while it eats (#762). The first is the
 * one it lands in. */
export const SUET_HOLDS: readonly SuetHold[] = [
  // Upright on the outer edge, tail propped: how a woodpecker lands.
  { name: "upright", dx: CAGE_HALF + 0.03, dy: -0.17, facing: -1, roll: 0 },
  // Hanging under the cage on its back, pecking up into the cake.
  { name: "under", dx: -0.12, dy: -CAGE_HALF - 0.04, facing: -1, roll: -Math.PI / 2 },
  // The same, turned round the other way.
  { name: "under-turned", dx: 0.12, dy: -CAGE_HALF - 0.04, facing: 1, roll: Math.PI / 2 },
  // Head down on the outer edge, the way a nuthatch comes down a trunk.
  { name: "head-down", dx: CAGE_HALF + 0.03, dy: 0.17, facing: 1, roll: Math.PI },
];

/** The next hold for a bird in hold `current`, from a random number in
 * [0, 1): never the same one twice running. Upright is the commonest,
 * hanging underneath close behind; a nuthatch is head down as often as not. */
export function nextSuetHold(current: number, r: number, nuthatch = false): number {
  const weights = nuthatch ? [2, 2, 1, 5] : [5, 3, 2, 2];
  const open = weights.map((w, i) => (i === current ? 0 : w));
  let at = r * open.reduce((a, b) => a + b, 0);
  for (let i = 0; i < open.length; i++) {
    at -= open[i];
    if (at < 0) return i;
  }
  return current === 0 ? 1 : 0;
}

/** The ground spot for a perch index, or null for any other perch. */
export function groundAt(layout: PerchLayout, index: number): GroundSpot | null {
  if (!isGround(index)) return null;
  return layout.ground[GROUND_PERCH - index] ?? layout.ground[0];
}

/** The perch for an index: a shelf perch, the suet cage, or a spot on the
 * ground (at height 0). */
export function perchAt(layout: PerchLayout, index: number): Perch {
  const spot = groundAt(layout, index);
  if (spot) return { x: spot.x, y: 0, facing: spot.facing };
  return index === SUET_PERCH ? layout.suet : (layout.perches[index] ?? layout.perches[0]);
}

// How far apart the perches are. Three across they sit closer than two
// across, and their rows closer too (#749, closer again in #754): on a wide screen a full feeder
// is as wide as its perches, so every bit of spacing is a smaller bird. Two
// across (a phone held upright) the names under the birds need the room.
const PERCH_DX = { 3: 1.15, 2: 1.9 } as const;
const PERCH_DY = { 3: 1.3, 2: 1.75 } as const;
const PERCH_BASE_Y = 1.7;

/** The perches for a viewport: three across on a wide screen, two across
 * (and three deep) on a tall one, so a phone held upright still gets big
 * birds. A perch keeps its index across the two, top row first. */
export function perchLayout(aspect: number, perches: number = PERCHES): PerchLayout {
  const cols = aspect >= 1.15 ? 3 : 2;
  const rows = Math.ceil(perches / cols);
  const out: Perch[] = [];
  for (let i = 0; i < perches; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = (col - (cols - 1) / 2) * PERCH_DX[cols];
    out.push({
      x,
      y: PERCH_BASE_Y + (rows - 1 - row) * PERCH_DY[cols],
      // Outer birds face in; a middle bird alternates by row.
      facing: x < 0 ? 1 : x > 0 ? -1 : row % 2 === 0 ? -1 : 1,
    });
  }
  const cage = { x: CAGE_X, y: Math.max(...out.map((p) => p.y)) + CAGE_UP };
  // The bird holds the cage's outer edge, a little under its middle, and
  // faces in across it.
  const suet: Perch = { x: cage.x + SUET_HOLDS[0].dx, y: cage.y + SUET_HOLDS[0].dy, facing: SUET_HOLDS[0].facing };
  const ground: GroundSpot[] = Array.from({ length: GROUND_SPOTS }, (_, i) => ({
    x: (i % 2 === 0 ? -1 : 1) * GROUND_X[cols],
    z: GROUND_Z[i % GROUND_Z.length],
    facing: i % 2 === 0 ? 1 : -1,
  }));
  return { perches: out, cols, rows, cage, suet, ground };
}

export type Frame = { cx: number; cy: number; halfW: number; halfH: number };

/** What the camera should hold in view: the occupied perches with room for
 * a bird on each, or the whole feeder when nobody is home. Few birds means
 * a tight frame, which is what makes one blue jay fill the screen. */
export function sceneFrame(
  layout: PerchLayout,
  occupied: readonly number[],
  aspect: number,
  centered = false,
): Frame {
  const all = occupied.length === 0;
  const use = layout.perches.filter((_, i) => all || occupied.includes(i));
  // A bird on the suet is framed as one standing a little under the cage's
  // middle would be, so the cage, the name over it and a bird hanging
  // beneath it are all in the picture.
  if (occupied.includes(SUET_PERCH)) use.push({ ...layout.suet, x: layout.suet.x - 0.12, y: layout.cage.y - 0.3 });
  // A bird on the ground (#794) is framed with the stretch it strolls
  // over, so the view takes in the ground only while one is there.
  for (const index of occupied) {
    const spot = groundAt(layout, index);
    if (!spot) continue;
    // The second point stands for its height: a turkey is far taller than
    // the songbird the frame's margins were cut for.
    use.push({ x: spot.x - GROUND_WANDER, y: -GROUND_FOOTROOM, facing: spot.facing });
    use.push({ x: spot.x + GROUND_WANDER, y: GROUND_HEADROOM, facing: spot.facing });
  }
  // A crowd is framed a little closer at the sides than one or two birds.
  const birds = all ? use.length : occupied.length;
  const side = all ? 1.0 : birds >= 3 ? 0.9 : 1.05;
  // Four or more have less sky over them, and a little more room under
  // them, where the names of the bottom row must clear the buttons.
  const crowd = birds >= 4;
  const above = all ? 1.9 : crowd ? 1.2 : 1.45;
  // With the cage in a crowded frame the picture is taller, so the same
  // room under the bottom row is fewer pixels: give it more.
  const tall = crowd && occupied.includes(SUET_PERCH) ? 0.2 : 0;
  const below = (all ? 1.2 : crowd ? 0.65 : 0.55) + tall;
  const x0 = Math.min(...use.map((p) => p.x)) - side;
  const x1 = Math.max(...use.map((p) => p.x)) + side;
  const y0 = Math.min(...use.map((p) => p.y)) - below;
  const y1 = Math.max(...use.map((p) => p.y)) + above;
  // In My scenes fit both sides of the post before adding screen padding.
  // A change of perch on the same row then needn't change the zoom.
  const cx = centered ? 0 : (x0 + x1) / 2;
  let halfW = centered ? Math.max(-x0, x1) : (x1 - x0) / 2;
  let halfH = (y1 - y0) / 2;
  if (halfW / halfH < aspect) halfW = halfH * aspect;
  else halfH = halfW / aspect;
  return { cx, cy: (y0 + y1) / 2, halfW, halfH };
}

/** The frame for one bird that a visitor tapped (#752).
 *
 * On a wide screen the card stands at the right, and the frame is cut to
 * the bird itself (#761): its own height, with a little air over its head
 * and room for its name underneath, centred in the space left of the card.
 * `cardShare` is how much of the screen's width the card covers. Where the
 * card leaves little room, the frame widens until the bird's tail is clear
 * of it.
 *
 * On a tall screen the card rises from the bottom, and the bird has the
 * tight frame a lone bird gets, held high. */
export function focusFrame(
  layout: PerchLayout,
  perch: number,
  aspect: number,
  size: number = 1,
  cardShare: number = FOCUS_CARD_SHARE,
  /** A bird on the ground (#794): where it is standing, how tall it is,
   * how far it reaches from its middle, tail and all, and `near`, the half
   * height to add because it stands nearer the viewer than the perches the
   * frame is measured at, and so is drawn larger. */
  walker?: { x: number; tall: number; reach: number; near: number },
): Frame {
  if (aspect < FOCUS_WIDE_ASPECT) {
    const frame = sceneFrame(layout, [perch], aspect);
    return { ...frame, cy: frame.cy - frame.halfH * 0.42 };
  }
  const open = 1 - Math.min(0.7, Math.max(0, cardShare));
  if (isGround(perch)) {
    const spot = perchAt(layout, perch);
    const { x, tall, reach, near } = walker ?? { x: spot.x, tall: 1.3, reach: 0.9, near: 0.25 };
    const gy0 = -FOCUS_BELOW;
    // Air for its name, which is over its head.
    const gy1 = tall + FOCUS_ABOVE + 0.3;
    const halfH = Math.max((gy1 - gy0) / 2, reach / (aspect * open)) + near;
    const halfW = halfH * aspect;
    return { cx: x + halfW * (1 - open), cy: (gy0 + gy1) / 2, halfW, halfH };
  }
  if (perch === SUET_PERCH) {
    // A bird on the suet (#765) may be on the cage's edge or hanging under
    // it: hold the cage, the name over it and a bird's length beside and
    // beneath it, in the space left of the card.
    const { x, y } = layout.cage;
    const half = CAGE_SIZE / 2;
    const reach = FOCUS_CLING_REACH * size;
    const x0 = x - half - 0.08;
    const x1 = x + half + reach;
    const sy0 = y - half - reach;
    const sy1 = y + half + 0.45;
    const halfH = Math.max((sy1 - sy0) / 2, (x1 - x0) / 2 / (aspect * open));
    const halfW = halfH * aspect;
    return { cx: (x0 + x1) / 2 + halfW * (1 - open), cy: (sy0 + sy1) / 2, halfW, halfH };
  }
  const p = layout.perches[perch] ?? layout.perches[0];
  const y0 = p.y - FOCUS_BELOW;
  const y1 = p.y + FOCUS_BIRD_TALL * size + FOCUS_ABOVE;
  // Tall enough for the bird, and wide enough for it beside the card.
  const halfH = Math.max((y1 - y0) / 2, (FOCUS_BIRD_REACH * size) / (aspect * open));
  const halfW = halfH * aspect;
  // The open space runs from the left edge to the card: the bird stands at
  // its middle, so the camera looks right of the bird by the card's share.
  return { cx: p.x + halfW * (1 - open), cy: (y0 + y1) / 2, halfW, halfH };
}

// --- Zooming the whole scene with the wheel (#831) ---------------------------

/** How far the wheel can bring the scene in: this share of the frame the
 * camera chose. */
export const LOOK_ZOOM_MIN = 0.5;
/** The wheel can pull back to the whole feeder and a quarter more. */
export const LOOK_ZOOM_REACH = 1.25;
/** Seconds after the last turn of the wheel before the camera goes back to
 * its own frame, and how quickly it eases there (per second, on the log of
 * the zoom). */
export const LOOK_ZOOM_HOLD_S = 4;
export const LOOK_ZOOM_BACK_RATE = 1.6;
/** One notch of a mouse wheel (100 px of deltaY) moves this share. */
const LOOK_ZOOM_PER_PX = 0.0018;

/** The most the wheel may zoom out from `want`: to the whole feeder's
 * frame times `LOOK_ZOOM_REACH`, and never less than 1. */
export function lookZoomMax(want: Frame, whole: Frame): number {
  return Math.max(1, (whole.halfH * LOOK_ZOOM_REACH) / want.halfH);
}

/** The frame that shows `frame` in the part of the screen over its bottom
 * `share`, where the buttons are (#860): the top stays where it was and the
 * view grows down, so all that was in the frame sits above the buttons. */
export function overFloor(frame: Frame, share: number, aspect: number): Frame {
  if (share <= 0) return frame;
  const halfH = frame.halfH / (1 - share);
  const cy = frame.cy + frame.halfH - halfH;
  return { cx: frame.cx, cy, halfH, halfW: halfH * aspect };
}

/** A wheel step: rolling toward you (deltaY > 0) steps back, away steps
 * in, in even steps whatever the zoom, held within its limits. */
export function lookWheel(zoom: number, deltaY: number, max: number): number {
  const next = zoom * Math.exp(deltaY * LOOK_ZOOM_PER_PX);
  return Math.min(max, Math.max(LOOK_ZOOM_MIN, next));
}

/** The frame the camera holds with the visitor's zoom on top of the one it
 * chose (`want`). In, it closes on the same middle. Out, the middle slides
 * toward the whole feeder's as the frame grows to its size, so a close-up
 * of one bird pulls back to the feeder, not to the sky beside the bird.
 * `pan` then moves it, to keep the point under the cursor still (#837). */
export function lookFrame(
  want: Frame,
  whole: Frame,
  zoom: number,
  aspect: number,
  pan: { x: number; y: number } = { x: 0, y: 0 },
): Frame {
  const halfH = want.halfH * zoom;
  let cx = want.cx;
  let cy = want.cy;
  if (zoom > 1) {
    const span = whole.halfH - want.halfH;
    const s = span <= 0 ? 1 : Math.min(1, (halfH - want.halfH) / span);
    cx = want.cx + (whole.cx - want.cx) * s;
    cy = want.cy + (whole.cy - want.cy) * s;
  }
  const out = { cx: cx + pan.x, cy: cy + pan.y, halfH, halfW: halfH * aspect };
  if (pan.x === 0 && pan.y === 0) return out;
  // A pan never takes the view off the scene: the frame stays inside the
  // furthest the wheel can see, where it fits.
  const boxH = whole.halfH * LOOK_ZOOM_REACH;
  const boxW = boxH * aspect;
  const limX = boxW - out.halfW;
  const limY = boxH - out.halfH;
  if (limX >= 0) out.cx = Math.min(whole.cx + limX, Math.max(whole.cx - limX, out.cx));
  if (limY >= 0) out.cy = Math.min(whole.cy + limY, Math.max(whole.cy - limY, out.cy));
  return out;
}

/** Zooming at the cursor (#837): the pan that keeps the point under it
 * where it is. `shown` is the frame on screen now, `ux` and `uy` the
 * cursor from -1 to 1 across it (up is +1), and `next` the frame the new
 * zoom would hold with no pan. */
export function lookPan(
  shown: { cx: number; cy: number; halfH: number },
  aspect: number,
  ux: number,
  uy: number,
  next: Frame,
): { x: number; y: number } {
  const px = shown.cx + ux * shown.halfH * aspect;
  const py = shown.cy + uy * shown.halfH;
  const k = next.halfH / shown.halfH;
  return { x: px - (px - shown.cx) * k - next.cx, y: py - (py - shown.cy) * k - next.cy };
}

/** A perched bird of size 1 from its feet to the top of its head with room
 * to stretch into a song, and from its middle to the tip of its tail, in
 * scene units (measured on the model: it stands about 0.5 tall). */
const FOCUS_BIRD_TALL = 0.62;
const FOCUS_BIRD_REACH = 0.52;
/** How far a clinging bird of size 1 reaches from the cage, tail and all. */
const FOCUS_CLING_REACH = 0.62;
/** Air over the tapped bird's head, and room under its feet for its name. */
const FOCUS_ABOVE = 0.14;
const FOCUS_BELOW = 0.3;
/** The card's share of the width when nobody says: about a quarter. */
const FOCUS_CARD_SHARE = 0.26;

/** At or above this width-to-height the card stands beside the bird. */
export const FOCUS_WIDE_ASPECT = 1.15;

/** A bird as a finger sees it: a circle on the screen, in pixels. */
export type TapTarget = { id: string; x: number; y: number; r: number };

/** The smallest circle a bird answers to, px: a far bird on a phone is
 * small, and a finger is not. */
export const TAP_MIN_RADIUS = 34;

/** Which bird a tap at (x, y) means: the nearest one whose circle (never
 * smaller than `TAP_MIN_RADIUS`) holds the point, or null for a tap on the
 * scenery. */
export function tappedBird(targets: readonly TapTarget[], x: number, y: number): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d <= Math.max(t.r, TAP_MIN_RADIUS) && d < bestD) {
      best = t.id;
      bestD = d;
    }
  }
  return best;
}

/** The few words about a bird that fit on its card: whole sentences from
 * the start of its description, as many as fit in `max` characters (always
 * at least the first, cut at a word if it alone is too long). */
export function cardBlurb(description: string | null | undefined, max = 230): string {
  const text = (description ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const sentences = text.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [];
  let out = "";
  for (const sentence of sentences) {
    if ((out + sentence).trim().length > max) break;
    out += sentence;
  }
  if (out.trim()) return out.trim();
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trim()}…`;
}

// --- The clip ---------------------------------------------------------------

/** When to ask for a detection's clip, in ms after the event reaches the
 * browser. Earl writes the clip a few seconds AFTER publishing, because it
 * includes the window that follows the detection, so the first asks are
 * expected to miss. Null means stop asking: the clip write failed. */
export const CLIP_RETRY_MS = [1500, 3000, 4500, 6000, 8000, 11000, 15000, 20000];

export function clipRetryAt(attempt: number): number | null {
  return attempt >= 0 && attempt < CLIP_RETRY_MS.length ? CLIP_RETRY_MS[attempt] : null;
}

// --- From sound to beak -----------------------------------------------------

/** The bird band, roughly what listener/clip_vocal_fill scores. Planes,
 * traffic and wind rumble sit below it. */
export const BAND_LOW_HZ = 1500;
export const BAND_HIGH_HZ = 8000;

/** One envelope value per animation frame. */
export const ENVELOPE_FRAME_S = 1 / 60;

/** A second-order Butterworth section (the RBJ cookbook's), run over a
 * whole buffer. Offline on purpose: the envelope is computed once per clip,
 * so the beak moves the same with the sound on or off. */
export function biquad(
  samples: Float32Array,
  sampleRate: number,
  type: "highpass" | "lowpass",
  hz: number,
): Float32Array {
  const w = (2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / Math.SQRT2;
  const a0 = 1 + alpha;
  const edge = type === "highpass" ? (1 + cos) / 2 : (1 - cos) / 2;
  const b0 = edge / a0;
  const b1 = ((type === "highpass" ? -2 : 2) * edge) / a0;
  const b2 = edge / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(samples.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
}

/** Loudness inside the bird band: the RMS of each frame after the
 * band-pass. */
export function bandEnvelope(
  samples: Float32Array,
  sampleRate: number,
  frameS: number = ENVELOPE_FRAME_S,
): Float32Array {
  const band = biquad(
    biquad(samples, sampleRate, "highpass", BAND_LOW_HZ),
    sampleRate,
    "lowpass",
    BAND_HIGH_HZ,
  );
  const hop = Math.max(1, Math.round(sampleRate * frameS));
  const frames = Math.floor(band.length / hop);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * hop, end = i + hop; i < end; i++) sum += band[i] * band[i];
    out[f] = Math.sqrt(sum / hop);
  }
  return out;
}

function percentile(values: Float32Array, p: number): number {
  if (values.length === 0) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

export type BeakOptions = {
  /** The clip's background level is this percentile of its envelope... */
  floorPercentile: number;
  /** ...and the beak stays shut until the sound is this many times it. */
  floorRatio: number;
  /** The level that opens the beak fully. */
  ceilingPercentile: number;
  /** A clip whose loud and quiet differ by less than this has no song in
   * it to follow (steady wind, a plane), and the beak stays shut. */
  minContrast: number;
  /** Seconds for the beak to open, and to close. Opening is faster. */
  attackS: number;
  releaseS: number;
};

export const BEAK_DEFAULTS: BeakOptions = {
  floorPercentile: 0.35,
  floorRatio: 1.8,
  ceilingPercentile: 0.97,
  minContrast: 2.5,
  attackS: 0.02,
  releaseS: 0.09,
};

/** How far open the beak is on each frame, 0 to 1. The floor and ceiling
 * come from the clip itself, so a quiet recording of a distant bird moves
 * the beak as much as a loud one at the feeder. */
export function beakTrack(
  envelope: Float32Array,
  frameS: number = ENVELOPE_FRAME_S,
  options: Partial<BeakOptions> = {},
): Float32Array {
  const o = { ...BEAK_DEFAULTS, ...options };
  const out = new Float32Array(envelope.length);
  const background = percentile(envelope, o.floorPercentile);
  const ceiling = percentile(envelope, o.ceilingPercentile);
  if (ceiling <= 0 || ceiling < background * o.minContrast) return out;
  const floor = background * o.floorRatio;
  const up = 1 - Math.exp(-frameS / o.attackS);
  const down = 1 - Math.exp(-frameS / o.releaseS);
  let open = 0;
  for (let i = 0; i < envelope.length; i++) {
    const raw = (envelope[i] - floor) / (ceiling - floor);
    // The square root lifts quiet notes: a half-loud note is a mostly open beak.
    const target = Math.sqrt(Math.min(1, Math.max(0, raw)));
    open += (target - open) * (target > open ? up : down);
    out[i] = open;
  }
  return out;
}

/** The beak's opening at a moment of playback; shut outside the clip. */
export function beakAt(track: Float32Array, seconds: number, frameS: number = ENVELOPE_FRAME_S): number {
  const i = Math.floor(seconds / frameS);
  return i >= 0 && i < track.length ? track[i] : 0;
}

export type GainOptions = {
  /** How much of the clip is left between notes, 0 to 1. Not zero: a clip
   * cut to silence between notes sounds gated; a little room tone left in
   * sounds like a recording. */
  floor: number;
  /** Seconds the clip stays up after a note, and opens before one. */
  holdS: number;
  leadS: number;
  /** Seconds of fade at each end, so the recording's hiss never snaps on. */
  fadeS: number;
  /** The level for a clip with no song found in it. */
  flat: number;
};

export const GAIN_DEFAULTS: GainOptions = {
  floor: 0.16,
  holdS: 0.3,
  leadS: 0.06,
  fadeS: 0.35,
  flat: 0.4,
};

/** How loud a clip's background is beside its notes, 0 to 1, from its
 * band envelope: the same two percentiles the beak goes by. A clean
 * recording at the feeder is near 0.01; a faint one that the cleanup has
 * lifted, hiss and all, is 0.06 or more (#784). */
export function backgroundRatio(envelope: Float32Array): number {
  const ceiling = percentile(envelope, BEAK_DEFAULTS.ceilingPercentile);
  if (ceiling <= 0) return 0;
  return Math.min(1, percentile(envelope, BEAK_DEFAULTS.floorPercentile) / ceiling);
}

/** A background this loud beside the notes, or louder, is left steady. */
export const NOISY_RATIO = 0.06;
/** A background this quiet, or quieter, gets the full dip between notes. */
export const CLEAN_RATIO = 0.025;
/** How far the volume stays up between the notes of a noisy clip. */
export const NOISY_FLOOR = 0.8;

/** How far down the volume goes between a clip's notes (#784). Dipping
 * hides a clean clip's faint background. On a noisy clip the same dip
 * makes the hiss swell with every note and die away after it, which is
 * heard as an echo; there the volume stays nearly steady instead. */
export function gainFloorFor(ratio: number): number {
  const k = Math.min(1, Math.max(0, (ratio - CLEAN_RATIO) / (NOISY_RATIO - CLEAN_RATIO)));
  return GAIN_DEFAULTS.floor + (NOISY_FLOOR - GAIN_DEFAULTS.floor) * k;
}

/** The clip's volume, frame by frame, from the same track that moves the
 * beak: up for the notes, down between them, faded at both ends. This is
 * what keeps a yard recording's background hiss from switching on and off
 * with every song. */
export function clipGainCurve(
  track: Float32Array,
  frameS: number = ENVELOPE_FRAME_S,
  options: Partial<GainOptions> = {},
): Float32Array {
  const o = { ...GAIN_DEFAULTS, ...options };
  const n = track.length;
  const out = new Float32Array(n);
  let sings = false;
  for (let i = 0; i < n && !sings; i++) sings = track[i] > 0.05;
  const lead = Math.round(o.leadS / frameS);
  const fall = 1 - Math.exp(-frameS / o.holdS);
  const rise = 1 - Math.exp(-frameS / 0.03);
  let level = 0;
  for (let i = 0; i < n; i++) {
    let want = o.flat;
    if (sings) {
      // Look a little ahead, so a note's first instant is not clipped.
      let peak = 0;
      for (let j = i, end = Math.min(n, i + lead + 1); j < end; j++) peak = Math.max(peak, track[j]);
      want = Math.min(1, peak * 2.5);
    }
    level += (want - level) * (want > level ? rise : fall);
    out[i] = sings ? o.floor + (1 - o.floor) * level : o.flat;
  }
  const fade = Math.min(Math.floor(n / 2), Math.round(o.fadeS / frameS));
  for (let i = 0; i < fade; i++) {
    const k = (i + 0.5) / fade;
    out[i] *= k;
    out[n - 1 - i] *= k;
  }
  return out;
}

// --- Eating -------------------------------------------------------------------

/** One bout at the seed: the bird leans in, pecks a few times, straightens
 * and works the seed in its beak. Seconds for each part. */
export const PECK_LEAN_S = 0.22;
export const PECK_EACH_S = 0.36;
export const PECK_RISE_S = 0.28;
export const PECK_HUSK_S = 0.75;
/** How far down the bird holds itself between pecks, of a full dip. */
export const PECK_HOLD = 0.62;

export type PeckPose = {
  /** 0 upright, 1 beak on the seed. */
  dip: number;
  /** The beak's opening, 0 to 1: a snap at each peck, then husking. */
  beak: number;
  /** The bout is over. */
  done: boolean;
};

export function peckBoutS(pecks: number): number {
  return PECK_LEAN_S + Math.max(1, pecks) * PECK_EACH_S + PECK_RISE_S + PECK_HUSK_S;
}

/** The pose `tS` seconds into a bout of `pecks` pecks. Pecks are quick jabs
 * from a held crouch, not a nod: a bird's head goes down fast and comes back
 * part way. */
export function peckPose(tS: number, pecks: number): PeckPose {
  const n = Math.max(1, Math.floor(pecks));
  const ease = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    return c * c * (3 - 2 * c);
  };
  if (tS < 0) return { dip: 0, beak: 0, done: false };
  let t = tS;
  if (t < PECK_LEAN_S) return { dip: PECK_HOLD * ease(t / PECK_LEAN_S), beak: 0, done: false };
  t -= PECK_LEAN_S;
  if (t < n * PECK_EACH_S) {
    const u = (t % PECK_EACH_S) / PECK_EACH_S;
    // Down in the first third, a touch, back to the crouch.
    const jab = u < 0.3 ? ease(u / 0.3) : 1 - ease((u - 0.3) / 0.7);
    return { dip: PECK_HOLD + (1 - PECK_HOLD) * jab, beak: jab > 0.8 ? 0.35 : 0, done: false };
  }
  t -= n * PECK_EACH_S;
  if (t < PECK_RISE_S) return { dip: PECK_HOLD * (1 - ease(t / PECK_RISE_S)), beak: 0.12, done: false };
  t -= PECK_RISE_S;
  if (t < PECK_HUSK_S) {
    return { dip: 0, beak: 0.3 * Math.abs(Math.sin((t / PECK_HUSK_S) * Math.PI * 3)), done: false };
  }
  return { dip: 0, beak: 0, done: true };
}

/** Where the seed lies on a row's shelf: `count` spots around each perch,
 * seeded so the scatter never reshuffles. x along the shelf, z toward the
 * viewer, both relative to the perch; kind picks the seed's colour. */
export type Seed = { x: number; z: number; turn: number; kind: number };

export function seedScatter(seed: number, count: number, reach = 0.55, depth = 0.36): Seed[] {
  let state = (seed >>> 0) || 1;
  const rnd = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const out: Seed[] = [];
  for (let i = 0; i < count; i++) {
    // Two draws averaged: thicker near the bird, thinning toward the ends.
    const x = (rnd() + rnd() - 1) * reach;
    out.push({ x, z: 0.04 + rnd() * depth, turn: rnd() * Math.PI, kind: Math.floor(rnd() * 3) });
  }
  return out;
}

// --- Walking (#794) -----------------------------------------------------------

/** How far a leg swings either side of straight down in a walk, radians. */
export const WALK_SWING = 0.48;

/** The ground covered in one whole turn of the walk (a step with each
 * foot) by a leg this long, so the feet do not slide. */
export function strideLength(leg: number): number {
  return 4 * leg * Math.sin(WALK_SWING);
}

export type WalkPose = {
  /** Each leg's swing about its hip, radians: positive is the foot behind. */
  legL: number;
  legR: number;
  /** How far each foot is lifted, 0 to 1: the foot coming forward. */
  liftL: number;
  liftR: number;
  /** How far the body sinks as the legs spread, of a leg's length. */
  sink: number;
  /** The head's thrust, -1 to 1, twice a turn: a walking bird's head goes
   * forward with each step and is held back as the body catches up. */
  nod: number;
};

/** The walk at `phase` radians round its turn. The legs are rigid and
 * swing opposite one another; the one coming forward is lifted. */
export function walkPose(phase: number): WalkPose {
  const swing = Math.sin(phase) * WALK_SWING;
  const forward = Math.cos(phase);
  return {
    legL: swing,
    legR: -swing,
    liftL: Math.max(0, -forward),
    liftR: Math.max(0, forward),
    sink: 1 - Math.cos(swing),
    nod: Math.sin(phase * 2),
  };
}

/** How many birds may sing at once. Two voices overlap like a yard; more
 * than that and nobody can be told apart. */
export const MAX_SINGERS = 2;

/** A bird with a clip it has not sung yet starts this soon after it is
 * perched and free, ms. */
export const FRESH_SONG_MS = 500;

/** A bird eats between two songs (#841). A replay brings a bird heard
 * again every few seconds, and each hearing is a song "as soon as it is
 * free", so without this a woodpecker heard on every cue sang back to back
 * and never once got its beak to the seed. After a song a bird goes back to
 * the seed this soon, seconds... */
export const AFTER_SONG_PECK_S = { min: 0.25, more: 0.5 };
/** ...and a bird that has not managed a bout since its last song sings
 * anyway once it has sat this long, seconds, so it can never go mute. */
export const UNFED_SONG_S = 8;

export type SongGate = {
  /** Mid-bout at the seed or the suet. */
  pecking: boolean;
  /** It has finished a bout since its last song (or has not sung yet). */
  fed: boolean;
  /** Seconds it has been perched since its last song ended. */
  sinceSongS: number;
  /** In a conversation (#788): answers go when they are due. */
  attending: boolean;
  /** Asked for by the viewer (the card's Best song): at once, always. */
  force: boolean;
};

/** Whether a perched bird may start a song now. A song no longer cuts a
 * bout short, and a bird that has just sung has a bout first. */
export function songMayStart(g: SongGate): boolean {
  if (g.force || g.attending) return true;
  if (g.pecking) return false;
  return g.fed || g.sinceSongS >= UNFED_SONG_S;
}

/** How long a bird that has just become free (landed, or finished a song)
 * waits before it sings. A clip it has not sung yet goes at once; with
 * nothing new it waits out an encore. Asking "has it sung this clip", not
 * "has it been scheduled before", is what keeps a bird heard twice during
 * its arrival flight from sitting silent for an encore's length. */
export function songWaitMs(unsung: boolean, encoreMs: number): number {
  return unsung ? FRESH_SONG_MS : encoreMs;
}

/** How long the feeder may be silent, with birds on it, before one of
 * them fills in with a saved best recording, seconds. Varied so the
 * fillers do not tick like a clock. */
export const FILL_GAP_S = { min: 6, more: 6 };

/** A filler song's loudness beside a real one's: nearly as loud (#779). */
export const FILL_LEVEL = 0.88;

/** The silence to wait before the next filler, ms. `r` is 0 to 1. */
export function fillerGapMs(r: number): number {
  return (FILL_GAP_S.min + FILL_GAP_S.more * r) * 1000;
}

/** Which bird fills a quiet spell: one of those able to, not the one that
 * filled last unless it is the only one. `r` is 0 to 1. */
export function fillerPick(able: string[], last: string | null, r: number): string | null {
  const others = able.filter((sci) => sci !== last);
  const from = others.length ? others : able;
  if (!from.length) return null;
  return from[Math.min(from.length - 1, Math.floor(r * from.length))];
}

/** Conversations (#788): now and then, with two or three birds on the
 * feeder, a song sets the others turning to face the singer, and they
 * answer one another with their best recordings, back and forth. */
export const CHAT_CHANCE = 0.25;
/** No new conversation for this long after the last one ended, ms. */
export const CHAT_REST_MS = 5 * 60 * 1000;
/** With `?chat=1`, the rest is only long enough to see one end, ms. */
export const CHAT_DEMO_REST_MS = 8000;
/** Answers after the song that opened it: two or three. */
export const CHAT_REPLIES = { min: 2, more: 2 };
/** The beat between one song ending and the answer, seconds. */
export const CHAT_PAUSE_S = { min: 0.6, more: 0.9 };
export const CHAT_BIRDS = { min: 2, max: 3 };

/** Whether a song just begun opens a conversation. `present` counts the
 * birds on the feeder and `settled` those of them sitting on a perch or
 * singing; `restMs` is how long since the last one ended. `always` is the
 * demo switch. `r` is 0 to 1. */
export function chatOpens(
  present: number,
  settled: number,
  restMs: number,
  r: number,
  always = false,
): boolean {
  if (present < CHAT_BIRDS.min || present > CHAT_BIRDS.max || settled !== present) return false;
  if (always) return restMs >= CHAT_DEMO_REST_MS;
  return restMs >= CHAT_REST_MS && r < CHAT_CHANCE;
}

/** How many answers a conversation has. `r` is 0 to 1. */
export function chatReplies(r: number): number {
  return CHAT_REPLIES.min + Math.min(CHAT_REPLIES.more - 1, Math.floor(r * CHAT_REPLIES.more));
}

/** The pause before an answer, ms. `r` is 0 to 1. */
export function chatPauseMs(r: number): number {
  return (CHAT_PAUSE_S.min + CHAT_PAUSE_S.more * r) * 1000;
}

/** Who answers next: never the bird that just sang, and of the rest the
 * one that has gone longest without singing, so three birds take turns
 * round the circle rather than two of them leaving out the third. `sang`
 * is who sang, oldest first. */
export function chatNext(cast: string[], sang: string[]): string | null {
  const last = sang[sang.length - 1];
  let best: string | null = null;
  let bestAt = Infinity;
  for (const sci of cast) {
    if (sci === last) continue;
    const at = sang.lastIndexOf(sci);
    if (at < bestAt) {
      best = sci;
      bestAt = at;
    }
  }
  return best;
}

/** How long the "just arrived" alert over a replay stays up, and how long
 * it takes to fade, ms. */
export const ARRIVAL_SHOW_MS = 10000;
export const ARRIVAL_FADE_MS = 800;

/** A second singer waits at least this long after the first begins, ms. */
export const SINGER_STAGGER_MS = 1400;

/** Where a perch sits in the stereo field, -1 (left) to 1, held well short
 * of hard left and right. */
export function perchPan(layout: PerchLayout, perch: number): number {
  const xs = layout.perches.map((p) => p.x);
  const reach = Math.max(...xs.map(Math.abs));
  const x = isGround(perch) ? perchAt(layout, perch).x : perch === SUET_PERCH ? layout.suet.x : (layout.perches[perch]?.x ?? 0);
  return reach > 0 ? Math.max(-0.8, Math.min(0.8, (x / reach) * 0.65)) : 0;
}

/** The lower beak's swing, radians, fully open. */
export const BEAK_MAX_RAD = 0.62;

// --- The demo ---------------------------------------------------------------

/** A made-up song for the demo: a few phrases of rising and falling
 * whistles over hiss, so the whole sound-to-beak path runs with no
 * microphone. Deterministic for a seed. */
export function demoSong(sampleRate: number, seed: number, seconds = 4): Float32Array {
  let s = (seed >>> 0) || 1;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const out = new Float32Array(Math.floor(sampleRate * seconds));
  for (let i = 0; i < out.length; i++) out[i] = (rand() - 0.5) * 0.01;
  const base = 2200 + rand() * 2600;
  const noteS = 0.07 + rand() * 0.12;
  const gapS = 0.04 + rand() * 0.1;
  const sweep = (rand() - 0.5) * 2400;
  let t = 0.25;
  let phase = 0;
  while (t < seconds - 0.4) {
    const notes = 2 + Math.floor(rand() * 4);
    for (let n = 0; n < notes && t < seconds - 0.4; n++) {
      const start = Math.floor(t * sampleRate);
      const len = Math.floor(noteS * sampleRate);
      const pitch = base * (1 + (n % 2) * 0.18);
      for (let i = 0; i < len && start + i < out.length; i++) {
        const u = i / len;
        phase += (2 * Math.PI * (pitch + sweep * u)) / sampleRate;
        out[start + i] += Math.sin(phase) * Math.sin(Math.PI * u) * 0.35;
      }
      t += noteS + gapS;
    }
    t += 0.35 + rand() * 0.5;
  }
  return out;
}

// --- Names that would sit on each other (#832) -------------------------------

/** A name label on the screen, in CSS pixels: `x` is its middle, `y` the
 * edge it hangs from (its top, or its bottom when `up`, for a bird on the
 * ground whose name is over its head). */
export type LabelBox = { x: number; y: number; w: number; h: number; up: boolean };

/** Clear space kept between two names, pixels. */
export const LABEL_GAP = 4;
/** How many rows a name may step away from its bird before it is left to
 * overlap: past that it would be nowhere near the bird. */
export const LABEL_ROWS = 3;

/** How far (pixels, down for a name under its bird, up for one over it)
 * each name steps so that no two overlap: the names are taken left to
 * right, and each keeps its own place if it is clear, or else drops a row
 * at a time until it is. Neighbours on one shelf come out staggered. */
export function stackLabels(boxes: readonly LabelBox[]): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].x - boxes[b].x);
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const shift = boxes.map(() => 0);
  for (const i of order) {
    const b = boxes[i];
    const x0 = b.x - b.w / 2 - LABEL_GAP / 2;
    const x1 = b.x + b.w / 2 + LABEL_GAP / 2;
    const step = b.h + LABEL_GAP;
    let best = 0;
    for (let row = 0; row <= LABEL_ROWS; row++) {
      const dy = row === 0 ? 0 : row * step * (b.up ? -1 : 1);
      const y0 = (b.up ? b.y - b.h : b.y) + dy - LABEL_GAP / 2;
      const y1 = y0 + b.h + LABEL_GAP;
      const clear = placed.every((r) => x1 <= r.x0 || x0 >= r.x1 || y1 <= r.y0 || y0 >= r.y1);
      if (clear || row === LABEL_ROWS) {
        best = clear ? dy : 0;
        break;
      }
    }
    shift[i] = best;
    const y0 = (b.up ? b.y - b.h : b.y) + best - LABEL_GAP / 2;
    placed.push({ x0, x1, y0, y1: y0 + b.h + LABEL_GAP });
  }
  return shift;
}

