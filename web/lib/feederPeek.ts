// A bird peeks into the camera (#850): once in a long while a bird that has
// just left over the viewer's head (#848) stops on a perch nobody can see,
// right beside the lens, and pokes its head into the edge of the picture:
// very big, very close, cocked one way and then the other as if wondering
// what the camera is. It leans in for a closer look, perhaps taps the glass
// with its beak, and is gone again. It is a treat, not a routine.
//
// The bird is one that was just on stage, so it is the same visit: nothing
// is counted, timed or recorded for the peek, and it has no name label and
// no card.
//
// Everything here is pure: a peek is a plan cut from a seed, and the pose
// at any moment of it is a function of the plan and the time. The stage
// (components/feederStage.ts) hangs the bird off the camera and puts it in
// that pose each frame; the page (components/FeederScene.tsx) decides when
// one comes.

/** Which side of the picture the head comes in from. (From above was
 * tried and dropped: hanging head down it is hard to read, and the top of
 * the screen is where the page's buttons are.) */
export type PeekEdge = "left" | "right";

/** At least this long between two peeks, seconds. */
export const PEEK_GAP_S = 30 * 60;
/** With more birds than this still on the feeder, the scene is busy. */
export const PEEK_MAX_BIRDS = 2;
/** How often a bird that could peek does: the famously curious ones
 * (chickadees, titmice, nuthatches, jays), and everyone else. */
export const PEEK_CHANCE = { curious: 0.6, other: 0.2 };
/** From the bird going out over the top of the picture to its head coming
 * back in at the edge, seconds. */
export const PEEK_AFTER_EXIT_S = { min: 0.9, more: 0.8 };

/** Seconds for the head to pop in, and to duck out again. */
export const PEEK_IN_S = 0.42;
export const PEEK_OUT_S = 0.3;
/** Sent off early (a tap, a card opening): out at once, this quickly. */
export const PEEK_FLEE_S = 0.18;
/** Seconds to lean in close to the glass, and the length of one tap on it. */
const LEAN_S = 0.35;
export const PEEK_TAP_S = 0.24;
/** A blink, start to finish. */
export const PEEK_BLINK_S = 0.16;

const CURIOUS = [
  /^Poecile /, // chickadees
  /^Baeolophus /, // titmice
  /^Sitta /, // nuthatches
  /^Cyanocitta /, // jays
  /^Thryothorus /, // Carolina wren
  /^Troglodytes /, // wrens
];

/** How likely this species is to stop and look, when it may. */
export function peekChance(species_sci: string): number {
  return CURIOUS.some((re) => re.test(species_sci)) ? PEEK_CHANCE.curious : PEEK_CHANCE.other;
}

/** May a bird that has just left over the viewer's head peek in now? Only
 * rarely, by day, with the scene quiet and nothing open that the head
 * could cover. `roll` is a random number in [0, 1). */
export function peekDue(o: {
  nowMs: number;
  /** When the last peek began, ms (0: never). */
  lastMs: number;
  species_sci: string;
  /** Birds still on the feeder or the ground. */
  birds: number;
  dark: boolean;
  /** A bird's card, the tour, or the list of earlier visits is open. */
  covered: boolean;
  peeking: boolean;
  roll: number;
  gapS?: number;
}): boolean {
  if (o.dark || o.covered || o.peeking || o.birds > PEEK_MAX_BIRDS) return false;
  if (o.lastMs > 0 && o.nowMs - o.lastMs < (o.gapS ?? PEEK_GAP_S) * 1000) return false;
  return o.roll < peekChance(o.species_sci);
}

/** One look: from `at` seconds the head is turned and cocked like this. */
export type PeekLook = { at: number; yaw: number; tilt: number };

export type PeekPlan = {
  edge: PeekEdge;
  /** The looks, in order; the first is at 0. */
  looks: PeekLook[];
  /** When it leans in close, and when it sits back, seconds. */
  closeAt: number;
  closeEnd: number;
  /** When its beak touches the glass, seconds, or null: not every bird does. */
  tapAt: number | null;
  /** When it blinks, seconds. */
  blinks: number[];
  /** When it starts to duck out, and when it is gone. */
  outAt: number;
  endS: number;
};

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A peek, cut from `seed`: in, a few looks with the head cocked one way
 * and then the other, a lean in close (with, two times in three, a tap on
 * the glass), a last look, and out. Five to seven seconds in all. */
export function planPeek(seed: number, edge?: PeekEdge): PeekPlan {
  const rnd = rand01(seed);
  const side0 = rnd() < 0.5 ? "left" : "right";
  const from = edge ?? side0;
  const looks: PeekLook[] = [];
  let side = rnd() < 0.5 ? -1 : 1;
  let at = 0;
  const look = () => {
    // Birds do not pan their heads: they snap from one look to the next,
    // and a curious one cocks its head over to bring one eye to bear.
    looks.push({ at, yaw: (rnd() - 0.5) * 0.36, tilt: side * (0.34 + rnd() * 0.22) });
    side = -side;
  };
  look();
  at = PEEK_IN_S + 0.75 + rnd() * 0.5;
  look();
  at += 0.7 + rnd() * 0.5;
  const closeAt = at;
  // Leaning in, it looks straight down the lens, head nearly level.
  looks.push({ at, yaw: (rnd() - 0.5) * 0.12, tilt: side * 0.1 });
  const tapAt = rnd() < 0.67 ? closeAt + LEAN_S + 0.45 + rnd() * 0.3 : null;
  at = (tapAt === null ? closeAt + LEAN_S + 0.5 : tapAt + PEEK_TAP_S) + 0.35 + rnd() * 0.3;
  // What was that? Head hard over.
  looks.push({ at, yaw: (rnd() - 0.5) * 0.3, tilt: side * (0.48 + rnd() * 0.12) });
  const closeEnd = at + 0.55 + rnd() * 0.3;
  at = closeEnd + 0.2;
  side = -side;
  look();
  const outAt = at + 0.6 + rnd() * 0.5;
  // A blink while it looks, and one after the lean in (the tap, if it tapped).
  const blinks = [PEEK_IN_S + 0.35 + rnd() * 0.3, closeEnd - 0.3 + rnd() * 0.2];
  return { edge: from, looks, closeAt, closeEnd, tapAt, blinks, outAt, endS: outAt + PEEK_OUT_S };
}

/** The same peek, cut short at `t`: the bird ducks out at once. */
export function fleePeek(plan: PeekPlan, t: number): PeekPlan {
  if (t >= plan.outAt) return plan;
  const outAt = Math.max(0, t);
  return {
    ...plan,
    looks: plan.looks.filter((l) => l.at <= outAt),
    tapAt: plan.tapAt !== null && plan.tapAt + PEEK_TAP_S <= outAt ? plan.tapAt : null,
    blinks: plan.blinks.filter((b) => b + PEEK_BLINK_S <= outAt),
    outAt,
    endS: outAt + PEEK_FLEE_S,
  };
}

export type PeekPose = {
  /** How far into the picture the head is: 0 out of sight, 1 in its place;
   * a little over 1 for a moment as it pops in. */
  show: number;
  /** Where the head is turned and cocked to. These jump from look to look;
   * the stage eases the head after them, quickly. */
  yaw: number;
  tilt: number;
  /** Leaning in to the glass, 0 to 1. */
  close: number;
  /** The jab of a tap on the glass, 0 to 1; 1 is the beak on it. */
  tap: number;
  /** The eyelid, 0 open to 1 shut. */
  blink: number;
  done: boolean;
};

/** The pose `t` seconds into `plan`. */
export function peekPose(plan: PeekPlan, t: number): PeekPose {
  const outS = plan.endS - plan.outAt;
  let show: number;
  if (t >= plan.outAt) {
    // Out faster than in: it drops away.
    const u = clamp01((t - plan.outAt) / outS);
    show = 1 - u * u;
  } else {
    // In with a little overshoot, like a bird landing and catching itself.
    const u = clamp01(t / PEEK_IN_S);
    const s = 1.9;
    const v = u - 1;
    show = 1 + (s + 1) * v * v * v + s * v * v;
  }
  if (t < 0) show = 0;
  let yaw = 0;
  let tilt = 0;
  for (const l of plan.looks) {
    if (l.at > t) break;
    yaw = l.yaw;
    tilt = l.tilt;
  }
  const close =
    smooth(clamp01((t - plan.closeAt) / LEAN_S)) * (1 - smooth(clamp01((t - plan.closeEnd) / LEAN_S)));
  let tap = 0;
  if (plan.tapAt !== null) {
    // The beak is on the glass at tapAt: a quick jab there and back.
    const u = (t - (plan.tapAt - PEEK_TAP_S / 2)) / PEEK_TAP_S;
    if (u > 0 && u < 1) tap = Math.sin(u * Math.PI) ** 2;
  }
  let blink = 0;
  for (const b of plan.blinks) {
    const u = (t - b) / PEEK_BLINK_S;
    if (u > 0 && u < 1) blink = Math.sin(u * Math.PI);
  }
  return {
    show,
    yaw,
    tilt,
    close: t >= plan.outAt ? close * (1 - clamp01((t - plan.outAt) / outS)) : close,
    tap,
    blink,
    done: t >= plan.endS,
  };
}

/** Where the head sits in the picture once it is in: `x` is the side of
 * the picture (-1 left, 1 right), `y` its height as a share of the
 * picture's half-height above the middle, and `turn` how far the whole
 * bird leans into the picture, radians as the viewer sees it. The head is
 * in the upper half: under the buttons along the top (and a phone's "Live"
 * tile), and well over the two at the bottom. */
export function peekPlace(edge: PeekEdge): { x: -1 | 1; y: number; turn: number } {
  return edge === "left" ? { x: -1, y: 0.24, turn: -0.12 } : { x: 1, y: 0.24, turn: 0.12 };
}
