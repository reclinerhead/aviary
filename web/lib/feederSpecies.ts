// How each species wears the one songbird (#725). The model
// (tools/blender/bird.py) is a single body whose regions are named
// materials; a species is a colour per region, a size, and whether it has a
// crest. So a new species is a row here, not a new model. A bird with no
// row is the plain brown bird, which is honest: it is "a bird".
//
// Flat colours on purpose. The look is low-poly and recognizable, not a
// plate from a field guide.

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

const WHITE = "#f3f1ea";
const BLACK = "#1c1b1e";

const LOOKS: Record<string, SpeciesLook> = {
  // Blue Jay
  "Cyanocitta cristata": {
    crest: true,
    size: 1.25,
    colors: {
      back: "#3f6fd0", crown: "#3f6fd0", crest: "#3567c9", cheek: WHITE,
      throat: BLACK, breast: "#dfe3ea", belly: WHITE, wing: "#2f7fe0",
      wingtip: "#1d4fa8", tail: "#2a6bd6", tailtip: WHITE, beak: BLACK,
      leg: "#2a2a2e",
    },
  },
  // Northern Cardinal
  "Cardinalis cardinalis": {
    crest: true,
    size: 1.15,
    colors: {
      back: "#c4202b", crown: "#d8232f", crest: "#d8232f", cheek: "#d8232f",
      throat: BLACK, breast: "#e02c35", belly: "#d42a33", wing: "#a81e28",
      wingtip: "#8a1a24", tail: "#a81e28", tailtip: "#8a1a24",
      beak: "#f0762a", leg: "#7a4a3a",
    },
  },
  // Black-capped Chickadee
  "Poecile atricapillus": {
    size: 0.85,
    colors: {
      back: "#8a8f96", crown: BLACK, cheek: WHITE, throat: BLACK,
      breast: WHITE, belly: "#eadcc4", wing: "#6d727a", wingtip: "#4a4e55",
      tail: "#5a5f67", tailtip: "#4a4e55", beak: BLACK, leg: "#4a4e55",
    },
  },
  // Tufted Titmouse
  "Baeolophus bicolor": {
    crest: true,
    size: 0.92,
    colors: {
      back: "#8b929c", crown: "#7d848e", crest: "#737a85", cheek: WHITE,
      throat: WHITE, breast: WHITE, belly: "#e9c9a4", wing: "#727983",
      wingtip: "#5b616a", tail: "#6b727c", tailtip: "#5b616a", beak: BLACK,
      leg: "#555a62",
    },
  },
  // Dark-eyed Junco
  "Junco hyemalis": {
    size: 0.9,
    colors: {
      back: "#4d5057", crown: "#43464d", cheek: "#4d5057", throat: "#4d5057",
      breast: "#565960", belly: WHITE, wing: "#474a51", wingtip: "#3a3d43",
      tail: "#3a3d43", tailtip: WHITE, beak: "#e8b9b0", leg: "#b98a80",
    },
  },
  // American Goldfinch (winter)
  "Spinus tristis": {
    size: 0.85,
    colors: {
      back: "#a89a5c", crown: "#b3a55f", cheek: "#c9b962", throat: "#d6c65c",
      breast: "#cdbf7a", belly: "#e6e0c8", wing: BLACK, wingtip: "#2b2a2c",
      tail: BLACK, tailtip: WHITE, beak: "#c98f5a", leg: "#b98a6a",
    },
  },
  // House Finch
  "Haemorhous mexicanus": {
    size: 0.92,
    colors: {
      back: "#8a6f5c", crown: "#c8323c", cheek: "#b9545a", throat: "#cf3640",
      breast: "#cc4a50", belly: "#d9cdbf", wing: "#6e5a4b", wingtip: "#57473b",
      tail: "#5f4e41", tailtip: "#57473b", beak: "#8d8478",
    },
  },
  // House Sparrow
  "Passer domesticus": {
    colors: {
      back: "#9a6a3c", crown: "#7d8087", cheek: "#d9d4c8", throat: BLACK,
      breast: "#b9b3a6", belly: "#cfc9bc", wing: "#8a5a30", wingtip: "#5e4128",
      tail: "#6b5038", tailtip: "#5e4128", beak: "#2e2b2a",
    },
  },
  // White-breasted Nuthatch
  "Sitta carolinensis": {
    size: 0.95,
    colors: {
      back: "#7f8ea3", crown: BLACK, cheek: WHITE, throat: WHITE,
      breast: WHITE, belly: "#e8d2c0", wing: "#6b7a90", wingtip: "#3d4654",
      tail: "#4a5466", tailtip: WHITE, beak: "#3a3d45", leg: "#4a4e55",
    },
  },
  // American Robin
  "Turdus migratorius": {
    size: 1.2,
    colors: {
      back: "#6b6660", crown: "#3a3836", cheek: "#3f3d3b", throat: "#e9e5dc",
      breast: "#d9632a", belly: "#d9632a", wing: "#5c5853", wingtip: "#494642",
      tail: "#44413e", tailtip: "#494642", beak: "#e0b030", leg: "#8a6a4a",
    },
  },
  // Mourning Dove
  "Zenaida macroura": {
    size: 1.25,
    colors: {
      back: "#a8947c", crown: "#b6a48e", cheek: "#c7b49c", throat: "#d2c0a8",
      breast: "#cfb7a0", belly: "#dccab4", wing: "#96836c", wingtip: "#6d5f50",
      tail: "#8b7a66", tailtip: WHITE, beak: "#3a3532", leg: "#c0564a",
    },
  },
  // Downy Woodpecker
  "Dryobates pubescens": {
    size: 0.95,
    colors: {
      back: WHITE, crown: BLACK, crest: "#d8232f", cheek: WHITE, throat: WHITE,
      breast: WHITE, belly: WHITE, wing: BLACK, wingtip: "#3a3a3e",
      tail: BLACK, tailtip: WHITE, beak: "#4a4a50", leg: "#55585e",
    },
  },
  // Hairy Woodpecker
  "Dryobates villosus": {
    size: 1.15,
    colors: {
      back: WHITE, crown: BLACK, cheek: WHITE, throat: WHITE, breast: WHITE,
      belly: WHITE, wing: BLACK, wingtip: "#3a3a3e", tail: BLACK,
      tailtip: WHITE, beak: "#4a4a50", leg: "#55585e",
    },
  },
  // Red-bellied Woodpecker
  "Melanerpes carolinus": {
    size: 1.2,
    colors: {
      back: "#55565a", crown: "#e0402e", cheek: "#d8cdbd", throat: "#d8cdbd",
      breast: "#d5c9b8", belly: "#dcc9b4", wing: "#3d3e42", wingtip: "#d9d6cf",
      tail: BLACK, tailtip: WHITE, beak: "#3a3a3e", leg: "#55585e",
    },
  },
  // European Starling
  "Sturnus vulgaris": {
    size: 1.1,
    colors: {
      back: "#2e2a3a", crown: "#2a3338", cheek: "#2a3338", throat: "#33293d",
      breast: "#2f3440", belly: "#3a3a44", wing: "#4a3f33", wingtip: "#2a2622",
      tail: "#2a2622", tailtip: "#4a3f33", beak: "#d9b840", leg: "#a8624a",
    },
  },
  // American Crow
  "Corvus brachyrhynchos": {
    size: 1.45,
    colors: {
      back: BLACK, crown: BLACK, cheek: "#222126", throat: BLACK,
      breast: "#222126", belly: BLACK, wing: "#26252b", wingtip: BLACK,
      tail: BLACK, tailtip: BLACK, beak: "#121114", leg: "#121114",
    },
  },
  // American Tree Sparrow
  "Spizelloides arborea": {
    size: 0.92,
    colors: {
      back: "#9a6f48", crown: "#a8552e", cheek: "#b3b3b0", throat: "#bfbfbc",
      breast: "#c4c2bc", belly: "#dcd6c8", wing: "#8a5f3c", wingtip: "#5f452e",
      tail: "#6b5038", tailtip: "#5f452e", beak: "#d9b24a",
    },
  },
  // Carolina Wren
  "Thryothorus ludovicianus": {
    size: 0.88,
    colors: {
      back: "#9a5a2c", crown: "#8f5228", cheek: WHITE, throat: WHITE,
      breast: "#dba869", belly: "#e2b77c", wing: "#864c24", wingtip: "#6b3d1e",
      tail: "#7a4520", tailtip: "#6b3d1e", beak: "#5a4a3a",
    },
  },
  // Eastern Bluebird
  "Sialia sialis": {
    colors: {
      back: "#3f73c9", crown: "#3f73c9", cheek: "#4a7ccc", throat: "#d07a3c",
      breast: "#d07a3c", belly: WHITE, wing: "#356bc4", wingtip: "#27508f",
      tail: "#2f62b8", tailtip: "#27508f", beak: BLACK, leg: "#2a2a2e",
    },
  },
  // Cedar Waxwing
  "Bombycilla cedrorum": {
    crest: true,
    colors: {
      back: "#9a7c5c", crown: "#b08a62", crest: "#b08a62", cheek: BLACK,
      throat: "#6b5440", breast: "#b9976c", belly: "#dccf7a", wing: "#7f858e",
      wingtip: "#4f545c", tail: "#5f646c", tailtip: "#f0d030", beak: BLACK,
      leg: BLACK,
    },
  },
};

/** The look for a species, by scientific name (the bird record's key). */
export function speciesLook(species_sci: string): SpeciesLook {
  return LOOKS[species_sci] ?? PLAIN_LOOK;
}

/** Every species with its own look, for the demo's cast. */
export const DRESSED_SPECIES: readonly string[] = Object.keys(LOOKS);
