// How each species wears the one songbird (#725). The model
// (tools/blender/bird.py) is a single body whose regions are named
// materials; a species is a colour per region, a size, and whether it has a
// crest. So a new species is an entry in the table, not a new model. A bird
// with no entry is the plain brown bird, which is honest: it is "a bird".
//
// The table is web/data/feeder-looks.json (#727), written on orchid by
// `python -m listener.feeder_looks` from each species' portrait and
// description and reviewed in a PR. Nobody edits colours here. To correct
// one by hand, edit its entry in the JSON and set its "source" to "hand":
// no later run of the tool replaces a hand-corrected look.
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

/** One entry of web/data/feeder-looks.json. */
type LookEntry = {
  species_sci: string;
  species_common: string;
  colors: Record<string, string>;
  crest: boolean;
  size: number;
};

const LOOKS = new Map<string, SpeciesLook>(
  (table.species as LookEntry[]).map((e) => [
    e.species_sci,
    { colors: e.colors as SpeciesLook["colors"], crest: e.crest, size: e.size },
  ]),
);

const COMMON = new Map<string, string>(
  (table.species as LookEntry[]).map((e) => [e.species_sci, e.species_common]),
);

/** The look for a species, by scientific name (the bird record's key). */
export function speciesLook(species_sci: string): SpeciesLook {
  return LOOKS.get(species_sci) ?? PLAIN_LOOK;
}

/** Every species with its own look, in the table's order: the demo's cast
 * and the pages of the review sheet (`?cast=`). */
export const DRESSED_SPECIES: readonly string[] = [...LOOKS.keys()];

/** The table's common name for a dressed species (the demo and the review
 * sheet have no bird record to ask). */
export function dressedName(species_sci: string): string {
  return COMMON.get(species_sci) ?? species_sci;
}
