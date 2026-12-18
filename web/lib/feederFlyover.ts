// Birds that fly over the feeder (#803): the pure part. A hawk, a skein of
// geese or a heron heard by the Aviary is passing over the yard, not
// coming down to it. Each pass is planned once (planFlyover) from the
// species' way of flying (lib/feederSpecies.ts, flyKind) and what the
// camera can see, and the stage asks where each bird is at each moment
// (flyoverPose). Nothing here knows three.js: it is Vitest-covered.
//
// The scene's units: the feeder stands at z = 0, the viewer is out at +z,
// and the sky above the feeder is where the birds cross, behind it.

import type { FlyKind, FlyStyle } from "./feederSpecies";

/** What the camera sees: the middle of its frame, its half height at the
 * feeder (z = 0), its aspect, and the tangent of half its field of view. */
export type FlyView = { cx: number; cy: number; halfH: number; aspect: number; tanHalfFov: number };

/** One bird of a pass: where it flies in the flock (behind the leader,
 * beside it, above it, scene units), how much later it keeps to the
 * leader's path (a darting swallow's own line), and its wings' phase. */
export type FlyMate = { back: number; side: number; up: number; lag: number; phase: number };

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
  /** A soaring bird's circles: how many and how wide. */
  loops: number;
  radius: number;
  /** The leader first. */
  mates: FlyMate[];
  /** The frame it was planned for, for the pan and the clip. */
  cx: number;
  halfW: number;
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

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Where the birds fly in their flock. A skein is a V, each arm a goose
 * behind and beside the one ahead; swans and cranes string out in a loose
 * line; gulls and terns go loosely; swallows each take their own line,
 * a little later than the last. */
export function flockMates(style: FlyStyle, count: number, span: number, rnd: () => number): FlyMate[] {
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

/** Plan one pass. `count` birds, between the species' fewest and most. */
export function planFlyover(kind: FlyKind, view: FlyView, rnd: () => number, count?: number): FlyPlan {
  const s = STYLES[kind.style];
  const [few, most] = kind.flock;
  const n = count ?? few + Math.floor(rnd() * (most - few + 1));
  const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
  const depth = lerp(s.depth[0], s.depth[1], rnd());
  const z = -depth;
  // How much of the sky shows at that depth: further off, more of it.
  const camZ = view.halfH / view.tanHalfFov;
  const hh = (camZ - z) * view.tanHalfFov;
  const hw = hh * view.aspect;
  const height = lerp(s.height[0], s.height[1], rnd());
  // Drawn the same size on screen however close the camera has come: a
  // bird far overhead does not loom because a bird on the shelf was tapped.
  // On a tall screen it is sized to the width, which is the short side.
  const span = kind.span * (Math.min(hh, hw / SKY_WIDE) / SKY_REF);
  const mates = flockMates(kind.style, Math.max(1, n), span, rnd);
  const tail = flockLength(mates);
  // Off the frame at both ends, a wingspan clear, the whole flock with it.
  const reach = hw + span * 0.8 + 1;
  const x0 = view.cx - dir * (reach + (kind.style === "dart" ? 1.5 : 0));
  const x1 = view.cx + dir * (reach + tail);
  const lagMax = Math.max(0, ...mates.map((m) => m.lag));
  let durationS = lerp(s.duration[0], s.duration[1], rnd());
  // The flock's last bird must get across too.
  durationS *= 1 + tail / Math.max(1, Math.abs(x1 - x0));
  const soar = kind.style === "soar";
  return {
    style: kind.style,
    span,
    durationS: durationS + lagMax,
    dir,
    x0,
    x1,
    z,
    height,
    rise: kind.style === "glide" ? -0.06 : kind.style === "dash" ? -0.1 * rnd() : (rnd() - 0.5) * 0.1,
    cy: view.cy,
    camZ,
    tanHalfFov: view.tanHalfFov,
    bow: (rnd() - 0.3) * depth * 0.25,
    loops: soar ? 1.2 + rnd() * 0.8 : 0,
    // Wide enough that the circles show as circles, not a wobble.
    radius: soar ? Math.min(4.5, Math.abs(x1 - x0) * 0.14) * (0.85 + rnd() * 0.3) : 0,
    mates,
    cx: view.cx,
    halfW: hw,
  };
}

/** The leader's place at `u` (0 to 1 along its pass), before the flock's
 * offsets: a line across with its bow and rise, the circles of a soaring
 * bird drifting along it, the swoops and dips of a swallow's. */
function leaderAt(plan: FlyPlan, u: number, seed: number): { x: number; y: number; z: number } {
  let x = lerp(plan.x0, plan.x1, u);
  let y = plan.height + plan.rise * (u - 0.5);
  let z = plan.z + plan.bow * Math.sin(Math.PI * u);
  if (plan.style === "soar") {
    // Circles in the level, drifting across: a kettle on the wind. They
    // ease in, so it arrives on a line and leaves on one.
    const theta = Math.PI * 2 * plan.loops * u;
    const r = plan.radius * smooth(clamp01(u * 5)) * smooth(clamp01((1 - u) * 5));
    x += plan.dir * r * Math.sin(theta);
    z -= r * Math.cos(theta) * 0.45;
    y += 0.03 * Math.sin(theta * 0.5);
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
 * herons row slowly; swallows and falcons beat fast with short glides. */
export function wingsAt(style: FlyStyle, t: number, phase: number): { arm: number; hand: number; gliding: number } {
  const s = STYLES[style];
  let gliding = 0;
  if (style === "soar") {
    // A few beats about every seven seconds.
    const cycle = (t + phase) % 7;
    gliding = cycle < 1.3 ? 1 - Math.sin((cycle / 1.3) * Math.PI) : 1;
  } else if (style === "dart" || style === "dash" || style === "flap") {
    const cycle = (t + phase * 0.5) % (style === "flap" ? 5 : 2.2);
    const still = style === "flap" ? [3.2, 4.6] : [1.4, 2.0];
    gliding = cycle > still[0] && cycle < still[1] ? Math.sin(((cycle - still[0]) / (still[1] - still[0])) * Math.PI) : 0;
  } else if (style === "glide") {
    const cycle = (t + phase * 0.3) % 4;
    gliding = cycle > 2.6 ? Math.sin(((cycle - 2.6) / 1.4) * Math.PI) : 0;
  }
  const beat = Math.sin(t * s.hz * Math.PI * 2 + phase);
  const lag = Math.sin(t * s.hz * Math.PI * 2 + phase - 0.9);
  const flapping = 1 - gliding;
  return {
    arm: s.dihedral + beat * s.amp * flapping,
    hand: lag * s.amp * 0.7 * flapping + 0.04 * gliding,
    gliding,
  };
}

/** Where bird `i` of the pass is at `t` seconds, and how it holds itself;
 * null before it has come or once it has gone. */
export function flyoverPose(plan: FlyPlan, i: number, t: number): FlyPose | null {
  const mate = plan.mates[i];
  if (!mate) return null;
  const own = t - mate.lag;
  const travel = plan.durationS - Math.max(0, ...plan.mates.map((m) => m.lag));
  if (own < 0 || own > travel) return null;
  const u = own / travel;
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
  const x = here.x - bx * mate.back + bz * mate.side;
  const z = here.z - bz * mate.back - bx * mate.side;
  // A bird of the flock keeps the leader's place in the sky, not its
  // height: one nearer the viewer would otherwise climb the screen.
  const share = (here.y - plan.cy) / ((plan.camZ - here.z) * plan.tanHalfFov);
  const y = skyHeight(plan, share, z) + mate.up + Math.sin(own * 0.9 + mate.phase) * plan.span * 0.03;
  // Bank into the turn: how fast the heading swings.
  const a2 = leaderAt(plan, Math.min(1, u + du * 2), seed);
  const turn = angleDiff(Math.atan2(a2.x - ahead.x, a2.z - ahead.z), Math.atan2(here.x - behind.x, here.z - behind.z));
  const bank = Math.max(-0.7, Math.min(0.7, -turn * 18));
  const climb = (ahead.y - behind.y) / Math.max(0.001, Math.hypot(fx, ahead.y - behind.y, fz));
  const wings = wingsAt(plan.style, own, mate.phase);
  return {
    x,
    y,
    z,
    heading,
    bank,
    pitch: climb * 0.8,
    arm: wings.arm,
    hand: wings.hand,
    fan: clamp01(Math.abs(bank) * 1.6 + (plan.style === "soar" ? 0.5 * wings.gliding : 0)),
  };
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
 * crosses the middle of the frame, and never before it is in sight. */
export function flyoverClipAt(plan: FlyPlan, clipS: number): number {
  const travel = plan.durationS - Math.max(0, ...plan.mates.map((m) => m.lag));
  const middle = Math.abs(plan.cx - plan.x0) / Math.max(1, Math.abs(plan.x1 - plan.x0));
  const at = middle * travel - clipS / 2;
  // In sight: once it has crossed a quarter of the way in from the edge.
  const enter = (Math.abs(plan.cx - plan.x0) - plan.halfW * 0.9) / Math.max(1, Math.abs(plan.x1 - plan.x0));
  return Math.max(Math.max(0.3, enter * travel), at);
}
