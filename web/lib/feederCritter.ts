// A squirrel at the feeder (#826): during a quiet spell in the live view,
// a grey squirrel runs in along the ground, sits up to eye the seed,
// scrambles up the post and tries again and again to get past the bottom
// shelf, which it never can. After half a minute or so it gives up for now
// and runs off. It is scenery with character, not a bird: it has no name,
// no data and no song.
//
// Everything here is pure: a visit is a plan of beats cut from a seed, and
// the pose at any moment of it is a function of the plan and the time. The
// stage (components/feederStage.ts) puts the model in that pose each frame;
// the page (components/FeederScene.tsx) decides when one comes.
//
// The model is tools/blender/critter.py's: rigid parts, the same idea as the
// birds. Angles are radians about each part's joint, in the model's own
// frame, as the stage writes them:
//
//   body        pitch about the hips: negative rears the front up
//   head        [nod, turn, tilt]: nod positive is the nose down
//   arms, legs  [left, right] swing: negative is forward (up, on the post)
//   tail        each segment's curl against the one before: positive is up,
//               away from the belly
//   flick       the tail's side to side, carried by its outer two segments
//
// The root stands at the hind feet. On the ground it is upright, facing
// along x; on the post it is pitched nose up (pitch -PI/2) with its belly to
// the post, so the viewer sees it side on, a silhouette that reads as a
// squirrel from across a room.
//
// A CHIPMUNK (#851) comes too, by itself or now and then with the squirrel.
// It never tries the post: it darts in along the ground, quick and in
// spurts with dead stops between, to the seed spilled under the shelves,
// and stuffs it into its cheeks a seed at a time. Its cheek pouches swell
// as it goes (`pouch`, 0 empty to 1 full), until it sits up with a face
// twice as wide, and darts off to empty them somewhere. As often as not it
// is back a few seconds later, cheeks flat again, for another load.

export type CritterKind = "squirrel" | "chipmunk";

/** The models (tools/blender/critter.py), by kind. */
export const CRITTER_MODEL_URLS: Record<CritterKind, string> = {
  squirrel: "/models/squirrel.glb",
  chipmunk: "/models/chipmunk.glb",
};

/** Where the seed it holds in its teeth sits on its head, and its size, by
 * kind: the model's nose is +Z. */
export const CRITTER_MOUTH: Record<CritterKind, { at: [number, number, number]; size: number }> = {
  squirrel: { at: [0, -0.03, 0.15], size: 1 },
  chipmunk: { at: [0, -0.012, 0.082], size: 0.55 },
};

/** How big an empty cheek pouch is against a full one, along x (out from
 * the face), y and z: small enough to sit inside the head. */
export const CHIP_POUCH_EMPTY: [number, number, number] = [0.15, 0.4, 0.3];

/** A pouch's scale, from empty (0) to full (1). It swells out from the face
 * first and then down. */
export function pouchScale(fill: number): [number, number, number] {
  const f = clamp01(fill);
  const out = Math.sqrt(f);
  return [
    lerp(CHIP_POUCH_EMPTY[0], 1, out),
    lerp(CHIP_POUCH_EMPTY[1], 1, f),
    lerp(CHIP_POUCH_EMPTY[2], 1, f * f * 0.4 + f * 0.6),
  ];
}

/** How long the live feeder must have been empty before a squirrel comes,
 * and how long after one leaves before the next may. */
export const CRITTER_IDLE_S = 120;
export const CRITTER_GAP_S = 300;

/** How far the nose reaches above the hind feet with the squirrel stretched
 * up the post, and how far it stands off the post's face. At the model's
 * size (critter.py's scale 1.3). */
export const CRITTER_REACH = 0.36;
const SINK = 0.035;

/** Where the squirrel's own stage is: the post, and the shelf it cannot get
 * past. The stage measures these from the feeder it built. */
export type PostGeometry = {
  /** Half the post's width; the post stands at x 0. */
  half: number;
  /** The depth of the post's middle. */
  z: number;
  /** The underside of the bottom shelf. */
  shelf: number;
  /** How far out to each side the squirrel starts and ends, out of view. */
  edge: number;
};

export type CritterPose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  body: number;
  head: [number, number, number];
  arms: [number, number];
  legs: [number, number];
  tail: [number, number, number];
  flick: number;
  /** Its snout is at the ground taking a seed (#835): the stage takes the
   * nearest seed away. */
  eat: boolean;
  /** It has a seed in its mouth, to run off with. */
  carry: boolean;
  /** How full its cheek pouches are, 0 to 1 (the chipmunk's, #851). */
  pouch: number;
};

type Beat =
  | {
      kind: "run";
      t0: number;
      dur: number;
      x0: number;
      x1: number;
      z0: number;
      z1: number;
      /** Seconds turning round on the spot first, or 0. */
      turn: number;
      carry: boolean;
      /** How full its cheeks are (#851). */
      pouch: number;
    }
  | { kind: "sit"; t0: number; dur: number; x: number; last: boolean }
  | { kind: "leap"; t0: number; dur: number; x0: number; y1: number }
  | { kind: "climb"; t0: number; dur: number; y0: number; y1: number }
  | { kind: "reach"; t0: number; dur: number; y: number }
  | { kind: "bonk"; t0: number; dur: number; y: number }
  | { kind: "peek"; t0: number; dur: number; y: number }
  | { kind: "slip"; t0: number; dur: number; y0: number; y1: number }
  | { kind: "fall"; t0: number; dur: number; y0: number; x1: number }
  | { kind: "shake"; t0: number; dur: number; x: number }
  | { kind: "down"; t0: number; dur: number; y0: number; y1: number }
  | { kind: "hopoff"; t0: number; dur: number; y0: number; x1: number }
  | { kind: "sniff"; t0: number; dur: number; x0: number; x1: number; z: number }
  | { kind: "nibble"; t0: number; dur: number; x: number; z: number }
  | { kind: "grab"; t0: number; dur: number; x: number; z: number }
  // The chipmunk's (#851). A dead stop, sat up or crouched, head flicking
  // round; the proud sit with full cheeks; one seed taken and stuffed in;
  // a quick shuffle to the next; and out of view emptying its cheeks.
  | { kind: "alert"; t0: number; dur: number; x: number; z: number; dir: number; pouch: number; tall: boolean }
  | { kind: "full"; t0: number; dur: number; x: number; z: number; dir: number }
  | { kind: "stuff"; t0: number; dur: number; x: number; z: number; dir: number; p0: number; p1: number }
  | { kind: "scoot"; t0: number; dur: number; x0: number; x1: number; z0: number; z1: number; pouch: number }
  | { kind: "away"; t0: number; dur: number; x: number; z: number };

export type CritterPlan = {
  kind: CritterKind;
  /** The side of the post it comes in from, and climbs on: -1 left, 1 right. */
  side: -1 | 1;
  beats: Beat[];
  /** Seconds from its first step in to its last step out of view. */
  total: number;
  /** Seconds it spends on the post trying, start to finish. */
  trying: number;
};

/** Ground speed running, units a second, and climbing. */
const RUN_SPEED = 1.9;
const CLIMB_SPEED = 0.62;
/** How long it keeps trying before it gives up, seconds: about half a minute. */
const TRY_MIN_S = 17;
const TRY_SPREAD_S = 6;
/** How often it settles for the seed on the ground when it gives up, and
 * where it looks for it: out from the post, and toward the viewer, under
 * the shelf's front where most of it falls. */
const FORAGE_CHANCE = 0.6;
const FORAGE_AT = 0.72;
const FORAGE_OUT = 0.42;
/** Seconds to turn round on the spot, through facing the viewer. */
const TURN_S = 0.4;
/** Where it sits on the ground to look up at the feeder, out from the post. */
const SIT_OUT = 0.62;
/** Where it gathers itself to spring onto the post. */
const SPRING_OUT = 0.36;
/** The feet's height on the post where a leap lands it. */
const LANDS_AT = 0.2;

const PI = Math.PI;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** With birds at the feeder (#838) it comes too, now and then: no sooner
 * than this after the last one left, and then on average this long later,
 * by chance, so it is never on a timetable. */
export const CRITTER_BUSY_GAP_S = 600;
export const CRITTER_BUSY_MEAN_S = 300;

/** A replay gets a visit too (#901), about every other one, so a station
 * whose feeder is watched mostly through its replays still sees them. The
 * animal comes between these shares of the way through the replay's
 * arrivals, while its birds are there, but not in its first seconds, and
 * not within `REPLAY_CRITTER_GAP_S` of the last one running off. */
export const REPLAY_CRITTER_CHANCE = 0.5;
export const REPLAY_CRITTER_FROM = 0.15;
export const REPLAY_CRITTER_TO = 0.75;
export const REPLAY_CRITTER_MIN_MS = 3000;
export const REPLAY_CRITTER_GAP_S = 60;

/** When in a replay an animal comes, ms from the replay's start, or null
 * for a replay without one. `spanMs` is how long the replay's arrivals take
 * (its last cue); `rnd` is 0 to 1 each call. */
export function replayCritterAt(
  rnd: () => number,
  spanMs: number,
  chance: number = REPLAY_CRITTER_CHANCE,
): number | null {
  if (rnd() >= chance) return null;
  const share = REPLAY_CRITTER_FROM + rnd() * (REPLAY_CRITTER_TO - REPLAY_CRITTER_FROM);
  return Math.round(Math.max(REPLAY_CRITTER_MIN_MS, spanMs * share));
}

/** Should a squirrel come now? By day, and never while a bird on the ground
 * (a turkey, a pheasant, a duck) is there: it keeps clear of them (#838).
 * To the live feeder with nobody at it, it comes once no bird has been for
 * `idleS`, and not again within `gapS` of the last one leaving. With birds
 * there it comes now and then: `busyGapS` after the last, then with a
 * chance each tick (`roll`, 0 to 1, over `tickS` seconds) that makes the
 * wait `CRITTER_BUSY_MEAN_S` on average. To a replay (#901) it comes at the
 * moment picked for it when the replay began (`replayAtMs`, on `nowMs`'s
 * clock; null for a replay that gets none, or whose animal has come), held
 * back while any of the above is in its way or the last one left within
 * `replayGapS`. In a replay `dark` is the hour the replay shows. */
export function critterDue(o: {
  nowMs: number;
  quietSinceMs: number;
  lastGoneMs: number;
  live: boolean;
  birds: number;
  groundBirds?: number;
  dark: boolean;
  visiting: boolean;
  idleS?: number;
  gapS?: number;
  busyGapS?: number;
  roll?: number;
  tickS?: number;
  replayAtMs?: number | null;
  replayGapS?: number;
}): boolean {
  if (o.dark || o.visiting || (o.groundBirds ?? 0) > 0) return false;
  const since = o.nowMs - o.lastGoneMs;
  if (!o.live) {
    if (o.replayAtMs == null || o.nowMs < o.replayAtMs) return false;
    return since >= (o.replayGapS ?? REPLAY_CRITTER_GAP_S) * 1000;
  }
  if (o.birds > 0) {
    if (since < (o.busyGapS ?? CRITTER_BUSY_GAP_S) * 1000) return false;
    return (o.roll ?? 1) < (o.tickS ?? 1) / CRITTER_BUSY_MEAN_S;
  }
  if (o.nowMs - o.quietSinceMs < (o.idleS ?? CRITTER_IDLE_S) * 1000) return false;
  return since >= (o.gapS ?? CRITTER_GAP_S) * 1000;
}

/** How much faster than its usual run it goes when it is startled. */
const FLEE_SPEED = 1.8;

/** Can it bolt from where it is at `t`? Not in mid air (a leap, a fall,
 * a hop off the post): it lands first, and the stage asks again. */
export function canFlee(plan: CritterPlan, t: number): boolean {
  const b = beatAt(plan, t);
  if (!b) return false;
  return b.kind !== "leap" && b.kind !== "fall" && b.kind !== "hopoff" && b.kind !== "away";
}

/** Startled (#838, #839): a visit cut short from `t` of `plan`, as a new
 * plan from 0. Off the post if it is on it, then away at a dash, away
 * from `from` (a point on x it is fleeing, such as a turkey walking in or
 * the visitor's finger) or, with none, the way it came. Null where it is
 * in mid air (see `canFlee`) or the visit is over. */
export function planFlee(
  plan: CritterPlan,
  post: PostGeometry,
  t: number,
  from: number | null = null,
): CritterPlan | null {
  if (!canFlee(plan, t)) return null;
  const pose = critterPose(plan, post, t);
  if (!pose) return null;
  const side = plan.side;
  const beats: Beat[] = [];
  let at = 0;
  const add = (b: Beat extends infer B ? (B extends Beat ? Omit<B, "t0"> : never) : never) => {
    beats.push({ ...b, t0: at } as Beat);
    at += b.dur;
  };
  let x = pose.x;
  let z = pose.z;
  // Which way it faces now: along its run, or in at the post.
  const now = beatAt(plan, t);
  let face: number = now?.kind === "run" ? Math.sign(now.x1 - now.x0) || -side : -side;
  if (now && (now.kind === "sniff" || now.kind === "scoot")) face = Math.sign(now.x1 - now.x0) || -side;
  if (now && (now.kind === "alert" || now.kind === "full" || now.kind === "stuff")) face = now.dir;
  if (pose.y > 0.05 && now && now.kind !== "run" && now.kind !== "sit" && now.kind !== "shake") {
    // On the post: a scramble down and a jump clear, on its side.
    const off = Math.min(pose.y, 0.35);
    if (pose.y > off) add({ kind: "down", dur: Math.max(0.25, (pose.y - off) / 2.4), y0: pose.y, y1: off });
    x = side * SIT_OUT;
    z = post.z;
    add({ kind: "hopoff", dur: 0.4, y0: off, x1: x });
    face = -side;
  }
  const dir = from === null ? side : x - from >= 0 ? 1 : -1;
  const turn = dir !== face ? TURN_S * (plan.kind === "chipmunk" ? 0.35 : 0.6) : 0;
  const x1 = dir * (post.edge + 1);
  const speed = plan.kind === "chipmunk" ? DART_SPEED * 1.25 : RUN_SPEED * FLEE_SPEED;
  add({
    kind: "run",
    dur: Math.max(0.3, Math.abs(x1 - x) / speed) + turn,
    x0: x,
    x1,
    z0: z,
    z1: z,
    turn,
    carry: pose.carry,
    pouch: pose.pouch,
  });
  return { kind: plan.kind, side, beats, total: at, trying: 0 };
}

/** The highest the hind feet get on the post: the nose just under the shelf. */
export function topOfClimb(post: PostGeometry): number {
  return post.shelf - CRITTER_REACH - 0.01;
}

/** One visit, cut from a seed: in, up, its tries, and away. */
export function planVisit(
  seed: number,
  post: PostGeometry,
  kind: CritterKind = "squirrel",
  /** The side it comes in from, if it must be this one: away from the
   * other animal when the two come together (#851). */
  from?: -1 | 1,
): CritterPlan {
  if (kind === "chipmunk") return planChipmunk(seed, post, from);
  const rnd = rand01(seed * 2654435761 + 1);
  const picked: -1 | 1 = rnd() < 0.5 ? -1 : 1;
  const side = from ?? picked;
  const top = topOfClimb(post);
  const beats: Beat[] = [];
  let t = 0;
  // Every beat without its start, which is wherever the last one ended.
  type Unplaced = Beat extends infer B ? (B extends Beat ? Omit<B, "t0"> : never) : never;
  const add = (b: Unplaced) => {
    beats.push({ ...b, t0: t } as Beat);
    t += b.dur;
  };
  // Which way it faces along x: in toward the post to begin with. A run
  // the other way starts with a turn on the spot.
  let face = -side;
  const run = (x0: number, x1: number, z0 = post.z, z1 = post.z, carry = false) => {
    const dir = Math.sign(x1 - x0) || face;
    const turn = dir !== face ? TURN_S : 0;
    face = dir;
    add({ kind: "run", dur: Math.max(0.3, Math.abs(x1 - x0) / RUN_SPEED) + turn, x0, x1, z0, z1, turn, carry, pouch: 0 });
  };
  const climb = (y0: number, y1: number) =>
    add({ kind: "climb", dur: Math.max(0.5, Math.abs(y1 - y0) / CLIMB_SPEED), y0, y1 });
  const sitAt = side * SIT_OUT;

  // In from the edge, a pause to look the feeder over, and up.
  run(side * post.edge, sitAt);
  add({ kind: "sit", dur: 2.2 + rnd() * 0.8, x: sitAt, last: false });
  run(sitAt, side * SPRING_OUT);
  add({ kind: "leap", dur: 0.5, x0: side * SPRING_OUT, y1: LANDS_AT });
  climb(LANDS_AT, top);

  // Its tries, until it has had enough. The first is always the plain one,
  // so the story reads at once: up against the shelf, reaching round it.
  const started = t;
  const budget = TRY_MIN_S + rnd() * TRY_SPREAD_S;
  let fell = false;
  let last = "";
  let first = true;
  while (t - started < budget) {
    let pick: string;
    if (first) pick = "reach";
    else {
      const r = rnd();
      pick = r < 0.26 ? "reach" : r < 0.48 ? "bonk" : r < 0.66 ? "peek" : r < 0.86 ? "slip" : "fall";
      // Once is enough to fall off, and never as the very last try (it
      // climbs back up after), nor the same try twice in a row.
      if ((pick === "fall" && (fell || t - started > budget - 7)) || pick === last) {
        pick = last === "bonk" ? "slip" : "bonk";
      }
    }
    first = false;
    last = pick;
    if (pick === "reach") add({ kind: "reach", dur: 2.4 + rnd() * 0.6, y: top });
    else if (pick === "bonk") add({ kind: "bonk", dur: 1.5, y: top });
    else if (pick === "peek") add({ kind: "peek", dur: 2.0 + rnd() * 0.6, y: top });
    else if (pick === "slip") {
      const to = top - 0.32 - rnd() * 0.3;
      add({ kind: "slip", dur: 1.2, y0: top, y1: to });
      climb(to, top);
    } else {
      fell = true;
      const land = side * (SIT_OUT - 0.08);
      add({ kind: "fall", dur: 0.75, y0: top, x1: land });
      add({ kind: "shake", dur: 1.6, x: land });
      run(land, side * SPRING_OUT);
      add({ kind: "leap", dur: 0.5, x0: side * SPRING_OUT, y1: LANDS_AT });
      climb(LANDS_AT, top);
    }
  }
  const trying = t - started;

  // It gives up for now: down a little way and off onto the ground. Then,
  // more often than not, it makes do with what has fallen (#835): a sniff
  // round the foot of the post, a seed or two eaten sat up, and one more
  // snatched to run off with. Otherwise one last look up, and away.
  const off = Math.min(top, 0.5);
  add({ kind: "down", dur: Math.max(0.6, (top - off) / 0.9), y0: top, y1: off });
  face = -side;
  if (rnd() < FORAGE_CHANCE) {
    // It hops off a little further out, and comes back in to the seed.
    const land = side * (FORAGE_AT + 0.14);
    add({ kind: "hopoff", dur: 0.6, y0: off, x1: land });
    const z = post.z + FORAGE_OUT;
    const x = side * FORAGE_AT;
    run(land, x, post.z, z);
    const step = -side * 0.09;
    add({ kind: "sniff", dur: 1.1 + rnd() * 0.5, x0: x, x1: x + step, z });
    add({ kind: "nibble", dur: 2.6 + rnd() * 0.6, x: x + step, z });
    if (rnd() < 0.7) {
      add({ kind: "sniff", dur: 0.9 + rnd() * 0.4, x0: x + step, x1: x + 2 * step, z });
      add({ kind: "nibble", dur: 2.2 + rnd() * 0.5, x: x + 2 * step, z });
    }
    const at = beats[beats.length - 1] as { x: number };
    add({ kind: "grab", dur: 0.6, x: at.x, z });
    run(at.x, side * (post.edge + 1), z, z, true);
    return { kind, side, beats, total: t, trying };
  }
  add({ kind: "hopoff", dur: 0.55, y0: off, x1: sitAt });
  add({ kind: "sit", dur: 1.8 + rnd() * 0.5, x: sitAt, last: true });
  // Past the edge and on a little, so a wider view never sees it stop.
  if (rnd() < 0.7) run(sitAt, side * (post.edge + 1));
  else {
    // Out in front of the post first, then across.
    run(sitAt, side * 0.3, post.z, post.z + 0.5);
    run(side * 0.3, -side * (post.edge + 1), post.z + 0.5, post.z + 0.5);
  }
  return { kind, side, beats, total: t, trying };
}

/** The beat under way at `t`, or null once the visit is over. */
export function beatAt(plan: CritterPlan, t: number): Beat | null {
  if (t < 0 || t >= plan.total) return null;
  for (const b of plan.beats) if (t < b.t0 + b.dur) return b;
  return null;
}

/** The yaw that faces along x (dir +1 is toward +x), turned a little toward
 * the viewer so the face and one eye show. */
function facing(dir: number, toViewer = 0.32): number {
  return dir * (PI / 2 - toViewer);
}

/** A burst of tail flicks: the jerky side to side a squirrel's tail does
 * when it is excited, `n` beats from `at` seconds. */
function flicks(t: number, at: number, n = 3, size = 0.55): number {
  const u = t - at;
  const len = n * 0.17;
  if (u < 0 || u > len) return 0;
  return size * Math.sin((u / 0.17) * PI * 2) * Math.sin((u / len) * PI);
}

function ground(dir: number): CritterPose {
  return {
    x: 0,
    y: 0,
    z: 0,
    yaw: facing(dir),
    pitch: 0,
    roll: 0,
    body: 0,
    head: [0, 0, 0],
    arms: [0, 0],
    legs: [0, 0],
    tail: [0.55, -0.15, -0.3],
    flick: 0,
    eat: false,
    carry: false,
    pouch: 0,
  };
}

/** On the post, belly to it, nose up. */
function onPost(side: number, post: PostGeometry, y: number): CritterPose {
  return {
    x: side * (post.half - SINK),
    y,
    z: post.z,
    yaw: facing(-side, 0.12),
    pitch: -PI / 2,
    roll: 0,
    body: 0,
    head: [-0.15, 0, 0],
    arms: [-0.55, -0.55],
    legs: [0.35, 0.35],
    tail: [0.75, 0.6, 0.45],
    flick: 0,
    eat: false,
    carry: false,
    pouch: 0,
  };
}

/** Sat up on its haunches, front paws held at its chest. */
function sat(dir: number, x: number, z: number): CritterPose {
  const p = ground(dir);
  p.x = x;
  p.z = z;
  p.body = -1.12;
  p.legs = [1.12, 1.12];
  p.arms = [0.55, 0.55];
  p.head = [0.75, 0, 0];
  // The plume up its back, the tip curled over and out.
  p.tail = [2.55, 0.35, -1.25];
  return p;
}

/** A bounding gait's swing, front and hind pairs out of step. */
function gallop(p: CritterPose, phase: number, size = 1): void {
  const s = Math.sin(phase);
  p.arms = [-0.75 * s * size, -0.65 * s * size];
  p.legs = [0.8 * s * size, 0.7 * s * size];
  p.body = -0.16 * Math.cos(phase) * size;
  p.head[0] = 0.12 * Math.cos(phase) * size;
}

/** The scrabble of claws on wood: every foot going at once, fast. */
function scrabble(p: CritterPose, t: number, size = 1): void {
  const f = t * PI * 2 * 7.5;
  p.arms = [p.arms[0] + 0.5 * size * Math.sin(f), p.arms[1] + 0.5 * size * Math.sin(f + 2.1)];
  p.legs = [p.legs[0] + 0.45 * size * Math.sin(f + 1), p.legs[1] + 0.45 * size * Math.sin(f + 3.2)];
  p.tail[0] += 0.12 * size * Math.sin(f * 0.5);
}

/** How long one beat's pose takes to become the next's. */
const BLEND_S = 0.16;

function mix(a: CritterPose, b: CritterPose, k: number): CritterPose {
  const m = (x: number, y: number) => x + (y - x) * k;
  return {
    x: m(a.x, b.x),
    y: m(a.y, b.y),
    z: m(a.z, b.z),
    yaw: m(a.yaw, b.yaw),
    pitch: m(a.pitch, b.pitch),
    roll: m(a.roll, b.roll),
    body: m(a.body, b.body),
    head: [m(a.head[0], b.head[0]), m(a.head[1], b.head[1]), m(a.head[2], b.head[2])],
    arms: [m(a.arms[0], b.arms[0]), m(a.arms[1], b.arms[1])],
    legs: [m(a.legs[0], b.legs[0]), m(a.legs[1], b.legs[1])],
    tail: [m(a.tail[0], b.tail[0]), m(a.tail[1], b.tail[1]), m(a.tail[2], b.tail[2])],
    flick: m(a.flick, b.flick),
    eat: b.eat,
    carry: b.carry,
    pouch: m(a.pouch, b.pouch),
  };
}

/** The squirrel's pose `t` seconds into its visit, or null once it is gone.
 * Where one beat gives way to the next, the last pose of the one melts into
 * the other, so no limb ever jumps. */
export function critterPose(plan: CritterPlan, post: PostGeometry, t: number): CritterPose | null {
  const b = beatAt(plan, t);
  if (!b) return null;
  const now = beatPose(plan, post, b, t);
  const i = plan.beats.indexOf(b);
  if (i > 0 && t - b.t0 < BLEND_S) {
    const before = plan.beats[i - 1];
    const was = beatPose(plan, post, before, before.t0 + before.dur - 1e-6);
    return mix(was, now, smooth((t - b.t0) / BLEND_S));
  }
  return now;
}

function beatPose(plan: CritterPlan, post: PostGeometry, b: Beat, t: number): CritterPose {
  const side = plan.side;
  const u = (t - b.t0) / b.dur;
  const lt = t - b.t0;
  switch (b.kind) {
    case "run": {
      const dir = Math.sign(b.x1 - b.x0) || -side;
      const p = ground(dir);
      p.carry = b.carry;
      p.pouch = b.pouch;
      if (plan.kind === "chipmunk") return dart(p, b, lt, dir);
      // Turned round: first on the spot, past the viewer, with a little hop.
      const turn = b.turn;
      if (lt < turn) {
        const k = smooth(lt / turn);
        p.x = b.x0;
        p.z = b.z0;
        p.yaw = lerp(facing(-dir), facing(dir), k);
        p.y = 0.05 * Math.sin(PI * k);
        p.head = [0, 0, 0];
        p.tail = [0.9, 0.2, -0.3];
        return p;
      }
      const v = (lt - turn) / (b.dur - turn);
      // Up to speed at once, a little slowing at the end of a short dash.
      const k = b.dur - turn < 0.6 ? smooth(v) : v < 0.85 ? v / 0.925 : 1 - (1 - v) ** 2 / 0.3;
      p.x = lerp(b.x0, b.x1, Math.min(1, k));
      p.z = lerp(b.z0, b.z1, smooth(v));
      const phase = (lt - turn) * PI * 2 * 3.4;
      gallop(p, phase);
      // Bounds: the whole animal leaves the ground at the top of each.
      p.y = 0.045 * Math.max(0, Math.sin(phase + 0.6));
      // The plume streams out behind in a travelling wave.
      p.tail = [0.5 + 0.15 * Math.sin(phase), -0.1 + 0.3 * Math.sin(phase - 1.1), -0.2 + 0.35 * Math.sin(phase - 2.2)];
      return p;
    }
    case "sit": {
      const dir = -side;
      const p = sat(dir, b.x, post.z);
      // Rears up over the first moment, and drops back at the end.
      const up = smooth(lt / 0.3) * (1 - smooth((lt - b.dur + 0.25) / 0.25));
      const rest = ground(dir);
      p.body = lerp(rest.body, p.body, up);
      p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
      p.arms = [lerp(0, p.arms[0], up), lerp(0, p.arms[1], up)];
      p.tail = [
        lerp(rest.tail[0], p.tail[0], up),
        lerp(rest.tail[1], p.tail[1], up),
        lerp(rest.tail[2], p.tail[2], up),
      ];
      // Looks up at the seed, then (the first time) round at the viewer
      // with its head on one side; the last time, a long look up and a
      // flick of the tail, the sigh of a squirrel that will be back.
      const lookUp = b.last ? 0.45 : 0.6;
      const glance = b.last ? 0 : smooth((u - 0.45) / 0.15) * (1 - smooth((u - 0.8) / 0.15));
      p.head = [lerp(0, lookUp, up) - 0.25 * glance, side * 0.85 * glance, side * 0.4 * glance];
      p.flick = flicks(lt, 0.35) + flicks(lt, b.dur * 0.7, 2) + (b.last ? flicks(lt, 0.9, 4, 0.7) : 0);
      // A twitch of the nose while it thinks about it.
      p.head[0] += 0.05 * Math.sin(lt * 37) * (lt % 1.1 < 0.3 ? 1 : 0);
      return p;
    }
    case "leap": {
      const p = onPost(side, post, b.y1);
      const g = ground(-side);
      const k = smooth(u);
      p.x = lerp(b.x0, p.x, k);
      p.y = b.y1 * k + 0.16 * Math.sin(PI * u);
      p.pitch = lerp(0, -PI / 2, smooth(u * 1.3));
      p.yaw = lerp(g.yaw, p.yaw, k);
      p.arms = [-1.1, -1.0];
      p.legs = [lerp(0.9, 0.35, k), lerp(0.85, 0.35, k)];
      p.body = -0.15;
      return p;
    }
    case "climb": {
      const p = onPost(side, post, b.y0);
      // Bounds up: a push from the hind feet carries it in a spurt, then
      // the front paws take hold and the hind ones come up under it.
      const n = Math.max(1, Math.round(Math.abs(b.y1 - b.y0) / 0.2));
      const per = b.dur / n;
      const i = Math.min(n - 1, Math.floor(lt / per));
      const f = (lt - i * per) / per;
      const step = (b.y1 - b.y0) / n;
      p.y = b.y0 + step * (i + smooth(f / 0.55));
      const push = Math.sin(clamp01(f / 0.55) * PI);
      const gather = Math.sin(clamp01((f - 0.45) / 0.55) * PI);
      p.arms = [-0.55 - 0.7 * push, -0.6 - 0.7 * push];
      p.legs = [0.35 + 0.55 * push - 0.5 * gather, 0.4 + 0.55 * push - 0.5 * gather];
      p.body = -0.12 * push + 0.1 * gather;
      p.head[0] = -0.25 + 0.1 * push;
      p.tail = [0.4 + 0.2 * push, 0.2 + 0.25 * gather, 0.3 + 0.2 * push];
      return p;
    }
    case "reach": {
      // Up against the shelf: it looks up at the underside, then leans
      // out toward the viewer and paws round the edge for a way on, and
      // pulls back in. Twice, the second time further.
      const p = onPost(side, post, b.y);
      const near = side > 0 ? 0 : 1;
      const far = 1 - near;
      const lean = Math.sin(clamp01((u - 0.15) / 0.38) * PI) * 0.45 + Math.sin(clamp01((u - 0.55) / 0.4) * PI) * 0.62;
      p.roll = -side * lean;
      p.head = [-0.3 - 0.15 * lean, side * 0.45 * lean, side * 0.2 * lean];
      const paw = Math.sin(lt * PI * 2 * 2.6);
      p.arms[near] = -0.55 - lean * (1.2 + 0.35 * paw);
      p.arms[far] = -0.6 + 0.1 * lean;
      p.legs = [0.35 + 0.15 * lean, 0.35 + 0.15 * lean];
      p.body = -0.12 * lean;
      p.tail = [0.45 + 0.5 * lean, 0.25 - 0.2 * lean, 0.35 + 0.3 * lean];
      p.flick = lean > 0.3 ? 0.25 * Math.sin(lt * 21) : 0;
      return p;
    }
    case "bonk": {
      // A crouch, a spring straight up, and its head meets the shelf. A
      // moment to take that in, and it settles back.
      const p = onPost(side, post, b.y);
      const crouch = Math.sin(clamp01(u / 0.25) * PI * 0.5) * (1 - smooth((u - 0.22) / 0.06));
      const spring = Math.sin(clamp01((u - 0.25) / 0.3) * PI);
      p.y = b.y - 0.07 * crouch + 0.022 * spring;
      p.body = 0.18 * crouch - 0.1 * spring;
      p.legs = [0.35 - 0.5 * crouch + 0.6 * spring, 0.35 - 0.5 * crouch + 0.6 * spring];
      p.arms = [-0.55 - 0.9 * spring, -0.6 - 0.9 * spring];
      // The bump: its head knocked down, then a shake it off.
      const knocked = smooth((u - 0.42) / 0.06) * (1 - smooth((u - 0.6) / 0.25));
      p.head = [-0.25 + 0.65 * knocked, 0.3 * Math.sin(lt * 30) * smooth((u - 0.6) / 0.05) * (1 - smooth((u - 0.85) / 0.1)), 0];
      p.tail = [0.45 + 0.6 * spring, 0.25 + 0.3 * knocked, 0.35];
      p.flick = flicks(lt, b.dur * 0.55, 3, 0.6);
      return p;
    }
    case "peek": {
      // Stops to look round at the viewer, head on one side, as if to ask
      // for a hand, and flicks its tail at the lack of one.
      const p = onPost(side, post, b.y);
      const look = smooth(u / 0.2) * (1 - smooth((u - 0.78) / 0.2));
      p.head = [-0.1, side * 1.05 * look, side * 0.45 * look];
      p.roll = -side * 0.18 * look;
      p.flick = flicks(lt, b.dur * 0.35, 3) + flicks(lt, b.dur * 0.62, 2);
      p.tail[0] += 0.25 * look;
      return p;
    }
    case "slip": {
      // Loses its grip and slides, claws scrabbling, until they catch.
      const p = onPost(side, post, b.y0);
      const slide = smooth(clamp01((u - 0.12) / 0.55));
      p.y = lerp(b.y0, b.y1, slide);
      p.head = [-0.45 + 0.2 * slide, 0, 0];
      p.roll = side * 0.12 * Math.sin(lt * 23) * (1 - slide);
      scrabble(p, lt, u < 0.75 ? 1 : 1 - smooth((u - 0.75) / 0.25));
      p.tail = [0.9 + 0.3 * Math.sin(lt * 11), 0.3, 0.6];
      p.flick = u > 0.7 ? flicks(lt, b.dur * 0.72, 2) : 0;
      return p;
    }
    case "fall": {
      // Off the post altogether: out, over and down, landing on its feet.
      const p = onPost(side, post, b.y0);
      const g = ground(-side);
      const k = smooth(u * 1.2);
      p.x = lerp(p.x, b.x1, smooth(u));
      p.y = b.y0 * (1 - u * u) + 0.12 * Math.sin(PI * u);
      p.pitch = lerp(-PI / 2, 0, k);
      p.yaw = lerp(p.yaw, g.yaw, k);
      p.roll = side * 0.5 * Math.sin(PI * u);
      scrabble(p, lt, 1 - u);
      p.tail = [1.4 * (1 - u) + 0.6, 0.4, 0.5];
      return p;
    }
    case "shake": {
      // Lands, sits stunned a beat, shakes itself head to tail, and goes
      // straight back to it.
      const p = sat(-side, b.x, post.z);
      const up = smooth((lt - 0.35) / 0.3) * (1 - smooth((lt - b.dur + 0.25) / 0.25));
      const squash = Math.max(0, 1 - lt / 0.2);
      const rest = ground(-side);
      p.y = 0;
      p.body = lerp(rest.body + 0.2 * squash, p.body, up);
      p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
      p.arms = [lerp(0, p.arms[0], up), lerp(0, p.arms[1], up)];
      p.tail = [lerp(rest.tail[0], p.tail[0], up), lerp(rest.tail[1], p.tail[1], up), lerp(rest.tail[2], p.tail[2], up)];
      const shaking = smooth((lt - 0.55) / 0.08) * (1 - smooth((lt - 1.15) / 0.1));
      const s = Math.sin(lt * PI * 2 * 7);
      p.head = [lerp(0, 0.55, up), 0.5 * s * shaking, 0.25 * s * shaking];
      p.roll = 0.18 * s * shaking;
      p.flick = 0.7 * Math.sin(lt * PI * 2 * 7 - 1) * shaking;
      return p;
    }
    case "down": {
      // Backs down the post in short drops.
      const p = onPost(side, post, b.y0);
      const n = Math.max(1, Math.round(Math.abs(b.y1 - b.y0) / 0.18));
      const per = b.dur / n;
      const i = Math.min(n - 1, Math.floor(lt / per));
      const f = (lt - i * per) / per;
      p.y = b.y0 + ((b.y1 - b.y0) / n) * (i + smooth(f / 0.5));
      const drop = Math.sin(clamp01(f / 0.5) * PI);
      p.legs = [0.35 - 0.4 * drop, 0.35 - 0.4 * drop];
      p.arms = [-0.55 + 0.35 * drop, -0.55 + 0.35 * drop];
      p.head = [0.15, side * 0.25, 0];
      p.tail = [0.6 + 0.3 * drop, 0.2, 0.3];
      return p;
    }
    case "sniff": {
      // Nose down, shuffling along and sniffing out a seed.
      const dir = -side;
      const p = ground(dir);
      p.x = lerp(b.x0, b.x1, smooth(u));
      p.z = b.z;
      const shuffle = Math.sin(lt * PI * 2 * 2.2) * Math.sin(PI * u);
      p.arms = [-0.3 * shuffle, 0.3 * shuffle];
      p.legs = [0.2 * shuffle, -0.2 * shuffle];
      p.body = 0.1;
      p.head = [0.5 + 0.08 * Math.sin(lt * 31), 0.25 * Math.sin(lt * 3.1), 0];
      p.tail = [0.95, 0.15, -0.55];
      p.flick = flicks(lt, 0.2, 2, 0.4);
      return p;
    }
    case "nibble": {
      // Picks a seed up in its teeth, sits up and turns it in its paws,
      // nibbling fast, with a glance at the viewer, and drops back down.
      const dir = -side;
      const p = sat(dir, b.x, b.z);
      const rest = ground(dir);
      const pick = Math.sin(clamp01(lt / 0.45) * PI);
      const up = smooth((lt - 0.4) / 0.3) * (1 - smooth((lt - b.dur + 0.3) / 0.3));
      p.body = lerp(rest.body + 0.12 * pick, p.body, up);
      p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
      const chew = Math.sin(lt * 38);
      // Paws up at the chin, turning the seed.
      p.arms = [lerp(0, 0.25 + 0.1 * chew, up), lerp(0, 0.28 - 0.1 * chew, up)];
      p.tail = [
        lerp(rest.tail[0], p.tail[0], up),
        lerp(rest.tail[1], p.tail[1], up),
        lerp(rest.tail[2], p.tail[2], up),
      ];
      const glance = smooth((u - 0.5) / 0.1) * (1 - smooth((u - 0.72) / 0.1));
      p.head = [
        lerp(0.75 * pick, 1.05 + 0.07 * chew, up) - 0.3 * glance,
        side * 0.7 * glance,
        side * 0.3 * glance,
      ];
      p.eat = lt > 0.25 && lt < 0.4;
      p.flick = flicks(lt, b.dur * 0.4, 2, 0.4);
      return p;
    }
    case "grab": {
      // One more, snatched up to take away.
      const dir = -side;
      const p = ground(dir);
      p.x = b.x;
      p.z = b.z;
      const dip = Math.sin(clamp01(u / 0.7) * PI);
      p.body = 0.15 * dip;
      p.head = [0.8 * dip, 0, 0];
      p.eat = u > 0.3 && u < 0.45;
      p.carry = u >= 0.45;
      p.tail = [0.9, 0.1, -0.4];
      p.flick = flicks(lt, 0.35, 2, 0.5);
      return p;
    }
    case "hopoff": {
      // Pushes off the post backward and turns in the air to land on all
      // fours, facing the post again.
      const p = onPost(side, post, b.y0);
      const k = smooth(u);
      p.x = lerp(p.x, b.x1, k);
      p.y = b.y0 * (1 - u * u) + 0.1 * Math.sin(PI * u);
      p.pitch = lerp(-PI / 2, 0, smooth(u * 1.4));
      p.yaw = lerp(p.yaw, facing(-side), k);
      p.legs = [0.6, 0.6];
      p.arms = [-0.4, -0.4];
      p.tail = [0.9, 0.2, 0.3];
      return p;
    }
    case "alert":
      return alert(b, lt, u);
    case "full":
      return fullCheeks(b, lt, u);
    case "stuff":
      return stuff(b, lt);
    case "scoot": {
      // A quick shuffle on to the next seed, low, nose down.
      const dir = Math.sign(b.x1 - b.x0) || -side;
      const p = chipGround(dir, b.pouch);
      const k = smooth(u);
      p.x = lerp(b.x0, b.x1, k);
      p.z = lerp(b.z0, b.z1, k);
      const phase = lt * PI * 2 * 9;
      gallop(p, phase, 0.6);
      p.y = 0.02 * Math.max(0, Math.sin(phase + 0.6));
      p.body += 0.08;
      p.head[0] += 0.35;
      return p;
    }
    case "away": {
      // Out of view, emptying its cheeks.
      const p = chipGround(side, 0);
      p.x = b.x;
      p.z = b.z;
      return p;
    }
  }
}

// --- The chipmunk (#851) -----------------------------------------------------

/** How fast the chipmunk darts, units a second: faster than the squirrel
 * runs, though it is half its size. */
const DART_SPEED = 3.3;
/** Its turn on the spot, quicker than the squirrel's. */
const CHIP_TURN_S = 0.18;
/** How many seeds fill its cheeks on a first load, and on a second. */
const LOAD_MIN = 5;
const LOAD_SPREAD = 3;
const RELOAD_MIN = 3;
const RELOAD_SPREAD = 3;
/** How often it comes back for a second load, and how long it is gone. */
const RETURN_CHANCE = 0.55;
const AWAY_MIN_S = 4;
const AWAY_SPREAD_S = 4;
/** Where it feeds, in the spill under the shelves (lib/feederGroundSeed):
 * out from the post on its own side, and toward the viewer. */
const CHIP_FEED_OUT = 0.32;
const CHIP_FEED_SPREAD = 0.4;
const CHIP_FEED_Z = 0.25;
const CHIP_FEED_Z_SPREAD = 0.3;

/** A chipmunk's visit: in in spurts, a load of seed into its cheeks, a
 * proud sit with them full, and off at a dash; often back for more. */
function planChipmunk(seed: number, post: PostGeometry, from?: -1 | 1): CritterPlan {
  const rnd = rand01(seed * 2246822519 + 7);
  const picked: -1 | 1 = rnd() < 0.5 ? -1 : 1;
  const side = from ?? picked;
  const beats: Beat[] = [];
  let t = 0;
  type Unplaced = Beat extends infer B ? (B extends Beat ? Omit<B, "t0"> : never) : never;
  const add = (b: Unplaced) => {
    beats.push({ ...b, t0: t } as Beat);
    t += b.dur;
  };
  let face = -side;
  let pouch = 0;
  let x = side * post.edge;
  let z = post.z + CHIP_FEED_Z;
  const dash = (x1: number, z1: number) => {
    const dir = Math.sign(x1 - x) || face;
    const turn = dir !== face ? CHIP_TURN_S : 0;
    face = dir;
    const run = Math.hypot(x1 - x, z1 - z);
    add({ kind: "run", dur: Math.max(0.18, run / DART_SPEED) + turn, x0: x, x1, z0: z, z1, turn, carry: false, pouch });
    x = x1;
    z = z1;
  };
  const stop = (dur: number, tall: boolean) => add({ kind: "alert", dur, x, z, dir: face, pouch, tall });

  // In, in spurts: a dash, a dead stop to look round, another dash.
  const load = (n: number) => {
    const spot = side * (CHIP_FEED_OUT + rnd() * CHIP_FEED_SPREAD);
    const spotZ = post.z + CHIP_FEED_Z + rnd() * CHIP_FEED_Z_SPREAD;
    const mid = lerp(x, spot, 0.45 + rnd() * 0.2);
    dash(mid, lerp(z, spotZ, 0.5));
    stop(0.45 + rnd() * 0.5, rnd() < 0.5);
    dash(spot, spotZ);
    if (rnd() < 0.6) stop(0.35 + rnd() * 0.35, false);
    // A seed at a time, each stuffed into its cheeks before the next.
    for (let i = 0; i < n; i++) {
      const p1 = Math.min(1, pouch + 1 / n);
      add({ kind: "stuff", dur: 1.05 + rnd() * 0.35, x, z, dir: face, p0: pouch, p1 });
      pouch = p1;
      if (i === n - 1) break;
      if (rnd() < 0.25) stop(0.3 + rnd() * 0.4, rnd() < 0.5);
      // On to the next: a little way along or in, never far.
      const nx = side * Math.min(CHIP_FEED_OUT + CHIP_FEED_SPREAD, Math.max(CHIP_FEED_OUT, side * x + (rnd() - 0.5) * 0.16));
      const nz = Math.min(post.z + CHIP_FEED_Z + CHIP_FEED_Z_SPREAD + 0.1, Math.max(post.z + 0.12, z + (rnd() - 0.5) * 0.12));
      const dir = Math.sign(nx - x) || face;
      face = dir;
      add({ kind: "scoot", dur: 0.25 + rnd() * 0.2, x0: x, x1: nx, z0: z, z1: nz, pouch });
      x = nx;
      z = nz;
    }
    // Cheeks full: it sits up to show them off, and is gone.
    add({ kind: "full", dur: 1.6 + rnd() * 0.8, x, z, dir: face });
    const out = rnd() < 0.75 ? side : -side;
    if (rnd() < 0.5) {
      dash(lerp(x, out * (post.edge + 1), 0.4), z + (rnd() - 0.5) * 0.2);
      stop(0.3 + rnd() * 0.3, false);
    }
    dash(out * (post.edge + 1), z);
    return out;
  };

  const out = load(LOAD_MIN + Math.floor(rnd() * LOAD_SPREAD));
  if (rnd() < RETURN_CHANCE) {
    // Emptied somewhere out of view, and back the way it went.
    add({ kind: "away", dur: AWAY_MIN_S + rnd() * AWAY_SPREAD_S, x, z });
    pouch = 0;
    face = -out;
    load(RELOAD_MIN + Math.floor(rnd() * RELOAD_SPREAD));
  }
  return { kind: "chipmunk", side, beats, total: t, trying: 0 };
}

/** On all fours, tail held out and a little up. */
function chipGround(dir: number, pouch: number): CritterPose {
  const p = ground(dir);
  p.tail = [0.45, 0.1, 0.05];
  p.pouch = pouch;
  return p;
}

/** The chipmunk's run: quick, low and scurrying, its tail straight up. */
function dart(p: CritterPose, b: Extract<Beat, { kind: "run" }>, lt: number, dir: number): CritterPose {
  p.tail = [1.35, 0.15, 0.05];
  if (lt < b.turn) {
    // Round on the spot in a hop.
    const k = smooth(lt / b.turn);
    p.x = b.x0;
    p.z = b.z0;
    p.yaw = lerp(facing(-dir), facing(dir), k);
    p.y = 0.03 * Math.sin(PI * k);
    return p;
  }
  const v = (lt - b.turn) / (b.dur - b.turn);
  // Off at full speed at once, and a dead stop at the end.
  const k = v < 0.8 ? v / 0.9 : 1 - (1 - v) ** 2 / 0.36;
  p.x = lerp(b.x0, b.x1, Math.min(1, k));
  p.z = lerp(b.z0, b.z1, Math.min(1, k));
  const phase = (lt - b.turn) * PI * 2 * 7;
  gallop(p, phase, 0.8);
  p.y = 0.025 * Math.max(0, Math.sin(phase + 0.6));
  p.tail[0] += 0.12 * Math.sin(phase);
  return p;
}

/** Where its head points in a stop: a few quick looks, each held still. */
function glances(lt: number, seed: number): number {
  const i = Math.floor(lt / 0.38);
  const r = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  const pick = r - Math.floor(r);
  return (pick - 0.5) * 1.6;
}

/** Sat up on its haunches, chipmunk-fashion: the tail lies out behind. */
function chipSat(dir: number, x: number, z: number, pouch: number): CritterPose {
  const p = sat(dir, x, z);
  // Turned further toward the viewer than the squirrel sits, so its face
  // and cheeks show.
  p.yaw = facing(dir, 0.55);
  p.tail = [1.9, -0.5, -0.3];
  p.pouch = pouch;
  return p;
}

function alert(b: Extract<Beat, { kind: "alert" }>, lt: number, u: number): CritterPose {
  // A dead stop. Tall, sat right up; or crouched low, ready to bolt.
  const p = b.tall ? chipSat(b.dir, b.x, b.z, b.pouch) : chipGround(b.dir, b.pouch);
  p.x = b.x;
  p.z = b.z;
  if (b.tall) {
    const up = smooth(lt / 0.12) * (1 - smooth((lt - b.dur + 0.1) / 0.1));
    const rest = chipGround(b.dir, b.pouch);
    p.body = lerp(rest.body, p.body, up);
    p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
    p.arms = [lerp(0, 0.7, up), lerp(0, 0.7, up)];
    p.tail = [lerp(rest.tail[0], p.tail[0], up), rest.tail[1], rest.tail[2]];
    p.head = [lerp(0, 0.95, up), 0, 0];
  } else {
    p.body = 0.05;
    p.head = [-0.15, 0, 0];
  }
  p.head[1] += glances(lt, b.t0) * smooth(u / 0.1);
  p.flick = flicks(lt, 0.05, 2, 0.45);
  return p;
}

function fullCheeks(b: Extract<Beat, { kind: "full" }>, lt: number, u: number): CritterPose {
  // Sat up tall with its cheeks stuffed, paws at its chest, and a long
  // look at the viewer: both bulging cheeks on show.
  const p = chipSat(b.dir, b.x, b.z, 1);
  const up = smooth(lt / 0.18) * (1 - smooth((lt - b.dur + 0.15) / 0.15));
  const rest = chipGround(b.dir, 1);
  p.body = lerp(rest.body, p.body * 1.05, up);
  p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
  p.arms = [lerp(0, 0.75, up), lerp(0, 0.75, up)];
  p.tail = [lerp(rest.tail[0], p.tail[0], up), rest.tail[1], rest.tail[2]];
  const look = smooth((u - 0.15) / 0.12) * (1 - smooth((u - 0.85) / 0.1));
  p.head = [lerp(0, 0.95, up) - 0.1 * look, -b.dir * 1.05 * look, -b.dir * 0.12 * look];
  p.flick = flicks(lt, b.dur * 0.6, 3, 0.5);
  return p;
}

/** One seed: nose down to take it, up on its haunches, and pushed into a
 * cheek with quick paws, the pouch swelling as it goes in. */
function stuff(b: Extract<Beat, { kind: "stuff" }>, lt: number): CritterPose {
  const p = chipSat(b.dir, b.x, b.z, b.p0);
  const rest = chipGround(b.dir, b.p0);
  const dip = Math.sin(clamp01(lt / 0.3) * PI);
  const up = smooth((lt - 0.24) / 0.16) * (1 - smooth((lt - b.dur + 0.12) / 0.12));
  p.body = lerp(rest.body + 0.22 * dip, p.body, up);
  p.legs = [lerp(0, p.legs[0], up), lerp(0, p.legs[1], up)];
  p.tail = [lerp(rest.tail[0], p.tail[0], up), rest.tail[1], rest.tail[2]];
  // Paws at the mouth, working fast.
  const work = smooth((lt - 0.38) / 0.08) * (1 - smooth((lt - 0.95) / 0.1));
  const shove = Math.sin(lt * PI * 2 * 6.5);
  p.arms = [lerp(0, 0.55 + 0.25 * work + 0.22 * work * shove, up), lerp(0, 0.6 + 0.25 * work - 0.22 * work * shove, up)];
  p.head = [lerp(0.9 * dip, 1.0 + 0.1 * work * shove, up), 0.12 * work * Math.sin(lt * 17), 0];
  // Once the seed is in, a flick of the head round: anyone about?
  const after = smooth((lt - 0.95) / 0.06);
  p.head[1] += glances(lt + 1, b.t0) * after * 0.8;
  p.eat = lt > 0.14 && lt < 0.26;
  p.carry = lt >= 0.26 && lt < 0.5;
  p.pouch = lerp(b.p0, b.p1, smooth((lt - 0.45) / 0.5));
  p.flick = flicks(lt, 0.6, 2, 0.35);
  return p;
}

/** Which animal comes when one is due: as often the chipmunk as the
 * squirrel, and now and then the two together (#851), the second a few
 * seconds after the first, from the other side of the post. */
export const CHIPMUNK_SHARE = 0.5;
export const TOGETHER_CHANCE = 0.3;

export type CritterCall = { kind: CritterKind; from: -1 | 1; afterS: number };

/** The animals to send, cut from `rnd` (0 to 1 each call). `have` is the
 * kinds whose models have come; `only` forces a kind, or both (the page's
 * `?critter=`). */
export function critterCast(
  rnd: () => number,
  have: readonly CritterKind[],
  only: CritterKind | "both" | null = null,
): CritterCall[] {
  const ok = (k: CritterKind) => have.includes(k);
  if (!have.length) return [];
  let first: CritterKind;
  if (only && only !== "both") {
    if (!ok(only)) return [];
    first = only;
  } else {
    first = ok("chipmunk") && (!ok("squirrel") || rnd() < CHIPMUNK_SHARE) ? "chipmunk" : "squirrel";
  }
  const from: -1 | 1 = rnd() < 0.5 ? -1 : 1;
  const out: CritterCall[] = [{ kind: first, from, afterS: 0 }];
  const other: CritterKind = first === "squirrel" ? "chipmunk" : "squirrel";
  const together = only === "both" || (only === null && rnd() < TOGETHER_CHANCE);
  if (together && ok(other)) out.push({ kind: other, from: from === 1 ? -1 : 1, afterS: 3 + rnd() * 7 });
  return out;
}

/** Where a chipmunk's visit has it feeding, on x: the middle of its
 * stuffing, for the camera to close in on (#851). 0 with none. */
export function feedingAt(plan: CritterPlan): number {
  const xs = plan.beats.flatMap((b) => (b.kind === "stuff" ? [b.x] : []));
  return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
}
