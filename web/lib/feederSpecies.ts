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

/** The model's marks (#801): what a flat colour per region cannot say, such
 * as an eye stripe, a nape patch or spots on the wing. Each is geometry
 * the model already carries (material `mark_<name>`, bird.py's MARKS),
 * hidden unless a species gives it a colour. The names are a contract
 * with bird.py and tools/feeder_looks.py. */
export const MARKS = [
  "eyestripe",
  "eyebrow",
  "moustache",
  "eyering",
  "crownstripe",
  "forehead",
  "nape",
  "bib",
  "backstripe",
  "backbars",
  "rump",
  "flanks",
  "streaks",
  "spots",
  "wingbars",
  "wingspots",
  "wingpatch",
  "tailsides",
] as const;

export type Mark = (typeof MARKS)[number];

/** A mark's material on the model is this, then its name. */
export const MARK_PREFIX = "mark_";

export type SpeciesLook = {
  /** Colours for the regions that differ from the plain bird. */
  colors: Partial<Record<Region, string>>;
  /** The marks this species shows, each with its colour; none is usual. */
  marks?: Partial<Record<Mark, string>>;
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
  /** The marks it shows and their colours; absent on an entry written
   * before the model had marks. */
  marks?: Record<string, string | undefined>;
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
  const marks: Partial<Record<Mark, string>> = {};
  for (const mark of MARKS) {
    const color = entry.marks?.[mark];
    if (typeof color === "string" && HEX.test(color)) marks[mark] = color;
  }
  return { colors, marks, crest: entry.crest === true, size: Number.isFinite(entry.size) ? entry.size : 1 };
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

/** A species' card colours (#752), taken from its own plumage the way a
 * trading card takes a team's: the crown for the band across the top, the
 * brightest of its body colours for the trim, and ink that reads on the
 * band. The plain bird gets the Aviary's slate and gold. */
export type CardColors = { band: string; ink: string; trim: string };

export function cardColors(look: SpeciesLook): CardColors {
  const c = look.colors;
  const band = c.crown ?? c.back ?? "#33475b";
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luma = (hex: string) => {
    const [r, g, b] = rgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const vivid = (hex: string) => {
    const [r, g, b] = rgb(hex);
    return Math.max(r, g, b) - Math.min(r, g, b);
  };
  let trim = "#d9a441";
  let best = 0.18;
  for (const region of ["back", "breast", "wing", "belly", "cheek"] as const) {
    const hex = c[region];
    // The trim must stand apart from the band it borders.
    if (!hex || Math.abs(luma(hex) - luma(band)) < 0.12) continue;
    if (vivid(hex) > best) {
      best = vivid(hex);
      trim = hex;
    }
  }
  return { band, ink: luma(band) > 0.55 ? "#17212c" : "#ffffff", trim };
}

// Who goes to the suet cage (#762), by genus, since a genus feeds alike:
// the woodpeckers, whose cage it is, and the other birds that cling to a
// cake of suet as readily as they stand at seed.
const SUET_FIRST = ["Dryobates", "Leuconotopicus", "Picoides", "Melanerpes", "Colaptes", "Dryocopus", "Sphyrapicus"];
const SUET_ALSO = ["Sitta", "Certhia", "Poecile", "Baeolophus", "Thryothorus", "Sturnus"];

/** How much a species wants the suet cage: 2 for a woodpecker (it takes
 * the cage whenever no other woodpecker has it), 1 for the other birds
 * known to eat suet (nuthatches, the creeper, chickadees, the titmouse,
 * the Carolina wren, the starling: they take it when it is free), 0 for
 * everything else, which keeps to the seed. */
export function suetAppeal(species_sci: string): 0 | 1 | 2 {
  const genus = species_sci.split(" ")[0];
  return SUET_FIRST.includes(genus) ? 2 : SUET_ALSO.includes(genus) ? 1 : 0;
}

// Who walks (#794, ducks in #799). A turkey, a pheasant or a duck heard by
// the Aviary does not fly up to a shelf: it has a model of its own
// (tools/blender/gamebird.py, one script in three shapes) and comes in on
// foot to feed on the ground under the feeder. By genus. Other ground birds
// (grouse, quail) and the long-necked waterfowl (geese, swans) stay on the
// songbird until they have a shape.
export type GroundKind = "turkey" | "pheasant" | "duck";

const DUCKS = [
  "Anas", "Mareca", "Spatula", "Aix", "Aythya", "Bucephala", "Lophodytes", "Mergus",
  "Clangula", "Oxyura", "Melanitta", "Histrionicus", "Somateria",
];

const GROUND_KINDS: Readonly<Record<string, GroundKind>> = {
  Meleagris: "turkey",
  Phasianus: "pheasant",
  ...Object.fromEntries(DUCKS.map((genus) => [genus, "duck" as const])),
};

/** Which ground bird a species is drawn as, or null for a bird that flies
 * to the feeder like any other. */
export function groundKind(species_sci: string): GroundKind | null {
  return GROUND_KINDS[species_sci.split(" ")[0]] ?? null;
}

/** Every species with its own look, for the demo's cast. */
export const DRESSED_SPECIES: readonly string[] = LOOK_ENTRIES.map((e) => e.species_sci);
