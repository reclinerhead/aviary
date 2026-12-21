/**
 * A bird gives up the suet cage (#908).
 *
 * `hearBird()` hands the cage to a woodpecker and gives the bird that had
 * it a shelf perch. A bird holding the cage waits a moment and flutters
 * down. This is what a bird still on its way in does instead of jumping to
 * the shelf: where it is in its flight decides, and whichever it does, it
 * moves no faster than a bird does.
 *
 * The last part is for every arrival: how a bird turns to face the way its
 * perch does as it lands. A bent flight swings a bird's heading about, which
 * showed up a spin that ordinary arrivals had now and then too.
 */

/** A bird put off the cage lets go this long after the woodpecker is heard
 * (the woodpecker is on its way in), and takes this long to flutter down
 * to its shelf perch. The wait was 1.5 s until #908: by then the woodpecker
 * was at the cage, on top of the bird that was leaving it. */
export const SHIFT_WAIT_S = 1.0;
export const SHIFT_S = 0.9;
/** With no more than this left of its flight in, a bird is as good as on
 * the cage (an arrival brakes hard, and is within a body's length or two
 * of its perch for its last second): it lands as it meant to and flutters
 * down from there. With more left, it bends its flight over to the shelf
 * instead. */
export const LAND_FIRST_S = 1.2;
/** A bird that lands on the cage only to give it up holds it at least
 * this long, or it would seem to bounce off. */
export const TOUCH_S = 0.3;
/** A bend is over with this share of the rest of the path still to fly,
 * so the bird comes in to its shelf perch on a settled line. */
export const VEER_CLEAR = 0.1;
/** How fast a bird on a bent flight comes round to the way its path runs,
 * a second, where the path runs level. */
export const VEER_TURN_RATE = 12;
/** How hard an arrival brakes into its perch. */
const BRAKE = 2.4;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** How far along its path (0 to 1) an arriving bird is when `raw` of its
 * flight time has gone: fast out in the open, braking into the perch. */
export function arrivalProgress(raw: number): number {
  return 1 - Math.pow(1 - clamp01(raw), BRAKE);
}

export type GiveWay =
  /** Not yet taken off: it sets out for the shelf instead. */
  | { kind: "aim" }
  /** Well out: its path bends over to the shelf between these two points
   * of it (each 0 to 1, as `arrivalProgress()` counts), from where the
   * bird is now. */
  | { kind: "veer"; from: number; to: number }
  /** Nearly there: it lands on the cage, holds it this long, then flutters
   * down as a bird already on the cage does. */
  | { kind: "land"; holdS: number };

/** What a bird flying in to the cage does when the cage is taken from it,
 * `tS` seconds into a flight of `durationS` (negative while it waits to
 * take off). A bird that lands first lets go `SHIFT_WAIT_S` after the
 * woodpecker is heard, as one already perched does, or `TOUCH_S` after it
 * lands if that is later. */
export function giveWay(tS: number, durationS: number): GiveWay {
  if (tS <= 0) return { kind: "aim" };
  const leftS = Math.max(0, durationS - tS);
  if (leftS <= LAND_FIRST_S) return { kind: "land", holdS: Math.max(TOUCH_S, SHIFT_WAIT_S - leftS) };
  const from = arrivalProgress(tS / durationS);
  return { kind: "veer", from, to: 1 - (1 - from) * VEER_CLEAR };
}

/** How much of its first landing place is left in a veering bird's path at
 * `u`: all of it (1) until the bend begins, none (0) once it is over, and
 * eased at both ends so the path has no corner in it. */
export function veerLeft(u: number, from: number, to: number): number {
  if (to <= from) return u < from ? 1 : 0;
  const k = clamp01((u - from) / (to - from));
  return 1 - k * k * (3 - 2 * k);
}

/** How far the point at `u` of a flight moves when its landing place moves
 * by one, the rest of the path left as it was: not at all where the bird
 * took off, the whole way at the perch. (A flight is a curve from where it
 * starts, past a point it bends through, to where it lands.) */
export function landingShare(u: number): number {
  const v = clamp01(u);
  return v * v;
}

/** How far back toward its first landing place a veering bird is at `u`,
 * as a share of the way between the two places. Added to the path to its
 * new perch, it leaves the bird on its first path until the bend begins. */
export function veerBack(u: number, from: number, to: number): number {
  return veerLeft(u, from, to) * landingShare(u);
}

/** The heading of a bird on a bent flight this frame, radians: the one it
 * `held`, brought round toward the way its `path` runs over the ground.
 * `level` is how much of the path's run is over the ground (1) and how
 * much is climb or drop (0). A bent path can drop almost straight down
 * for a moment, and then which way it runs over the ground says little
 * and swings about: the bird keeps the heading it has, and comes round as
 * fast as the path runs level again. */
export function veerHeading(held: number, path: number, level: number, dt: number): number {
  const k = clamp01(level);
  return halfTurn(held + halfTurn(path - held) * clamp01(dt * VEER_TURN_RATE * k * k * k));
}

/** An angle brought to within half a turn of zero, radians. */
export function halfTurn(r: number): number {
  const turn = Math.PI * 2;
  const d = r % turn;
  return d > Math.PI ? d - turn : d < -Math.PI ? d + turn : d;
}

/** An arriving bird's turn from its `heading` round to the way its perch
 * faces (`facing`), radians: added to the heading, as much of it as the
 * bird has flared, it is the way the bird is turned.
 *
 * Until it flares the turn is the short way round, and nothing shows of
 * it. Once `flaring`, it stays the way round that `turn` (the frame
 * before's) already is, however heading and facing move. Chosen afresh
 * each frame, the short way changed sides whenever the two came to be
 * opposite, and a bird half way through its flare spun half round in one
 * frame. */
export function landingTurn(turn: number | undefined, heading: number, facing: number, flaring: boolean): number {
  const short = halfTurn(facing - heading);
  return flaring && turn !== undefined ? turn + halfTurn(short - turn) : short;
}
