import { isGround, PERCHES, type FeederBird } from "./feeder";
import { hasPair, type Plumage } from "./feederSpecies";

// A visual choice, never a claim about the singer. Draw once per arrival.
// A replay supplies the original timestamp instead of the playback clock.
export function visitPlumage(sci: string, timestamp: number): { primary: Plumage; companion?: Plumage } | undefined {
  if (!hasPair(sci)) return;
  // Mix the timestamp so consecutive arrivals and regular intervals vary.
  let n = Math.imul(timestamp ^ (timestamp >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  const primary = n & 1 ? "female" : "male";
  const companion = primary === "male" ? "female" : "male";
  return (n >>> 0) < 0x40000000 ? { primary, companion } : { primary };
}

/** Offer an adjacent shelf if possible. Even when a shelf is empty,
 * the suet visitor counts toward the limit. Ground birds do not. */
export function sparePerch(birds: readonly FeederBird[], near: number, cols: number): number | null {
  const shelf = birds.filter((b) => !isGround(b.perch));
  if (shelf.length >= PERCHES) return null;
  const taken = new Set(shelf.map((b) => b.perch));
  const row = Math.floor(near / cols);
  for (const i of [near + 1, near - 1]) {
    if (i >= 0 && i < PERCHES && Math.floor(i / cols) === row && !taken.has(i)) return i;
  }
  for (let i = PERCHES - 1; i >= 0; i--) if (!taken.has(i)) return i;
  return null;
}
