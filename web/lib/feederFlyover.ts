// Birds that fly over the feeder (#803): the pure part. A hawk, a skein of
// geese or a heron heard by the Aviary is passing over the yard, not
// coming down to it. Each pass is planned once (planFlyover) from the
// species' way of flying (lib/feederSpecies.ts, flyKind) and what the
// camera can see, and the stage asks where each bird is at each moment
// (flyoverPose). Nothing here knows three.js: it is Vitest-covered.
//
// The scene's units: the feeder stands at z = 0, the viewer is out at +z,
// and the sky above the feeder is where the birds cross, behind it.

//
// Since #905 a soaring bird has more than one figure to fly and its own way
// of holding its wings (a vulture's deep V, an eagle's plank), and now and
// then a bird that soars, or a flock, leaves the far sky and comes down
// past the feeder and close by the camera: the swoop, at the end of this
// file.

import type { FlyKind, FlyStyle, SoarManner } from "./feederSpecies";

export type Vec3 = { x: number; y: number; z: number };

/** What the camera sees: the middle of its frame, its half height at the
 * feeder (z = 0), its aspect, and the tangent of half its field of view.
 * `feeder` is the thing itself, for a bird that comes down past it (#905):
 * how far its shelves reach either side of the post (which stands at
 * x = 0), and the height of its top perches. */
export type FlyView = {
  cx: number;
  cy: number;
  halfH: number;
  aspect: number;
  tanHalfFov: number;
  feeder?: { halfW: number; top: number };
};

/** What a soaring bird does on its way across (#905): circles on a
 * thermal, a figure of eight (one circle each way), a long weaving drift
 * with no circle in it, or a drift that stops to hang on the wind. */
export type SoarFigure = "circles" | "eight" | "drift" | "hang";

/** One bird of a pass: where it flies in the flock (behind the leader,
 * beside it, above it, scene units), how much later it keeps to the
 * leader's path (a darting swallow's own line), and its wings' phase. */
export type FlyMate = { back: number; side: number; up: number; lag: number; phase: number };

/** A roll for the viewer (#905): a soaring bird tips right over, wings
 * spread, so that its underside is seen whole, or the top of its wings and
 * its back, or one and then the other. */
export type FlyRoll = {
  /** Seconds into the pass that it begins. */
  at: number;
  /** What it shows first, or only: 1 its underside, -1 its top. */
  first: 1 | -1;
  /** Whether it then rolls the other way and shows the other. */
  both: boolean;
  /** How far over it goes, radians. */
  deep: number;
  /** Which of its sides the viewer is on while it does: 1 its left. */
  side: 1 | -1;
};

export type FlyPlan = {
  style: FlyStyle;
  /** Wingspan as drawn, scene units. */
  span: number;
  durationS: number;
  /** Which way it crosses: 1 is left to right. */
  dir: 1 | -1;
  /** The leader's line: from x0 to x1 at depth z, and its height as a
   * share of the sky the camera sees at whatever depth it is (`height`),
   * so a bird that circles nearer the viewer keeps its place on screen. */
  x0: number;
  x1: number;
  z: number;
  height: number;
  /** How much of that share it climbs (or, negative, drops) across it. */
  rise: number;
  /** The frame's middle height, and the camera's distance and the tangent
   * of half its field of view: what turns a share of the sky into a height. */
  cy: number;
  camZ: number;
  tanHalfFov: number;
  /** How far the line bows toward the viewer at its middle. */
  bow: number;
  /** A soaring bird's circles: how many and how wide. For a drift or a
   * hang, the weaves of its line and how deep they go. */
  loops: number;
  radius: number;
  /** A soaring bird's figure and its way of carrying itself (#905); null
   * for every other way of flying. */
  figure: SoarFigure | null;
  manner: SoarManner | null;
  /** Which way it circles: 1 comes round toward the viewer on the side it
   * is flying to, -1 on the side it came from. */
  hand: 1 | -1;
  /** How much its circles widen and narrow, as a share of their radius,
   * and where in that (and in a drift's weave) it starts, radians. */
  breathe: number;
  wave: number;
  /** Hanging on the wind: when, as a share of the pass's time, and for
   * how long either side of that. */
  hangAt: number;
  hangFor: number;
  /** The close pass (#905), or null: it keeps to the far sky. */
  swoop: Swoop | null;
  /** Its roll for the viewer (#905), or null: it keeps its wings level. */
  roll: FlyRoll | null;
  /** The leader first. */
  mates: FlyMate[];
  /** The frame it was planned for, for the pan and the clip. */
  cx: number;
  halfW: number;
};

/** A swoop (#905): the bird leaves the far sky, comes down beside the
 * feeder and sweeps past the camera. Its first part is the pass it would
 * have flown anyway, up to `peelS`. */
export type Swoop = {
  /** Seconds the whole far crossing would have taken, and how far into it
   * the leader turns for the viewer. */
  farS: number;
  peelS: number;
  /** Seconds from there to beside the feeder, on to its nearest point,
   * and out of the picture. */
  legs: [number, number, number];
  /** Which side of the feeder it comes down (1 is the viewer's right),
   * and which side of the picture it leaves by. */
  side: 1 | -1;
  out: 1 | -1;
  /** Where it leaves the far sky, and its velocity there, a second. */
  from: Vec3;
  vel: Vec3;
  /** Where it passes the feeder, in the scene. */
  by: Vec3;
  /** Its nearest point and where it is gone, both from the camera: across
   * (to the right), up, and `ahead` of it, toward the feeder. They are
   * kept from the camera so the pass looks the same if the camera moves
   * while it is flown. */
  near: { across: number; up: number; ahead: number };
  gone: { across: number; up: number; ahead: number };
  /** The camera it was planned for. */
  eye: Vec3;
  /** Its size at its nearest against its size in the far sky: 1 unless
   * the camera is too close on the feeder for it to come by whole. */
  shrink: number;
};

export type FlyPose = {
  x: number;
  y: number;
  z: number;
  /** Radians about the vertical: 0 faces +z (toward the viewer). */
  heading: number;
  /** Radians, wing down on the side it turns to. */
  bank: number;
  /** Nose up, radians. */
  pitch: number;
  /** Each wing's angle at the shoulder and at the wrist, radians up. */
  arm: number;
  hand: number;
  /** The tail spread, 0 to 1: it fans as a bird turns or brakes. */
  fan: number;
  /** The tail twisted about the bird's length, radians: how a soaring
   * bird steers (#905). */
  twist: number;
  /** The head turned aside and down, radians: a hawk looks the ground over. */
  lookYaw: number;
  lookDown: number;
  /** The hands drawn back, 0 to 1: wings half closed, coming down fast. */
  sweep: number;
  /** How much of the tip toward the viewer that the scene gives every bird
   * overhead this one should have: 1, and none while it rolls for them
   * itself (#905). */
  tip: number;
  /** Its size against the pass's `span`: 1, but for a bird coming close
   * with the camera close on the feeder (#905), which would be more than
   * the whole picture at the size it has in the far sky. */
  size: number;
};

type StyleNumbers = {
  /** Seconds a pass takes, the fewest and the most. */
  duration: [number, number];
  /** How far behind the feeder it crosses, the nearest and furthest. */
  depth: [number, number];
  /** How high, as a share of the half height seen at that depth above
   * the frame's middle. */
  height: [number, number];
  /** Wingbeats a second, how far they swing, radians, and the wings'
   * lift when held still (the dihedral). */
  hz: number;
  amp: number;
  dihedral: number;
};

/** How each way of flying looks. The beats are slow for big birds, quick
 * for small ones. The heights are of the sky as the camera frames it: a
 * share of the way from the middle of the picture to its top edge, kept
 * clear of both so a pass is seen whole, under the page's top buttons. */
export const STYLES: Readonly<Record<FlyStyle, StyleNumbers>> = {
  soar: { duration: [22, 28], depth: [9, 15], height: [0.36, 0.56], hz: 2.2, amp: 0.55, dihedral: 0.16 },
  dash: { duration: [4.5, 6], depth: [4, 9], height: [0.3, 0.52], hz: 5.5, amp: 0.7, dihedral: 0.05 },
  glide: { duration: [9, 11], depth: [3, 7], height: [0.28, 0.45], hz: 1.7, amp: 0.75, dihedral: 0.08 },
  skein: { duration: [14, 18], depth: [8, 14], height: [0.38, 0.56], hz: 2.6, amp: 0.5, dihedral: 0.04 },
  line: { duration: [15, 19], depth: [10, 15], height: [0.36, 0.55], hz: 1.9, amp: 0.55, dihedral: 0.04 },
  flap: { duration: [10, 13], depth: [7, 13], height: [0.34, 0.55], hz: 1.8, amp: 0.6, dihedral: 0.06 },
  dart: { duration: [9, 12], depth: [3, 8], height: [0.3, 0.55], hz: 7, amp: 0.75, dihedral: 0.06 },
};

/** How each kind of soaring bird carries itself (#905). `dihedral` is the
 * lift of its wings held still and `crook` the hand's angle on the arm (an
 * osprey's is bent down, like a gull's); `rock` is how far it teeters from
 * side to side, radians; a burst of beats comes every `every` seconds or
 * so and lasts `burst`, at `hz` beats a second swinging `amp`; `figures`
 * weighs circles, a figure of eight, a drift and a hang against one
 * another; and one that `hover`s beats its wings while it hangs. */
type Manner = {
  dihedral: number;
  crook: number;
  rock: number;
  every: number;
  burst: number;
  hz: number;
  amp: number;
  figures: readonly [number, number, number, number];
  hover: boolean;
};

const FIGURES: readonly SoarFigure[] = ["circles", "eight", "drift", "hang"];

export const MANNERS: Readonly<Record<SoarManner, Manner>> = {
  // A red-tail: wings a little up, a few beats now and then, and it kites.
  buteo: { dihedral: 0.16, crook: 0.04, rock: 0.05, every: 7, burst: 1.3, hz: 2.2, amp: 0.55, figures: [5, 2, 1.5, 2], hover: false },
  // Flat as a plank, steady, slow deep beats and few of them.
  eagle: { dihedral: 0.04, crook: 0.03, rock: 0.02, every: 9.5, burst: 1.8, hz: 1.5, amp: 0.6, figures: [6, 1.5, 2.5, 0], hover: false },
  // A deep V, teetering, hardly ever a beat.
  vulture: { dihedral: 0.34, crook: 0, rock: 0.16, every: 15, burst: 1.2, hz: 1.6, amp: 0.45, figures: [6, 2.5, 1.5, 0], hover: false },
  // Low over the field on a V, rocking, and it stops to hang.
  harrier: { dihedral: 0.27, crook: 0.02, rock: 0.11, every: 5, burst: 1.4, hz: 2.4, amp: 0.55, figures: [1.5, 1, 4.5, 3], hover: false },
  // Crooked wings, and it hovers on quick shallow beats.
  osprey: { dihedral: 0.2, crook: -0.24, rock: 0.04, every: 6, burst: 1.5, hz: 2.3, amp: 0.55, figures: [4.5, 1.5, 1.5, 2.5], hover: true },
  // A hawk of the woods: flap, flap, glide, and few circles.
  accipiter: { dihedral: 0.08, crook: 0.03, rock: 0.04, every: 2.9, burst: 1.0, hz: 4.6, amp: 0.6, figures: [3.5, 1, 5.5, 0], hover: false },
};

/** How far a hang slows the bird: it keeps this much less than its pace. */
const HANG_SLOW = 0.9;

/** The half height of sky, at a bird's depth, that its species' span is
 * given against: about what an empty feeder's camera sees behind it. A
 * pass is drawn at its span times the half height it is seen at over this,
 * so it is the same size on screen whatever the camera's frame (on a
 * narrow screen, the half width over `SKY_WIDE` stands for the height). */
export const SKY_REF = 6;
/** Below this aspect the width, not the height, sizes a pass. */
export const SKY_WIDE = 1.2;

/** Seconds after a pass before the same species may fly over again: a
 * hawk circling over the yard is heard on visit after visit, and one pass
 * a minute and a half is plenty. */
export const FLY_AGAIN_S = 90;
/** A live hearing older than this is not flown: it is what the page found
 * in the record on opening, not a bird passing now. */
export const FLY_FRESH_S = 120;

/** Whether a species heard at `ts` flies over, given when it last did. */
export function flyoverDue(lastTs: number | undefined, ts: number, nowS: number): boolean {
  if (nowS - ts > FLY_FRESH_S) return false;
  return lastTs === undefined || ts - lastTs >= FLY_AGAIN_S;
}

// --- The roll (#905) -----------------------------------------------------------
//
// Seen from the yard a soaring bird is mostly its underside. Now and then
// one rolls for the viewer: over onto one wing, the other raised, wings
// spread and tail fanned, so the whole of its underside is turned to them,
// or the whole of its back and the top of its wings; and often one after
// the other. It does it while it is flying across the picture, where a roll
// shows the most.

/** How many soaring passes have a roll in them, and how many of those
 * show both sides. */
export const ROLL_CHANCE = 0.8;
const ROLL_BOTH = 0.85;
/** Seconds: rolling into it, held over, rolling from one side to the
 * other, and levelling out. */
const ROLL_S = { in: 1, hold: 1.2, over: 1.6, out: 1.2 };
/** How far over, radians, the least and the most: far enough that the
 * wings are seen nearly as from above or below. */
const ROLL_DEEP = [0.85, 1.05] as const;
/** It is done, in a swoop, this long before the bird turns for the viewer. */
const ROLL_CLEAR_S = 1.5;
/** How nearly side on to the viewer it must be while it is held over: 1 is
 * flying straight across. */
const ROLL_SIDE_ON = 0.65;

/** How long a roll takes, seconds. */
export function rollLength(roll: Pick<FlyRoll, "both">): number {
  return roll.both ? ROLL_S.in + ROLL_S.hold * 2 + ROLL_S.over + ROLL_S.out : ROLL_S.in + ROLL_S.hold * 1.3 + ROLL_S.out;
}

/** How a roll goes, `t` seconds into it: which side is turned to the
 * viewer and how far (`way`: 1 is the underside, all the way over; -1 the
 * top), and how much of the bird's lean is the roll's and not its turn's
 * (`weight`, 0 to 1). */
export function rolling(roll: Pick<FlyRoll, "first" | "both">, t: number): { way: number; weight: number } {
  const long = rollLength(roll);
  if (t <= 0 || t >= long) return { way: 0, weight: 0 };
  const weight = Math.min(smooth(clamp01(t / ROLL_S.in)), smooth(clamp01((long - t) / ROLL_S.out)));
  if (!roll.both) return { way: roll.first * weight, weight };
  const turned = smooth(clamp01((t - ROLL_S.in - ROLL_S.hold) / ROLL_S.over));
  return { way: roll.first * weight * (1 - 2 * turned), weight };
}

/** When a roll is at its fullest: the middle of each time it is held
 * over, seconds into it. */
function rollHolds(roll: Pick<FlyRoll, "both">): number[] {
  const one = ROLL_S.in + ROLL_S.hold / 2;
  return roll.both ? [one, one + ROLL_S.hold + ROLL_S.over] : [ROLL_S.in + (ROLL_S.hold * 1.3) / 2];
}

/** Where the leader is `own` seconds into a pass, and which of its sides
 * the viewer is on there: 1 its left, -1 its right, and near 0 when it is
 * flying at them or away. Only for the far sky: not a swoop's way down. */
function crossing(plan: FlyPlan, own: number): { at: Vec3; tau: number; side: number; heading: number } {
  const lagMax = Math.max(0, ...plan.mates.map((m) => m.lag));
  const travel = plan.swoop ? plan.swoop.farS : plan.durationS - lagMax;
  const tau = clamp01(own / travel);
  const du = 0.004;
  const u = clamp(along(plan, tau), du, 1 - du);
  const at = leaderAt(plan, u, 1);
  const a = leaderAt(plan, u - du, 1);
  const b = leaderAt(plan, u + du, 1);
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  const cx = plan.cx - at.x;
  const cz = plan.camZ - at.z;
  return { at, tau, heading, side: (Math.cos(heading) * cx - Math.sin(heading) * cz) / Math.max(0.001, Math.hypot(cx, cz)) };
}

/** Choose a soaring pass's roll, if it is to have one: at a time when the
 * bird is flying across the picture, in sight, side on to the viewer each
 * time it is held over, and not hanging on the wind. */
function planRoll(plan: FlyPlan, rnd: () => number): FlyRoll | null {
  if (plan.style !== "soar") return null;
  const wanted = rnd() < ROLL_CHANCE;
  const two = rnd() < ROLL_BOTH;
  const either: 1 | -1 = rnd() < 0.5 ? 1 : -1;
  const deep = lerp(ROLL_DEEP[0], ROLL_DEEP[1], rnd());
  const pick = rnd();
  if (!wanted) return null;
  const lagMax = Math.max(0, ...plan.mates.map((m) => m.lag));
  const end = plan.swoop ? plan.swoop.peelS - ROLL_CLEAR_S : plan.durationS - lagMax;
  // In the picture, with room to spare, at the bird's own depth.
  const seen = (p: Vec3) => Math.abs(p.x - plan.cx) < plan.halfW * ((plan.camZ - p.z) / (plan.camZ - plan.z)) * 0.78;
  // Both sides if it was to be both and there is a time for it; if not, one.
  for (const both of two ? [true, false] : [false]) {
    const long = rollLength({ both });
    const good: { at: number; side: 1 | -1 }[] = [];
    for (let at = 1; at + long <= end; at += 0.25) {
      const holds = rollHolds({ both }).map((t) => crossing(plan, at + t));
      const all = [...holds, crossing(plan, at), crossing(plan, at + long)];
      const side = Math.sign(holds[0].side);
      const sideOn = holds.every((h) => h.side * side > ROLL_SIDE_ON);
      const still = all.every((h) => hanging(plan, h.tau) === 0);
      if (side !== 0 && sideOn && still && all.every((h) => seen(h.at))) good.push({ at, side: side as 1 | -1 });
    }
    if (!good.length) continue;
    const { at, side } = good[Math.min(good.length - 1, Math.floor(pick * good.length))];
    // Turning, it is already leaning one way: it goes on over that way
    // first, and comes back through level to show its other side.
    const when = at + ROLL_S.in / 2;
    const turn = angleDiff(crossing(plan, when + 0.2).heading, crossing(plan, when - 0.2).heading);
    const first = Math.abs(turn) > 0.03 ? (Math.sign(-turn * side) as 1 | -1) : either;
    return { at, first, both, deep, side };
  }
  return null;
}

/** What a roll asks of bird `mate` at `own` seconds, at `here`: how far
 * its near wing is raised (as `FlyPose.bank` counts it), and how much of
 * its lean that is. The birds of a kettle do not roll as one. */
function shown(plan: FlyPlan, mate: FlyMate, own: number, here: Vec3): { lean: number; weight: number } {
  const roll = plan.roll;
  if (!roll) return { lean: 0, weight: 0 };
  // (Coming down one behind another they already do it in turn.)
  const later = plan.swoop || mate === plan.mates[0] ? 0 : 0.4 + mate.phase * 0.2;
  const { way, weight } = rolling(roll, own - roll.at - later);
  if (weight === 0) return { lean: 0, weight: 0 };
  // The viewer looks up at it: it goes that much less far over to show
  // its underside, and that much further to show its back.
  const up = Math.atan2(here.y - plan.cy, Math.hypot(here.x - plan.cx, plan.camZ - here.z));
  return { lean: (way * roll.deep - up * weight) * roll.side, weight };
}

// --- The swoop: when (#905) ----------------------------------------------------

/** Who may come close: the birds that soar, and the flocks. A falcon is
 * gone too fast, an owl already comes low, and the rest keep their passes. */
const SWOOPERS: readonly FlyStyle[] = ["soar", "skein", "line"];

export function canSwoop(kind: FlyKind): boolean {
  return SWOOPERS.includes(kind.style);
}

/** How often a pass that could swoop does, and the least time between two
 * of them, seconds: it is a treat, like the bird that looks in at the lens. */
export const SWOOP_CHANCE = 0.3;
export const SWOOP_GAP_S = 240;
/** How often "Watch it again" on a bird's card is the swoop. */
export const SWOOP_AGAIN_CHANCE = 0.5;

/** Does this pass come close? By chance, not too soon after the last one
 * that did, and never with a card, the tour or the list of earlier visits
 * open: it would sweep across them. `roll` is a random number in [0, 1). */
export function swoopDue(o: {
  kind: FlyKind;
  nowMs: number;
  /** When the last swoop began, ms (0: never). */
  lastMs: number;
  covered: boolean;
  roll: number;
  chance?: number;
  gapS?: number;
}): boolean {
  if (!canSwoop(o.kind) || o.covered) return false;
  if (o.lastMs > 0 && o.nowMs - o.lastMs < (o.gapS ?? SWOOP_GAP_S) * 1000) return false;
  return o.roll < (o.chance ?? SWOOP_CHANCE);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Where the birds fly in their flock. A skein is a V, each arm a goose
 * behind and beside the one ahead; swans and cranes string out in a loose
 * line; gulls and terns go loosely; swallows each take their own line,
 * a little later than the last. A `trail` is a flock coming down close
 * (#905): one behind another, a little to either side by turns, so each
 * has room to pass the feeder and the lens. */
export function flockMates(style: FlyStyle | "trail", count: number, span: number, rnd: () => number): FlyMate[] {
  const out: FlyMate[] = [];
  for (let i = 0; i < count; i++) {
    const phase = rnd() * Math.PI * 2;
    if (i === 0) {
      out.push({ back: 0, side: 0, up: 0, lag: 0, phase });
      continue;
    }
    if (style === "skein") {
      // Arms of uneven length, as a real skein's are.
      const k = Math.ceil(i / 2);
      const arm = i % 2 === 0 ? 1 : -1;
      out.push({
        back: k * span * 0.5,
        side: arm * k * span * 0.45,
        up: (rnd() - 0.5) * span * 0.1,
        lag: 0,
        phase,
      });
    } else if (style === "line") {
      out.push({
        back: i * span * 1.05,
        side: (rnd() - 0.5) * span * 0.5,
        up: (rnd() - 0.5) * span * 0.25,
        lag: 0,
        phase,
      });
    } else if (style === "trail") {
      out.push({
        back: out[i - 1].back + span * (0.82 + rnd() * 0.12),
        side: (i % 2 === 0 ? 1 : -1) * span * (0.16 + rnd() * 0.14),
        up: (rnd() - 0.5) * span * 0.22,
        lag: 0,
        phase,
      });
    } else if (style === "dart") {
      out.push({ back: 0, side: (rnd() - 0.5) * 2.5, up: (rnd() - 0.5) * 0.8, lag: i * (0.6 + rnd() * 0.9), phase });
    } else {
      out.push({
        back: i * span * (1.1 + rnd() * 0.6),
        side: (rnd() - 0.5) * span * 1.2,
        up: (rnd() - 0.5) * span * 0.4,
        lag: 0,
        phase,
      });
    }
  }
  return out;
}

/** The length of the flock from its leader to its last bird, scene units. */
function flockLength(mates: FlyMate[]): number {
  return Math.max(0, ...mates.map((m) => m.back + Math.abs(m.side) * 0.3));
}

/** One of a soaring bird's figures, by its manner's weights. */
function pickFigure(manner: SoarManner, r: number): SoarFigure {
  const weights = MANNERS[manner].figures;
  let at = r * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    at -= weights[i];
    if (at < 0) return FIGURES[i];
  }
  return "circles";
}

/** Plan one pass. `count` birds, between the species' fewest and most.
 * `swoop` asks for the close pass (#905), which only some birds fly
 * (`canSwoop`); `side` keeps a swoop to one side of the picture (-1 is
 * the left), for when something stands over the other. */
export function planFlyover(
  kind: FlyKind,
  view: FlyView,
  rnd: () => number,
  count?: number,
  opts: { swoop?: boolean; side?: 1 | -1 } = {},
): FlyPlan {
  const s = STYLES[kind.style];
  const soar = kind.style === "soar";
  // (The camera's distance is needed first: see `SWOOP_CLEAR`.)
  const swooping = !!opts.swoop && canSwoop(kind) && view.halfH / view.tanHalfFov >= SWOOP_CLEAR;
  const [few, most] = kind.flock;
  const n = count ?? few + Math.floor(rnd() * (most - few + 1));
  const drawn: 1 | -1 = rnd() < 0.5 ? 1 : -1;
  // A flock turns for the viewer ahead of itself: it comes down the side
  // it is flying to.
  const dir: 1 | -1 = swooping && !soar && opts.side ? opts.side : drawn;
  const depth = lerp(s.depth[0], s.depth[1], rnd());
  const z = -depth;
  // How much of the sky shows at that depth: further off, more of it.
  const camZ = view.halfH / view.tanHalfFov;
  const hh = (camZ - z) * view.tanHalfFov;
  const hw = hh * view.aspect;
  let height = lerp(s.height[0], s.height[1], rnd());
  // Drawn the same size on screen however close the camera has come: a
  // bird far overhead does not loom because a bird on the shelf was tapped.
  // On a tall screen it is sized to the width, which is the short side.
  const span = kind.span * (Math.min(hh, hw / SKY_WIDE) / SKY_REF);
  const mates = flockMates(swooping && n > 1 ? "trail" : kind.style, Math.max(1, n), span, rnd);
  const tail = flockLength(mates);
  // Off the frame at both ends, a wingspan clear, the whole flock with it.
  const reach = hw + span * 0.8 + 1;
  const x0 = view.cx - dir * (reach + (kind.style === "dart" ? 1.5 : 0));
  const x1 = view.cx + dir * (reach + tail);
  let durationS = lerp(s.duration[0], s.duration[1], rnd());
  // The flock's last bird must get across too.
  durationS *= 1 + tail / Math.max(1, Math.abs(x1 - x0));
  let rise = kind.style === "glide" ? -0.06 : kind.style === "dash" ? -0.1 * rnd() : (rnd() - 0.5) * 0.1;
  const bow = (rnd() - 0.3) * depth * 0.25;
  let loops = soar ? 1.2 + rnd() * 0.8 : 0;
  // Wide enough that the circles show as circles, not a wobble.
  let radius = soar ? Math.min(4.5, Math.abs(x1 - x0) * 0.14) * (0.85 + rnd() * 0.3) : 0;

  // A soaring bird's figure (#905).
  const manner = soar ? (kind.manner ?? "buteo") : null;
  let figure: SoarFigure | null = null;
  let hand: 1 | -1 = 1;
  let breathe = 0;
  let wave = 0;
  let hangAt = 0.5;
  let hangFor = 0;
  if (manner) {
    figure = swooping ? "circles" : pickFigure(manner, rnd());
    hand = rnd() < 0.5 ? 1 : -1;
    wave = rnd() * Math.PI * 2;
    if (figure === "circles") {
      // A thermal: the circles widen and narrow, and it gains height.
      breathe = rnd() * 0.22;
      rise = lerp(-0.03, 0.12, rnd());
      height = Math.min(height, 0.6 - rise / 2);
    } else if (figure === "eight") {
      // One circle each way, the second behind the first.
      loops = 2;
      hand = 1;
      radius *= 0.8;
    } else {
      // No circle: a line that weaves, flown quicker than a kettle drifts.
      loops = 1 + rnd() * 0.6;
      radius = figure === "hang" ? 0.5 + rnd() * 0.5 : 1 + rnd();
      if (figure === "hang") {
        hangAt = 0.42 + rnd() * 0.16;
        hangFor = 0.11 + rnd() * 0.04;
        durationS *= 0.85;
      } else {
        durationS *= 0.62;
      }
    }
  }

  const plan: FlyPlan = {
    style: kind.style,
    span,
    durationS,
    dir,
    x0,
    x1,
    z,
    height,
    rise,
    cy: view.cy,
    camZ,
    tanHalfFov: view.tanHalfFov,
    bow,
    loops,
    radius,
    figure,
    manner,
    hand,
    breathe,
    wave,
    hangAt,
    hangFor,
    swoop: null,
    roll: null,
    mates,
    cx: view.cx,
    halfW: hw,
  };
  if (swooping) planSwoop(plan, kind, view, rnd, opts.side);
  const lagMax = Math.max(0, ...plan.mates.map((m) => m.lag));
  plan.durationS += lagMax;
  plan.roll = planRoll(plan, rnd);
  return plan;
}

/** How far along its line the leader is at `tau` of its time (both 0 to
 * 1): the same, but for a bird that hangs on the wind, which all but
 * stops for a while in the middle and makes the time up either side. */
function along(plan: FlyPlan, tau: number): number {
  if (plan.figure !== "hang" || plan.hangFor <= 0) return tau;
  const w = plan.hangFor;
  const k = clamp(tau - plan.hangAt, -w, w);
  const held = 0.5 * (k + w + (w / Math.PI) * Math.sin((Math.PI * k) / w));
  return (tau - HANG_SLOW * held) / (1 - HANG_SLOW * w);
}

/** How much it is hanging at `tau`, 0 to 1. */
function hanging(plan: FlyPlan, tau: number): number {
  if (plan.figure !== "hang" || plan.hangFor <= 0) return 0;
  const k = (tau - plan.hangAt) / plan.hangFor;
  return Math.abs(k) >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * k));
}

/** The leader's place at `u` (0 to 1 along its pass), before the flock's
 * offsets: a line across with its bow and rise, the circles of a soaring
 * bird drifting along it, the swoops and dips of a swallow's. */
function leaderAt(plan: FlyPlan, u: number, seed: number): Vec3 {
  let x = lerp(plan.x0, plan.x1, u);
  let y = plan.height + plan.rise * (u - 0.5);
  let z = plan.z + plan.bow * Math.sin(Math.PI * u);
  if (plan.style === "soar") {
    // Whatever it does on the way, it eases into it: it arrives on a line
    // and leaves on one.
    const ease = smooth(clamp01(u * 5)) * smooth(clamp01((1 - u) * 5));
    if (plan.figure === "drift" || plan.figure === "hang") {
      // A long lazy weave, nearer and further, and a little up and down.
      const a = Math.PI * 2 * plan.loops * u + plan.wave;
      z += plan.radius * ease * Math.sin(a);
      y += 0.03 * ease * Math.sin(a * 0.5 + 1);
    } else {
      // Circles in the level, drifting across: a kettle on the wind.
      const theta = Math.PI * 2 * plan.loops * u;
      const r = plan.radius * ease * (1 + plan.breathe * Math.sin(theta * 0.5 + plan.wave));
      // A figure of eight turns the other way for its second circle,
      // which lies behind the first: the two touch where it changes over.
      const second = plan.figure === "eight" && theta > Math.PI * 2;
      const hand = second ? -plan.hand : plan.hand;
      x += plan.dir * r * Math.sin(theta);
      z -= hand * r * Math.cos(theta) * 0.45 + (second ? plan.hand * r * 0.9 : 0);
      y += 0.03 * Math.sin(theta * 0.5);
    }
  } else if (plan.style === "dart") {
    const a = seed * 1.7;
    y += Math.sin(u * 23 + a) * 0.05 + Math.sin(u * 9.3 + a * 2) * 0.06;
    z += Math.sin(u * 13 + a * 3) * 1.2;
    x += plan.dir * Math.sin(u * 17 + a) * 0.7;
  } else if (plan.style === "glide") {
    // An owl drops a little through the middle of its pass and lifts away.
    y -= Math.sin(Math.PI * u) * 0.05;
  }
  // `y` so far is a share of the sky: make it a height at this depth.
  return { x, y: skyHeight(plan, y, z), z };
}

/** The height at depth `z` that is `share` of the way from the middle of
 * the camera's picture to its top edge. */
function skyHeight(plan: FlyPlan, share: number, z: number): number {
  return plan.cy + share * (plan.camZ - z) * plan.tanHalfFov;
}

/** How the wings move at `t` seconds for this way of flying. Soaring
 * birds hold them still and give a few beats now and then; owls and
 * herons row slowly; swallows and falcons beat fast with short glides.
 * `manner` is a soaring bird's own way of doing it (#905): without one it
 * is a buteo's, a few beats every seven seconds like a clock. */
export function wingsAt(
  style: FlyStyle,
  t: number,
  phase: number,
  manner?: SoarManner | null,
): { arm: number; hand: number; gliding: number } {
  const s = STYLES[style];
  let gliding = 0;
  let { hz, amp, dihedral } = s;
  let crook = 0.04;
  if (style === "soar") {
    const m = MANNERS[manner ?? "buteo"];
    ({ hz, amp, dihedral, crook } = m);
    const at = t + phase;
    const n = Math.floor(at / m.every);
    const cycle = at - n * m.every;
    // With a manner of its own it lets a burst go by now and then, so the
    // beats do not come round like a clock's.
    const rests = manner != null && Math.sin(n * 2.399 + phase * 1.7) < -0.45;
    gliding = cycle < m.burst && !rests ? 1 - Math.sin((cycle / m.burst) * Math.PI) : 1;
  } else if (style === "dart" || style === "dash" || style === "flap") {
    const cycle = (t + phase * 0.5) % (style === "flap" ? 5 : 2.2);
    const still = style === "flap" ? [3.2, 4.6] : [1.4, 2.0];
    gliding = cycle > still[0] && cycle < still[1] ? Math.sin(((cycle - still[0]) / (still[1] - still[0])) * Math.PI) : 0;
  } else if (style === "glide") {
    const cycle = (t + phase * 0.3) % 4;
    gliding = cycle > 2.6 ? Math.sin(((cycle - 2.6) / 1.4) * Math.PI) : 0;
  }
  const beat = Math.sin(t * hz * Math.PI * 2 + phase);
  const lag = Math.sin(t * hz * Math.PI * 2 + phase - 0.9);
  const flapping = 1 - gliding;
  return {
    arm: dihedral + beat * amp * flapping,
    hand: lag * amp * 0.7 * flapping + crook * gliding,
    gliding,
  };
}

/** The small movements of a bird on still wings (#905): it teeters, its
 * tail turns against the teeter to steer, and its head goes from side to
 * side, looking the ground over. All of it is nothing for a bird that
 * does not soar. */
function soaring(plan: FlyPlan, t: number, phase: number): { rock: number; twist: number; lookYaw: number; lookDown: number } {
  if (!plan.manner) return { rock: 0, twist: 0, lookYaw: 0, lookDown: 0 };
  const m = MANNERS[plan.manner];
  const rock = m.rock * (0.6 * Math.sin(t * 1.7 + phase) + 0.4 * Math.sin(t * 2.9 + phase * 2));
  return {
    rock,
    twist: -rock * 1.4 + 0.07 * Math.sin(t * 0.8 + phase * 3),
    lookYaw: 0.3 * Math.sin(t * 0.5 + phase) + 0.12 * Math.sin(t * 1.3 + phase * 2),
    lookDown: 0.16 + 0.1 * Math.sin(t * 0.37 + phase),
  };
}

/** Where bird `i` of the pass is at `t` seconds, and how it holds itself;
 * null before it has come or once it has gone. `eye` is where the camera
 * is now, for a swoop (#905), whose near end is kept from it; without one
 * it is the camera the pass was planned for. */
export function flyoverPose(plan: FlyPlan, i: number, t: number, eye?: Vec3): FlyPose | null {
  const mate = plan.mates[i];
  if (!mate) return null;
  if (plan.swoop) return swoopPose(plan, plan.swoop, mate, t, eye ?? plan.swoop.eye);
  const own = t - mate.lag;
  const travel = plan.durationS - Math.max(0, ...plan.mates.map((m) => m.lag));
  if (own < 0 || own > travel) return null;
  const tau = own / travel;
  const u = along(plan, tau);
  const du = 0.004;
  const seed = i + 1;
  const here = leaderAt(plan, u, seed);
  const ahead = leaderAt(plan, Math.min(1, u + du), seed);
  const behind = leaderAt(plan, Math.max(0, u - du), seed);
  const fx = ahead.x - behind.x;
  const fz = ahead.z - behind.z;
  const flat = Math.hypot(fx, fz) || 1;
  const heading = Math.atan2(fx, fz);
  // The flock's places are taken off the leader's line: behind along it,
  // beside it to the right of the way it flies.
  const bx = fx / flat;
  const bz = fz / flat;
  let x = here.x - bx * mate.back + bz * mate.side;
  const z = here.z - bz * mate.back - bx * mate.side;
  // A bird of the flock keeps the leader's place in the sky, not its
  // height: one nearer the viewer would otherwise climb the screen.
  const share = (here.y - plan.cy) / ((plan.camZ - here.z) * plan.tanHalfFov);
  let y = skyHeight(plan, share, z) + mate.up + Math.sin(own * 0.9 + mate.phase) * plan.span * 0.03;
  // Bank into the turn: how fast the heading swings. A soaring bird's
  // figures (#905) have it turn one way and then the other, and it rolls
  // from one into the other: its lean is evened out over a moment.
  let lean = farLean(plan, u, seed);
  if (plan.style === "soar") {
    for (let k = 1; k <= SWOOP_EVEN.n; k++) {
      const d = ((k / SWOOP_EVEN.n) * SWOOP_EVEN.s) / travel;
      lean += farLean(plan, along(plan, clamp01(tau - d)), seed) + farLean(plan, along(plan, clamp01(tau + d)), seed);
    }
    lean /= 2 * SWOOP_EVEN.n + 1;
  }
  const climb = (ahead.y - behind.y) / Math.max(0.001, Math.hypot(fx, ahead.y - behind.y, fz));
  const wings = wingsAt(plan.style, own, mate.phase, plan.manner);
  const live = soaring(plan, own, mate.phase);
  // Hanging on the wind it is held up by it: rocked about, slipping a
  // little from side to side, its tail spread wide. An osprey hovers.
  const hang = hanging(plan, tau);
  let { arm, hand } = wings;
  if (hang > 0) {
    x += Math.sin(own * 1.3 + mate.phase) * plan.span * 0.06 * hang;
    y += Math.sin(own * 0.9 + mate.phase + 1) * plan.span * 0.05 * hang;
    if (plan.manner && MANNERS[plan.manner].hover) {
      const m = MANNERS[plan.manner];
      const beat = Math.sin(own * 4.4 * Math.PI * 2 + mate.phase);
      const lag = Math.sin(own * 4.4 * Math.PI * 2 + mate.phase - 0.9);
      arm = lerp(arm, m.dihedral + beat * 0.42, hang);
      hand = lerp(hand, lag * 0.3, hang);
    }
  }
  // Rolling for the viewer (#905), its lean is the roll's and its wings
  // are held out still.
  const show = shown(plan, mate, own, { x, y, z });
  if (show.weight > 0 && plan.manner) {
    arm = lerp(arm, MANNERS[plan.manner].dihedral * 0.6, show.weight);
    hand = lerp(hand, MANNERS[plan.manner].crook, show.weight);
  }
  const bank = lerp(clamp(lean + live.rock * (1 + 1.2 * hang), -0.7, 0.7), show.lean, show.weight);
  return {
    x,
    y,
    z,
    heading,
    bank,
    pitch: climb * 0.8 + 0.12 * hang,
    arm,
    hand,
    fan: clamp01(Math.abs(bank) * 1.6 + (plan.style === "soar" ? 0.5 * wings.gliding : 0) + 0.6 * hang),
    twist: live.twist * (1 + hang),
    lookYaw: live.lookYaw,
    lookDown: live.lookDown + 0.12 * hang,
    sweep: 0,
    tip: 1 - show.weight,
    size: 1,
  };
}

/** How far the leader's turning has it lean at `u` of its pass, in the far
 * sky: by how fast its heading swings. It is measured clear of the pass's
 * two ends, where there is no path behind it or ahead of it to measure
 * against. */
function farLean(plan: FlyPlan, u: number, seed: number): number {
  const du = 0.004;
  const uc = clamp(u, du, 1 - 2 * du);
  const c0 = leaderAt(plan, uc - du, seed);
  const c1 = leaderAt(plan, uc, seed);
  const c2 = leaderAt(plan, uc + du, seed);
  const c3 = leaderAt(plan, uc + du * 2, seed);
  const turn = angleDiff(Math.atan2(c3.x - c2.x, c3.z - c2.z), Math.atan2(c1.x - c0.x, c1.z - c0.z));
  return clamp(-turn * 18, -0.7, 0.7);
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Where on the stereo field the leader is at `t`, -1 left to 1 right:
 * its clip pans across with it. */
export function flyoverPan(plan: FlyPlan, t: number): number {
  const pose = flyoverPose(plan, 0, Math.min(plan.durationS, Math.max(0, t)));
  const x = pose ? pose.x : t <= 0 ? plan.x0 : plan.x1;
  return Math.max(-0.85, Math.min(0.85, ((x - plan.cx) / Math.max(1, plan.halfW)) * 0.85));
}

/** When to start a clip `clipS` long, seconds into the pass, so that it is
 * heard while the bird is overhead: centred on the moment the leader
 * crosses the middle of the frame, and never before it is in sight. A
 * swoop's is centred on its coming down past the feeder. */
export function flyoverClipAt(plan: FlyPlan, clipS: number): number {
  const lagMax = Math.max(0, ...plan.mates.map((m) => m.lag));
  const travel = plan.swoop ? plan.swoop.farS : plan.durationS - lagMax;
  const middle = Math.abs(plan.cx - plan.x0) / Math.max(1, Math.abs(plan.x1 - plan.x0));
  const at = plan.swoop
    ? plan.swoop.peelS + plan.swoop.legs[0] + plan.swoop.legs[1] / 2 - clipS / 2
    : middle * travel - clipS / 2;
  // In sight: once it has crossed a quarter of the way in from the edge.
  const enter = (Math.abs(plan.cx - plan.x0) - plan.halfW * 0.9) / Math.max(1, Math.abs(plan.x1 - plan.x0));
  return Math.max(Math.max(0.3, enter * travel), at);
}

// --- The swoop: how (#905) -----------------------------------------------------
//
// A bird that swoops flies the first part of an ordinary pass, small in the
// far sky. Then, where its circle has it coming round toward the viewer (a
// flock simply turns), it leaves that line and comes on: down beside the
// feeder, clear of the shelves and whoever is on them, across the front of
// the picture close to the camera, big, banked over with its underside to
// the viewer, and out past one edge. Four points and the times between
// them make the path, a curve through all four that takes up the bird's
// own speed and heading where it leaves the far sky.

/** How much of the picture's short side a lone bird's wings would cross,
 * held level, at its nearest point on the camera's line, and each bird of
 * a flock's: big, and not the whole picture. That is for a red-tail (a
 * span of `SWOOP_SPAN`); an eagle comes by bigger and a sharp-shin smaller. */
const SWOOP_FILL = { one: [0.68, 0.82], flock: [0.52, 0.62] } as const;
const SWOOP_SPAN = 2.4;
/** It leaves the picture this much nearer than its nearest point on the
 * camera's line. */
const SWOOP_LAST = 0.55;
/** How far in front of the perches it passes the feeder, scene units:
 * clear of the shelves' front edges, and of the wings of whoever follows. */
const SWOOP_BY_Z = 0.7;
/** Its nearest point is no further from the camera than this share of the
 * way to the feeder, so there is room in front of the feeder to turn in,
 * and no nearer the lens than this, scene units. */
const SWOOP_ROOM = 0.62;
const SWOOP_MIN = 1.6;
/** With the camera nearer the feeder than this (a close-up of one bird)
 * there is no room to come by at all: it keeps to the far sky. And if the
 * camera closes in while it is on its way, its nearest point is never
 * nearer the lens than `SWOOP_NEAREST`. */
export const SWOOP_CLEAR = 3.5;
const SWOOP_NEAREST = 0.7;
/** Seconds for the whole way down, from the far sky to out of the picture,
 * the least and the most: a hawk comes down in a long glide, and geese are
 * already going fast. The three parts of the way (down to the feeder, on
 * to its nearest point, out past the lens) share that out by their
 * lengths, so it is flown at one steady speed whatever the camera frames,
 * a little quicker coming down and slower past the lens, where it spreads
 * its wings; and none of them takes less than `least`, seconds: they are
 * there to be seen. */
const SWOOP_TIME = { soar: [8.8, 9.8], flock: [7.4, 8.3], pace: [0.9, 1, 1.25], least: [3, 1.6, 1.5] } as const;
/** A flock closes up as it comes down: each bird this much of its usual
 * time behind the one ahead. */
const SWOOP_CLOSE_UP = 0.75;
/** Radians of bank for each radian a second it turns, and the most: as
 * an ordinary pass banks while it is far off, and less for each as it
 * comes by, where it is seen close and its turns are plain. */
const SWOOP_BANK = { far: 3.6, near: 1.6 };
export const SWOOP_BANK_MAX = 0.65;
const FAR_BANK_MAX = 0.7;
/** Seconds either side of now that its turning is measured over, and
 * that its lean is then evened out over, sampled `n` times each side: it
 * rolls into a turn and out of it, and from one turn into the next, and
 * never flicks over. */
const SWOOP_ROLL_S = 0.5;
const SWOOP_EVEN = { s: 0.36, n: 3 };

/** Make `plan` a swoop. */
function planSwoop(plan: FlyPlan, kind: FlyKind, view: FlyView, rnd: () => number, keep?: 1 | -1): void {
  const soar = plan.style === "soar";
  const flock = plan.mates.length > 1;
  const farS = plan.durationS;
  let peelU: number;
  let side: 1 | -1;
  if (soar) {
    // Kept to one side, it circles whichever way brings it round there.
    if (keep) plan.hand = (keep * plan.dir) as 1 | -1;
    plan.breathe = 0;
    plan.rise = Math.min(plan.rise, 0.04);
    // It leaves its circle where the circle has it flying at the viewer:
    // a turn and a quarter in one way round, three quarters the other.
    const turns = plan.hand > 0 ? 1.25 : 0.75;
    peelU = (plan.hand > 0 ? 0.52 : 0.45) + rnd() * 0.1;
    plan.loops = turns / peelU;
    side = (plan.dir * plan.hand) as 1 | -1;
  } else {
    peelU = 0.3 + rnd() * 0.1;
    side = plan.dir;
  }
  const out: 1 | -1 = keep ?? (rnd() < 0.7 ? (-side as 1 | -1) : side);
  const feeder = view.feeder ?? { halfW: 2, top: view.cy + 0.5 };
  const eye = { x: view.cx, y: view.cy, z: plan.camZ };
  const wide = view.tanHalfFov * view.aspect;
  const short = view.tanHalfFov * Math.min(1, view.aspect);
  // Its nearest point on the camera's line: as far off as makes its wings
  // cross the share of the picture they should, in front of the feeder.
  // With the camera close on the feeder there is not that much room in
  // front of it, and the bird is drawn smaller as it comes instead.
  const fill = flock ? SWOOP_FILL.flock : SWOOP_FILL.one;
  const share = lerp(fill[0], fill[1], rnd()) * Math.sqrt(kind.span / SWOOP_SPAN);
  const room = Math.max(SWOOP_MIN, (plan.camZ - SWOOP_BY_Z) * SWOOP_ROOM);
  const ahead = clamp(plan.span / (2 * short * share), SWOOP_MIN, room);
  const shrink = Math.min(1, (2 * short * share * ahead) / plan.span);
  const span = plan.span * shrink;
  // How far the flock's birds fly from the leader's path, to the side
  // and below it: every one of them must get round the feeder and out of
  // the picture.
  const spread = Math.max(0, ...plan.mates.map((m) => Math.abs(m.side))) * shrink;
  const drop = Math.max(0, ...plan.mates.map((m) => -m.up)) * shrink;
  // Past the end of the top shelf and over the heads of whoever is on it.
  const by = {
    x: side * (feeder.halfW + 0.25 + span * 0.15 + spread),
    y: feeder.top + 0.85 + span * 0.12 + drop,
    z: SWOOP_BY_Z,
  };
  const up = 0.24 + rnd() * 0.2;
  const near = {
    across: side * (out === side ? 0.3 : 0.12) * ahead * wide,
    up: up * ahead * view.tanHalfFov,
    ahead,
  };
  // Gone: nearer still, and out past an upper corner of the picture, as if
  // over the viewer's shoulder. Going up and out together it is still
  // coming on as it leaves, wings spread across the picture, rather than
  // turned side on to cross it. Far enough that its last wingtip is out.
  const last = ahead * SWOOP_LAST;
  const gone = {
    across: out * (last * wide * 1.15 + span * 0.55 + spread),
    up: last * view.tanHalfFov + span * 0.3 + drop,
    ahead: last,
  };
  const pace = Math.abs(plan.x1 - plan.x0) / farS;
  const from = leaderAt(plan, peelU, 1);
  const e = 0.05 / farS;
  const vel = over(leaderAt(plan, peelU - e, 1), leaderAt(plan, peelU + e, 1), 0.1);
  const knots = [from, by, add(eye, near.across, near.up, near.ahead), add(eye, gone.across, gone.up, gone.ahead)];
  const lengths = [0, 1, 2].map((k) => {
    const a = knots[k];
    const b = knots[k + 1];
    return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * SWOOP_TIME.pace[k];
  });
  const [quick, slow] = soar ? SWOOP_TIME.soar : SWOOP_TIME.flock;
  const whole = lerp(quick, slow, rnd());
  const sum = lengths[0] + lengths[1] + lengths[2];
  const legs = lengths.map((far, k) => Math.max(SWOOP_TIME.least[k], (whole * far) / sum)) as [number, number, number];
  plan.swoop = { farS, peelS: peelU * farS, legs, side, out, from, vel, by, near, gone, eye, shrink };
  // A flock comes one behind another on the leader's own path: how far
  // behind is how much later.
  for (const m of plan.mates) {
    m.lag = (m.back / Math.max(0.5, pace)) * SWOOP_CLOSE_UP;
    m.back = 0;
  }
  plan.durationS = plan.swoop.peelS + legs[0] + legs[1] + legs[2];
}

const add = (a: Vec3, across: number, up: number, ahead: number): Vec3 => ({ x: a.x + across, y: a.y + up, z: a.z - ahead });

/** A curve from `a` to `b` in `h` seconds that leaves `a` at velocity
 * `va` and reaches `b` at `vb`, at `s` (0 to 1) of the way through. */
function hermite(a: Vec3, va: Vec3, b: Vec3, vb: Vec3, s: number, h: number): Vec3 {
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = (s3 - 2 * s2 + s) * h;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = (s3 - s2) * h;
  return {
    x: h00 * a.x + h10 * va.x + h01 * b.x + h11 * vb.x,
    y: h00 * a.y + h10 * va.y + h01 * b.y + h11 * vb.y,
    z: h00 * a.z + h10 * va.z + h01 * b.z + h11 * vb.z,
  };
}

const over = (a: Vec3, b: Vec3, s: number): Vec3 => ({ x: (b.x - a.x) / s, y: (b.y - a.y) / s, z: (b.z - a.z) / s });
const between = (a: Vec3, b: Vec3, s: number): Vec3 => ({ x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s), z: lerp(a.z, b.z, s) });

/** How far round its turn for the viewer a bird holds its old heading, and
 * comes in on its new one, as shares of the straight distance to go. */
const TURN_HOLD = { out: 0.8, in: 1 };

/** The first part of the way down, from `a` at velocity `va` to `b` at
 * `vb` in `h` seconds, at `tau` of that time. It is the same kind of curve
 * as the rest, but drawn as wide as the distance to go and then flown at
 * the bird's own speed: left to `hermite`, a bird crossing slowly in the
 * far sky would turn on the spot to cover the long way to the feeder. */
function turnIn(a: Vec3, va: Vec3, b: Vec3, vb: Vec3, tau: number, h: number): Vec3 {
  const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
  const sa = Math.hypot(va.x, va.y, va.z) || 1;
  const sb = Math.hypot(vb.x, vb.y, vb.z) || 1;
  const reach = (v: Vec3, speed: number, share: number): Vec3 => ({
    x: (v.x / speed) * far * share,
    y: (v.y / speed) * far * share,
    z: (v.z / speed) * far * share,
  });
  // How far along the curve it is at `tau`: slowly at first, at the speed
  // it had, and faster as it comes down.
  const d0 = Math.min(3, (sa * h) / (far * TURN_HOLD.out));
  const d1 = Math.min(3, (sb * h) / (far * TURN_HOLD.in));
  const t2 = tau * tau;
  const t3 = t2 * tau;
  const s = (t3 - 2 * t2 + tau) * d0 + (-2 * t3 + 3 * t2) + (t3 - t2) * d1;
  return hermite(a, reach(va, sa, TURN_HOLD.out), b, reach(vb, sb, TURN_HOLD.in), s, 1);
}

/** How much of its planned way past the lens there is room for, with the
 * camera at `eye`: 1, and less if the camera has closed in on the feeder
 * since the pass was planned. Its nearest point and its way out are drawn
 * in toward the camera by this much, and the bird is drawn that much
 * smaller, so it is the same in the picture and stays in front of the
 * feeder. */
function swoopFit(s: Swoop, eye: Vec3): number {
  const room = Math.max(SWOOP_NEAREST, (eye.z - SWOOP_BY_Z) * SWOOP_ROOM);
  return Math.min(1, room / s.near.ahead);
}

/** Where a swooping leader is `own` seconds into its pass. */
function swoopAt(plan: FlyPlan, s: Swoop, own: number, eye: Vec3): Vec3 {
  if (own <= s.peelS) return leaderAt(plan, own / s.farS, 1);
  const k0 = s.from;
  const v0 = s.vel;
  const k1 = s.by;
  const fit = swoopFit(s, eye);
  const k2 = add(eye, s.near.across * fit, s.near.up * fit, s.near.ahead * fit);
  const k3 = add(eye, s.gone.across * fit, s.gone.up * fit, s.gone.ahead * fit);
  const [t1, t2, t3] = s.legs;
  // Through each point at a speed and heading between those of the parts
  // either side of it, and nearer the shorter part's: a long glide down
  // must not carry its speed into a short turn past the lens.
  const c1 = over(k0, k1, t1);
  const c2 = over(k1, k2, t2);
  const c3 = over(k2, k3, t3);
  const v1 = between(c1, c2, t1 / (t1 + t2));
  const v2 = between(c2, c3, t2 / (t2 + t3));
  const v3 = c3;
  const t = own - s.peelS;
  if (t < t1) return turnIn(k0, v0, k1, v1, t / t1, t1);
  if (t < t1 + t2) return hermite(k1, v1, k2, v2, (t - t1) / t2, t2);
  return hermite(k2, v2, k3, v3, Math.min(1, (t - t1 - t2) / t3), t3);
}

/** How far through its coming down a swooping bird is, `own` seconds into
 * its pass: 0 until it leaves the far sky, 1 beside the feeder, 2 at its
 * nearest, 3 gone. */
export function swoopStage(plan: FlyPlan, own: number): number {
  const s = plan.swoop;
  if (!s) return 0;
  const [t1, t2, t3] = s.legs;
  const t = own - s.peelS;
  if (t <= 0) return 0;
  if (t < t1) return t / t1;
  if (t < t1 + t2) return 1 + (t - t1) / t2;
  return Math.min(3, 2 + (t - t1 - t2) / t3);
}

/** How far a swooping leader's turning has it lean, `own` seconds into its
 * pass: by how fast its heading swings, over a good part of a second. */
function swoopLean(plan: FlyPlan, s: Swoop, own: number, travel: number, eye: Vec3): number {
  const w = SWOOP_ROLL_S;
  const c = clamp(own, w, travel - w);
  const p0 = swoopAt(plan, s, c - w, eye);
  const p1 = swoopAt(plan, s, c, eye);
  const p2 = swoopAt(plan, s, c + w, eye);
  const rate = angleDiff(Math.atan2(p2.x - p1.x, p2.z - p1.z), Math.atan2(p1.x - p0.x, p1.z - p0.z)) / w;
  // Once it has turned for the viewer its turns are slower and wider, and
  // it leans into them by less for each. It is already leaning by less in
  // the second before it turns, so that it rolls out of its circle.
  const most = lerp(FAR_BANK_MAX, SWOOP_BANK_MAX, smooth(clamp01(swoopStage(plan, c))));
  const gain = lerp(SWOOP_BANK.far, SWOOP_BANK.near, smooth(clamp01(c - (s.peelS - 1.2))));
  return clamp(-rate * gain, -most, most);
}

function swoopPose(plan: FlyPlan, s: Swoop, mate: FlyMate, t: number, eye: Vec3): FlyPose | null {
  const travel = plan.durationS - Math.max(0, ...plan.mates.map((m) => m.lag));
  const own = t - mate.lag;
  if (own < 0 || own > travel) return null;
  // Which way it is going, from a frame either side of now (kept clear
  // of the pass's ends).
  const dt = 1 / 30;
  const mid = clamp(own, dt, travel - dt);
  const here = swoopAt(plan, s, own, eye);
  const behind = swoopAt(plan, s, mid - dt, eye);
  const ahead = swoopAt(plan, s, mid + dt, eye);
  const fx = ahead.x - behind.x;
  const fz = ahead.z - behind.z;
  const flat = Math.hypot(fx, fz) || 1;
  const heading = Math.atan2(fx, fz);
  const stage = swoopStage(plan, own);
  // Drawn smaller as it comes, if the camera is too close for all of it.
  const size = lerp(1, s.shrink * swoopFit(s, eye), smooth(clamp01(stage)));
  // Beside the leader's path, to the right of the way it flies, and above.
  const x = here.x + (fz / flat) * mate.side * size;
  const z = here.z - (fx / flat) * mate.side * size;
  const y = here.y + (mate.up + Math.sin(own * 0.9 + mate.phase) * plan.span * 0.03) * size;
  // Bank into the turn, rolling into it and out of it.
  let lean = 0;
  for (let k = -SWOOP_EVEN.n; k <= SWOOP_EVEN.n; k++) {
    lean += swoopLean(plan, s, own + (k / SWOOP_EVEN.n) * SWOOP_EVEN.s, travel, eye);
  }
  lean /= 2 * SWOOP_EVEN.n + 1;
  const climb = (ahead.y - behind.y) / Math.max(0.001, Math.hypot(fx, ahead.y - behind.y, fz));
  const wings = wingsAt(plan.style, own, mate.phase, plan.manner);
  const live = soaring(plan, own, mate.phase);
  let { arm, hand } = wings;
  let fan = plan.style === "soar" ? 0.5 * wings.gliding : 0;
  let sweep = 0;
  if (plan.style === "soar" && stage > 0) {
    // A soaring bird gives a few beats as it turns for the viewer, half
    // closes its wings to come down, and opens them wide, tail spread, as
    // it levels out past the lens.
    const since = own - s.peelS;
    const m = MANNERS[plan.manner ?? "buteo"];
    const beats = since < 1.3 ? Math.sin((since / 1.3) * Math.PI) : 0;
    const beat = Math.sin(since * 2.6 * Math.PI * 2);
    const lag = Math.sin(since * 2.6 * Math.PI * 2 - 0.9);
    const open = smooth(clamp01((stage - 1.45) / 0.5));
    sweep = 0.55 * smooth(clamp01((since - 0.9) / 1.4)) * (1 - open);
    arm = m.dihedral + 0.1 * open + beat * m.amp * beats;
    hand = lag * m.amp * 0.7 * beats + m.crook * (1 - beats) - 0.12 * sweep;
    fan = 0.35 + 0.65 * open;
  }
  const most = lerp(FAR_BANK_MAX, SWOOP_BANK_MAX, smooth(clamp01(stage)));
  // It may roll for the viewer while it is still in the far sky.
  const show = shown(plan, mate, own, { x, y, z });
  if (show.weight > 0 && plan.manner) {
    arm = lerp(arm, MANNERS[plan.manner].dihedral * 0.6, show.weight);
    hand = lerp(hand, MANNERS[plan.manner].crook, show.weight);
  }
  const bank = lerp(clamp(lean + live.rock, -most, most), show.lean, show.weight);
  return {
    x,
    y,
    z,
    heading,
    bank,
    pitch: climb * 0.8,
    arm,
    hand,
    fan: clamp01(Math.abs(bank) * 0.8 + fan),
    twist: live.twist,
    lookYaw: live.lookYaw * (stage > 0 ? 0.3 : 1),
    lookDown: live.lookDown,
    sweep,
    tip: 1 - show.weight,
    size,
  };
}
