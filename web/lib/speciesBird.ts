// The bird on a species page (#812): the feeder's own bird, alone, on a
// branch (or a patch of ground, or in the air), doing what it does at the
// feeder. The drawing is components/birdStage.ts; this is the arithmetic
// that needs no WebGL, so it can be tested. It imports nothing, so the
// species page carries none of the feeder until the bird is on screen.

// --- Turning it round by hand --------------------------------------------------

/** A drag across the whole stage turns the bird this far, radians. */
export const TURN_PER_WIDTH = Math.PI * 1.6;
/** How far the view can be tipped above (positive) or below the bird. */
export const TILT_MIN = -0.25;
export const TILT_MAX = 0.85;
/** After this long untouched, the bird turns back to its own pose. */
export const SETTLE_AFTER_S = 2.5;
/** How quickly it turns back, per second (an exponential ease). */
export const SETTLE_RATE = 2.2;

/** A turn by hand: the drag's sideways pixels make a turn about the bird's
 * own upright axis, and its up-and-down pixels tip the view, held between
 * a little below the bird and well above it. */
export function dragTurn(
  turn: { yaw: number; tilt: number },
  dx: number,
  dy: number,
  width: number,
): { yaw: number; tilt: number } {
  const per = TURN_PER_WIDTH / Math.max(1, width);
  return {
    yaw: turn.yaw + dx * per,
    tilt: Math.min(TILT_MAX, Math.max(TILT_MIN, turn.tilt + dy * per)),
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

// --- Zooming with the wheel ------------------------------------------------------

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

const ease = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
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
