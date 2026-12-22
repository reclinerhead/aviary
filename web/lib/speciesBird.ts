// The bird on a species page (#812): the feeder's own bird, alone, on a
// branch (or a patch of ground, or in the air), doing what it does at the
// feeder. The drawing is components/birdStage.ts; this is the arithmetic
// that needs no WebGL, so it can be tested. It imports nothing, so the
// species page carries none of the feeder until the bird is on screen.

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

// --- Singing -------------------------------------------------------------------

/** The bill follows the audio clock directly. The larger movements of
 * the head, chest and tail take time to rise, follow a note and settle.
 * A closed bill between syllables (0) is still part of a call. */
export type SongPose = {
  phase: number;
  lift: number;
  accent: number;
  beak: number | null;
};

export const QUIET: SongPose = { phase: 0, lift: 0, accent: 0, beak: null };

export function songPose(previous: SongPose, beak: number | null, dt: number): SongPose {
  // Reverse from the current position if the listener stops or restarts
  // partway through a transition. Settle a little more slowly than we rise.
  const phase = Math.max(0, Math.min(1, previous.phase + (beak === null ? -dt / 0.56 : dt / 0.44)));
  if (phase === 0 && beak === null) return QUIET;
  // On stop let the whole pose relax together. Dropping the last note
  // separately would give the tail and crest an extra kick on a loud cut.
  const accent = beak === null
    ? previous.accent
    : previous.accent + (beak - previous.accent) * (1 - Math.exp(-12 * dt));
  return { phase, lift: ease(phase), accent, beak };
}

/** One round visits every playable recording once. At the boundary
 * avoid the previous call too, unless this bird has only one recording.
 * The current call comes first, with the rest of the round behind it. */
export function nextCall(calls: string[], round: string[], random: number): string[] {
  if (!calls.length) return [];
  if (!round.length) return [calls[0]];
  const remaining = calls.filter((clip) => !round.includes(clip));
  const options = remaining.length ? remaining : calls.filter((clip) => clip !== round[0]);
  const clip = options[Math.floor(random * options.length)] ?? calls[0];
  return remaining.length ? [clip, ...round] : [clip];
}

/** Silence after a whole recording, independent of the recording's length. */
export function songPauseMs(random: number): number {
  return 1500 + 3500 * random;
}

// --- Wing stretches -------------------------------------------------------------

/** Only the viewer can take over indefinitely. Both button positions
 * have a null deadline, including after the viewer folds the wings. */
export type WingStretch = { out: boolean; until: number | null };
const WING_MOVE_S = 0.7;
const WING_HOLD_S = 3;

export function restingWings(now: number, random: number): WingStretch {
  return { out: false, until: now + 14 + random * 16 };
}

/** Wait for a break between other poses. Yield an automatic stretch to
 * playback. Draw the next interval only once, as the wings start folding. */
export function wingStretch(wings: WingStretch, now: number, free: boolean, random: () => number): WingStretch {
  if (wings.until === null) return wings;
  if (wings.out) {
    if (!free || now >= wings.until) return restingWings(now + WING_MOVE_S, random());
  } else if (free && now >= wings.until) {
    return { out: true, until: now + WING_MOVE_S + WING_HOLD_S };
  }
  return wings;
}

/** The same travel in either direction, even if a click reverses it.
 * Each model eases this progress into its own pose. */
export function wingExtension(current: number, out: boolean, dt: number): number {
  return Math.min(1, Math.max(0, current + (out ? dt : -dt) / WING_MOVE_S));
}

// --- Turning it round by hand --------------------------------------------------

/** A drag across the whole stage turns the bird this far, radians. */
export const TURN_PER_WIDTH = Math.PI * 1.6;
/** Where the view rests before a hand tips it, radians above level: a
 * little above a bird on its branch or its patch, well above one in the
 * air, so its back and wings show. The hand's tilt is added to this. */
export const RESTING_TILT: Record<EntranceKind, number> = { perch: 0.12, ground: 0.12, flier: 0.45 };
/** Straight above and straight below, held a little short (under 2
 * degrees): the camera looks at the bird with the world's up, which has no
 * answer at the pole itself, and past it the bird would be upside down. */
export const POLE = Math.PI / 2 - 0.03;

/** How far the hand may tip the view either way from where it rests
 * (#917): for every kind the same real reach, to straight above (`max`)
 * and straight below (`min`). A ground bird stops level with its ground,
 * which is drawn on one side only and would vanish from underneath. */
export function tiltLimits(kind: EntranceKind): { min: number; max: number } {
  const rest = RESTING_TILT[kind];
  return { min: (kind === "ground" ? 0 : -POLE) - rest, max: POLE - rest };
}

/** After this long untouched, the bird turns back to its own pose. */
export const SETTLE_AFTER_S = 2.5;
/** How quickly it turns back, per second (an exponential ease). */
export const SETTLE_RATE = 2.2;

/** A turn by hand: the drag's sideways pixels make a turn about the bird's
 * own upright axis, and its up-and-down pixels tip the view (down the
 * screen looks from higher up), held within `limits`. */
export function dragTurn(
  turn: { yaw: number; tilt: number },
  dx: number,
  dy: number,
  width: number,
  limits: { min: number; max: number },
): { yaw: number; tilt: number } {
  const per = TURN_PER_WIDTH / Math.max(1, width);
  return {
    yaw: turn.yaw + dx * per,
    tilt: Math.min(limits.max, Math.max(limits.min, turn.tilt + dy * per)),
  };
}

/** `angle` folded into -PI..PI, so a bird spun round three times comes back
 * the short way. */
export function wrapAngle(angle: number): number {
  const a = (angle + Math.PI) % (Math.PI * 2);
  return (a < 0 ? a + Math.PI * 2 : a) - Math.PI;
}

/** The hand's turn, `idleS` seconds after it let go: held for a moment so
 * the viewer can look, then eased back to nothing the short way round. */
export function settleTurn(
  turn: { yaw: number; tilt: number },
  idleS: number,
  dt: number,
): { yaw: number; tilt: number } {
  if (idleS < SETTLE_AFTER_S) return turn;
  const k = 1 - Math.exp(-SETTLE_RATE * dt);
  const yaw = wrapAngle(turn.yaw);
  const settle = (v: number) => (Math.abs(v * (1 - k)) < 1e-4 ? 0 : v * (1 - k));
  return { yaw: settle(yaw), tilt: settle(turn.tilt) };
}

// --- Zooming by wheel or touch ---------------------------------------------------

/** How close the wheel can bring the bird, and how far it can send it, as
 * a share of the distance that frames it whole. */
export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 1.6;
/** One notch of a mouse wheel (100 px of deltaY) moves this share. */
const ZOOM_PER_PX = 0.0015;

/** The wheel's zoom: rolling toward you (deltaY > 0) steps back, away
 * steps in; even steps either way whatever the zoom, and held within
 * its limits. */
export function wheelZoom(zoom: number, deltaY: number): number {
  const next = zoom * Math.exp(deltaY * ZOOM_PER_PX);
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
}

/** Keep the bird in proportion to the distance between two fingers.
 * Ignore coincident touches so crossing fingers cannot jump to a limit. */
export function pinchZoom(zoom: number, before: number, after: number): number {
  if (before < 1 || after < 1) return zoom;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * before / after));
}

// --- Preening -------------------------------------------------------------------

/** How long a preen lasts, seconds: the turn round to the wing, the
 * nibbling, the turn back, and a shake of the feathers at the end. */
export const PREEN_TURN_S = 0.35;
export const PREEN_NIBBLE_S = 1.9;
export const PREEN_SHAKE_S = 0.45;
export const PREEN_S = PREEN_TURN_S * 2 + PREEN_NIBBLE_S + PREEN_SHAKE_S;

export type PreenPose = {
  /** Head turned round toward the wing, radians (signed by the side). */
  headYaw: number;
  /** Head tipped down into the feathers, radians. */
  headPitch: number;
  /** The wing on that side lifted from the body, 0 to 1. */
  wing: number;
  /** Beak open, 0 to 1. */
  beak: number;
  /** The feather shake: a quick side-to-side roll of the body, radians. */
  shake: number;
  /** How puffed up the body is, 0 to 1. */
  fluff: number;
  done: boolean;
};

/** The pose `t` seconds into a preen of the wing on `side` (1 the bird's
 * left, -1 its right). Not in the feeder yet: there a bird is eating. */
export function preenPose(t: number, side: 1 | -1): PreenPose {
  const still: PreenPose = { headYaw: 0, headPitch: 0, wing: 0, beak: 0, shake: 0, fluff: 0, done: false };
  if (t < 0) return still;
  if (t >= PREEN_S) return { ...still, done: true };
  const backAt = PREEN_TURN_S + PREEN_NIBBLE_S;
  const round = t < backAt ? ease(t / PREEN_TURN_S) : 1 - ease((t - backAt) / PREEN_TURN_S);
  const nibbling = t > PREEN_TURN_S && t < backAt;
  const nib = nibbling ? Math.abs(Math.sin((t - PREEN_TURN_S) * Math.PI * 4.5)) : 0;
  const shakeT = t - (backAt + PREEN_TURN_S);
  const shaking = shakeT >= 0;
  const fade = shaking ? 1 - shakeT / PREEN_SHAKE_S : 0;
  return {
    headYaw: side * 1.75 * round,
    headPitch: (0.45 + nib * 0.12) * round,
    wing: round * (0.55 + nib * 0.25),
    beak: nib * 0.45,
    shake: shaking ? Math.sin(shakeT * Math.PI * 2 * 9) * 0.12 * fade : 0,
    fluff: shaking ? Math.sin((shakeT / PREEN_SHAKE_S) * Math.PI) : 0,
    done: false,
  };
}

// --- Framing ---------------------------------------------------------------------

/** How far back a camera with this vertical field of view (degrees) must
 * stand, looking straight at it, to hold a box of these half-sizes whole
 * in a picture of this aspect: whichever of its width and height is the
 * tighter fit, measured at the box's near face. */
export function fitBox(
  half: { w: number; h: number; d: number },
  fovDeg: number,
  aspect: number,
): number {
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * aspect;
  return Math.max(half.h / tanV, half.w / tanH) + half.d;
}

/** The bird's box as a camera tipped `tilt` radians above (or below) level
 * sees it. From overhead the bird's own turn spins it in the picture, so
 * toward the pole its footprint counts as wide as it is long both across
 * and up the picture: a hawk turned by hand keeps its wingtips. `off` is
 * how far the box's middle stands from the upright it turns about (a
 * goose's neck reaches further forward than its tail does back). */
export function tippedBox(
  half: { w: number; h: number; d: number },
  tilt: number,
  off = 0,
): { w: number; h: number; d: number } {
  const c = Math.abs(Math.cos(tilt));
  const s = Math.abs(Math.sin(tilt));
  const reach = Math.max(half.w, half.d) + off;
  return { w: half.w + (reach - half.w) * s, h: half.h * c + reach * s, d: half.h * s + half.d * c };
}

/** A flier's wingtips rise and fall with its beat by up to this share of
 * its half span: room kept clear above and below it. */
export const BEAT_ROOM = 0.5;

/** How far back to stand with the view tipped to `tilt` (#917): where
 * `fitBox` puts it while the view rests, so the resting picture is as it
 * always was, moving by even shares of the way to the pole out to where
 * the tipped bird is held whole, so a hawk seen from straight below keeps
 * its wingtips. Never closer than the resting picture. A bird that beats
 * its wings (`beat`, the rise of a wingtip) is also never so close that a
 * short, wide picture cuts the beat off; a tall picture, the rail's, is
 * held by the bird's width and stays as it was. */
export function fitTipped(
  half: { w: number; h: number; d: number },
  fovDeg: number,
  aspect: number,
  restTilt: number,
  tilt: number,
  beat = 0,
  off = 0,
): number {
  const base = fitBox(half, fovDeg, aspect);
  const whole = fitBox(tippedBox(half, tilt, off), fovDeg, aspect);
  const way = tilt >= restTilt ? (tilt - restTilt) / (POLE - restTilt) : (restTilt - tilt) / (POLE + restTilt);
  const tipped = base + Math.max(0, whole - base) * Math.min(1, Math.max(0, way));
  if (beat <= 0) return tipped;
  // The beat is up and down the bird, so it shows most from level and not
  // at all from overhead.
  const c = Math.abs(Math.cos(tilt));
  const s = Math.abs(Math.sin(tilt));
  const tall = (half.h + beat) * c + half.d * s;
  return Math.max(tipped, tall / Math.tan((fovDeg * Math.PI) / 360) + half.h * s + half.d * c);
}

// --- Enlarged (#917) ----------------------------------------------------------------

/** The enlarged panel: most of the window, never all of it, so the page
 * shows round it. CSS pixels. */
export function enlargedSize(viewW: number, viewH: number): { w: number; h: number } {
  return { w: Math.round(Math.min(viewW * 0.92, 1180)), h: Math.round(Math.min(viewH * 0.84, 860)) };
}

/** Enlarging must draw the bird clearly bigger: the big panel's shorter
 * side this many times the stage's shorter side, or it is not offered. */
export const ENLARGE_GAIN = 1.3;

/** Whether to offer Enlarge for a stage of this size in a window of this
 * size. A desktop and a tablet either way up pass; a phone does not,
 * upright (the panel would be no wider) or on its side (no taller). */
export function canEnlarge(stage: { w: number; h: number }, viewW: number, viewH: number): boolean {
  const big = enlargedSize(viewW, viewH);
  const small = Math.min(stage.w, stage.h);
  return small > 0 && Math.min(big.w, big.h) >= small * ENLARGE_GAIN;
}

/** An enlarged panel shorter than this folds its instructions behind a
 * "How to use" button, so they never take the room from the bird. */
export const HELP_FOLD_H = 600;

/** The most the stage draws, in device pixels: about 3 megapixels, so a
 * very large window or an old iPad is not surprised by the big panel. */
export const DRAW_BUDGET_PX = 3_000_000;

/** The pixel ratio to draw a `width` x `height` (CSS pixels) picture at:
 * the screen's own, never more than 2x (old iPads have a fine screen and
 * a slow GPU), and lowered until the picture fits the budget. */
export function drawRatio(width: number, height: number, deviceRatio: number, budget = DRAW_BUDGET_PX): number {
  const ratio = Math.min(deviceRatio > 0 ? deviceRatio : 1, 2);
  const area = width * height;
  return area > 0 ? Math.min(ratio, Math.sqrt(budget / area)) : ratio;
}

// --- Coming in (#874) --------------------------------------------------------------

/** How the species is shown (`birdShow` in feederSpecies.ts, which this
 * file does not import). */
export type EntranceKind = "perch" | "ground" | "flier";
export type EntranceSide = "left" | "right" | "top";

/** How long the entrance takes, seconds: a songbird's flight to its branch,
 * a ground bird's brisk walk to its patch, a flier's glide to the middle.
 * Todd's "about a second"; the walk is given a little longer so the legs
 * can keep up. */
export const ENTRANCE_S: Record<EntranceKind, number> = { perch: 1.0, ground: 1.25, flier: 1.15 };

/** Which side it comes from, for a random `r` in 0..1: the left, the right
 * or the top in equal shares, and never the top for a bird on foot. */
export function entranceSide(kind: EntranceKind, r: number): EntranceSide {
  if (kind === "ground") return r < 0.5 ? "left" : "right";
  return r < 1 / 3 ? "left" : r < 2 / 3 ? "right" : "top";
}

/** What the camera sees round the bird's resting place, in scene units:
 * how far the picture reaches to either side of it and above it, and how
 * far the bird itself reaches from its own middle with its wings out. */
export type EntranceView = { halfW: number; top: number; reach: number };

/** A path in to the resting place (0, 0): where it starts, out of the
 * picture, and the point the curve bends toward. `dir` is the way it is
 * travelling as it gets there, 1 rightward and -1 leftward. */
export type EntrancePlan = {
  kind: EntranceKind;
  side: EntranceSide;
  dir: 1 | -1;
  from: { x: number; y: number };
  ctrl: { x: number; y: number };
};

/** Plan the way in from `side`. It starts a full reach beyond the edge,
 * so no wingtip shows before it moves. From the top it comes down one
 * half of the picture (`r` in 0..1 picks which) and swings in level. */
export function entrancePlan(kind: EntranceKind, side: EntranceSide, view: EntranceView, r: number): EntrancePlan {
  const out = view.halfW + view.reach;
  if (side === "top") {
    const half = r < 0.5 ? -1 : 1;
    const x = half * view.halfW * 0.5;
    return {
      kind,
      side,
      dir: half < 0 ? 1 : -1,
      // Further out than at the sides: its wings are up and its legs hang.
      from: { x, y: view.top + view.reach * 1.6 },
      ctrl: { x: x * 0.9, y: view.top * 0.15 },
    };
  }
  const dir = side === "left" ? 1 : -1;
  if (kind === "ground") return { kind, side, dir, from: { x: -dir * out, y: 0 }, ctrl: { x: (-dir * out) / 2, y: 0 } };
  // A songbird comes in from a little above its branch and levels off; a
  // flier keeps nearly level the whole way.
  const high = view.top * (kind === "perch" ? 0.45 : 0.25);
  return { kind, side, dir, from: { x: -dir * out, y: high }, ctrl: { x: -dir * out * 0.3, y: high * 0.35 } };
}

export type EntrancePose = {
  /** Where the bird is, from its resting place. */
  x: number;
  y: number;
  /** The way it is heading: 1 rightward, -1 leftward, and how steeply it
   * is climbing (negative: coming down), as rise over distance. */
  dir: 1 | -1;
  climb: number;
  /** The share of the time gone, 0 to 1. */
  raw: number;
  /** The last stretch, 0 to 1: a songbird flaring to land, a walker
   * slowing to a stand, a flier turning to its place. */
  flare: number;
  /** Wings set and gliding in mid-approach, 0 to 1 (a songbird). */
  glide: number;
  done: boolean;
};

const BRAKE: Record<EntranceKind, number> = { perch: 2.4, ground: 1.6, flier: 2.2 };

/** Where the bird is `t` seconds in. It brakes into its place, as an
 * arrival at the feeder does (the same ease for a songbird). */
export function entranceAt(plan: EntrancePlan, t: number): EntrancePose {
  const raw = Math.min(1, Math.max(0, t / ENTRANCE_S[plan.kind]));
  const at = (r: number) => {
    const u = 1 - Math.pow(1 - r, BRAKE[plan.kind]);
    const a = (1 - u) * (1 - u);
    const b = 2 * (1 - u) * u;
    return { x: a * plan.from.x + b * plan.ctrl.x, y: a * plan.from.y + b * plan.ctrl.y };
  };
  const here = at(raw);
  const ahead = at(Math.min(1, raw + 0.02));
  const behind = at(Math.max(0, raw - 0.02));
  const dx = ahead.x - behind.x;
  const dy = ahead.y - behind.y;
  const flareFrom = plan.kind === "perch" ? 0.5 : plan.kind === "ground" ? 0.7 : 0.45;
  return {
    x: here.x,
    y: here.y,
    dir: Math.abs(dx) < 1e-6 ? plan.dir : dx > 0 ? 1 : -1,
    climb: dy / Math.max(1e-6, Math.hypot(dx, dy)),
    raw,
    flare: ease((raw - flareFrom) / (1 - flareFrom)),
    glide: plan.kind === "perch" ? ease((raw - 0.22) / 0.12) * (1 - ease((raw - 0.52) / 0.14)) : 0,
    done: raw >= 1,
  };
}

/** The wing flutter heard as a songbird comes in: one soft puff of air per
 * wingbeat, `at` seconds in, each a share (0..1) of the flutter's own
 * quiet peak. It swells toward the landing, where the wings work hardest,
 * and the last beat falls before the bird is down. */
export function flutterBeats(durationS: number): { at: number; gain: number }[] {
  const beats: { at: number; gain: number }[] = [];
  const hz = 9;
  for (let at = 0.06; at < durationS - 0.08; at += 1 / hz) {
    const u = at / durationS;
    // Quiet through the mid-approach glide, fullest in the flare.
    beats.push({ at, gain: 0.25 + 0.75 * Math.sin(Math.PI * Math.pow(u, 1.5)) });
  }
  return beats;
}
