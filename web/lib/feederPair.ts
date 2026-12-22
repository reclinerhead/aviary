import { isGround, PERCHES, type FeederBird } from "./feeder";
import { allowsCompanion, plumageChoices, plumageWeights } from "./feederSpecies";

// A visual choice, never a claim about the singer. Draw once per arrival.
// A replay supplies the original timestamp instead of the playback clock.
export function visitPlumage(sci: string, timestamp: number): { primary: string; companion?: string } | undefined {
  const choices = plumageChoices(sci);
  if (!choices) return;
  // Mix the timestamp so consecutive arrivals and regular intervals vary.
  let n = Math.imul(timestamp ^ (timestamp >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  let index = (n >>> 0) % choices.length;
  // Forms with unequal weights (#878) turn up in proportion to them. With
  // equal weights the draw above stands, as it did before there were any.
  const weights = plumageWeights(sci);
  if (weights && weights.some((w) => w !== weights[0])) {
    let left = ((n >>> 0) / 4294967296) * weights.reduce((sum, w) => sum + w, 0);
    index = weights.length - 1;
    for (let i = 0; i < weights.length; i++) {
      left -= weights[i];
      if (left < 0) {
        index = i;
        break;
      }
    }
  }
  const primary = choices[index];
  if (choices.length === 2 && allowsCompanion(sci) && (n >>> 0) < 0x40000000) {
    return { primary, companion: choices[1 - index] };
  }
  return { primary };
}

/** The words on a bird's nameplate (#935): its name, then the form it is
 * drawn in when its species has more than one, in parentheses, then the
 * caption (a replay's time, or "companion"). A form the species does not
 * have is left out, so a one-form bird's nameplate is its name alone. */
export function nameplate(bird: Pick<FeederBird, "species_sci" | "species_common">, form?: string, caption = ""): string {
  const lines = [bird.species_common];
  if (form && plumageChoices(bird.species_sci)?.includes(form)) lines.push(`(${form})`);
  if (caption) lines.push(caption);
  return lines.join("\n");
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
