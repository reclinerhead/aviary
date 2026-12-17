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

const WING_EDGE_PALE = "#f4f0e6";
const WING_EDGE_SHADE = "#9aa0a8";

/** The edging on a wing's feathers (the model's `wingedge`), worked out
 * from the wing's own colour so the looks table need not name it: the wing
 * colour brought most of the way to a warm white. A very dark wing (a
 * crow's, a grackle's) has no pale edges to speak of, so it is only lifted
 * a little, enough for the feathers to read; a white wing (an egret's, a
 * swan's) cannot go paler, so its edges are a soft grey shadow instead.
 * Takes and returns "#rrggbb". */
export function wingEdgeColor(wing: string): string {
  if (!HEX.test(wing)) return WING_EDGE_PALE;
  const from = [1, 3, 5].map((i) => parseInt(wing.slice(i, i + 2), 16));
  const luma = (0.2126 * from[0] + 0.7152 * from[1] + 0.0722 * from[2]) / 255;
  const target = luma > 0.8 ? WING_EDGE_SHADE : WING_EDGE_PALE;
  const mix = luma > 0.8 ? 0.5 : luma < 0.12 ? 0.22 : 0.62;
  const to = [1, 3, 5].map((i) => parseInt(target.slice(i, i + 2), 16));
  return "#" + from.map((c, i) => Math.round(c + (to[i] - c) * mix).toString(16).padStart(2, "0")).join("");
}

/** Every species with its own look, for the demo's cast. */
export const DRESSED_SPECIES: readonly string[] = LOOK_ENTRIES.map((e) => e.species_sci);
