// Seed on the ground under the feeder (#835). What the birds on the shelves
// knock over the edge lies in the snow below: a spill under the shelves,
// thickest round the foot of the post, and patches where the ground birds
// feed. The turkey, the pheasant and the duck peck at it, and the squirrel
// (#826) snatches some when it gives up on the post.
//
// Pure: where each seed lies, cut from a seed number, and which one is
// nearest a beak. The stage (components/feederStage.ts) draws them, hides
// the ones eaten and puts them back after a while.

export type GroundSeed = {
  x: number;
  z: number;
  /** Turned about the upright, radians. */
  turn: number;
  /** Which of the shelf seed's three colours: 0 black oil, 1 striped, 2 millet. */
  kind: number;
};

/** How many seeds lie in the spill under the shelves, and in each ground
 * bird's patch. */
export const SPILL_SEEDS = 90;
export const PATCH_SEEDS = 34;
/** An eaten seed is back (more has fallen) after this long, seconds. */
export const GROUND_SEED_BACK_S = 75;
/** How far from a beak or a snout a seed can be and still be eaten. */
export const EAT_REACH = 0.22;

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The seed on the ground. `half` is half the shelves' width; `postZ` the
 * post's depth; `spots` the places the ground birds feed, with how far
 * either side of each they stroll. */
export function groundScatter(
  seed: number,
  half: number,
  postZ: number,
  spots: readonly { x: number; z: number }[],
  wander: number,
): GroundSeed[] {
  const rnd = rand01(seed);
  const out: GroundSeed[] = [];
  const put = (x: number, z: number) =>
    out.push({ x, z, turn: rnd() * Math.PI, kind: Math.floor(rnd() * 3) });
  // The spill: under the shelves, from just behind the post to a little in
  // front of the shelves' edge. Three draws averaged across, so it is
  // thickest under the middle, round the post.
  for (let i = 0; i < SPILL_SEEDS; i++) {
    const across = (rnd() + rnd() + rnd()) / 1.5 - 1;
    put(across * (half + 0.2), postZ - 0.15 + (rnd() + rnd()) * 0.5);
  }
  // A patch where each ground bird feeds, as wide as it strolls.
  spots.forEach((spot) => {
    for (let i = 0; i < PATCH_SEEDS; i++) {
      const across = rnd() + rnd() - 1;
      put(spot.x + across * (wander + 0.25), spot.z + (rnd() + rnd() - 1) * 0.32);
    }
  });
  return out;
}

/** The seed nearest a point on the ground within `reach`, among those not
 * eaten, or -1. */
export function nearestSeed(
  seeds: readonly { x: number; z: number }[],
  x: number,
  z: number,
  eaten: ReadonlySet<number> = new Set(),
  reach: number = EAT_REACH,
): number {
  let best = -1;
  let bestD = reach;
  seeds.forEach((s, i) => {
    if (eaten.has(i)) return;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d <= bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}
