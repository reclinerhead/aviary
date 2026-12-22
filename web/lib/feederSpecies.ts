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

export const DOWNY = "Dryobates pubescens";
export const FLICKER = "Colaptes auratus";
export const HAIRY = "Dryobates villosus";
export const JUNCO = "Junco hyemalis";
export const PILEATED = "Dryocopus pileatus";
export const RED_BELLIED = "Melanerpes carolinus";

const HEX = /^#[0-9a-f]{6}$/i;

/** A paint file's name: a PNG directly in public/models/, nothing else. */
const PAINT_FILE = /^[a-z0-9-]+\.png$/;

/** The first form uses the species row as its fallback. Other forms can
 * override colours and add or remove marks. Only explicit pairs can visit
 * together. Labels come straight from the paint list. */
type PaintForm = {
  paint: string;
  /** How often this form visits, against the species' others (#878).
   * None is 1, so forms with no weights are equally likely. */
  weight?: number;
  colors?: SpeciesLook["colors"];
  marks?: Partial<Record<Mark, string | null>>;
};
type PaintEntry = string | { forms: Record<string, PaintForm>; companions?: boolean };
const paintings: Record<string, PaintEntry> = paintTable;
const defaults = new Map<string, string>();
const choices = new Map<string, readonly string[]>();
const weights = new Map<string, readonly number[]>();
const files = new Set<string>();

/** A species has at most this many painted forms (#878). */
export const MAX_FORMS = 4;

for (const [sci, row] of Object.entries(paintings)) {
  if (typeof row === "string") {
    if (PAINT_FILE.test(row)) {
      defaults.set(sci, row);
      files.add(row);
    }
    continue;
  }
  const labels = Object.keys(row.forms)
    .filter((label) => PAINT_FILE.test(row.forms[label].paint))
    .slice(0, MAX_FORMS);
  if (!labels.length) continue;
  defaults.set(sci, row.forms[labels[0]].paint);
  if (labels.length > 1) {
    choices.set(sci, labels);
    weights.set(
      sci,
      labels.map((label) => {
        const w = row.forms[label].weight;
        return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : 1;
      }),
    );
  }
  for (const label of labels) files.add(row.forms[label].paint);
}

export function plumageChoices(sci: string): readonly string[] | undefined {
  return choices.get(sci);
}

/** Each choice's weight (#878), in the order of plumageChoices(). */
export function plumageWeights(sci: string): readonly number[] | undefined {
  return weights.get(sci);
}

export function allowsCompanion(sci: string): boolean {
  const row = paintings[sci];
  return typeof row === "object" && row.companions === true;
}

/** Include a fly-by at the camera in the same limit as the feeder. */
export function singleVisitor(sci: string): boolean {
  return choices.has(sci) && !allowsCompanion(sci);
}

export const PAINTS: ReadonlyMap<string, string> = defaults;
export const PAINT_FILES = [...files];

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
  const paint = PAINTS.get(entry.species_sci);
  if (paint) look.paint = paint;
  return look;
}

const LOOKS: ReadonlyMap<string, SpeciesLook> = new Map(LOOK_ENTRIES.map((e) => [e.species_sci, lookFrom(e)]));

/** The look for a species, by scientific name (the bird record's key). */
export function speciesLook(species_sci: string, plumage?: string): SpeciesLook {
  const base = LOOKS.get(species_sci) ?? PLAIN_LOOK;
  const row = paintings[species_sci];
  if (!plumage || typeof row !== "object" || !choices.get(species_sci)?.includes(plumage)) return base;
  const form = row.forms[plumage];
  const colors = { ...base.colors };
  const marks = { ...base.marks };
  for (const region of REGIONS) {
    const color = form.colors?.[region];
    if (color && HEX.test(color)) colors[region] = color;
  }
  for (const mark of MARKS) {
    const color = form.marks?.[mark];
    if (color === null) delete marks[mark];
    else if (color && HEX.test(color)) marks[mark] = color;
  }
  return { ...base, paint: form.paint, colors, marks };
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
export type FlyShape = "hawk" | "falcon" | "owl" | "goose" | "crane" | "heron" | "accipiter";
export type FlyStyle = "soar" | "dash" | "glide" | "skein" | "line" | "flap" | "dart";

/** How a soaring bird carries itself (#905): a buteo circles on wings
 * held a little up, an eagle's are flat as a plank, a vulture's are in a
 * deep V and it teeters, a harrier rocks low on a V, an osprey's are
 * crooked like a gull's, and a hawk of the woods flaps, flaps and glides.
 * The numbers are in lib/feederFlyover.ts (`MANNERS`). */
export type SoarManner = "buteo" | "eagle" | "vulture" | "harrier" | "osprey" | "accipiter";

export type FlyKind = {
  shape: FlyShape;
  style: FlyStyle;
  /** Wingspan, scene units. */
  span: number;
  /** How many fly together: the fewest and the most. */
  flock: readonly [number, number];
  neck?: Region;
  /** A soaring bird's own way of doing it; a buteo's when it names none. */
  manner?: SoarManner;
};

const fly = (
  shape: FlyShape,
  style: FlyStyle,
  span: number,
  flock: readonly [number, number] = [1, 1],
  neck?: Region,
): FlyKind => ({ shape, style, span, flock, ...(neck ? { neck } : {}) });

const soar = (span: number, manner: SoarManner): FlyKind => ({ ...fly("hawk", "soar", span), manner });

const SWALLOWS = ["Hirundo", "Tachycineta", "Petrochelidon", "Stelgidopteryx", "Riparia", "Progne"];
const SHOREBIRDS = ["Charadrius", "Tringa", "Calidris", "Actitis", "Limosa", "Numenius", "Pluvialis", "Bartramia", "Gallinago", "Scolopax"];

const FLY_KINDS: Readonly<Record<string, FlyKind>> = {
  // Birds of prey.
  Buteo: soar(2.4, "buteo"),
  Haliaeetus: soar(3.0, "eagle"),
  Aquila: soar(3.0, "eagle"),
  Pandion: soar(2.6, "osprey"),
  Circus: soar(2.3, "harrier"),
  Cathartes: soar(3.0, "vulture"),
  Coragyps: soar(2.8, "eagle"),
  Accipiter: soar(1.7, "accipiter"),
  Astur: soar(1.9, "accipiter"),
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
  // A species with a model of its own (#909): the Cooper's Hawk is the
  // accipiter, long-tailed and painted, flown in its genus' manner. Its
  // genus keeps the plain hawk.
  Accipiter_cooperii: { ...soar(1.7, "accipiter"), shape: "accipiter" },
};

/** How a species crosses the sky, or null for a bird that comes to the
 * feeder (or the ground under it) like any other. A species entry
 * (genus_species) wins over its genus: a Snow Goose's neck is white. */
export function flyKind(species_sci: string): FlyKind | null {
  const [genus, species] = species_sci.split(" ");
  return FLY_KINDS[`${genus}_${species}`] ?? FLY_KINDS[genus] ?? null;
}

/** The shapes, for the stage's models. */
export const FLY_SHAPES: readonly FlyShape[] = ["hawk", "falcon", "owl", "goose", "crane", "heron", "accipiter"];

/** The shapes painted all over from an atlas of their own (#909), where the
 * other fliers are dressed in flat colours. Their species may be on the
 * paint list; no other flier's may. */
export const PAINTED_SHAPES: readonly FlyShape[] = ["accipiter"];

/** Whether a species' painting is laid out for the songbird. One made for a
 * model of its own (a duck or a painted flier) fits no other model, so a scene that
 * draws every species on the songbird leaves it in its flat colours. */
export function paintFitsSongbird(species_sci: string): boolean {
  return !groundKind(species_sci) && !flyKind(species_sci);
}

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
