// How each species wears the one songbird (#725). The model
// (tools/blender/bird.py) is a single body whose regions are named
// materials; a species is a colour per region, a size, and whether it has a
// crest. So a new species is a row of data, not a new model. A bird with no
// row is the plain brown bird, which is honest: it is "a bird".
//
// The rows are data/feeder-looks.json (#727), not this file: a desk tool
// (tools/feeder_looks.py) shows a Claude model each species' portrait and
// description and writes the table, which is committed so every box draws
// the same bird. Nobody edits colours here. To correct one, edit its entry
// in the JSON and set its "source" to "hand"; the tool then leaves it alone.
//
// Flat colours on purpose. The look is low-poly and recognizable, not a
// plate from a field guide.

import table from "../data/feeder-looks.json";

/** The model's material names: the contract with bird.py's MATERIALS. */
export const REGIONS = [
  "back",
  "breast",
  "belly",
  "crown",
  "cheek",
  "throat",
  "eye",
  "beak",
  "crest",
  "wing",
  "wingtip",
  "tail",
  "tailtip",
  "leg",
] as const;

export type Region = (typeof REGIONS)[number];

export type SpeciesLook = {
  /** Colours for the regions that differ from the plain bird. */
  colors: Partial<Record<Region, string>>;
  crest?: boolean;
  /** Size against the plain bird (a sparrow-sized 1). Kept gentle: a true
   * crow beside a true chickadee would not fit one feeder. */
  size?: number;
};

export const PLAIN_LOOK: SpeciesLook = { colors: {} };

/** One entry of data/feeder-looks.json, as tools/feeder_looks.py writes it. */
export type LookEntry = {
  species_sci: string;
  species_common: string;
  /** "generated" by the tool, or "hand": corrected by a person and kept. */
  source: string;
  model: string | null;
  generated: string | null;
  basis: string | null;
  /** Which bird of the species this is, e.g. "adult male, breeding". */
  plumage: string | null;
  crest: boolean;
  size: number;
  colors: Record<string, string>;
};

/** Every entry in the table, in the file's order (by scientific name). */
export const LOOK_ENTRIES: readonly LookEntry[] = table.species;

const HEX = /^#[0-9a-f]{6}$/i;

/** An entry as the stage wants it. The table is checked where it is
 * written and again in CI; this still drops anything the model has no
 * region for, so a bad row can cost a bird a colour but never the scene. */
export function lookFrom(entry: LookEntry): SpeciesLook {
  const colors: Partial<Record<Region, string>> = {};
  for (const region of REGIONS) {
    const color = entry.colors[region];
    if (typeof color === "string" && HEX.test(color)) colors[region] = color;
  }
  return { colors, crest: entry.crest === true, size: Number.isFinite(entry.size) ? entry.size : 1 };
}

const LOOKS: ReadonlyMap<string, SpeciesLook> = new Map(LOOK_ENTRIES.map((e) => [e.species_sci, lookFrom(e)]));

/** The look for a species, by scientific name (the bird record's key). */
export function speciesLook(species_sci: string): SpeciesLook {
  return LOOKS.get(species_sci) ?? PLAIN_LOOK;
}

/** Every species with its own look, for the demo's cast. */
export const DRESSED_SPECIES: readonly string[] = LOOK_ENTRIES.map((e) => e.species_sci);
