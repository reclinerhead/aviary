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
import paintTable from "../data/feeder-paint.json";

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
  "frontlet",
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
  /** Its painted texture (#867): a file in public/models/, from
   * data/feeder-paint.json. Drawn over the feather regions in place of
   * the colours and marks, which stay as the fallback. */
  paint?: string;
  /** Every painted variant (#869), the first being `paint`. A visiting
   * bird wears one of them, by weight: see pickPaint(). */
  paints?: readonly PaintVariant[];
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

/** A paint file's name: a PNG directly in public/models/, nothing else. */
const PAINT_FILE = /^[a-z0-9-]+\.png$/;

/** One painted plumage of a species: its file, and how often a visiting
 * bird wears it, against the species' other variants. */
export type PaintVariant = { file: string; weight: number };

/** A species has at most this many painted variants (#869). */
export const MAX_PAINT_VARIANTS = 3;

/** One line of data/feeder-paint.json as variants: a file name alone is
 * one variant; a list is up to three of `{ file, weight }`. Anything that
 * is not a plain PNG file name is dropped, as is a weight that is not a
 * positive number (a missing weight is 1). */
function paintVariants(row: unknown): PaintVariant[] {
  const rows = typeof row === "string" ? [{ file: row }] : Array.isArray(row) ? row : [];
  const variants: PaintVariant[] = [];
  for (const r of rows as { file?: unknown; weight?: unknown }[]) {
    if (!r || typeof r.file !== "string" || !PAINT_FILE.test(r.file)) continue;
    const weight = r.weight === undefined ? 1 : r.weight;
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) continue;
    variants.push({ file: r.file, weight });
  }
  return variants.slice(0, MAX_PAINT_VARIANTS);
}

/** The painted songbirds (#867): scientific name to its texture files,
 * from data/feeder-paint.json. A new painted species is its PNG and one
 * line there. A species may have up to three variants (#869): a male, a
 * female, a regional form. The first listed is the one the looks sheet
 * and the species page show. */
export const PAINTS: ReadonlyMap<string, readonly PaintVariant[]> = new Map(
  Object.entries(paintTable as Record<string, unknown>)
    .map(([species, row]) => [species, paintVariants(row)] as const)
    .filter(([, variants]) => variants.length > 0),
);

/** Each paint file once, for the stage to fetch. */
export const PAINT_FILES: readonly string[] = [...new Set([...PAINTS.values()].flatMap((v) => v.map((x) => x.file)))];

/** The file one bird of this look wears (#869). `at` is that bird's own
 * number in [0, 1), fixed for its visit, so it keeps its plumage while it
 * is here and a replay shows the same bird. Variants turn up in
 * proportion to their weights; a look with one is always that one. */
export function pickPaint(look: SpeciesLook, at: number): string | undefined {
  const variants = look.paints;
  if (!variants || variants.length < 2) return look.paint;
  const total = variants.reduce((sum, v) => sum + v.weight, 0);
  let left = Math.min(Math.max(at, 0), 1) * total;
  for (const v of variants) {
    left -= v.weight;
    if (left < 0) return v.file;
  }
  return variants[variants.length - 1].file;
}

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
  const look: SpeciesLook = { colors, marks, crest: entry.crest === true, size: Number.isFinite(entry.size) ? entry.size : 1 };
  const paints = PAINTS.get(entry.species_sci);
  if (paints) {
    look.paint = paints[0].file;
    look.paints = paints;
  }
  return look;
}

const LOOKS: ReadonlyMap<string, SpeciesLook> = new Map(LOOK_ENTRIES.map((e) => [e.species_sci, lookFrom(e)]));

/** The look for a species, by scientific name (the bird record's key). */
export function speciesLook(species_sci: string): SpeciesLook {
  return LOOKS.get(species_sci) ?? PLAIN_LOOK;
}

/** The species this box has heard that the table has no look for yet
 * (#829): the plain brown bird at the feeder until the next looks run.
 * Takes the life list's (sci, common) rows; answers them sorted by common
 * name, each once. */
export function speciesWithoutLooks(
  heard: readonly { species_sci: string; species_common: string | null }[],
): { species_sci: string; species_common: string }[] {
  const missing = new Map<string, string>();
  for (const { species_sci, species_common } of heard) {
    const sci = species_sci.trim();
    if (!sci || LOOKS.has(sci) || missing.has(sci)) continue;
    missing.set(sci, species_common?.trim() || sci);
  }
  return [...missing]
    .map(([species_sci, species_common]) => ({ species_sci, species_common }))
    .sort((a, b) => a.species_common.localeCompare(b.species_common));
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
// (grouse, quail) stay on the songbird until they have a shape; geese and
// swans fly over (#803, below).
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

// Who flies over (#803). A hawk, a skein of geese or a heron heard by the
// Aviary is a bird passing over the yard, not one coming down to it: it is
// drawn crossing the sky above the feeder, once, and never takes a perch.
// By genus, like the ground birds. Each has a shape (a model of its own,
// tools/blender/flier.py), a way of flying, a wingspan in scene units (a
// songbird is drawn about 1.2 across, and a
// bird overhead is drawn smaller than life beside it: it is high and far), and how many fly together.
//
//   soar     circles on still wings as it drifts across: the buteos,
//            eagles, the osprey, the vultures, and a hawk of the woods
//            (an accipiter) flap-flap-gliding between circles
//   dash     fast and straight on quick wingbeats: falcons, shorebirds,
//            the kingfisher
//   glide    slow and quiet, low over the yard, deep soft beats: owls
//   skein    a V that holds its shape, honking: geese
//   line     a loose line, slow deep beats: swans, cranes
//   flap     one bird on steady beats: herons, gulls, terns, the loon
//   dart     a few birds twisting and swooping after insects: swallows,
//            martins, swifts, the nighthawk
//
// `neck` is the region a long neck is painted from (the models' own `neck`
// material): the black of a Canada Goose's crown, a swan's white throat.
export type FlyShape = "hawk" | "falcon" | "owl" | "goose" | "crane" | "heron";
export type FlyStyle = "soar" | "dash" | "glide" | "skein" | "line" | "flap" | "dart";

export type FlyKind = {
  shape: FlyShape;
  style: FlyStyle;
  /** Wingspan, scene units. */
  span: number;
  /** How many fly together: the fewest and the most. */
  flock: readonly [number, number];
  neck?: Region;
};

const fly = (
  shape: FlyShape,
  style: FlyStyle,
  span: number,
  flock: readonly [number, number] = [1, 1],
  neck?: Region,
): FlyKind => ({ shape, style, span, flock, ...(neck ? { neck } : {}) });

const SWALLOWS = ["Hirundo", "Tachycineta", "Petrochelidon", "Stelgidopteryx", "Riparia", "Progne"];
const SHOREBIRDS = ["Charadrius", "Tringa", "Calidris", "Actitis", "Limosa", "Numenius", "Pluvialis", "Bartramia", "Gallinago", "Scolopax"];

const FLY_KINDS: Readonly<Record<string, FlyKind>> = {
  // Birds of prey.
  Buteo: fly("hawk", "soar", 2.4),
  Haliaeetus: fly("hawk", "soar", 3.0),
  Aquila: fly("hawk", "soar", 3.0),
  Pandion: fly("hawk", "soar", 2.6),
  Circus: fly("hawk", "soar", 2.3),
  Cathartes: fly("hawk", "soar", 3.0),
  Coragyps: fly("hawk", "soar", 2.8),
  Accipiter: fly("hawk", "soar", 1.7),
  Astur: fly("hawk", "soar", 1.9),
  Falco: fly("falcon", "dash", 1.4),
  // Owls.
  Strix: fly("owl", "glide", 2.1),
  Bubo: fly("owl", "glide", 2.4),
  Tyto: fly("owl", "glide", 2.0),
  Asio: fly("owl", "glide", 1.9),
  Megascops: fly("owl", "glide", 1.2),
  Aegolius: fly("owl", "glide", 1.0),
  // Geese, swans, cranes, the loon, cormorants.
  Branta: fly("goose", "skein", 2.6, [5, 9], "crown"),
  Anser: fly("goose", "skein", 2.6, [5, 9], "crown"),
  Chen: fly("goose", "skein", 2.4, [5, 9], "crown"),
  Anser_caerulescens: fly("goose", "skein", 2.4, [5, 9], "throat"),
  Cygnus: fly("goose", "line", 3.0, [2, 4], "throat"),
  Antigone: fly("crane", "line", 3.0, [2, 4], "breast"),
  Grus: fly("crane", "line", 3.0, [2, 4], "breast"),
  Gavia: fly("goose", "flap", 2.2, [1, 1], "crown"),
  Phalacrocorax: fly("goose", "skein", 2.2, [3, 7], "back"),
  Nannopterum: fly("goose", "skein", 2.2, [3, 7], "back"),
  // Herons and egrets.
  Ardea: fly("heron", "flap", 2.7, [1, 1], "breast"),
  Egretta: fly("heron", "flap", 2.0, [1, 1], "throat"),
  Nycticorax: fly("heron", "flap", 2.0, [1, 1], "breast"),
  Butorides: fly("heron", "flap", 1.4, [1, 1], "breast"),
  Botaurus: fly("heron", "flap", 2.0, [1, 1], "breast"),
  // Gulls and terns.
  Larus: fly("falcon", "flap", 2.4, [1, 3]),
  Leucophaeus: fly("falcon", "flap", 1.9, [1, 3]),
  Hydroprogne: fly("falcon", "flap", 2.1, [1, 2]),
  Sterna: fly("falcon", "flap", 1.7, [1, 2]),
  // The aerial insect-eaters.
  ...Object.fromEntries(SWALLOWS.map((genus) => [genus, fly("falcon", "dart", 0.85, [2, 4])])),
  Chaetura: fly("falcon", "dart", 0.8, [2, 4]),
  Chordeiles: fly("falcon", "dart", 1.2, [1, 2]),
  // Shorebirds and the kingfisher, calling as they go over.
  ...Object.fromEntries(SHOREBIRDS.map((genus) => [genus, fly("falcon", "dash", 1.0, [1, 4])])),
  Megaceryle: fly("falcon", "dash", 1.2),
};

/** How a species crosses the sky, or null for a bird that comes to the
 * feeder (or the ground under it) like any other. A species entry
 * (genus_species) wins over its genus: a Snow Goose's neck is white. */
export function flyKind(species_sci: string): FlyKind | null {
  const [genus, species] = species_sci.split(" ");
  return FLY_KINDS[`${genus}_${species}`] ?? FLY_KINDS[genus] ?? null;
}

/** The shapes, for the stage's models. */
export const FLY_SHAPES: readonly FlyShape[] = ["hawk", "falcon", "owl", "goose", "crane", "heron"];

// --- The bird on a species page (#812) ----------------------------------------

/** How a species is shown: perched on a branch like the feeder's songbirds,
 * standing on the ground like its turkeys and ducks, or in the air like the
 * hawks and geese that only ever pass over it. */
export type BirdShow =
  | { kind: "perch" }
  | { kind: "ground"; ground: GroundKind }
  | { kind: "flier"; fly: FlyKind };

/** The same choice the feeder makes, by genus: a bird that walks under the
 * feeder stands here, one that flies over flies here, and the rest perch. */
export function birdShow(species_sci: string): BirdShow {
  const ground = groundKind(species_sci);
  if (ground) return { kind: "ground", ground };
  const fly = flyKind(species_sci);
  if (fly) return { kind: "flier", fly };
  return { kind: "perch" };
}
