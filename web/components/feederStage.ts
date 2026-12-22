// The feeder scene's drawing (#725): three.js, and nothing React. The stage
// is told who arrives, who sings and who leaves (components/FeederScene.tsx
// decides that from the bus, with lib/feeder.ts); it owns how that looks.
//
// The bird is tools/blender/bird.py's rigid parts, animated here in code by
// turning each part about its joint: there is no armature and no keyframe
// anywhere. The model faces +Z with its left wing toward +X, wings spread.
//
// The look is low-poly and flat-shaded, drawn smooth at the screen's own
// resolution. `retroRows` is the issue's other idea, kept behind ?retro: the
// scene renders at that many rows and the canvas is scaled up unsmoothed.

import * as THREE from "three";
import { glideCamera } from "@/lib/feederCamera";
import { woodpeckerFold, wingExtension, woodpeckerPose } from "@/lib/woodpecker";
import { nameplate, sparePerch, visitPlumage } from "@/lib/feederPair";
import { cloneBird, crestPitch, juncoFlick, looksOut } from "@/lib/songbird";
import { poseTurkey, strutRest, STRUT_EASE_S, STRUT_S } from "@/lib/turkey";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  BEAK_MAX_RAD,
  CAGE_SIZE,
  PECK_EACH_S,
  PECK_LEAN_S,
  SEED_BACK_S,
  SEED_KNOCK_CHANCE,
  TAP_PUSH_BIG,
  seedFlight,
  snowBack,
  swingStep,
  tapPush,
  TAP_MIN_RADIUS,
  type Swing,
  type Vec3,
  CAGE_THICK,
  GROUND_SHAPES,
  GROUND_WANDER,
  SUET_HOLDS,
  SUET_PERCH,
  beakAt,
  focusFrame,
  lookFrame,
  type Frame,
  lookPan,
  stackLabels,
  type LabelBox,
  lookWheel,
  lookZoomMax,
  overFloor,
  LOOK_ZOOM_HOLD_S,
  LOOK_ZOOM_BACK_RATE,
  groundAt,
  isGround,
  lerpAngle,
  nextPhase,
  nextSuetHold,
  OVERHEAD_EXIT_SHARE,
  overheadExit,
  peckPose,
  songMayStart,
  AFTER_SONG_PECK_S,
  perchAt,
  perchLayout,
  seedScatter,
  sceneFrame,
  tappedBird,
  strideLength,
  walkPose,
  type BirdPhase,
  type FeederBird,
  type GroundShape,
  type Overhead,
  type PerchLayout,
  type TapTarget,
} from "@/lib/feeder";
import type { Sky } from "@/lib/feederSky";
import { flyoverPose, planFlyover, swoopStage, type FlyPlan } from "@/lib/feederFlyover";
import {
  CRITTER_MODEL_URLS,
  CRITTER_MOUTH,
  critterPose,
  feedingAt,
  planFlee,
  planVisit,
  pouchScale,
  type CritterKind,
  type CritterPlan,
  type PostGeometry,
} from "@/lib/feederCritter";
import { fleePeek, peekPlace, peekPose, planPeek, type PeekEdge, type PeekPlan } from "@/lib/feederPeek";
import {
  SHIFT_S,
  SHIFT_WAIT_S,
  arrivalProgress,
  giveWay,
  halfTurn,
  landingTurn,
  veerBack,
  veerHeading,
  veerLeft,
} from "@/lib/feederGiveWay";
import { YardWind } from "./feederYardWind";
import { GROUND_SEED_BACK_S, groundScatter, nearestSeed, type GroundSeed } from "@/lib/feederGroundSeed";
import {
  FIREFLY_MAX,
  FLUTTER,
  LEAF_MAX,
  PETAL_MAX,
  STILL_AIR,
  airOn,
  butterflyAt,
  butterflyDue,
  butterflyPlan,
  fireflyAt,
  flutterAt,
  type Air,
  type ButterflyPlan,
  type ButterflyPose,
  type FlutterKind,
  type FlutterPose,
} from "@/lib/feederAir";
import {
  BUILT_IN_SEASONS,
  FEEDER_SNOW,
  SEASON_DAYS,
  partsThatSwitch,
  seasonsFrom,
  yardOn,
  type SeasonTable,
} from "@/lib/feederYard";
import {
  FAIR,
  cageBuffet,
  columnHeight,
  discThrough,
  isFreezing,
  skyUnder,
  visibility,
  type SceneWeather,
  type ThermometerScale,
} from "@/lib/feederWeather";
import {
  DRIFT_LEFT,
  DRIFT_SLIDE_S,
  driftShape,
  driftStart,
  driftStep,
  shedLevel,
  surfaceDrifts,
  type Drift,
} from "@/lib/feederSnow";
import {
  FLY_SHAPES,
  PAINTED_SHAPES,
  MARK_PREFIX,
  PAINT_FILES,
  REGIONS,
  flyKind,
  groundKind,
  speciesLook,
  singleVisitor,
  wingEdgeColor,
  type FlyShape,
  type GroundKind,
  type Mark,
  type Region,
  type SpeciesLook,
} from "@/lib/feederSpecies";

export const MODEL_URL = "/models/songbird.glb";
/** The ground birds (#794): tools/blender/gamebird.py's three shapes. */
export const GROUND_MODEL_URLS: Record<GroundKind, string> = {
  turkey: "/models/turkey.glb",
  pheasant: "/models/pheasant.glb",
  duck: "/models/duck.glb",
};
export const THERMOMETER_URL = "/models/thermometer.glb";
/** The modelled yard and its seasons (#918), fetched together. */
export const YARD_MODEL_URL = "/models/yard.glb";
export const YARD_SEASONS_URL = "/models/yard-seasons.json";
/** Whether the page draws the modelled yard without being asked. On since
 * its two files came (#920) and were looked at in the scene; `?yard=0`
 * shows the built-in yard, which is also what stands if they do not load. */
export const YARD_MODEL_ON = true;
/** How long the first frame waits for the modelled yard, in ms, so that the
 * yard does not change before the viewer's eyes. Past it the built-in yard
 * is drawn and the modelled one takes its place when it comes. */
export const YARD_WAIT_MS = 2000;
/** The birds that fly over (#803): tools/blender/flier.py's shapes. */
export const FLIER_MODEL_URLS: Record<FlyShape, string> = Object.fromEntries(
  FLY_SHAPES.map((shape) => [shape, `/models/flier-${shape}.glb`]),
) as Record<FlyShape, string>;

/** A song as the stage sees it: how open the beak is, frame by frame, and a
 * clock saying how far into it we are (the audio's own clock when the sound
 * is on, so beak and sound cannot drift). */
export type Song = {
  track: Float32Array;
  durationS: number;
  clock: () => number;
};

export type StageEvents = {
  /** A bird has landed, or finished a song: it is free to sing. */
  onPerched?: (species_sci: string) => void;
  /** A bird has left. `overhead`: it went out over the viewer's head
   * (#848), so it may yet look in at the camera (#850). */
  onGone?: (species_sci: string, overhead?: boolean, plumage?: string) => void;
  /** A pass over the yard (#803) has gone out of sight. */
  onFlownOver?: (species_sci: string) => void;
  /** Something on stage made a small sound (#782): the cage was pushed
   * this hard, or a beak or a seed ticked at this perch. */
  onSound?: (sound: StageSound) => void;
};

export type StageSound =
  | { kind: "clink"; push: number }
  | { kind: "tick"; what: "seed" | "peck" | "suet"; perch: number }
  /** A beak on the camera's glass (#850), this far left (-1) or right (1). */
  | { kind: "lens"; pan: number };

const FOV = 26;
/** The buttons never take more than this share of the frame (#860): on a
 * very short window the scene would otherwise shrink to a strip. */
const FLOOR_MAX_SHARE = 0.3;
/** How large a songbird of size 1 is drawn against its model (#798). The
 * feeder, its spacing and the camera's frames were all tuned by eye with
 * every bird at this size, so it is the size of the plain bird, and a
 * species' own size (0.8 to 1.5 in the looks table) is taken from there. */
const BIRD_DRAWN = 0.52;
const PERCH_Z = 0;
// The post the feeder stands on: half its width, and its depth. A squirrel
// climbs it (#826).
const POST_HALF = 0.1;
const POST_Z = -0.22;
// While a squirrel is here the camera holds at least this far either side
// of the post, and comes down to the ground this long before it runs in.
const CRITTER_FRAME_HALF_W = 2.0;
const CRITTER_LEAD_S = 1.4;
// With only a chipmunk here (#851) the camera holds less: the ground this
// far either side of the post, up to this height.
const CHIP_FRAME_HALF_W = 0.85;
const CHIP_FRAME_TOP = 0.62;
const FLY_IN_S = 2.7;
const FLY_OUT_S = 2.3;
/** A bird leaving over the viewer's head (#848) has further to come, and
 * the close pass is the part worth seeing, so it takes a little longer. */
const OVERHEAD_OUT_S = 2.6;
/** A special visitor's entrance (#759): longer, so it can be watched. */
const SWOOP_IN_S = 5.2;
const FOLD_S = 0.4;
// A full dip at the seed: how far the body tips forward, the head goes down
// and the tail comes up, radians.
export const PECK_BODY = 0.95;
export const PECK_HEAD = 0.68;
export const PECK_TAIL = 0.3;
// The shelf each row of birds stands on, and the seed scattered on it.
const SHELF_DEPTH = 0.62;
const SHELF_Z = 0.14;
const SEEDS_PER_PERCH = 16;
const SEED_COLORS = ["#2b2622", "#d9c08a", "#efe6d2"];
// The suet cage (#762) hangs just behind the plane the birds perch on. A
// bird on it holds a pose of its own: body stood nearly on end against the
// wire, head brought back level, tail pressed in as a prop, feet reaching
// forward. A peck there is a jab forward, not a dip down.
const CAGE_Z = -0.08;
const CLING_BODY = -1.12;
const CLING_HEAD = 0.95;
const CLING_TAIL = 0.42;
const CLING_LEGS = -0.85;
const CLING_YAW = 1.32;
/** A bird on a shelf turned to another: nearly side on to the viewer, so
 * the two plainly face each other (#788). */
const ATTEND_YAW = 1.4;
/** Its head cocked to listen, radians. */
const ATTEND_TILT = 0.38;
const CLING_PECK_BODY = 0.3;
const CLING_PECK_HEAD = 0.5;
// What sets the cage swinging (#768), as a push in radians a second for a
// bird of size 1: landing on it, letting go, changing grip, one bout of
// pecking; and how far a full gale leans it (#806: less than before, now
// that the wind also swings it, so lean and swing stay inside its limit).
const PUSH_LAND = 0.6;
const PUSH_LEAVE = 0.5;
const PUSH_GRIP = 0.4;
const PUSH_PECK = 0.09;
const WIND_LEAN = 0.06;
// Seeds in the air at once (#767). More knocked than this simply stay put.
const LOOSE_SEEDS = 10;
// A knocked seed lands on the ground and lies there this long, seconds; at
// most this many lie there at once, the oldest taken first (#835).
const FALLEN_S = 180;
const FALLEN_MAX = 40;
// A bird shaken off the cage by a hard tap (#769) hovers beside it this
// long, this far out, then takes hold again.
const FLUTTER_S = 1.4;
/** How fast a bird leaving the cage turns upright, per second (#777). */
const RIGHTING_RATE = 9;
const FLUTTER_OUT = 0.3;
// A tap on a shelf (#771) knocks off up to this many seeds within this
// reach of the finger.
const TAP_SEEDS = 3;
const TAP_SEED_REACH = 0.24;
// The clumps of snow that fall from the thermometer (#770), and how many
// can be in the air at once, counting those off the shelves (#786).
const SNOW_CLUMPS = 9;
const CLUMP_POOL = 28;
// Snow on the shelves (#786): how far either side of a perch stays open,
// and how far a full patch slides before it goes over the edge.
const DRIFT_CLEAR = 0.34;
const DRIFT_SLIDE = 0.17;
// The folded wing: swept back along the body and a little in toward the
// tail, stood on edge against the flank, and shortened and narrowed, since
// rigid plates cannot tuck the way feathers do.
export const FOLD_YAW = 1.70;
export const FOLD_ROLL = -1.77;
export const FOLD_SCALE = 0.69;
export const FOLD_CHORD = 0.73;
// What falls (#737). Flakes and drops live in a box that rides with the
// camera, each at a fixed place in it, wrapping round as it falls: nothing
// is ever spawned or thrown away.
const SNOW_MAX = 3600;
const RAIN_MAX = 900;
const FALL_BOX = { w: 28, h: 16, back: -14 };
const SNOW_FALL = 1.25;
const RAIN_FALL = 15;
// What drifts in the other seasons (#921) lives in the same box. Petals and
// leaves are shapes, not specks, so none comes nearer the viewer than just
// in front of the feeder, or nearer the camera than this.
const AIR_NEAR_Z = 0.8;
const AIR_CLEAR_OF_CAMERA = 5;
// And none is so far back as the far snow: they would be specks there.
const AIR_BACK = -9;
/** Leaves that lie on the ground by the post in fall, beside the ones on
 * the feeder. */
const LYING_GROUND = 40;
// The thermometer (#737) hangs beside the post, above the top shelf, which
// is the one birds take first and so the one the camera is most often on
// (#743): where, its foot's height over that shelf, its size against the
// model's, and how it is turned. Behind the plane the birds perch on, and
// clear of the post's own width.
/** The yard behind the feeder (#918): its materials by the names a season
 * table colours them by, the parts a table may show and hide, and the
 * table it wears. */
type Yard = {
  wind?: YardWind;
  group: THREE.Object3D;
  materials: Map<string, THREE.MeshLambertMaterial>;
  parts: Map<string, THREE.Object3D[]>;
  table: SeasonTable;
  /** The parts the table shows in some season: the ones that come and go. */
  switching: Set<string>;
};

// What of a modelled yard takes the birds' shadows: whatever reaches into
// the sun's shadow box round the feeder. The far trees never do.
const YARD_SHADOW_BOX = new THREE.Box3(new THREE.Vector3(-8, -1, -8), new THREE.Vector3(8, 10, 8));

const THERMO_AT = { x: -0.43, up: 0.12, z: -0.14 };
const THERMO_SIZE = 0.52;
const THERMO_YAW = 0.3;
const THERMO_ROLL = -0.07;
// Its parts in the order they are painted, back to front (see placeThermometer).
const THERMO_PARTS = ["board", "print", "tube", "bulb", "column", "glint", "snowcap"] as const;
const THERMO_COLORS: Record<string, string> = { snow: "#eef3f8" };

// A bird on the ground (#794). What differs between the shapes in how
// they move: how fast each walks in, units a second; how it carries its
// body, neck, head and tail at rest, radians; and how far it rolls from side to
// side as it walks (a duck waddles, #799). Their sizes are the models'
// own, in lib/feeder.ts (GROUND_SHAPES).
export const GROUND_BIRDS: Record<
  GroundKind,
  GroundShape & { pace: number; body: number; neck: number; head: number; tail: number; waddle: number }
> = {
  turkey: { ...GROUND_SHAPES.turkey, pace: 1.25, body: -0.05, neck: 0, head: 0, tail: -0.5, waddle: 0 },
  pheasant: { ...GROUND_SHAPES.pheasant, pace: 1.45, body: -0.1, neck: 0.05, head: 0, tail: 0.1, waddle: 0 },
  duck: { ...GROUND_SHAPES.duck, pace: 1.0, body: -0.17, neck: 0, head: 0.28, tail: 0.08, waddle: 0.11 },
};
// Walking, a ground bird is nearly side on to the viewer; standing, it is
// turned a little more toward them.
export const WALK_YAW = 1.4;
export const STAND_YAW = 1.12;
/** A stroll is slower than the walk in, and the walk off a little faster. */
const STROLL_PACE = 0.42;
const LEAVE_PACE = 1.2;
// A full dip to the snow: how far the body tips, the neck swings down and
// the head turns to bring the beak to the ground, radians.
export const GROUND_PECK = {
  turkey: { body: 0.82, neck: 1.5, head: -0.42 },
  pheasant: { body: 0.75, neck: 1.2, head: -0.2 },
  duck: { body: 0.55, neck: 0.8, head: -0.3 },
} as const;
/** What a bird on the ground has that a bird on the feeder does not. */
type Walker = {
  kind: GroundKind;
  neck: THREE.Object3D;
  /** The turkey's fanned tail, or null. */
  fan: THREE.Object3D | null;
  /** Where its spot is, and where it is walking to. */
  home: number;
  toX: number;
  /** Strolling to `toX` (it walks in and out whatever this says). */
  strolling: boolean;
  /** Seconds until the next stroll. */
  strollIn: number;
  /** Which way it last walked: the way it stands. */
  face: 1 | -1;
  /** Radians round the walk's turn, and how much of the walk shows (0 to
   * 1), so it eases into and out of its stride. */
  gait: number;
  moving: number;
  /** The fan: seconds into a strut, or -1; how far up it is, 0 to 1; and
   * seconds until the next strut. */
  strutT: number;
  strut: number;
  strutIn: number;
};

/** One bird of a pass over the yard (#803): its model and the parts that
 * move in flight. */
type Flier = {
  root: THREE.Group;
  body: THREE.Object3D;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  wings: [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
  materials: THREE.Material[];
  /** A swooping bird's own share of the front light (#905), or null. */
  front: { value: THREE.Color } | null;
};

/** A pass: one species crossing the sky, alone or as a flock. */
/** The squirrel at the post (#826): its visit, how far into it, and the
 * parts the stage turns. */
type Critter = {
  plan: CritterPlan;
  post: PostGeometry;
  t: number;
  root: THREE.Object3D;
  body: THREE.Object3D;
  head: THREE.Object3D;
  arms: [THREE.Object3D, THREE.Object3D];
  legs: [THREE.Object3D, THREE.Object3D];
  tail: [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  materials: THREE.Material[];
  /** The seed in its teeth (#835), and whether it was taking one last frame. */
  mouthful: THREE.Object3D;
  ate: boolean;
  /** It has been startled and is bolting (#838, #839): once is enough. */
  fled: boolean;
  /** A tap that came while it was in mid air: where the finger was. */
  shooed: number | null;
  /** The chipmunk's cheek pouches (#851), or none. */
  pouches: THREE.Object3D[];
};

type Pass = {
  bird: Overhead;
  plan: FlyPlan;
  t: number;
  birds: Flier[];
  label: HTMLDivElement;
  /** Its name has been shown: the label fades once the leader is gone. */
  seen: boolean;
};

type Parts = {
  body: THREE.Object3D;
  head: THREE.Object3D;
  beakUpper: THREE.Object3D;
  beakLower: THREE.Object3D;
  crest: THREE.Object3D;
  tail: THREE.Object3D;
  wingL1: THREE.Object3D;
  wingL2: THREE.Object3D;
  wingR1: THREE.Object3D;
  wingR2: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
};

type Flight = {
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  to: THREE.Vector3;
  durationS: number;
  /** A departure over the viewer's head (#848): where `to` is from the
   * camera, kept there each frame, since the camera moves as it leaves. */
  toFromEye?: THREE.Vector3;
  /** An arrival that lost the suet cage on its way in (#908) and is
   * bending over to a shelf perch: how far back its first landing place is
   * from `to`, the stretch of the path (0 to 1) the bend takes, and the
   * bird's heading, which comes round to a bent path's by degrees. */
  veer?: { back: THREE.Vector3; from: number; to: number; heading: number };
  /** An arrival's turn from its heading round to the way its perch faces,
   * radians (#908, `landingTurn()`). */
  turn?: number;
};

// The extra bird has no record, song, or bus events of its own.
const COMPANION = "@companion";

type Actor = {
  key: string;
  plumage?: string;
  bird: FeederBird;
  root: THREE.Group;
  parts: Parts;
  bodyRestY: number;
  size: number;
  phase: BirdPhase;
  /** Seconds in the current phase; negative while waiting to take off. */
  t: number;
  flight: Flight | null;
  /** It came in on the long swoop: wings set for most of the approach. */
  swoop: boolean;
  fold: number;
  flap: number;
  yaw: number;
  headYaw: number;
  headYawTo: number;
  headTilt: number;
  headTiltTo: number;
  lookIn: number;
  hopIn: number;
  hop: number;
  /** Seconds until the next bout at the seed; seconds into this one, or -1. */
  peckIn: number;
  peckT: number;
  pecks: number;
  /** A bout finished since its last song, and seconds perched since that
   * song ended (#841): a bird eats between two songs. */
  fed: boolean;
  sinceSong: number;
  dip: number;
  /** On the suet cage: how far into the clinging pose (0 to 1), which hold,
   * seconds until the next, and where the feet and the roll are now. */
  cling: number;
  glance: number;
  hold: number;
  holdIn: number;
  roll: number;
  /** Its feet from the cage's middle, as the cage sees them (so the bird
   * swings with it), or null when it is not holding on; and the cage's
   * swing, added to its roll. */
  grip: { x: number; y: number } | null;
  sway: number;
  /** Seconds left of hovering beside the cage after being shaken off. */
  flutter: number;
  /** Seconds into this bout of pecking at which a seed goes over the edge,
   * or -1. */
  knockAt: number;
  /** The beak is down on the seed: one tick per jab (#782). */
  struck: boolean;
  /** A short flight from the cage down to a shelf perch, and seconds into
   * it (negative while waiting to go). */
  shift: Flight | null;
  shiftT: number;
  beak: number;
  song: Song | null;
  /** The bird it has turned to listen to, or sing to (#788), or null. */
  attend: string | null;
  seed: number;
  label: HTMLDivElement;
  /** The label's size on screen, measured once (0: not yet), and how far
   * it has stepped off its place to clear a neighbour's (#832). */
  labelW: number;
  labelH: number;
  labelDy: number;
  materials: THREE.Material[];
  /** Set for a bird on the ground (#794), which walks; null for the rest. */
  walker: Walker | null;
};

/** A bird looking in at the camera (#850): hung off the camera, not part
 * of the cast. */
type Peeker = {
  species_sci: string;
  /** At the middle of its head, so the body swings round the head. */
  root: THREE.Group;
  parts: Parts;
  bodyRestY: number;
  plan: PeekPlan;
  t: number;
  /** Which way the body is turned: 1 facing right (in from the left). */
  facing: 1 | -1;
  headYaw: number;
  headTilt: number;
  tapped: boolean;
  seed: number;
  materials: THREE.Material[];
  /** Its eyes, made for the close-up, and what they are made of. */
  eyes: THREE.Object3D[];
  eyeParts: (THREE.BufferGeometry | THREE.Material)[];
};

/** The model's eye is a speck that does for a bird across the yard. This
 * close it wants a real one: where it sits on the head (the model's
 * units, either side), and how big. */
const PEEK_EYE = { x: 0.152, y: 0.136, z: 0.186, r: 0.037 };

/** The peeking bird's head from the camera, and how much nearer it leans. */
const PEEK_DEPTH = 1.7;
const PEEK_LEAN = 0.26;
/** Its size: the model's scale as a share of the picture's half-height (or
 * of a narrow picture's half-width, which counts for this much). */
const PEEK_SIZE = 1.65;
const PEEK_NARROW = 0.95;
/** The middle of the model's head, in the model's own units, bird at rest. */
const PEEK_HEAD = { y: 0.56, z: 0.33 };
/** How far in from the edge the middle of the head comes, and how far it
 * slides to get there, in the model's units. */
const PEEK_INSET = 0.24;
const PEEK_SLIDE = 1.0;
/** The body is turned this far from side on toward the camera, and the head
 * the rest of the way but for a little: one eye on the lens. */
const PEEK_BODY_YAW = 1.42;
const PEEK_HEAD_YAW = 0.7;

/** How far a bird passing over (#803) is tipped toward the viewer, radians. */
const SHOW_TILT = 0.4;
/** How far back a hand is drawn with the wings half closed (#905), radians. */
const HAND_SWEEP = 0.75;
/** How much of that tip a bird sweeping past the lens gives up (#905). */
const SWOOP_LESS_TILT = 0.6;

/** A bird's name on screen: under it on a shelf, over a ground bird's head,
 * under a bird passing over. */
// Small and light on the scene (#832): the name is there to be read, not
// to sit over the picture like a caption bar.
const LABEL_CSS =
  "position:absolute;left:0;top:0;white-space:pre;text-align:center;line-height:1.25;opacity:0;" +
  "transition:opacity .6s;font-family:var(--font-mono),monospace;" +
  "font-size:clamp(10px,1.45vmin,13px);letter-spacing:.06em;" +
  "text-transform:uppercase;color:rgba(255,255,255,.92);padding:.2em .55em;" +
  "background:rgba(24,34,48,.34);border-radius:2px;pointer-events:none;" +
  "will-change:transform";

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Move `a` toward `b` at `rate` per second, whatever the frame time. */
const approach = (a: number, b: number, rate: number, dt: number) =>
  a + (b - a) * (1 - Math.exp(-rate * dt));

function bezier(f: Flight, u: number, out: THREE.Vector3): THREE.Vector3 {
  const a = (1 - u) * (1 - u);
  const b = 2 * (1 - u) * u;
  const c = u * u;
  return out.set(
    a * f.from.x + b * f.ctrl.x + c * f.to.x,
    a * f.from.y + b * f.ctrl.y + c * f.to.y,
    a * f.from.z + b * f.ctrl.z + c * f.to.z,
  );
}

/** A bird in the air heads the way its path runs from this far behind it
 * to this far ahead (of the whole path, 0 to 1). */
const HEADING_SPAN = 0.02;

/** Where a flight has got to at `u` of its path. One bending away from the
 * suet cage (#908) is still partly on the path it set out on. */
function flightAt(f: Flight, u: number, out: THREE.Vector3): THREE.Vector3 {
  bezier(f, u, out);
  if (f.veer) out.addScaledVector(f.veer.back, veerBack(u, f.veer.from, f.veer.to));
  return out;
}

/** The short flutter from the suet cage down to a shelf perch: up off the
 * wire and out toward the viewer, clear of the shelf's edge. */
function shiftPath(from: THREE.Vector3, to: THREE.Vector3, into: Flight): Flight {
  into.from.copy(from);
  into.ctrl.set((from.x + to.x) / 2 + 0.5, Math.max(from.y, to.y) + 0.35, 0.7);
  into.to.copy(to);
  return into;
}

export class FeederStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  private feeder = new THREE.Group();
  private plumages = new Map<string, THREE.Texture>();
  private model: THREE.Object3D | null = null;
  private groundModels = new Map<GroundKind, THREE.Object3D>();
  private flierModels = new Map<FlyShape, THREE.Object3D>();
  /** Birds passing over (#803), and those heard before their model came. */
  private passes: Pass[] = [];
  private flyWaiting: { bird: Overhead; caption: string; seed: number; opts: { swoop?: boolean; side?: 1 | -1 } }[] = [];
  /** Ground birds asked for before their model came: they walk in when it does. */
  private waiting: { bird: FeederBird; caption: string }[] = [];
  /** The squirrel's model (#826), and the squirrel at the feeder, if one is. */
  private critterModels = new Map<CritterKind, THREE.Object3D>();
  private critters: Critter[] = [];
  private actors = new Map<string, Actor>();
  private layout: PerchLayout = perchLayout(1.6);
  private aspect = 1.6;
  private width = 1;
  private height = 1;
  private frame = { cx: 0, cy: 3, halfH: 4 };
  private cameraLead = { ...this.frame };
  private framed = false;
  private raf = 0;
  private last = 0;
  private clock = 0;
  private disposed = false;
  private sun = new THREE.DirectionalLight("#fff0d8", 1.9);
  private fill = new THREE.HemisphereLight("#ffffff", "#9fb4cc", 1.5);
  /** The light on a bird the visitor tapped (#824): always in the scene,
   * dark until wanted, so turning it on never recompiles a shader. */
  private spot = new THREE.SpotLight("#fff4e2", 0, 0, 0.3, 0.75, 0);
  /** How far the spotlight has come up, 0 to 1. */
  private spotUp = 0;
  /** The sun and sky light for the hour and weather, before the spotlight
   * dims them around a tapped bird. */
  private sunBase = 1.9;
  private fillBase = 1.5;
  private skyDome: THREE.Mesh;
  private disc: THREE.Mesh;
  /** Shared by every bird's materials: the glow on their edges. */
  private rim: Rim = {
    color: { value: new THREE.Color("#fff1d6") },
    strength: { value: 0.45 },
    front: { value: new THREE.Color(0, 0, 0) },
  };
  /** Birds flying over (#803) are far out past the feeder: the edge glow,
   * but not the soft light from behind the viewer. */
  private farRim: Rim = { color: this.rim.color, strength: this.rim.strength };
  /** The bird looking in at the camera (#850), if one is. */
  private peeker: Peeker | null = null;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private course = { heading: 0, climb: 0, level: 1 };
  private tmpColor = new THREE.Color();
  /** The clear sky for the hour, and the weather over it (#737). */
  private clearSky: Sky | null = null;
  /** The yard, and the day of the year it is shown on (#918). Winter until
   * the page says: the yard as it was before it had seasons. */
  private yard: Yard;
  private yardDay: number = SEASON_DAYS.winter;
  /** The snow that lies on the roof and on the cage, in the snowy part of
   * the year. Rebuilt with the feeder. */
  private feederSnow: THREE.Object3D[] = [];
  private weather: SceneWeather = FAIR;
  private snow: Fall;
  private rain: Fall;
  private gust = 0;
  /** What is in the air besides the weather (#921): how much of each the
   * day, the light and the weather call for, and what is drawn of it. */
  private air: Air = STILL_AIR;
  private petals: Flutter;
  private leaves: Flutter;
  private flutters: Flutter[] = [];
  private fireflies: Fireflies;
  private butterflies: Butterfly[] = [];
  private butterflySeed = Math.floor(Date.now() / 1000) % 100000;
  /** Seconds since the last butterfly came, and whether one has yet. */
  private butterflySince = 0;
  private butterflyCame = false;
  /** The leaves lying on the feeder and the ground, and how many there
   * are when all of them are down. Rebuilt with the feeder. */
  private lyingLeaves: THREE.InstancedMesh | null = null;
  private lyingMax = 0;
  private flutterPose: FlutterPose = { dx: 0, pitch: 0, yaw: 0, roll: 0 };
  private butterflyPose: ButterflyPose = { x: 0, y: 0, z: 0, yaw: 0, flap: 0, gone: false };
  private fireflyGlow = { glow: 0, lift: 0 };
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private thermo: {
    root: THREE.Object3D;
    /** The two arms that hold it to the post. */
    mount: THREE.Group;
    column: THREE.Object3D;
    snowcap: THREE.Object3D;
    scale: ThermometerScale;
    shown: number;
  } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private labels: HTMLElement,
    private events: StageEvents = {},
    /** Rows to draw at before scaling up, for the pixelated look; 0 is off. */
    private retroRows = 0,
  ) {
    // A stencil buffer, so the feeder is never painted over a bird (#808).
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: retroRows === 0, stencil: true });
    canvas.style.imageRendering = retroRows ? "pixelated" : "auto";
    this.scene.background = new THREE.Color("#b9d3e6");
    this.scene.fog = new THREE.Fog("#cfdfea", 30, 90);
    this.scene.add(this.fill);

    // The sun casts the birds' shadows onto the feeder and each other. Its
    // shadow box is fixed around the feeder: nothing else needs one.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.sun.castShadow = true;
    const map = Math.min(window.innerWidth, window.innerHeight) < 700 ? 1024 : 2048;
    this.sun.shadow.mapSize.set(map, map);
    const box = this.sun.shadow.camera;
    box.left = -7;
    box.right = 7;
    box.top = 7;
    box.bottom = -7;
    box.near = 1;
    box.far = 80;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 5;
    this.sun.target.position.set(0, 3.2, 0);
    this.sun.position.set(4, 10, 6);
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(this.spot, this.spot.target);

    // The sky is a sheet behind everything, shaded top to horizon, with
    // the sun's (or moon's) disc on it. Neither takes fog or light.
    const sheet = new THREE.PlaneGeometry(600, 240, 1, 1);
    sheet.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12), 3));
    this.skyDome = new THREE.Mesh(
      sheet,
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }),
    );
    this.skyDome.position.set(0, 90, -120);
    this.skyDome.renderOrder = -2;
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(5, 24),
      new THREE.MeshBasicMaterial({ color: "#fffbe8", fog: false, depthWrite: false }),
    );
    this.disc.renderOrder = -1;
    this.scene.add(this.skyDome, this.disc);

    this.yard = this.builtInYard();
    this.scene.add(this.yard.group);
    this.scene.add(this.feeder);
    // In the scene so that what hangs off it is drawn: the bird that looks
    // in at the lens (#850) goes wherever the camera does.
    this.scene.add(this.camera);

    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.snow = makeFall("snow", small ? SNOW_MAX / 2 : SNOW_MAX);
    this.rain = makeFall("rain", small ? RAIN_MAX / 2 : RAIN_MAX);
    this.scene.add(this.snow.object, this.rain.object);
    this.petals = makeFlutter("petals", small ? PETAL_MAX / 2 : PETAL_MAX);
    this.leaves = makeFlutter("leaves", small ? LEAF_MAX / 2 : LEAF_MAX);
    this.flutters = [this.petals, this.leaves];
    this.fireflies = makeFireflies(small ? FIREFLY_MAX / 2 : FIREFLY_MAX);
    this.scene.add(this.petals.mesh, this.leaves.mesh, this.fireflies.points);
  }

  /** Light the scene for a time of day (lib/feederSky.ts). */
  setSky(sky: Sky): void {
    this.clearSky = sky;
    this.light();
  }

  /** Show the yard as it is on a day of the year (lib/feederYard.ts): the
   * season's colours, and its snow caps, blossom or fallen leaves. */
  setYardDay(day: number): void {
    if (day === this.yardDay) return;
    this.yardDay = day;
    this.applyYard();
    this.refreshAir();
  }

  /** Put the day's look on the yard, and on the feeder's own snow. */
  private applyYard(): void {
    const yard = this.yard;
    const look = yardOn(yard.table, this.yardDay);
    if (yard.wind) yard.wind.snowy = look.show.has("fir_snow") || look.show.has("branch_snow");
    for (const [name, material] of yard.materials) {
      const hex = look.colors[name];
      if (hex) material.color.set(hex);
    }
    for (const [name, parts] of yard.parts) {
      if (!yard.switching.has(name)) continue;
      for (const part of parts) part.visible = look.show.has(name);
    }
    // A table that never speaks of the feeder's snow leaves it to the
    // built-in seasons, so a model's table cannot lose it by oversight.
    const snowy = yard.switching.has(FEEDER_SNOW)
      ? look.show.has(FEEDER_SNOW)
      : yardOn(BUILT_IN_SEASONS, this.yardDay).show.has(FEEDER_SNOW);
    for (const part of this.feederSnow) part.visible = snowy;
  }

  /** Fetch the modelled yard and its seasons (#918) and draw it in place
   * of the built-in one. The scene never waits on it, and anything short
   * of a whole, usable pair (yesterday's files, a failed fetch, a table
   * that does not check, a material the table gives no colour, a part the
   * table shows that the model lacks) throws and leaves the built-in yard
   * standing. */
  async loadYard(modelUrl: string = YARD_MODEL_URL, seasonsUrl: string = YARD_SEASONS_URL): Promise<void> {
    // Asked for together: the first frame waits on the pair (YARD_WAIT_MS).
    const [answer, gltf] = await Promise.all([fetch(seasonsUrl), new GLTFLoader().loadAsync(modelUrl)]);
    if (!answer.ok) throw new Error(`yard seasons: ${answer.status}`);
    const table = seasonsFrom(await answer.json());
    if (!table) throw new Error("yard seasons: not a usable table");
    if (this.disposed) return;
    const root = gltf.scene.getObjectByName("yard");
    if (!root) throw new Error("yard model: no node named yard");
    const colors = yardOn(table, this.yardDay).colors;
    const materials = new Map<string, THREE.MeshLambertMaterial>();
    const parts = new Map<string, THREE.Object3D[]>();
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      if (o !== root && o.name) parts.set(o.name, [...(parts.get(o.name) ?? []), o]);
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    for (const mesh of meshes) {
      const name = Array.isArray(mesh.material) ? "" : mesh.material.name;
      if (!Object.prototype.hasOwnProperty.call(colors, name)) {
        throw new Error(`yard model: the seasons give no colour for "${name}"`);
      }
    }
    // A part the table shows and hides is one node of the model, found by
    // its name (a parent hides its children with it). One the model lacks
    // would be a season that never changes, so the pair is refused.
    const switching = partsThatSwitch(table);
    for (const name of switching) {
      if (name !== FEEDER_SNOW && !parts.has(name)) throw new Error(`yard model: no part named "${name}"`);
    }
    root.updateMatrixWorld(true);
    const wind = new YardWind();
    const box = new THREE.Box3();
    for (const mesh of meshes) {
      const from = mesh.material as THREE.Material;
      let material = materials.get(from.name);
      if (!material) {
        // Its own material, lit like everything else here: only the name
        // is read off the file's, and the colour comes from the table.
        material = this.flat(colors[from.name]);
        material.name = from.name;
        materials.set(from.name, material);
      }
      wind.bind(mesh.geometry, material);
      mesh.material = material;
      from.dispose();
      mesh.castShadow = false;
      mesh.receiveShadow = box.setFromObject(mesh).intersectsBox(YARD_SHADOW_BOX);
      // Painted first, like the yard it replaces (see loadThermometer).
      mesh.renderOrder = -0.9;
    }
    const old = this.yard;
    this.scene.remove(old.group);
    old.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const material of old.materials.values()) material.dispose();
    this.yard = { group: root, materials, parts, table, switching, wind };
    this.scene.add(root);
    this.applyYard();
  }

  /** The real weather (lib/feederWeather.ts): what falls, the wind, the
   * cloud over the light, and the thermometer's reading. */
  setWeather(weather: SceneWeather, changedSeason = false): void {
    this.weather = weather;
    // A jump between seasons skips the ordinary minute-long thaw.
    if (changedSeason) {
      this.driftLevel.fill(0);
      this.driftSlide.fill(-1);
      this.snow.level = 0;
      this.driftsPrimed = false;
    }
    if (!this.driftsPrimed && weather !== FAIR) {
      // The first real word on the weather: if it is snowing, it has been
      // for a while, and some of it is already lying (#786).
      this.driftsPrimed = true;
      if (weather.falling === "snow") this.layDrifts();
    }
    this.light();
    const t = this.thermo;
    if (t) {
      t.snowcap.visible = isFreezing(weather) || weather.falling === "snow";
    }
  }

  private light(): void {
    if (!this.clearSky) return;
    const sky = skyUnder(this.clearSky, this.weather);
    const [x, y, z] = sky.light;
    this.sun.position.set(x * 40, 3.2 + y * 40, z * 40);
    this.sun.color.set(sky.sunColor);
    this.sunBase = sky.sunStrength;
    this.sun.intensity = sky.sunStrength;
    this.fill.color.set(sky.fillSky);
    this.fill.groundColor.set(sky.fillGround);
    this.fillBase = sky.fillStrength;
    this.fill.intensity = sky.fillStrength;
    this.rim.color.value.set(sky.rimColor);
    this.rim.strength.value = sky.rimStrength;
    this.rim.front!.value.set(FRONT_COLOR).multiplyScalar(frontFor(sky.sunStrength, sky.fillStrength));
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(sky.fog);
    const see = visibility(this.weather);
    fog.near = see.near + this.fogOffset;
    fog.far = see.far + this.fogOffset;
    // What falls takes the day's colour: white by day, blue-grey by night.
    (this.snow.object.material as THREE.PointsMaterial).color.set(sky.fillSky).lerp(WHITE, 0.55);
    (this.rain.object.material as THREE.LineBasicMaterial).color.set(sky.fillSky).lerp(WHITE, 0.25);
    // So do the petals and the leaves in the air (#921), a good deal
    // dimmer by night: they are colours, where the snow is white.
    const lit = 0.45 + 0.55 * Math.min(1, Math.max(0, (sky.elevation + 0.3) / 0.5));
    for (const fl of this.flutters) {
      (fl.mesh.material as THREE.MeshBasicMaterial).color.set(sky.fillSky).lerp(WHITE, 0.55).multiplyScalar(lit);
    }
    (this.scene.background as THREE.Color).set(sky.skyLow);

    const top = new THREE.Color(sky.skyTop);
    const low = new THREE.Color(sky.skyLow);
    const colors = this.skyDome.geometry.getAttribute("color") as THREE.BufferAttribute;
    // A plane's vertices run top-left, top-right, bottom-left, bottom-right.
    for (let i = 0; i < 4; i++) {
      const c = i < 2 ? top : low;
      colors.setXYZ(i, c.r, c.g, c.b);
    }
    colors.needsUpdate = true;

    // The disc rides the same arc as the light, left to right, out past
    // the firs. By night it is the moon, higher and smaller.
    const height = sky.night ? 0.75 : Math.max(0, sky.elevation);
    this.disc.position.set((sky.across - 0.5) * 150, 4 + height * 46, -118);
    this.disc.scale.setScalar(sky.night ? 0.6 : 1);
    const disc = this.disc.material as THREE.MeshBasicMaterial;
    disc.color.set(sky.discColor);
    // Under cloud the disc fades into the sky behind it.
    disc.color.lerp(this.tmpColor.set(sky.skyLow), 1 - discThrough(this.weather));
    this.refreshAir();
  }

  /** Fetch the model. Birds asked for before this resolves are not drawn. */
  async load(url: string = MODEL_URL): Promise<void> {
    const [gltf, plumages] = await Promise.all([new GLTFLoader().loadAsync(url), loadPlumages()]);
    this.plumages = plumages;
    if (this.disposed) {
      for (const texture of plumages.values()) texture.dispose();
      return;
    }
    this.model = gltf.scene.getObjectByName("bird") ?? gltf.scene;
    // A painted flier heard before its painting had come (#909) flies now.
    const held = this.flyWaiting;
    this.flyWaiting = [];
    for (const w of held) this.flyover(w.bird, w.caption, w.seed, w.opts);
  }

  /** Fetch the ground birds' models (#794). The scene never waits on them:
   * a turkey heard before its model has come walks in when it does, and
   * with no model (a failed fetch) it is simply not drawn. */
  async loadGroundBirds(urls: Record<GroundKind, string> = GROUND_MODEL_URLS): Promise<void> {
    await Promise.all(
      (Object.keys(urls) as GroundKind[]).map(async (kind) => {
        const gltf = await new GLTFLoader().loadAsync(urls[kind]);
        if (this.disposed) return;
        this.groundModels.set(kind, gltf.scene.getObjectByName("bird") ?? gltf.scene);
        const due = this.waiting.filter((w) => groundKind(w.bird.species_sci) === kind);
        this.waiting = this.waiting.filter((w) => !due.includes(w));
        for (const w of due) this.arrive(w.bird, 0, w.caption);
      }),
    );
  }

  /** Fetch the flying birds' models (#803). Like the ground birds', the
   * scene never waits on them: a hawk heard before its model has come
   * flies over when it does, and with no model it is not drawn. */
  async loadFliers(urls: Record<FlyShape, string> = FLIER_MODEL_URLS): Promise<void> {
    await Promise.all(
      (Object.keys(urls) as FlyShape[]).map(async (shape) => {
        const gltf = await new GLTFLoader().loadAsync(urls[shape]);
        if (this.disposed) return;
        this.flierModels.set(shape, gltf.scene.getObjectByName("bird") ?? gltf.scene);
        const due = this.flyWaiting.filter((w) => flyKind(w.bird.species_sci)?.shape === shape);
        this.flyWaiting = this.flyWaiting.filter((w) => !due.includes(w));
        for (const w of due) this.flyover(w.bird, w.caption, w.seed, w.opts);
      }),
    );
  }

  /** Fetch the squirrel (#826). The scene never waits on it: with no
   * model (yesterday's files, a failed fetch) no squirrel comes. */
  async loadCritters(urls: Record<CritterKind, string> = CRITTER_MODEL_URLS): Promise<void> {
    await Promise.all(
      (Object.keys(urls) as CritterKind[]).map(async (kind) => {
        const gltf = await new GLTFLoader().loadAsync(urls[kind]);
        if (this.disposed) return;
        this.critterModels.set(kind, gltf.scene.getObjectByName("critter") ?? gltf.scene);
      }),
    );
  }

  /** Fetch the thermometer. The scene is whole without it: a box serving
   * yesterday's files, or a failed fetch, simply has none. */
  async loadThermometer(url: string = THERMOMETER_URL): Promise<void> {
    const gltf = await new GLTFLoader().loadAsync(url);
    if (this.disposed || this.thermo) return;
    const root = gltf.scene.getObjectByName("thermometer");
    const column = root?.getObjectByName("column");
    const snowcap = root?.getObjectByName("snowcap");
    const scale = root?.userData as Partial<ThermometerScale> | undefined;
    if (!root || !column || !snowcap || !scale) return;
    for (const key of ["c_min", "c_max", "column_at_min", "column_per_c"] as const) {
      if (typeof scale[key] !== "number") return;
    }
    // NEVER IN FRONT OF A BIRD. The parts are painted after the yard and
    // before the feeder and the birds, back to front in a fixed order, and
    // they leave no mark in the depth buffer: so whatever is drawn later,
    // a bird at any distance included, is drawn over them.
    THERMO_PARTS.forEach((name, i) => {
      root.getObjectByName(name)?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const from = mesh.material as THREE.MeshStandardMaterial;
        const m = new THREE.MeshLambertMaterial({
          color: THERMO_COLORS[from.name] ?? from.color,
          flatShading: true,
          depthWrite: false,
        });
        mesh.material = m;
        mesh.renderOrder = -0.8 + i * 0.05;
      });
    });
    // It hung on a post now, not stood in the ground: no drift at its foot.
    const drift = root.getObjectByName("drift");
    if (drift) drift.visible = false;
    root.scale.setScalar(THERMO_SIZE);
    // Turned a little toward the middle and hung a little crooked.
    root.rotation.set(0, THERMO_YAW, THERMO_ROLL);
    root.visible = false;
    // Two short arms from the post to the board's near edge. They are drawn
    // with the feeder, so they stop at the edge and never cross the face.
    const mount = new THREE.Group();
    for (const up of [0.3, 1.05]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.05), this.flat("#5c432c"));
      arm.position.set(-0.2, up, THERMO_AT.z - 0.06);
      arm.castShadow = true;
      behindBirds(arm);
      mount.add(arm);
    }
    mount.visible = false;
    this.scene.add(root, mount);
    // The reading in plain figures is the page's to show, in its Live badge
    // (#773): the scale itself is too fine to read across a room.
    this.thermo = { root, mount, column, snowcap, scale: scale as ThermometerScale, shown: NaN };
    this.hangThermometer();
    this.setWeather(this.weather);
  }

  get ready(): boolean {
    return this.model !== null;
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    // The names are sized by the screen: measure them again.
    for (const a of this.actors.values()) a.labelW = 0;
    if (this.retroRows) {
      const rows = Math.min(this.retroRows, height);
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(Math.max(1, Math.round(rows * this.aspect)), rows, false);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height, false);
    }
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    const cols = this.layout.cols;
    this.layout = perchLayout(this.aspect);
    this.buildFeeder();
    this.hangThermometer();
    // A turned phone re-seats everyone: perches keep their index, not their place.
    for (const a of this.actors.values()) {
      const p = this.perchPoint(a.bird.perch, new THREE.Vector3());
      if (a.walker) {
        // A bird on the ground walks to where its spot is now.
        a.walker.home = p.x;
        a.root.position.z = p.z;
        if (a.phase !== "leaving") {
          a.walker.toX = p.x;
          a.walker.strolling = a.phase !== "arriving";
        }
        continue;
      }
      if (a.phase === "arriving" && a.flight) {
        // One about to give up the cage (#908) still lands on it first.
        a.flight.to.copy(a.shift ? this.perchPoint(SUET_PERCH, this.tmp) : p);
        a.flight.veer = undefined;
        a.shift?.to.copy(p);
      } else if (a.shift) a.shift.to.copy(p);
      else if (a.phase !== "leaving") {
        a.root.position.copy(p);
        a.yaw = this.perchYaw(a.bird.perch);
      }
    }
    if (cols !== this.layout.cols) this.framed = false;
  }

  // --- Who is on stage ------------------------------------------------------

  /** A bird flies in to its perch, after `delayS` (so a full feeder at page
   * load arrives as a flock, not as one frame of birds appearing). With
   * `swoop` it is a special visitor's entrance (#759): from high and wide,
   * down across the whole scene on set wings, and up onto its perch. */
  arrive(
    bird: FeederBird,
    delayS = 0,
    caption = "",
    swoop = false,
    cast?: readonly FeederBird[],
    at = bird.arrived_ts,
  ): void {
    const visit = visitPlumage(bird.species_sci, at);
    this.land(bird, delayS, caption, swoop, bird.species_sci, visit?.primary);
    if (!cast || !visit?.companion || this.actors.has(COMPANION)) return;
    const perch = sparePerch(cast, bird.perch, this.layout.cols);
    if (perch === null) return;
    this.land({ ...bird, perch, clip: null }, delayS + 0.65, "companion", false, COMPANION, visit.companion);
  }

  /** A real arrival or cage move can claim the shelf immediately. */
  makeRoom(cast: readonly FeederBird[]): void {
    const extra = this.actors.get(COMPANION);
    if (!extra || extra.phase === "leaving") return;
    const perch = extra.bird.perch;
    if (cast.some((b) => b.perch === perch) || sparePerch(cast, perch, this.layout.cols) === null) {
      this.leave(COMPANION);
    }
  }

  private land(bird: FeederBird, delayS: number, caption: string, swoop: boolean, key: string, plumage?: string): void {
    if (!this.model) return;
    if (this.peeker?.species_sci === bird.species_sci && singleVisitor(bird.species_sci)) this.clearPeek();
    this.remove(key);
    // A bird given a spot on the ground (#794) has a model of its own and
    // comes in on foot.
    const kind = isGround(bird.perch) ? groundKind(bird.species_sci) : null;
    const source = kind ? this.groundModels.get(kind) : this.model;
    if (!source) {
      this.waiting.push({ bird, caption });
      return;
    }
    const look = speciesLook(bird.species_sci, plumage);
    const seed = hash(`${key}|${bird.arrived_ts}`);
    const rnd = rand01(seed);
    const root = new THREE.Group();
    const model = cloneBird(source, bird.species_sci);
    const materials = dressBird(model, look.colors, this.rim, look.marks, plumageFor(look, this.plumages));
    for (const m of materials) markAsBird(m);
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.renderOrder = BIRD_ORDER;
    });
    root.add(model);
    const size = look.size ?? 1;
    root.scale.setScalar(size * BIRD_DRAWN);
    const part = (name: string) => {
      const o = model.getObjectByName(name);
      if (!o) throw new Error(`the ${kind ?? "songbird"} model has no part "${name}"`);
      return o;
    };
    const parts: Parts = {
      body: part("body"),
      head: part("head"),
      beakUpper: part("beak_upper"),
      beakLower: part("beak_lower"),
      crest: part("crest"),
      tail: part("tail"),
      wingL1: part("wing_L_1"),
      wingL2: part("wing_L_2"),
      wingR1: part("wing_R_1"),
      wingR2: part("wing_R_2"),
      legL: part("leg_L"),
      legR: part("leg_R"),
    };
    parts.crest.visible = Boolean(look.crest);
    for (const w of [parts.wingL1, parts.wingR1]) w.rotation.order = "YXZ";

    const to = this.perchPoint(bird.perch, new THREE.Vector3());
    const { away: from, near: ctrl } = swoop ? this.swoopEnds(to, rnd) : this.flightEnds(to, rnd);
    root.position.copy(from);
    root.visible = false;
    this.scene.add(root);

    let walker: Walker | null = null;
    if (kind) {
      // The model is built at the size it is drawn, feet on the ground.
      root.scale.setScalar(1);
      // From one side of the yard: more often the side its spot is on.
      const spot = groundAt(this.layout, bird.perch);
      const side = (rnd() < 0.7 ? 1 : -1) * Math.sign(to.x || 1);
      root.position.set(this.yardEdge(side), 0, spot?.z ?? to.z);
      const fan = model.getObjectByName("fan") ?? null;
      if (fan) fan.visible = false;
      walker = {
        kind,
        neck: part("neck"),
        fan,
        home: to.x,
        toX: to.x,
        strolling: false,
        strollIn: 7 + rnd() * 8,
        face: side > 0 ? -1 : 1,
        gait: rnd() * 6,
        moving: 1,
        strutT: -1,
        strut: 0,
        strutIn: 12 + rnd() * 20,
      };
    }

    const label = document.createElement("div");
    // A replayed bird's label carries the time it was really heard, and a
    // bird of a species with several forms says which it is (#935).
    label.textContent = nameplate(bird, plumage, caption);
    label.style.cssText = LABEL_CSS;
    this.labels.appendChild(label);

    this.actors.set(key, {
      key,
      plumage,
      bird,
      root,
      parts,
      bodyRestY: parts.body.position.y,
      size,
      phase: "arriving",
      t: -delayS,
      flight: walker ? null : { from, ctrl, to, durationS: (swoop ? SWOOP_IN_S : FLY_IN_S) + rnd() * 0.5 },
      swoop,
      fold: 0,
      flap: rnd() * 6,
      yaw: 0,
      headYaw: 0,
      headYawTo: 0,
      headTilt: 0,
      headTiltTo: 0,
      lookIn: 1,
      hopIn: 4 + rnd() * 6,
      hop: 1,
      peckIn: 2.5 + rnd() * 4,
      peckT: -1,
      pecks: 0,
      fed: true,
      sinceSong: 0,
      dip: 0,
      cling: 0,
      glance: 0,
      hold: 0,
      holdIn: 5 + rnd() * 5,
      roll: 0,
      grip: null,
      sway: 0,
      flutter: 0,
      knockAt: -1,
      struck: false,
      shift: null,
      shiftT: 0,
      beak: 0,
      song: null,
      attend: null,
      seed,
      label,
      labelW: 0,
      labelH: 0,
      labelDy: 0,
      materials,
      walker,
    });
    if (walker) this.actors.get(bird.species_sci)!.yaw = walker.face * WALK_YAW;
  }

  /** Just out of sight on one side of the yard (-1 left, 1 right): where a
   * ground bird walks in from and off to. */
  private yardEdge(side: number): number {
    const whole = sceneFrame(this.layout, [], this.aspect);
    return whole.cx + side * (whole.halfW * 1.25 + 2.2);
  }

  /** A bird gives up the suet cage to a woodpecker and goes down to the
   * shelf perch it has been given (#762). Its song, if it is in one, goes on.
   * A bird on the cage waits a moment and flutters down. One still flying
   * in (#908) never jumps to the shelf: well out, it bends its flight over
   * to it; nearly at the cage, it lands there first and flutters down. */
  move(bird: FeederBird): void {
    const a = this.actors.get(bird.species_sci);
    if (!a || a.phase === "leaving") return;
    a.bird = bird;
    const to = this.perchPoint(bird.perch, new THREE.Vector3());
    let waitS = SHIFT_WAIT_S;
    if (a.phase === "arriving" && a.flight) {
      const f = a.flight;
      const plan = giveWay(a.t, f.durationS);
      if (plan.kind === "veer") {
        // In the air, its landing place moves over little by little, and
        // its heading comes round from the one it has now.
        const heading = this.courseAt(f, plan.from).heading;
        const back = f.to.clone().sub(to);
        f.to.copy(to);
        f.veer = { back, from: plan.from, to: plan.to, heading };
        return;
      }
      if (plan.kind === "aim") {
        // Not yet taken off: it sets out for the shelf from the start.
        f.ctrl.add(to).sub(f.to);
        f.to.copy(to);
        return;
      }
      // It lands on the cage, and its wait there starts when it does.
      waitS = plan.holdS;
    }
    const from = a.root.position.clone();
    a.shift = shiftPath(from, to, { from, ctrl: new THREE.Vector3(), to, durationS: SHIFT_S });
    a.shiftT = -waitS;
  }

  /** The bird heard again keeps its perch; only its record moves on. */
  heard(bird: FeederBird): void {
    const a = this.actors.get(bird.species_sci);
    if (a) a.bird = bird;
  }

  leave(species_sci: string): void {
    if (this.actors.get(COMPANION)?.bird.species_sci === species_sci) this.leave(COMPANION);
    this.waiting = this.waiting.filter((w) => w.bird.species_sci !== species_sci);
    const a = this.actors.get(species_sci);
    if (!a || a.phase === "leaving") return;
    if (a.t < 0 && a.phase === "arriving") {
      // Never took off: nothing to fly away.
      this.remove(species_sci);
      if (species_sci !== COMPANION) this.events.onGone?.(species_sci);
      return;
    }
    const rnd = rand01(a.seed ^ 0x9e3779b9);
    if (a.walker) {
      // Off on foot, the way it is nearest to, or now and then across.
      const near = Math.sign(a.root.position.x || 1);
      a.walker.toX = this.yardEdge(rnd() < 0.75 ? near : -near);
      a.walker.strolling = false;
      a.walker.strutT = -1;
      a.phase = nextPhase(a.phase, "depart");
      a.t = 0;
      a.song = null;
      a.label.style.opacity = "0";
      return;
    }
    const from = a.root.position.clone();
    if (a.grip) {
      // Letting go of the cage sets it swinging.
      this.pushCage(PUSH_LEAVE * a.size);
      a.grip = null;
    }
    if (rnd() < OVERHEAD_EXIT_SHARE) {
      // Straight at the viewer and just over their head (#848).
      const { ctrl, toFromEye } = overheadExit(from, this.camera.position, rnd);
      const off = new THREE.Vector3(toFromEye.x, toFromEye.y, toFromEye.z);
      a.flight = {
        from,
        ctrl: new THREE.Vector3(ctrl.x, ctrl.y, ctrl.z),
        to: this.camera.position.clone().add(off),
        durationS: OVERHEAD_OUT_S + rnd() * 0.4,
        toFromEye: off,
      };
    } else {
      const { away, near } = this.flightEnds(from, rnd);
      a.flight = { from, ctrl: near, to: away, durationS: FLY_OUT_S + rnd() * 0.5 };
    }
    a.phase = nextPhase(a.phase, "depart");
    a.t = 0;
    a.song = null;
    a.label.style.opacity = "0";
  }

  /** Whether `sing` would start this bird singing now: asked before its
   * recording is started, so a bird busy at the seed is not heard without
   * its beak moving. */
  canSing(species_sci: string, force = false): boolean {
    const a = this.actors.get(species_sci);
    if (!a || nextPhase(a.phase, "sing") !== "singing") return false;
    return songMayStart({
      pecking: a.peckT >= 0,
      fed: a.fed,
      sinceSongS: a.sinceSong,
      attending: a.attend !== null,
      force,
    });
  }

  /** Start a perched bird singing. False if it cannot sing right now: it
   * is mid-bout at the seed, or has sung and not eaten since (#841).
   * `force` (the viewer asked) sings at once all the same. */
  sing(species_sci: string, song: Song, force = false): boolean {
    const a = this.actors.get(species_sci);
    if (!a || !this.canSing(species_sci, force)) return false;
    a.phase = "singing";
    a.song = song;
    a.fed = false;
    a.sinceSong = 0;
    // A gobble can bring a nearly due display forward by a few seconds.
    const w = a.walker;
    if (w?.fan && w.strutIn <= 3 && w.strutT < 0 && !w.strolling) w.strutT = 0;
    return true;
  }

  /** Turn a bird to face another, to listen or to answer it (#788), or
   * (null) let it face the way its perch does again. A bird turning to
   * listen perks up with a little hop. */
  attend(species_sci: string, toward: string | null): void {
    const a = this.actors.get(species_sci);
    if (!a || a.phase === "arriving" || a.phase === "leaving" || a.attend === toward) return;
    a.attend = toward;
    const shelf = a.bird.perch !== SUET_PERCH && !a.shift && !a.walker;
    if (toward && shelf && a.hop >= 1 && a.peckT < 0) a.hop = 0;
    // Listening, it looks at once, not when its next look comes round.
    a.lookIn = 0;
  }

  /** Which way, along the feeder, the bird it attends to is: -1, 1, or 0
   * when it attends to nobody still here. */
  private attendSide(a: Actor): number {
    if (!a.attend) return 0;
    const b = this.actors.get(a.attend);
    if (!b || b.phase === "leaving" || b.phase === "arriving") return 0;
    return Math.sign(b.root.position.x - a.root.position.x) || 1;
  }

  // --- Looking in at the camera (#850) ---------------------------------------

  /** A bird of this species pokes its head into the edge of the picture
   * from a perch beside the lens, looks the camera over, and is gone
   * (lib/feederPeek.ts). It hangs off the camera, so it keeps its place in
   * the picture whatever the camera does. False when one cannot come: the
   * model is not here yet, one is already looking in, or a card is open. */
  peek(species_sci: string, seed: number, edge?: PeekEdge, plumage?: string): boolean {
    if (singleVisitor(species_sci) && this.actors.has(species_sci)) return false;
    if (!this.model || this.peeker || this.focus !== null) return false;
    const look = speciesLook(species_sci, plumage);
    const model = cloneBird(this.model, species_sci);
    const materials = dressBird(model, look.colors, this.rim, look.marks, plumageFor(look, this.plumages));
    model.traverse((o) => {
      // It is beside the camera, nowhere near the feeder: its shadow is not
      // the feeder's to wear.
      o.castShadow = false;
      o.receiveShadow = false;
    });
    poseAtRest(model, Boolean(look.crest));
    const part = (name: string) => {
      const o = model.getObjectByName(name);
      if (!o) throw new Error(`the songbird model has no part "${name}"`);
      return o;
    };
    // A close-up eye in place of the model's speck: a dark, wet ball with
    // the sky's glint in it, in a lid a shade off black so that it reads
    // on a black cap too.
    const head = part("head");
    head.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && (m.name === "eye" || m.name === "glint")) o.visible = false;
    });
    const ball = new THREE.SphereGeometry(PEEK_EYE.r, 20, 14);
    const lidShape = new THREE.TorusGeometry(PEEK_EYE.r * 1.0, PEEK_EYE.r * 0.11, 8, 24);
    const dotShape = new THREE.SphereGeometry(PEEK_EYE.r * 0.24, 10, 8);
    const dark = new THREE.MeshBasicMaterial({ color: "#120d0a" });
    const lid = new THREE.MeshLambertMaterial({ color: "#7a716a" });
    const shine = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    const eyes: THREE.Object3D[] = [];
    for (const side of [1, -1]) {
      const eye = new THREE.Group();
      eye.position.set(side * PEEK_EYE.x, PEEK_EYE.y, PEEK_EYE.z);
      // Looking out sideways, a touch forward, as a songbird's eyes do.
      eye.rotation.y = side * 1.25;
      const globe = new THREE.Mesh(ball, dark);
      globe.scale.set(1, 1, 0.32);
      globe.name = "globe";
      const rim = new THREE.Mesh(lidShape, lid);
      const dot = new THREE.Mesh(dotShape, shine);
      dot.position.set(-side * PEEK_EYE.r * 0.3, PEEK_EYE.r * 0.38, PEEK_EYE.r * 0.28);
      dot.name = "dot";
      eye.add(rim, globe, dot);
      head.add(eye);
      eyes.push(eye);
    }
    const parts: Parts = {
      body: part("body"),
      head: part("head"),
      beakUpper: part("beak_upper"),
      beakLower: part("beak_lower"),
      crest: part("crest"),
      tail: part("tail"),
      wingL1: part("wing_L_1"),
      wingL2: part("wing_L_2"),
      wingR1: part("wing_R_1"),
      wingR2: part("wing_R_2"),
      legL: part("leg_L"),
      legR: part("leg_R"),
    };
    const plan = planPeek(seed, edge);
    // The body faces into the picture, and a quarter round to the camera.
    const facing = plan.edge === "right" ? -1 : 1;
    const turned = new THREE.Group();
    turned.rotation.y = facing * PEEK_BODY_YAW;
    model.position.set(0, -PEEK_HEAD.y, -PEEK_HEAD.z);
    turned.add(model);
    const root = new THREE.Group();
    root.add(turned);
    root.visible = false;
    this.camera.add(root);
    this.peeker = {
      species_sci,
      root,
      parts,
      bodyRestY: parts.body.position.y,
      plan,
      t: 0,
      facing,
      headYaw: 0,
      headTilt: 0,
      tapped: false,
      seed,
      materials,
      eyes,
      eyeParts: [ball, lidShape, dotShape, dark, lid, shine],
    };
    return true;
  }

  get peeking(): boolean {
    return this.peeker !== null;
  }

  /** The bird looking in ducks out at once: a card is opening, or the
   * visitor tapped it. */
  unpeek(): void {
    const k = this.peeker;
    if (k) k.plan = fleePeek(k.plan, k.t);
  }

  /** A tap at this point of the canvas, CSS pixels: on the head of the bird
   * looking in, it ducks out, and the tap is spent. */
  shooPeek(x: number, y: number): boolean {
    const k = this.peeker;
    if (!k || k.t >= k.plan.outAt) return false;
    const scale = k.root.scale.x;
    k.root.getWorldPosition(this.tmp).project(this.camera);
    const cx = (this.tmp.x * 0.5 + 0.5) * this.width;
    const cy = (-this.tmp.y * 0.5 + 0.5) * this.height;
    // A head's width, as the picture is at its depth.
    const halfH = -k.root.position.z * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const r = ((0.34 * scale) / halfH) * (this.height / 2);
    if (Math.hypot(cx - x, cy - y) > r) return false;
    this.unpeek();
    return true;
  }

  private clearPeek(): void {
    const k = this.peeker;
    if (!k) return;
    this.camera.remove(k.root);
    for (const m of k.materials) m.dispose();
    for (const e of k.eyeParts) e.dispose();
    this.peeker = null;
  }

  private movePeeker(dt: number): void {
    const k = this.peeker;
    if (!k) return;
    k.t += dt;
    const pose = peekPose(k.plan, k.t);
    if (pose.done) {
      this.clearPeek();
      return;
    }
    // Where the picture's edges are at the bird's depth: it is the
    // camera's child, so this is all in the camera's own space.
    const depth = PEEK_DEPTH * (1 - PEEK_LEAN * pose.close) - 0.05 * pose.tap;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const halfH = depth * tan;
    const halfW = halfH * this.aspect;
    // Sized by the picture as it is at rest, so leaning in makes it bigger.
    const restH = PEEK_DEPTH * tan;
    const scale = PEEK_SIZE * Math.min(restH, restH * this.aspect * PEEK_NARROW);
    const place = peekPlace(k.plan.edge);
    const out = (1 - pose.show) * PEEK_SLIDE - PEEK_INSET;
    k.root.position.set(place.x * (halfW + out * scale), place.y * halfH, -depth);
    k.root.scale.setScalar(scale);
    // Leaning into the picture; a breath of sway so it is alive.
    k.root.rotation.z = place.turn + Math.sin(this.clock * 1.9 + k.seed) * 0.015;
    k.root.visible = true;

    k.headYaw = approach(k.headYaw, pose.yaw, 18, dt);
    k.headTilt = approach(k.headTilt, pose.tilt, 18, dt);
    const p = k.parts;
    // Stretched forward off its perch toward the lens, further as it leans
    // in, and a jab of the whole head for the tap on the glass.
    p.body.rotation.x = -0.28 + 0.2 * pose.close + 0.1 * pose.tap + Math.sin(this.clock * 1.7 + k.seed) * 0.02;
    p.body.position.y = k.bodyRestY;
    p.head.rotation.set(
      0.14 - 0.06 * pose.close + 0.16 * pose.tap,
      -k.facing * PEEK_HEAD_YAW + k.headYaw,
      k.headTilt,
      "YXZ",
    );
    // A blink: the lid comes down over the eye and is gone again.
    for (const eye of k.eyes) {
      eye.getObjectByName("globe")!.scale.y = 1 - 0.94 * pose.blink;
      eye.getObjectByName("dot")!.visible = pose.blink < 0.5;
    }
    p.tail.rotation.x = 0.1;
    p.beakLower.rotation.x = 0;
    p.beakUpper.rotation.x = 0;
    if (pose.tap > 0.9 && !k.tapped) {
      this.events.onSound?.({ kind: "lens", pan: place.x * 0.6 });
    }
    k.tapped = pose.tap > 0.9;
  }

  // --- Over the yard (#803) --------------------------------------------------

  /** A bird heard passing over: it crosses the sky above the feeder, alone
   * or with its flock, and is gone. Nothing on the feeder moves for it, and
   * the camera stays where it is. Returns the pass's plan, for its sound,
   * or null when its model has not come yet (it flies when it does). */
  flyover(
    bird: Overhead,
    caption = "",
    seed = hash(`${bird.species_sci}|${bird.ts}`),
    /** The close pass (#905), for a bird that can fly one; `side` keeps it
     * to the left (-1) or right of the picture. */
    opts: { swoop?: boolean; side?: 1 | -1 } = {},
  ): FlyPlan | null {
    const kind = flyKind(bird.species_sci);
    if (!kind) return null;
    const source = this.flierModels.get(kind.shape);
    // A painted flier (#909) waits for its painting as well as its model:
    // the paintings come with load(), which sets the songbird last.
    const unpainted = PAINTED_SHAPES.includes(kind.shape) && !this.model;
    if (!source || unpainted) {
      this.flyWaiting.push({ bird, caption, seed, opts });
      return null;
    }
    const rnd = rand01(seed);
    const xs = this.layout.perches.map((p) => p.x);
    const plan = planFlyover(
      kind,
      {
        cx: this.frame.cx,
        cy: this.frame.cy,
        halfH: this.frame.halfH,
        aspect: this.aspect,
        tanHalfFov: Math.tan(THREE.MathUtils.degToRad(FOV / 2)),
        // The shelves as buildFeeder() cuts them, and the top row of perches.
        feeder: {
          halfW: (Math.max(...xs) - Math.min(...xs) + 1.5) / 2,
          top: Math.max(...this.layout.perches.map((p) => p.y)),
        },
      },
      rnd,
      undefined,
      opts,
    );
    // A painted flier (#909) wears one of its forms for the pass, drawn from
    // when it was heard: the same form however often the pass is watched.
    const form = visitPlumage(bird.species_sci, bird.ts)?.primary;
    const look = speciesLook(bird.species_sci, form);
    const birds: Flier[] = plan.mates.map(() => {
      const model = source.clone(true);
      // A bird that comes close (#905) is lit as it comes by the lamp that
      // lights the birds at the feeder, which one far off never is: each
      // bird of a flock by its own, since they come one behind another.
      const rim: Rim = plan.swoop
        ? { color: this.rim.color, strength: this.rim.strength, front: { value: new THREE.Color(0, 0, 0) } }
        : this.farRim;
      const materials = dressBird(model, look.colors, rim, look.marks, plumageFor(look, this.plumages));
      // The long neck is painted from the region the species names.
      const neck = materials.find((m) => m.name === "neck") as THREE.MeshLambertMaterial | undefined;
      const from = (kind.neck && look.colors[kind.neck]) || look.colors.back;
      if (neck && from) neck.color.set(from);
      model.traverse((o) => {
        // Far beyond the sun's shadow box, and high in the air. One that
        // comes down past the feeder throws its shadow over it as it goes.
        o.castShadow = plan.swoop !== null;
        o.receiveShadow = false;
        // Painted after the yard and before the thermometer, which paints
        // over whatever was drawn before it (see loadThermometer): a bird
        // passing behind the post is hidden by it, not drawn over it.
        o.renderOrder = -0.85;
      });
      const root = new THREE.Group();
      root.add(model);
      root.scale.setScalar(plan.span);
      root.visible = false;
      this.scene.add(root);
      const part = (name: string) => {
        const o = model.getObjectByName(name);
        if (!o) throw new Error(`the ${kind.shape} model has no part "${name}"`);
        return o;
      };
      return {
        root,
        body: part("body"),
        head: part("head"),
        tail: part("tail"),
        wings: [part("wing_L_1"), part("wing_L_2"), part("wing_R_1"), part("wing_R_2")],
        materials,
        front: plan.swoop ? (rim.front ?? null) : null,
      };
    });
    const label = document.createElement("div");
    label.textContent = nameplate(bird, form, caption);
    label.style.cssText = LABEL_CSS;
    this.labels.appendChild(label);
    // Heard again before the last pass is out of sight: that one goes on.
    this.passes.push({ bird, plan, t: 0, birds, label, seen: false });
    return plan;
  }

  /** How many passes are in the sky. */
  get flying(): number {
    return this.passes.length;
  }

  /** Avoid sending a second pass over a scene while the first is still here. */
  flyingNow(sci: string): boolean {
    return this.passes.some((p) => p.bird.species_sci === sci) || this.flyWaiting.some((p) => p.bird.species_sci === sci);
  }

  /** Clear the sky: for a switch between live and a replay. */
  clearFlyovers(): void {
    this.flyWaiting = [];
    for (const pass of [...this.passes]) this.endPass(pass, false);
  }

  // --- A squirrel at the post (#826) ----------------------------------------

  /** The post, the bottom shelf and how far out of view the squirrel
   * starts, for the feeder as it is built for this screen. */
  private postGeometry(): PostGeometry {
    const frame = this.critterFrame();
    // The view is a little wider at the post's depth than at the perches'.
    const distance = frame.halfH / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const wide = (frame.halfH * this.aspect * (distance - POST_Z)) / distance;
    return {
      half: POST_HALF,
      z: POST_Z,
      shelf: Math.min(...this.layout.perches.map((p) => p.y)) - 0.06,
      edge: Math.abs(frame.cx) + wide + 0.45,
    };
  }

  /** What the camera holds while the squirrel is here: the ground, the post
   * and the bottom shelf, wide enough for its run in and out. */
  private critterFrame(close: number | null = null): { cx: number; cy: number; halfW: number; halfH: number } {
    const shelf = Math.min(...this.layout.perches.map((p) => p.y));
    // Room under its feet for the seed in front of the post (#835).
    const y0 = close !== null ? -0.22 : -0.55;
    // A chipmunk alone (#851) never goes up the post: the camera comes in
    // close on the ground, where it is busy filling its cheeks.
    const y1 = close !== null ? CHIP_FRAME_TOP : shelf + 0.75;
    let halfH = (y1 - y0) / 2;
    // A tall screen needs only the ground beside the post, not the shelf's
    // whole width.
    const across = close !== null ? CHIP_FRAME_HALF_W : CRITTER_FRAME_HALF_W;
    let halfW = this.aspect < 1 ? across / 2 : across;
    if (halfW / halfH < this.aspect) halfW = halfH * this.aspect;
    else halfH = halfW / this.aspect;
    // Any room to spare goes over the shelf, not under the ground, but the
    // eye stays under the shelf: the squirrel climbs at the post's depth,
    // behind the shelf's middle, and from above it would seem to be past it.
    // Close in, it is centred where the chipmunk feeds, `close` on x.
    return { cx: close ?? 0, cy: Math.min(y0 + halfH, shelf - 0.3), halfW, halfH };
  }

  /** Send a squirrel or a chipmunk in. False when one of its kind is here
   * already or the model has not come. `seed` picks its side and its
   * tries; `from` makes it come from that side, and `afterS` holds it back
   * that much longer (the second of two that come together, #851). */
  critterVisit(seed: number, kind: CritterKind = "squirrel", from?: -1 | 1, afterS = 0): boolean {
    const source = this.critterModels.get(kind);
    if (!source || this.critters.some((c) => c.plan.kind === kind)) return false;
    const post = this.postGeometry();
    const plan = planVisit(seed, post, kind, from);
    const root = source.clone(true);
    const materials: THREE.Material[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const from = mesh.material as THREE.MeshStandardMaterial;
      const m = new THREE.MeshLambertMaterial({ color: from.color, flatShading: true });
      addRim(m, this.rim);
      // Like a bird at the feeder, never painted over by it (#808): on the
      // ground in front of the post, where it eats (#835), the post must not
      // cut across it.
      markAsBird(m);
      mesh.material = m;
      mesh.castShadow = true;
      materials.push(m);
    });
    root.rotation.order = "YXZ";
    root.visible = false;
    const part = (name: string) => root.getObjectByName(name) ?? new THREE.Object3D();
    this.scene.add(root);
    this.critters.push({
      plan,
      post,
      // The camera goes down to the ground first; then it runs in.
      t: -CRITTER_LEAD_S - afterS,
      root,
      body: part("body"),
      head: part("head"),
      arms: [part("arm_L"), part("arm_R")],
      legs: [part("leg_L"), part("leg_R")],
      tail: [part("tail_1"), part("tail_2"), part("tail_3")],
      materials,
      mouthful: this.mouthful(part("head"), materials, kind),
      ate: false,
      fled: false,
      shooed: null,
      pouches: ["pouch_L", "pouch_R"].flatMap((n) => root.getObjectByName(n) ?? []),
    });
    return true;
  }

  /** A seed held in its teeth (#835), hidden until it has one. */
  private mouthful(head: THREE.Object3D, materials: THREE.Material[], kind: CritterKind): THREE.Object3D {
    const m = new THREE.MeshLambertMaterial({ color: SEED_COLORS[1], flatShading: true });
    markAsBird(m);
    materials.push(m);
    const mouth = CRITTER_MOUTH[kind];
    const seed = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03 * mouth.size, 0), m);
    // At the front of the mouth, across it: the model's nose is +Z.
    seed.position.set(...mouth.at);
    seed.scale.set(1.9, 0.75, 1.1);
    seed.visible = false;
    head.add(seed);
    return seed;
  }

  /** A squirrel or a chipmunk is at the feeder (or on its way in or out,
   * or about to come). */
  get critterVisiting(): boolean {
    return this.critters.length > 0;
  }

  /** The kinds whose models have come. */
  get critterKinds(): CritterKind[] {
    return [...this.critterModels.keys()];
  }

  /** Take them away at once: for a switch to a replay. */
  clearCritter(): void {
    for (const c of [...this.critters]) this.removeCritter(c);
  }

  private removeCritter(c: Critter): void {
    this.scene.remove(c.root);
    for (const m of c.materials) m.dispose();
    (c.mouthful as THREE.Mesh).geometry.dispose();
    this.critters = this.critters.filter((x) => x !== c);
  }

  /** Birds on the ground here now (#838): the squirrel keeps clear of them. */
  get groundBirds(): number {
    let n = 0;
    for (const a of this.actors.values()) if (a.walker && a.phase !== "leaving") n++;
    return n;
  }

  /** Startle one (#838, #839): it drops what it was doing and bolts, away
   * from `from` on x if given. False if it can't yet (it is in mid air, or
   * out of view emptying its cheeks) or has already gone. */
  private startle(c: Critter, from: number | null): boolean {
    if (c.fled || c.t < 0) return false;
    const plan = planFlee(c.plan, c.post, c.t, from);
    if (!plan) return false;
    c.plan = plan;
    c.t = 0;
    c.fled = true;
    return true;
  }

  /** The animal at this point of the canvas: its own outline, or a
   * finger's width round its middle, whichever is bigger. The nearer of
   * two, if both. */
  private onCritter(x: number, y: number): Critter | null {
    let best: Critter | null = null;
    let bestD = Infinity;
    for (const c of this.critters) {
      if (!c.root.visible) continue;
      const box = this.tmpBox.setFromObject(c.root);
      const p = this.sightAt(x, y, (box.min.z + box.max.z) / 2);
      box.getCenter(this.tmp).project(this.camera);
      const sx = (this.tmp.x * 0.5 + 0.5) * this.width;
      const sy = (-this.tmp.y * 0.5 + 0.5) * this.height;
      const d = Math.hypot(sx - x, sy - y);
      const inside =
        p && p.x >= box.min.x - 0.05 && p.x <= box.max.x + 0.05 && p.y >= box.min.y - 0.05 && p.y <= box.max.y + 0.05;
      if ((inside || d <= TAP_MIN_RADIUS) && d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  /** A tap on the squirrel (#839) or the chipmunk sends it skittering
   * off, away from the finger. True if the tap was on one. */
  shoo(x: number, y: number): boolean {
    const c = this.onCritter(x, y);
    if (!c) return false;
    const p = this.sightAt(x, y, c.root.position.z);
    // Mid air it can't change course: the tap is still its, and it is
    // asked again next frame through `shooed`.
    if (!this.startle(c, p ? p.x : null)) c.shooed = p ? p.x : c.root.position.x + 0.01;
    return true;
  }

  private moveCritter(dt: number): void {
    for (const c of [...this.critters]) this.moveOne(c, dt);
  }

  private moveOne(c: Critter, dt: number): void {
    c.t += dt;
    if (c.t < 0) return;
    // A tap it could not answer in mid air, or a turkey, pheasant or duck
    // walking in (#838): squirrels and chipmunks keep well clear of them.
    if (!c.fled && c.shooed !== null && this.startle(c, c.shooed)) c.shooed = null;
    if (!c.fled) {
      for (const a of this.actors.values()) {
        if (!a.walker || a.phase === "leaving") continue;
        if (this.startle(c, a.root.position.x)) break;
      }
    }
    const pose = critterPose(c.plan, c.post, c.t);
    if (!pose) {
      this.removeCritter(c);
      return;
    }
    c.root.visible = true;
    c.root.position.set(pose.x, pose.y, pose.z);
    c.root.rotation.set(pose.pitch, pose.yaw, pose.roll);
    c.body.rotation.x = pose.body;
    c.head.rotation.set(pose.head[0], pose.head[1], pose.head[2]);
    c.arms[0].rotation.x = pose.arms[0];
    c.arms[1].rotation.x = pose.arms[1];
    c.legs[0].rotation.x = pose.legs[0];
    c.legs[1].rotation.x = pose.legs[1];
    c.tail[0].rotation.x = pose.tail[0];
    c.tail[1].rotation.set(pose.tail[1], pose.flick * 0.6, 0);
    c.tail[2].rotation.set(pose.tail[2], pose.flick, 0);
    c.mouthful.visible = pose.carry;
    if (c.pouches.length) {
      const [sx, sy, sz] = pouchScale(pose.pouch);
      for (const p of c.pouches) p.scale.set(sx, sy, sz);
    }
    if (pose.eat && !c.ate) {
      c.root.updateMatrixWorld(true);
      c.head.getWorldPosition(this.tmp2);
      // The snout is a little ahead of the head's joint.
      const reach = c.plan.kind === "chipmunk" ? 0.09 : 0.18;
      const ahead = Math.sin(pose.yaw) * reach;
      this.eatGroundSeed(this.tmp2.x + ahead, this.tmp2.z + Math.cos(pose.yaw) * reach);
    }
    c.ate = pose.eat;
  }

  /** The bird passing over at this point of the canvas, or null. Its circle
   * is generous: it is moving, and the audience includes older hands. */
  pickFlyover(x: number, y: number): Overhead | null {
    const targets: TapTarget[] = [];
    this.passes.forEach((pass, i) => {
      for (const f of pass.birds) {
        if (!f.root.visible) continue;
        const p = f.root.position;
        this.tmp.copy(p).project(this.camera);
        const cx = (this.tmp.x * 0.5 + 0.5) * this.width;
        const cy = (-this.tmp.y * 0.5 + 0.5) * this.height;
        // Half its wings as drawn; one sweeping past the lens (#905) is
        // not most of the screen to the finger.
        this.tmp.set(p.x + f.root.scale.x / 2, p.y, p.z).project(this.camera);
        const r = Math.min(Math.abs((this.tmp.x * 0.5 + 0.5) * this.width - cx), Math.min(this.width, this.height) * 0.2);
        targets.push({ id: String(i), x: cx, y: cy, r: Math.max(r, TAP_MIN_RADIUS * 1.4) });
      }
    });
    const hit = tappedBird(targets, x, y);
    return hit === null ? null : (this.passes[Number(hit)]?.bird ?? null);
  }

  private endPass(pass: Pass, told = true): void {
    for (const f of pass.birds) {
      this.scene.remove(f.root);
      for (const m of f.materials) m.dispose();
    }
    pass.label.remove();
    this.passes = this.passes.filter((p) => p !== pass);
    if (told) this.events.onFlownOver?.(pass.bird.species_sci);
  }

  private flyPasses(dt: number): void {
    for (const pass of [...this.passes]) {
      pass.t += dt;
      if (pass.t > pass.plan.durationS) {
        this.endPass(pass);
        continue;
      }
      pass.birds.forEach((f, i) => {
        // The front light reaches a bird coming close as it comes (#905):
        // none of it in the far sky, all of it by the time it is beside
        // the feeder.
        if (f.front) {
          const lit = Math.min(1, Math.max(0, swoopStage(pass.plan, pass.t - pass.plan.mates[i].lag)));
          f.front.value.copy(this.rim.front!.value).multiplyScalar(lit * lit);
        }
        const pose = flyoverPose(pass.plan, i, pass.t, this.camera.position);
        f.root.visible = pose !== null;
        if (!pose) return;
        f.root.position.set(pose.x, pose.y, pose.z);
        f.root.scale.setScalar(pass.plan.span * pose.size);
        // Seen side on from the ground, a wing is a line. A bird over the
        // yard is shown tipped toward the viewer, the wing nearer them
        // raised, so its spread wings and its underside are seen: the
        // view of a hawk overhead.
        const cx = this.camera.position.x - pose.x;
        const cz = this.camera.position.z - pose.z;
        const near = (Math.cos(pose.heading) * cx - Math.sin(pose.heading) * cz) / Math.max(0.001, Math.hypot(cx, cz));
        // One sweeping past the lens (#905) is already banked over for
        // the viewer, and needs less of the tip.
        const by = Math.min(1, Math.max(0, swoopStage(pass.plan, pass.t - pass.plan.mates[i].lag) - 1));
        const tilt = SHOW_TILT * (1 - SWOOP_LESS_TILT * by);
        // Yaw to its heading, then the nose up or down, then the bank.
        // (One rolling for the viewer itself has no need of it either.)
        f.root.rotation.set(-pose.pitch, pose.heading, pose.bank + tilt * near * pose.tip, "YXZ");
        // The head keeps level through a bank, and a soaring bird's looks
        // down and about (#905).
        f.head.rotation.set(pose.lookDown, -pose.bank * 0.4 + pose.lookYaw, 0);
        f.tail.scale.set(1 + pose.fan * 0.45, 1, 1);
        f.tail.rotation.set(-pose.pitch * 0.5, 0, pose.twist);
        const [l1, l2, r1, r2] = f.wings;
        l1.rotation.z = pose.arm;
        r1.rotation.z = -pose.arm;
        // The hands, drawn back when it comes down fast.
        l2.rotation.set(0, pose.sweep * HAND_SWEEP, pose.hand);
        r2.rotation.set(0, -pose.sweep * HAND_SWEEP, -pose.hand);
      });
    }
  }

  /** A pass's name rides under its leader while the leader is in sight. */
  private placeFlyLabels(): void {
    for (const pass of this.passes) {
      const lead = pass.birds.find((f) => f.root.visible);
      if (!lead) {
        pass.label.style.opacity = "0";
        continue;
      }
      const p = lead.root.position;
      // One that comes close (#905) leaves by a top corner: its name goes
      // with it, not left behind under where it went out.
      const gone = pass.plan.swoop !== null && Math.abs(this.tmp.copy(p).project(this.camera).y) > 1;
      this.tmp.set(p.x, p.y - pass.plan.span * 0.28, p.z).project(this.camera);
      const x = (this.tmp.x * 0.5 + 0.5) * this.width;
      const y = (-this.tmp.y * 0.5 + 0.5) * this.height;
      const inside = !gone && x > this.width * 0.04 && x < this.width * 0.96 && y > 0 && y < this.height;
      if (inside) pass.seen = true;
      pass.label.style.opacity = inside ? "1" : "0";
      pass.label.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0)`;
    }
  }

  /** Stop a bird's song where it is, without the end-of-song callback:
   * for a filler song cut short by a real one. */
  hush(species_sci: string) {
    const a = this.actors.get(species_sci);
    if (!a || a.phase !== "singing") return;
    a.phase = "perched";
    a.song = null;
  }

  /** The bird the visitor tapped, held close until let go (#752). */
  private focus: string | null = null;

  /** Hold the camera on one bird, or (null) let it frame the feeder again.
   * A bird that leaves lets go of the camera by itself. */
  setFocus(species_sci: string | null): void {
    // A newly tapped bird gets its close-up as chosen, not the wheel's zoom.
    if (species_sci !== null && species_sci !== this.focus) {
      this.zoom = 1;
      this.zoomMax = 1;
      this.pan = { x: 0, y: 0 };
    }
    // A card is opening: nothing looks in over it (#850).
    if (species_sci !== null) this.unpeek();
    this.focus = species_sci;
  }

  // --- The visitor's own zoom (#831) ----------------------------------------

  /** The wheel's zoom on top of the frame the camera chose: above 1 is
   * further out. It eases back to 1 a few seconds after the last step. */
  private zoom = 1;
  /** How far out the wheel may go from the frame chosen last. */
  private zoomMax = 1;
  /** Where the wheel has moved the view to keep the cursor's point still
   * (#837), in scene units; eases home with the zoom. */
  private pan = { x: 0, y: 0 };
  /** The camera's own frame and the whole feeder's, as last aimed. */
  private wanted: Frame | null = null;
  private wholeFrame: Frame | null = null;
  /** Seconds since the wheel last turned. */
  private zoomIdle = Infinity;

  /** Turn the wheel by `deltaY` pixels (positive pulls back) with the
   * cursor at `ux`, `uy`, -1 to 1 across the screen (up is +1): the point
   * under the cursor stays under it, so the visitor zooms where they point. */
  wheel(deltaY: number, ux = 0, uy = 0): void {
    this.zoom = lookWheel(this.zoom, deltaY, Math.max(this.zoomMax, this.zoom));
    this.zoomIdle = 0;
    if (!this.wanted || !this.wholeFrame) return;
    const next = lookFrame(this.wanted, this.wholeFrame, this.zoom, this.aspect);
    this.pan = lookPan(this.frame, this.aspect, ux, uy, next);
  }

  /** Hold the zoom, then ease it back home. */
  private easeZoom(dt: number): void {
    this.zoomIdle += dt;
    if (this.zoomIdle < LOOK_ZOOM_HOLD_S) return;
    if (this.zoom !== 1) {
      const log = approach(Math.log(this.zoom), 0, LOOK_ZOOM_BACK_RATE, dt);
      this.zoom = Math.abs(log) < 0.002 ? 1 : Math.exp(log);
    }
    this.pan.x = approach(this.pan.x, 0, LOOK_ZOOM_BACK_RATE, dt);
    this.pan.y = approach(this.pan.y, 0, LOOK_ZOOM_BACK_RATE, dt);
    if (this.zoom === 1 && Math.hypot(this.pan.x, this.pan.y) < 0.002) this.pan = { x: 0, y: 0 };
  }

  /** Which bird is at this point of the canvas, in CSS pixels from its top
   * left: a bird on its perch, or null. */
  pick(x: number, y: number): string | null {
    const targets: TapTarget[] = [];
    for (const a of this.actors.values()) {
      if (a.phase === "arriving" || a.phase === "leaving") continue;
      const p = a.root.position;
      // A bird on the cage may be on its back or head down: its middle is
      // off its feet in whatever direction its own "up" points.
      // A bird on the ground is its own height: its middle is half way up.
      const walks = a.walker ? GROUND_BIRDS[a.walker.kind].tall * 0.5 : 0;
      const tall = walks || 0.42 * a.size * (1 - 0.5 * a.cling);
      const ux = -Math.sin(a.roll) * tall;
      const uy = Math.cos(a.roll) * tall;
      this.tmp.set(p.x + ux, p.y + uy, p.z).project(this.camera);
      const cx = (this.tmp.x * 0.5 + 0.5) * this.width;
      const cy = (-this.tmp.y * 0.5 + 0.5) * this.height;
      this.tmp.set(p.x + ux, p.y + uy + (walks || 0.5 * a.size), p.z).project(this.camera);
      const top = (-this.tmp.y * 0.5 + 0.5) * this.height;
      targets.push({ id: a.bird.species_sci, x: cx, y: cy, r: Math.abs(cy - top) });
    }
    const sci = tappedBird(targets, x, y);
    // A bird on the suet shares its patch of screen with the cage. The tap
    // is the cage's when it lands on the cage and nearer its middle than
    // the bird's (#769).
    if (sci && this.actors.get(sci)?.grip && this.touching(x, y) === "cage") {
      const bird = targets.find((t) => t.id === sci);
      const c = this.cageTurn(this.layout.cage.x, this.layout.cage.y, this.swing.angle);
      this.tmp.set(c.x, c.y, CAGE_Z).project(this.camera);
      const cx = (this.tmp.x * 0.5 + 0.5) * this.width;
      const cy = (-this.tmp.y * 0.5 + 0.5) * this.height;
      if (bird && Math.hypot(cx - x, cy - y) < Math.hypot(bird.x - x, bird.y - y)) return null;
    }
    return sci;
  }

  phaseOf(species_sci: string): BirdPhase {
    return this.actors.get(species_sci)?.phase ?? "gone";
  }

  get singers(): number {
    let n = 0;
    for (const a of this.actors.values()) if (a.phase === "singing") n++;
    return n;
  }

  private remove(species_sci: string): void {
    const a = this.actors.get(species_sci);
    if (!a) return;
    this.scene.remove(a.root);
    a.label.remove();
    for (const m of a.materials) m.dispose();
    this.actors.delete(species_sci);
  }

  // --- The loop -------------------------------------------------------------

  start(): void {
    const tick = (ms: number) => {
      if (this.disposed) return;
      const dt = this.last ? Math.min(0.05, (ms - this.last) / 1000) : 0.016;
      this.last = ms;
      this.step(dt);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }

  /** Advance the scene by `dt` seconds and draw it. */
  step(dt: number): void {
    this.clock += dt;
    this.swayCage(dt);
    for (const a of [...this.actors.values()]) this.animate(a, dt);
    this.flyPasses(dt);
    this.moveCritter(dt);
    this.dropSeeds(dt);
    this.refillGroundSeed();
    this.driftSnow(dt);
    this.settleThermometer(dt);
    this.aim(dt);
    this.movePeeker(dt);
    this.spotlight(dt);
    this.fallAndBlow(dt);
    this.driftAir(dt);
    this.placeThermometer(dt);
    this.renderer.render(this.scene, this.camera);
    this.placeLabels(dt);
    this.placeFlyLabels();
  }

  dispose(): void {
    for (const texture of this.plumages.values()) texture.dispose();
    this.disposed = true;
    this.stop();
    for (const sci of [...this.actors.keys()]) this.remove(sci);
    this.clearFlyovers();
    this.clearCritter();
    this.clearPeek();
    (this.snow.object.material as THREE.PointsMaterial).map?.dispose();
    const glow = this.fireflies.points.material as THREE.PointsMaterial;
    glow.map?.dispose();
    glow.dispose();
    this.fireflies.points.geometry.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (o === this.snow.object || o === this.rain.object) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
    });
    this.renderer.dispose();
  }

  /** Which way a flight runs at `u` of its path: its heading over the
   * ground, its climb (the rise in a unit of path), and how much of its
   * run is over the ground (1) and how much is climb or drop (0). The
   * answer is one object, written afresh by each call. */
  private courseAt(f: Flight, u: number): { heading: number; climb: number; level: number } {
    const ahead = flightAt(f, Math.min(1, u + HEADING_SPAN), this.tmp);
    const behind = flightAt(f, Math.max(0, u - HEADING_SPAN), this.tmp2);
    const run = Math.max(0.001, ahead.distanceTo(behind));
    this.course.heading = Math.atan2(ahead.x - behind.x, ahead.z - behind.z);
    this.course.climb = (ahead.y - behind.y) / run;
    this.course.level = Math.hypot(ahead.x - behind.x, ahead.z - behind.z) / run;
    return this.course;
  }

  /** The far end of a flight to or from `perch`, and the point the path
   * bends through beside the perch. Birds come and go at every angle to
   * the viewer: across the screen from either side, small out of the
   * distance beyond the feeder, or in past the viewer's shoulder. */
  private flightEnds(
    perch: THREE.Vector3,
    rnd: () => number,
  ): { away: THREE.Vector3; near: THREE.Vector3 } {
    const side = rnd() < 0.5 ? -1 : 1;
    const way = rnd();
    const away = new THREE.Vector3();
    const near = new THREE.Vector3();
    if (way < 0.4) {
      // Across the screen.
      away.set(side * (11 + rnd() * 4), perch.y + 2.5 + rnd() * 3.5, 0.5 + rnd() * 2.5);
      near.set(perch.x + side * (2.2 + rnd()), perch.y + 1.6 + rnd() * 0.7, 0.9);
    } else if (way < 0.72) {
      // Out of the distance, over the firs and the feeder's roof.
      away.set(side * (3 + rnd() * 9), perch.y + 5 + rnd() * 4, -32 - rnd() * 14);
      near.set(perch.x + side * (1.2 + rnd()), perch.y + 3.2 + rnd() * 0.8, 1.8);
    } else {
      // From behind the viewer, close past one shoulder.
      const behind = this.camera.position.z + 2.5;
      away.set(perch.x + side * (2.5 + rnd() * 3), perch.y + 1.2 + rnd() * 1.8, behind);
      near.set(perch.x + side * (1.4 + rnd()), perch.y + 1.5 + rnd() * 0.6, 2.6);
    }
    return { away, near };
  }

  /** A swoop's far end and bend: high out of the distance on one side, down
   * to the perch's own height out in front of the feeder on the other, so
   * the bird crosses the whole scene and comes in level and low. The path
   * never drops below the perch, where the shelf and the post are. */
  private swoopEnds(
    perch: THREE.Vector3,
    rnd: () => number,
  ): { away: THREE.Vector3; near: THREE.Vector3 } {
    const side = rnd() < 0.5 ? -1 : 1;
    return {
      away: new THREE.Vector3(side * (9 + rnd() * 3), perch.y + 6.5 + rnd() * 1.5, -20 - rnd() * 6),
      near: new THREE.Vector3(perch.x - side * (3.2 + rnd()), perch.y + 0.2, 2.8),
    };
  }

  // --- One bird, one frame --------------------------------------------------

  private animate(a: Actor, dt: number): void {
    a.t += dt;
    if (a.t < 0) return;
    a.root.visible = true;
    if (a.phase === "perched") a.sinceSong += dt;
    if (a.walker) {
      this.animateWalker(a, a.walker, dt);
      return;
    }
    const p = a.parts;
    // Everything below sets a POSE: targets for this frame, written at the end.
    let bodyPitch = 0;
    let headPitch = 0;
    let tailPitch = 0;
    let legSwing = 0;
    let flapAmp = 0;
    let flapHz = 9;
    let foldTo = 0;
    let lift = 0;
    let beakTo = 0;
    let glide = 0;
    let glance = false;

    if ((a.phase === "arriving" || a.phase === "leaving") && a.flight) {
      const f = a.flight;
      const raw = clamp01(a.t / f.durationS);
      const arriving = a.phase === "arriving";
      if (!arriving) {
        // Off the suet cage from under it or head down (#777): the bird
        // rights itself as it lets go, before it has gone anywhere.
        a.roll = approach(a.roll, 0, RIGHTING_RATE, dt);
        a.sway = approach(a.sway, 0, RIGHTING_RATE, dt);
        a.cling = approach(a.cling, 0, RIGHTING_RATE, dt);
      }
      if (f.toFromEye) f.to.copy(this.camera.position).add(f.toFromEye);
      // Arrivals brake into the perch; departures gather speed.
      // One leaving over the viewer's head speeds up less, so the close
      // pass lasts long enough to see (#848).
      const u = arriving ? arrivalProgress(raw) : Math.pow(raw, f.toFromEye ? 1.7 : 2.2);
      flightAt(f, u, a.root.position);
      const course = this.courseAt(f, u);
      const climb = course.climb;
      let heading = course.heading;
      if (f.veer) {
        // A bent path may drop steeply for a moment, where its heading
        // swings about: the bird's own comes round to it by degrees (#908).
        heading = f.veer.heading = veerHeading(f.veer.heading, heading, course.level, dt);
      }
      if (arriving) {
        // A swooping bird holds its line longer before it flares to land.
        const flareFrom = a.swoop ? 0.72 : 0.5;
        const flare = smooth(clamp01((raw - flareFrom) / (1 - flareFrom)));
        // Where this flight ends: a bird that will give up the cage once
        // it has landed there (#908) has a shelf perch in its record.
        const onto = a.shift ? SUET_PERCH : a.bird.perch;
        let yawTo = this.perchYaw(onto);
        let legsTo = onto === SUET_PERCH ? CLING_LEGS : -0.35;
        if (f.veer) {
          // Bending away from the cage, it stops shaping to land on it.
          const cage = veerLeft(u, f.veer.from, f.veer.to);
          yawTo = lerpAngle(yawTo, this.perchYaw(SUET_PERCH), cage);
          legsTo = lerp(legsTo, CLING_LEGS, cage);
        }
        // It turns to its perch the short way round, and keeps to that way
        // however its heading swings (#908).
        f.turn = landingTurn(f.turn, heading, yawTo, flare > 0);
        a.yaw = halfTurn(heading + f.turn * flare);
        bodyPitch = lerp(-climb * 0.6 - 0.1, -0.85, flare);
        headPitch = lerp(0.1, 0.6, flare);
        tailPitch = lerp(0, -0.5, flare);
        legSwing = lerp(1.25, legsTo, flare);
        flapAmp = lerp(0.95, 1.2, flare);
        flapHz = lerp(7, 11, flare);
        // Mid-approach the bird sets its wings and glides.
        glide = a.swoop
          ? smooth(clamp01((raw - 0.1) / 0.1)) * (1 - smooth(clamp01((raw - 0.7) / 0.12)))
          : smooth(clamp01((raw - 0.22) / 0.12)) * (1 - smooth(clamp01((raw - 0.52) / 0.14)));
        if (raw >= 1) {
          a.phase = nextPhase(a.phase, "landed");
          a.t = 0;
          a.flight = null;
          a.hop = 0;
          a.label.style.opacity = "1";
          if (a.key !== COMPANION) this.events.onPerched?.(a.bird.species_sci);
        }
      } else {
        const launch = smooth(clamp01(raw / 0.25));
        a.yaw = lerpAngle(a.yaw, heading, clamp01(dt * 8));
        bodyPitch = lerp(-0.7, -climb * 0.6 - 0.1, launch);
        headPitch = lerp(0.5, 0.1, launch);
        legSwing = lerp(0, 1.25, launch);
        flapAmp = lerp(1.25, 0.95, launch);
        flapHz = lerp(12, 7.5, launch);
        glide = smooth(clamp01((raw - 0.6) / 0.15)) * (1 - smooth(clamp01((raw - 0.85) / 0.1))) * 0.8;
        if (raw >= 1) {
          const sci = a.bird.species_sci;
          const overhead = f.toFromEye !== undefined;
          this.remove(a.key);
          if (a.key !== COMPANION) this.events.onGone?.(sci, overhead, a.plumage);
          return;
        }
      }
    } else {
      // On the perch: folded, breathing, looking about.
      foldTo = 1;
      // On the suet cage, or still on it for a moment after being put off.
      const waiting = a.shift !== null && a.shiftT < 0;
      const onCage = waiting || (a.bird.perch === SUET_PERCH && !a.shift);
      let scramble = 0;
      let clear = 0;
      if (a.shift) {
        const held = a.shiftT < 0;
        a.shiftT += dt;
        if (a.shiftT >= 0) {
          // It goes from where it is now: the cage has swung since the
          // woodpecker was heard, and the bird may have landed since (#908).
          if (held) shiftPath(a.root.position, a.shift.to, a.shift);
          if (a.grip) {
            this.pushCage(PUSH_LEAVE * a.size);
            a.grip = null;
          }
          // Off the cage and down to the shelf: a flutter, not a flight.
          const u = clamp01(a.shiftT / a.shift.durationS);
          bezier(a.shift, smooth(u), a.root.position);
          scramble = Math.sin(u * Math.PI);
          a.yaw = lerpAngle(a.yaw, this.perchYaw(a.bird.perch), clamp01(dt * 7));
          if (u >= 1) {
            a.shift = null;
            a.hop = 0;
          }
        }
      } else if (!onCage) {
        // Facing the way its perch does, or turned to another bird (#788).
        // Turning right round is done with a hop.
        const side = this.attendSide(a);
        const want = side ? side * ATTEND_YAW : this.perchYaw(a.bird.perch);
        if (Math.sign(want) !== Math.sign(a.yaw) && Math.abs(want - a.yaw) > 0.8 && a.hop >= 1 && a.peckT < 0) a.hop = 0;
        a.yaw = lerpAngle(a.yaw, want, clamp01(dt * 9));
      }
      if (onCage) {
        // Work round the cake: upright, underneath on its back, head down.
        a.holdIn -= dt;
        if (a.holdIn <= 0 && a.peckT < 0 && a.phase === "perched" && !waiting) {
          const rnd = rand01(a.seed + Math.floor(this.clock * 613));
          const was = SUET_HOLDS[a.hold] ?? SUET_HOLDS[0];
          a.hold = nextSuetHold(a.hold, rnd(), a.bird.species_sci.startsWith("Sitta "));
          a.holdIn = 6 + rnd() * 8;
          // Its weight goes one way, the cage the other.
          const to = SUET_HOLDS[a.hold] ?? SUET_HOLDS[0];
          this.pushCage((to.dx < was.dx ? 1 : -1) * PUSH_GRIP * a.size);
        }
        const hold = SUET_HOLDS[a.hold] ?? SUET_HOLDS[0];
        const cage = this.layout.cage;
        const pos = a.root.position;
        if (!a.grip) {
          // Just landed: take hold where it is, and the cage takes its weight.
          const here = this.cageTurn(pos.x, pos.y, -this.swing.angle);
          a.grip = { x: here.x - cage.x, y: here.y - cage.y };
          this.pushCage(-PUSH_LAND * a.size);
        }
        // A bigger bird's feet are the same place; its body is further out.
        const grip = a.grip;
        const far = Math.hypot(hold.dx - grip.x, hold.dy - grip.y) + Math.abs(hold.roll - a.roll) * 0.2;
        scramble = Math.max(scramble, clamp01(far / 0.12));
        grip.x = approach(grip.x, hold.dx, 4.5, dt);
        grip.y = approach(grip.y, hold.dy, 4.5, dt);
        // Shaken off by a hard tap, it lets go and hovers just clear of the
        // cage, which swings on without it, then takes hold again.
        let off = 0;
        if (a.flutter > 0) {
          a.flutter -= dt;
          off = smooth(clamp01(Math.min(a.flutter / 0.3, (FLUTTER_S - a.flutter) / 0.2)));
          scramble = Math.max(scramble, off);
          a.peckT = -1;
          a.holdIn = Math.max(a.holdIn, 2);
        }
        const reach = Math.hypot(grip.x, grip.y) || 1;
        const outX = (grip.x / reach) * FLUTTER_OUT * off;
        const outY = (grip.y / reach) * FLUTTER_OUT * off + 0.08 * off;
        clear = off;
        // Otherwise the bird rides the cage as it swings.
        const at = this.cageTurn(cage.x + grip.x + outX, cage.y + grip.y + outY, this.swing.angle * (1 - off));
        pos.x = at.x;
        pos.y = at.y;
        pos.z = approach(pos.z, CAGE_Z + CAGE_THICK / 2 + 0.03, 7, dt);
        a.roll = approach(a.roll, hold.roll, 4.5, dt);
        a.yaw = lerpAngle(a.yaw, hold.facing * CLING_YAW, clamp01(dt * 6));
      } else {
        a.roll = approach(a.roll, 0, 9, dt);
      }
      a.sway = onCage ? this.swing.angle * (1 - clear) : 0;
      a.cling = approach(a.cling, onCage ? 1 : 0, 9, dt);
      if (scramble > 0.05) {
        // Wings out for balance while it changes its grip.
        foldTo = 1 - 0.75 * scramble;
        flapAmp = 0.9;
        flapHz = 13;
        a.peckIn = Math.max(a.peckIn, 0.8);
      }
      const c = a.cling;
      bodyPitch = lerp(-0.5, CLING_BODY, c) + Math.sin(this.clock * 1.7 + a.seed) * 0.02;
      headPitch = lerp(0.42, CLING_HEAD, c);
      tailPitch = lerp(0.22, CLING_TAIL, c);
      const woodpecker = woodpeckerPose(a.bird.species_sci);
      if (woodpecker) {
        bodyPitch += woodpecker.body * (1 - c);
        headPitch += woodpecker.head * (1 - c);
        // Brace the stiff tail against the wire instead of trailing it behind.
        tailPitch -= 0.39 * c;
      }
      if (a.bird.species_sci === "Cardinalis cardinalis") {
        tailPitch += 0.17 * Math.max(0, Math.sin(this.clock * 0.9 + a.seed)) ** 12;
      }
      legSwing = CLING_LEGS * c;
      a.lookIn -= dt;
      if (a.lookIn <= 0) {
        // Birds do not pan their heads; they snap between looks.
        const rnd = rand01(a.seed + Math.floor(this.clock * 1000));
        a.headYawTo = (rnd() - 0.5) * 1.9;
        a.headTiltTo = (rnd() - 0.5) * 0.5;
        a.lookIn = 0.5 + rnd() * 2.4;
        const side = this.attendSide(a);
        if (side) {
          // Listening: eyes on the other bird, head cocked one way and then
          // the other, as if it were weighing up the song (#788).
          const want = side * (onCage ? CLING_YAW : ATTEND_YAW);
          a.headYawTo = Math.max(-1.1, Math.min(1.1, want - a.yaw)) + (rnd() - 0.5) * 0.2;
          a.headTiltTo = (a.headTilt > 0 ? -1 : 1) * ATTEND_TILT * (0.7 + rnd() * 0.3);
          a.lookIn = 0.9 + rnd() * 1.2;
        }
      }
      // Between songs a bird eats: a few quick pecks at the seed on the
      // shelf, then it straightens and works the seed in its beak.
      let dipTo = 0;
      if (a.phase === "perched" && a.hop >= 1) {
        if (a.peckT < 0) {
          a.peckIn -= dt;
          // Nobody eats in the middle of a conversation.
          if (a.attend) a.peckIn = Math.max(a.peckIn, 0.6);
          if (a.peckIn <= 0) {
            const rnd = rand01(a.seed + Math.floor(this.clock * 977));
            a.peckT = 0;
            a.pecks = 2 + Math.floor(rnd() * 3);
            a.peckIn = 3 + rnd() * 7;
            if (onCage) {
              // Jabbing at the cake rocks the cage a little.
              a.knockAt = -1;
              this.pushCage((rnd() < 0.5 ? 1 : -1) * PUSH_PECK * a.size);
            } else {
              // Now and then one of the pecks sends a seed over the edge.
              a.knockAt =
                !a.shift && rnd() < SEED_KNOCK_CHANCE
                  ? PECK_LEAN_S + PECK_EACH_S * (Math.floor(rnd() * a.pecks) + 0.3)
                  : -1;
            }
          }
        } else {
          a.peckT += dt;
          if (a.knockAt >= 0 && a.peckT >= a.knockAt) {
            a.knockAt = -1;
            this.knockSeed(a);
          }
          const pose = peckPose(a.peckT, a.pecks);
          if (pose.done) {
            a.peckT = -1;
            a.fed = true;
          }
          // The beak touches at the bottom of each jab.
          const touch = pose.dip > 0.95;
          if (touch && !a.struck) {
            this.events.onSound?.({ kind: "tick", what: onCage ? "suet" : "peck", perch: a.bird.perch });
          }
          a.struck = touch;
          dipTo = pose.dip;
          beakTo = pose.beak;
          if (pose.dip > 0) {
            // Eyes on the seed, and no hop mid-peck.
            a.headYawTo = 0;
            a.headTiltTo = 0;
            a.lookIn = Math.max(a.lookIn, 0.25);
            a.hopIn = Math.max(a.hopIn, 0.8);
          }
        }
      } else {
        // A song (or a hop) interrupts the meal.
        a.peckT = -1;
      }
      glance = onCage && !waiting && a.phase === "perched" && !a.attend && a.peckT < 0 &&
        a.flutter <= 0 && a.roll > 3 && looksOut(a.bird.species_sci, SUET_HOLDS[a.hold].name, a.peckIn, a.holdIn);
      a.dip = approach(a.dip, dipTo, 30, dt);
      bodyPitch += a.dip * lerp(PECK_BODY + (woodpecker?.peck ?? 0), CLING_PECK_BODY, c);
      headPitch += a.dip * lerp(PECK_HEAD, CLING_PECK_HEAD, c);
      tailPitch += a.dip * PECK_TAIL * (1 - c);
      lift -= a.dip * 0.05 * (1 - c);
      a.hopIn -= dt;
      if (a.hopIn <= 0 && a.phase === "perched" && a.peckT < 0 && !onCage && !a.shift) {
        a.hop = 0;
        a.hopIn = 5 + (a.seed % 7) + Math.sin(this.clock) * 2;
      }
      if (a.phase === "singing" && a.song) {
        const at = a.song.clock();
        beakTo = beakAt(a.song.track, at);
        headPitch -= 0.28 + beakTo * 0.12;
        bodyPitch -= 0.08;
        tailPitch -= beakTo * 0.3;
        a.headYawTo *= 0.3;
        if (at >= a.song.durationS) {
          a.song = null;
          a.phase = nextPhase(a.phase, "song_over");
          // Straight back to the seed (#841).
          a.peckIn = Math.min(a.peckIn, AFTER_SONG_PECK_S.min + AFTER_SONG_PECK_S.more * rand01(a.seed + Math.floor(this.clock * 211))());
          this.events.onPerched?.(a.bird.species_sci);
        }
      }
    }

    // A landing, and now and then a restless bird, bounces on the perch.
    if (a.hop < 1) {
      a.hop = Math.min(1, a.hop + dt / 0.45);
      lift += -Math.sin(a.hop * Math.PI * 2) * (1 - a.hop) * 0.09;
    }

    a.fold = foldTo > a.fold ? Math.min(foldTo, a.fold + dt / FOLD_S) : Math.max(foldTo, a.fold - dt / 0.18);
    a.flap += dt * flapHz * Math.PI * 2;
    a.beak = beakTo;
    a.headYaw = approach(a.headYaw, foldTo ? a.headYawTo : 0, 16, dt);
    a.headTilt = approach(a.headTilt, foldTo ? a.headTiltTo : 0, 16, dt);

    // Ease the whole turn, including interruptions by a song or takeoff.
    if (glance || a.glance > 0) {
      a.glance = clamp01(a.glance + (glance ? 1 : -1) * dt / 0.42);
      const turn = smooth(a.glance);
      bodyPitch -= 0.36 * turn;
      headPitch -= 2.4 * turn;
    }
    const k = smooth(a.fold);
    const open = 1 - k;
    const effort = open * (1 - glide);
    // Yaw first, then the roll as the viewer sees it (a bird on the suet).
    a.root.rotation.set(0, a.yaw, a.roll + a.sway, "ZYX");
    p.body.rotation.x = bodyPitch;
    p.body.position.y = a.bodyRestY + lift - 0.019 * effort * Math.sin(a.flap);
    p.body.scale.setScalar(1 + a.beak * 0.035);
    p.head.rotation.set(headPitch, a.headYaw * (1 - a.glance), a.headTilt, "YXZ");
    const flick = juncoFlick(a.bird.species_sci, this.clock + a.seed) * k;
    p.tail.rotation.x = tailPitch + 0.21 * flick + 0.06 * effort * Math.sin(a.flap - 0.7);
    p.tail.scale.x = 1 + 0.75 * flick + open * (a.phase === "arriving" ? 0.68 : 0.24);
    p.beakLower.rotation.x = a.beak * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -a.beak * BEAK_MAX_RAD * 0.3;
    p.crest.rotation.x = crestPitch(a.bird.species_sci, this.clock + a.seed) - a.beak * 0.25 - (a.phase === "arriving" ? 0.3 : 0);
    p.legL.rotation.x = legSwing;
    p.legR.rotation.x = legSwing;
    poseWing(p.wingL1, p.wingL2, 1, k, a.flap, flapAmp, glide);
    poseWing(p.wingR1, p.wingR2, -1, k, a.flap, flapAmp, glide);
  }

  // --- One bird on the ground, one frame (#794) ------------------------------

  /** A turkey, pheasant or duck: it walks in from the side of the yard, feeds
   * on the snow under the shelves, strolls a little, and walks off. The
   * same phases as a bird on the feeder ("arriving" is the walk in), so
   * songs, cards and conversations need know nothing about it. */
  private animateWalker(a: Actor, w: Walker, dt: number): void {
    const p = a.parts;
    const shape = GROUND_BIRDS[w.kind];
    const pos = a.root.position;
    let bodyPitch = shape.body + Math.sin(this.clock * 1.3 + a.seed) * 0.012;
    let neckPitch = shape.neck;
    let headPitch = shape.head;
    let tailPitch = shape.tail;
    let beakTo = 0;
    let pace = 0;
    const walkingThrough = a.phase === "arriving" || a.phase === "leaving";

    if (walkingThrough) {
      pace = shape.pace * (a.phase === "leaving" ? LEAVE_PACE : 1);
    } else {
      // Now and then it strolls a few steps along the ground. Not while it
      // eats, sings, struts, listens, or is being looked at closely.
      const busy = a.peckT >= 0 || a.phase === "singing" || w.strut > 0 || a.attend !== null;
      if (w.strolling) {
        pace = shape.pace * STROLL_PACE;
      } else if (!busy && this.focus !== a.bird.species_sci) {
        w.strollIn -= dt;
        if (w.strollIn <= 0) {
          const rnd = rand01(a.seed + Math.floor(this.clock * 547));
          w.toX = w.home + (rnd() * 2 - 1) * GROUND_WANDER;
          w.strolling = Math.abs(w.toX - pos.x) > 0.12;
          w.strollIn = 8 + rnd() * 12;
        }
      }
    }

    if (pace > 0) {
      const dx = w.toX - pos.x;
      const step = pace * dt;
      w.face = dx < 0 ? -1 : 1;
      if (Math.abs(dx) > step) {
        pos.x += w.face * step;
        w.gait += (step / strideLength(shape.leg)) * Math.PI * 2;
      } else {
        pos.x = w.toX;
        pace = 0;
        w.strolling = false;
        if (a.phase === "arriving") {
          a.phase = nextPhase(a.phase, "landed");
          a.t = 0;
          a.label.style.opacity = "1";
          // It ends its walk turned in toward the feeder.
          w.face = pos.x < 0 ? 1 : -1;
          this.events.onPerched?.(a.bird.species_sci);
        } else if (a.phase === "leaving") {
          const sci = a.bird.species_sci;
          this.remove(sci);
          this.events.onGone?.(sci);
          return;
        }
      }
    }
    w.moving = approach(w.moving, pace > 0 ? 1 : 0, 9, dt);
    a.yaw = lerpAngle(a.yaw, w.face * (pace > 0 ? WALK_YAW : STAND_YAW), clamp01(dt * 5));

    if (!walkingThrough) {
      // Looking about, in snaps, as the birds on the feeder do.
      a.lookIn -= dt;
      if (a.lookIn <= 0) {
        const rnd = rand01(a.seed + Math.floor(this.clock * 1000));
        a.headYawTo = (rnd() - 0.5) * 1.5;
        a.headTiltTo = (rnd() - 0.5) * 0.35;
        a.lookIn = 0.8 + rnd() * 2.8;
        const side = this.attendSide(a);
        if (side) {
          // Listening to a bird on the feeder: it keeps its feet and turns
          // its head, cocked one way and then the other (#788).
          a.headYawTo = Math.max(-1.1, Math.min(1.1, side * ATTEND_YAW - a.yaw)) + (rnd() - 0.5) * 0.2;
          a.headTiltTo = (a.headTilt > 0 ? -1 : 1) * ATTEND_TILT * (0.7 + rnd() * 0.3);
          a.lookIn = 0.9 + rnd() * 1.2;
        }
      }
      // It eats what has fallen under the shelves: the same bouts as at
      // the seed, with the whole neck going down to the snow.
      let dipTo = 0;
      if (a.phase === "perched" && pace === 0 && w.strutT < 0 && w.strut === 0) {
        if (a.peckT < 0) {
          a.peckIn -= dt;
          if (a.attend) a.peckIn = Math.max(a.peckIn, 0.6);
          if (a.peckIn <= 0) {
            const rnd = rand01(a.seed + Math.floor(this.clock * 977));
            a.peckT = 0;
            a.pecks = 2 + Math.floor(rnd() * 4);
            a.peckIn = 2 + rnd() * 5;
          }
        } else {
          a.peckT += dt;
          const pose = peckPose(a.peckT, a.pecks);
          if (pose.done) {
            a.peckT = -1;
            a.fed = true;
          }
          const touch = pose.dip > 0.95;
          if (touch && !a.struck) {
            this.events.onSound?.({ kind: "tick", what: "peck", perch: a.bird.perch });
            // Every other jab or so takes a seed off the ground (#835).
            if (rand01(a.seed + Math.floor(this.clock * 131))() < 0.5) {
              a.parts.beakUpper.getWorldPosition(this.tmp2);
              this.eatGroundSeed(this.tmp2.x, this.tmp2.z);
            }
          }
          a.struck = touch;
          dipTo = pose.dip;
          beakTo = pose.beak;
          if (pose.dip > 0) {
            a.headYawTo = 0;
            a.headTiltTo = 0;
            a.lookIn = Math.max(a.lookIn, 0.25);
          }
        }
      } else {
        a.peckT = -1;
      }
      a.dip = approach(a.dip, dipTo, 22, dt);
      const peck = GROUND_PECK[w.kind];
      bodyPitch += a.dip * peck.body;
      neckPitch += a.dip * peck.neck;
      headPitch += a.dip * peck.head;
      // The tail stays near level as the body tips, as a counterweight.
      tailPitch -= a.dip * peck.body * 0.75;

      if (a.phase === "singing" && a.song) {
        const at = a.song.clock();
        beakTo = beakAt(a.song.track, at);
        // It calls with its neck stretched up and forward.
        neckPitch += 0.12 + beakTo * 0.1;
        headPitch -= 0.3 + beakTo * 0.15;
        bodyPitch -= 0.05;
        a.headYawTo *= 0.3;
        if (at >= a.song.durationS) {
          a.song = null;
          a.phase = nextPhase(a.phase, "song_over");
          // Straight back to the seed (#841).
          a.peckIn = Math.min(a.peckIn, AFTER_SONG_PECK_S.min + AFTER_SONG_PECK_S.more * rand01(a.seed + Math.floor(this.clock * 211))());
          this.events.onPerched?.(a.bird.species_sci);
        }
      }

      // The tom struts: tail up and spread, wings dropped, chest out.
      if (w.fan) {
        if (w.strutT < 0) {
          w.strutIn -= dt;
          if (w.strutIn <= 0 && a.phase === "perched" && a.peckT < 0 && pace === 0) w.strutT = 0;
        }
        if (w.strutT >= 0) {
          w.strutT += dt;
          if (w.strutT >= STRUT_S && a.phase !== "singing") {
            w.strutT = -1;
            w.strutIn = strutRest(rand01(a.seed + Math.floor(this.clock * 389))());
          }
        }
      }
    } else {
      a.dip = approach(a.dip, 0, 22, dt);
      a.headYawTo = 0;
      a.headTiltTo = 0;
    }
    w.strut = clamp01(w.strut + ((w.strutT >= 0 ? 1 : -1) * dt) / STRUT_EASE_S);
    const strut = smooth(w.strut);

    a.beak = beakTo;
    a.headYaw = approach(a.headYaw, a.headYawTo, 14, dt);
    a.headTilt = approach(a.headTilt, a.headTiltTo, 14, dt);

    // The walk: legs swinging opposite, the forward foot lifted, the body
    // riding a little lower mid-stride, and the head thrust with each step.
    const walk = walkPose(w.gait);
    const m = w.moving;
    pos.y = -shape.leg * walk.sink * m;
    p.legL.rotation.x = walk.legL * m;
    p.legR.rotation.x = walk.legR * m;
    p.legL.scale.y = 1 - 0.16 * walk.liftL * m;
    p.legR.scale.y = 1 - 0.16 * walk.liftR * m;
    neckPitch += walk.nod * 0.14 * m;
    headPitch -= walk.nod * 0.14 * m;

    // A duck rolls onto the foot it is standing on.
    a.root.rotation.set(0, a.yaw, 0);
    p.body.rotation.set(bodyPitch, 0, Math.cos(w.gait) * shape.waddle * m);
    p.body.scale.setScalar(1 + a.beak * 0.02);
    w.neck.rotation.x = neckPitch;
    p.head.rotation.set(headPitch, a.headYaw, a.headTilt, "YXZ");
    p.beakLower.rotation.x = a.beak * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -a.beak * BEAK_MAX_RAD * 0.3;
    p.tail.rotation.x = tailPitch;
    if (w.fan) poseTurkey(p, w.neck, w.fan, strut);
  }

  // --- The weather ----------------------------------------------------------

  /** Move what falls. Snow and rain each ease toward their own level, so a
   * change of weather is a fade and never a cut. */
  private fallAndBlow(dt: number): void {
    const w = this.weather;
    // The wind comes in gusts: two slow swells, never on a beat.
    const swell = 0.75 + 0.25 * Math.sin(this.clock * 0.31) + 0.18 * Math.sin(this.clock * 0.83 + 1.7);
    this.gust = w.wind * w.windAcross * swell;
    this.yard.wind?.step(this.gust, dt, this.reducedMotion.matches);
    const cam = this.camera.position;
    const depth = Math.max(8, cam.z - 0.8 - FALL_BOX.back);
    for (const fall of [this.snow, this.rain]) {
      const snow = fall.kind === "snow";
      const want = w.falling === fall.kind ? w.amount : 0;
      fall.level = Math.abs(want - fall.level) < 0.002 ? want : approach(fall.level, want, 0.5, dt);
      const n = Math.floor(fall.count * fall.level);
      fall.object.visible = n > 0;
      if (n === 0) continue;
      // Snow drifts a long way on a little wind; rain only leans.
      const across = this.gust * (snow ? 7 : 6);
      const down = snow ? SNOW_FALL * (1 + w.wind * 0.6) : RAIN_FALL;
      fall.x += (across * dt) / FALL_BOX.w;
      fall.y += (down * dt) / FALL_BOX.h;
      const x0 = cam.x - FALL_BOX.w / 2;
      const y0 = cam.y - FALL_BOX.h / 2;
      const at = fall.at;
      const out = fall.positions;
      const lean = across / down;
      for (let i = 0; i < n; i++) {
        const k = i * 4;
        const speed = at[k + 3];
        let u = at[k] + fall.x * speed;
        if (snow) u += Math.sin(this.clock * (0.6 + speed) + i) * 0.006;
        const v = at[k + 1] - fall.y * speed;
        const x = x0 + (u - Math.floor(u)) * FALL_BOX.w;
        const y = y0 + (v - Math.floor(v)) * FALL_BOX.h;
        const z = FALL_BOX.back + at[k + 2] * depth;
        if (snow) {
          out[i * 3] = x;
          out[i * 3 + 1] = y;
          out[i * 3 + 2] = z;
        } else {
          const len = 0.34 + speed * 0.2;
          out[i * 6] = x;
          out[i * 6 + 1] = y;
          out[i * 6 + 2] = z;
          out[i * 6 + 3] = x - lean * len;
          out[i * 6 + 4] = y + len;
          out[i * 6 + 5] = z;
        }
      }
      const geometry = fall.object.geometry;
      geometry.setDrawRange(0, snow ? n : n * 2);
      (geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  // --- What is in the air in the other seasons (#921) -----------------------

  /** What the day, the light and the weather put in the air
   * (lib/feederAir.ts). The leaves that lie are simply there or not; the
   * rest ease toward their levels in `driftAir`. */
  private refreshAir(): void {
    this.air = this.clearSky ? airOn(this.yardDay, this.clearSky, this.weather) : STILL_AIR;
    const lying = this.lyingLeaves;
    if (lying) {
      lying.count = Math.round(this.lyingMax * this.air.lying);
      lying.visible = lying.count > 0;
    }
  }

  /** Move the petals, the leaves, the butterflies and the fireflies. Like
   * what falls, each kind eases toward its level, so a change is a fade. */
  private driftAir(dt: number): void {
    const cam = this.camera.position;
    const near = Math.min(AIR_NEAR_Z, cam.z - AIR_CLEAR_OF_CAMERA);
    const depth = Math.max(4, near - AIR_BACK);
    const x0 = cam.x - FALL_BOX.w / 2;
    const y0 = cam.y - FALL_BOX.h / 2;
    const o = this.tmpObject;
    for (const fl of this.flutters) {
      const want = this.air[fl.kind];
      fl.level = Math.abs(want - fl.level) < 0.002 ? want : approach(fl.level, want, 0.4, dt);
      const n = Math.floor(fl.count * fl.level);
      fl.mesh.visible = n > 0;
      if (!(n > 0)) continue;
      const f = FLUTTER[fl.kind];
      fl.x += (this.gust * f.blow * dt) / FALL_BOX.w;
      fl.y += (f.fall * (1 + this.weather.wind * 0.5) * dt) / FALL_BOX.h;
      const at = fl.at;
      for (let i = 0; i < n; i++) {
        const k = i * FLUTTER_STRIDE;
        const pace = at[k + 3];
        const pose = flutterAt(fl.kind, this.clock, pace, at[k + 4], this.flutterPose);
        const u = at[k] + fl.x * pace;
        const v = at[k + 1] - fl.y * pace;
        o.position.set(
          x0 + (u - Math.floor(u)) * FALL_BOX.w + pose.dx,
          y0 + (v - Math.floor(v)) * FALL_BOX.h,
          AIR_BACK + at[k + 2] * depth,
        );
        o.rotation.set(pose.pitch, pose.yaw, pose.roll);
        o.scale.setScalar(f.size * at[k + 5]);
        o.updateMatrix();
        fl.mesh.setMatrixAt(i, o.matrix);
      }
      fl.mesh.count = n;
      fl.mesh.instanceMatrix.needsUpdate = true;
    }
    this.flyButterflies(dt);
    this.blinkFireflies(dt);
  }

  /** Butterflies come one at a time from a side, wander across behind the
   * feeder and leave by the other (lib/feederAir.ts). When the air turns
   * against them (rain, dusk, a wind) the ones out hurry on their way. */
  private flyButterflies(dt: number): void {
    const level = this.air.butterflies;
    const welcome = level > 0.05;
    this.butterflySince += dt;
    if (!welcome && this.butterflies.length === 0) {
      // Not their weather, and none about: the next fair spell starts
      // afresh, its first one a few seconds in.
      this.butterflyCame = false;
      this.butterflySince = 0;
      return;
    }
    if (butterflyDue(level, this.butterflies.length, this.butterflySince, this.butterflyCame)) {
      this.butterflySince = 0;
      this.butterflyCame = true;
      const b = makeButterfly(butterflyPlan(++this.butterflySeed));
      this.scene.add(b.root);
      this.butterflies.push(b);
    }
    for (let i = this.butterflies.length - 1; i >= 0; i--) {
      const b = this.butterflies[i];
      b.t += dt * (welcome ? 1 : 2.5);
      b.beat += dt;
      const p = butterflyAt(b.plan, b.t, this.butterflyPose, b.beat);
      if (p.gone) {
        this.dropButterfly(b);
        continue;
      }
      b.root.position.set(p.x, p.y, p.z);
      // Nose a little up, as they fly.
      b.root.rotation.set(-0.3, p.yaw, 0, "YXZ");
      b.wings[0].rotation.z = p.flap;
      b.wings[1].rotation.z = -p.flap;
    }
  }

  private dropButterfly(b: Butterfly): void {
    this.scene.remove(b.root);
    b.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
    });
    this.butterflies = this.butterflies.filter((other) => other !== b);
  }

  /** Each firefly keeps near its own spot, wandering a little, and lights
   * on its own beat, rising as it does. */
  private blinkFireflies(dt: number): void {
    const ff = this.fireflies;
    const want = this.air.fireflies;
    ff.level = Math.abs(want - ff.level) < 0.002 ? want : approach(ff.level, want, 0.5, dt);
    const n = Math.round(ff.count * ff.level);
    ff.points.visible = n > 0;
    if (!(n > 0)) return;
    const t = this.clock;
    const home = ff.home;
    for (let i = 0; i < n; i++) {
      const k = i * FIREFLY_STRIDE;
      const g = fireflyAt(t, home[k + 3], home[k + 4], this.fireflyGlow);
      const own = home[k + 5];
      ff.positions[i * 3] = home[k] + 0.5 * Math.sin(0.23 * t + own);
      ff.positions[i * 3 + 1] = home[k + 1] + 0.2 * Math.sin(0.31 * t + own * 1.7) + g.lift;
      ff.positions[i * 3 + 2] = home[k + 2] + 0.4 * Math.sin(0.19 * t + own * 2.3);
      // Added to what is behind it: black is no light at all.
      ff.colors[i * 3] = FIREFLY_LIGHT.r * g.glow;
      ff.colors[i * 3 + 1] = FIREFLY_LIGHT.g * g.glow;
      ff.colors[i * 3 + 2] = FIREFLY_LIGHT.b * g.glow;
    }
    const geometry = ff.points.geometry;
    geometry.setDrawRange(0, n);
    (geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }

  /** The leaves that lie in fall: one on each spot of the shelves and the
   * roof board where snow would gather, which are the spots clear of the
   * birds' feet and seed, and a scatter on the ground by the post. Shuffled,
   * so they come a few at a time all over, never shelf by shelf. */
  private layLeaves(): void {
    const rnd = rand01(921);
    // Smaller ones on the feeder: its shelves are narrow.
    const spots = this.drifts.map((d) => ({ x: d.x, y: d.y + 0.006, z: d.z, size: 0.7 }));
    for (let i = 0; i < LYING_GROUND; i++) {
      const x = (rnd() - 0.5) * 9;
      const z = -2.8 + rnd() * 4.2;
      // Not where the post stands.
      if (Math.abs(x) < 0.3 && Math.abs(z + 0.22) < 0.3) continue;
      spots.push({ x, y: 0.012, z, size: 1 });
    }
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    const mesh = new THREE.InstancedMesh(flutterShape("leaves"), lyingMaterial(), Math.max(1, spots.length));
    const o = this.tmpObject;
    spots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
      o.scale.setScalar(FLUTTER.leaves.size * s.size * (0.85 + rnd() * 0.4));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, this.tmpColor.set(LEAF_COLORS[Math.floor(rnd() * LEAF_COLORS.length)]));
    });
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    behindBirds(mesh);
    this.feeder.add(mesh);
    this.lyingLeaves = mesh;
    this.lyingMax = spots.length;
    this.refreshAir();
  }

  /** Hang the thermometer over the top shelf, wherever this screen's
   * shape has put it. */
  private hangThermometer(): void {
    const t = this.thermo;
    if (!t) return;
    const y = Math.max(...this.layout.perches.map((p) => p.y)) + THERMO_AT.up;
    t.root.position.set(THERMO_AT.x, y, THERMO_AT.z);
    t.mount.position.y = y;
  }

  /** Set the thermometer's column. The thermometer itself never moves: it hangs on
   * the post (#743), so it comes and goes with the feeder as the camera does. */
  private placeThermometer(dt: number): void {
    const t = this.thermo;
    if (!t) return;
    const tempF = this.weather.tempF;
    const on = tempF !== null;
    t.root.visible = on;
    t.mount.visible = on;
    if (!on) return;
    const want = columnHeight(tempF, t.scale);
    t.shown = Number.isNaN(t.shown) ? want : approach(t.shown, want, 1.2, dt);
    t.column.scale.y = t.shown;
  }

  // --- The spotlight on a tapped bird (#824) ---------------------------------

  /** While a bird's card is open, a soft warm light from above and in front
   * picks it out, and the rest of the scene dims a little round it. It is
   * strongest at night and dusk, and only a lift at midday. */
  private spotlight(dt: number): void {
    const held = this.focus ? this.actors.get(this.focus) : undefined;
    const on = held !== undefined && held.phase !== "leaving" && held.phase !== "arriving";
    this.spotUp = approach(this.spotUp, on ? 1 : 0, 2.4, dt);
    if (this.spotUp < 0.002) {
      this.spotUp = 0;
      this.spot.intensity = 0;
      this.sun.intensity = this.sunBase;
      this.fill.intensity = this.fillBase;
      return;
    }
    const s = spotFor(this.sunBase, this.fillBase);
    this.spot.intensity = s.strength * this.spotUp;
    this.sun.intensity = this.sunBase * (1 - s.dim * this.spotUp);
    this.fill.intensity = this.fillBase * (1 - s.dim * this.spotUp);
    // While it fades out after the bird has gone, the light stays where
    // it was rather than following the bird away.
    if (!on || !held) return;
    const p = held.root.position;
    const tall = held.walker ? GROUND_BIRDS[held.walker.kind].tall * 0.5 : 0.42 * held.size * (1 - 0.5 * held.cling);
    const reach = held.walker ? GROUND_BIRDS[held.walker.kind].tall * 0.75 : 0.55 * held.size;
    const mx = p.x - Math.sin(held.roll) * tall;
    const my = p.y + Math.cos(held.roll) * tall;
    this.spot.target.position.set(mx, my, p.z);
    // Above and toward the camera, a little to the left, like a lamp held
    // over the visitor's shoulder.
    const away = 6;
    this.spot.position.set(mx - 0.25 * away, my + 0.75 * away, p.z + 0.6 * away);
    this.spot.angle = Math.atan((reach * 1.25) / (away * Math.hypot(0.25, 0.75, 0.6)));
  }

  // --- The camera -----------------------------------------------------------

  /** CSS pixels at the bottom of the screen that the buttons cover. */
  private floorPx = 0;
  private topPx = 0;
  private fogOffset = 0;
  private centered = false;

  /** My scenes holds the feeder post in the middle, even with just one
   * occupied perch. Card close-ups and the viewer's zoom still take over. */
  centerPost(centered: boolean): void {
    this.centered = centered;
  }

  /** How much of the screen, from its bottom, the buttons and the gap over
   * them take (components/FeederScene.tsx measures it): the camera keeps
   * what it frames above that line. */
  setFloor(px: number, top = 0): void {
    this.floorPx = Math.max(0, px);
    this.topPx = top;
  }

  /** How much of the screen's width a bird's card covers when it stands at
   * the right: components/FeederCard.tsx is min(26rem, 42vw) wide, 12 px
   * from the edge, and the bird wants a little air before it. */
  private cardShare(): number {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return (Math.min(26 * rem, this.width * 0.42) + 28) / this.width;
  }

  private aim(dt: number): void {
    // Frame the landing spot and keep it until the bird is gone. A bird
    // leaving the screen can then fly out without pulling the view along.
    const occupied = [...this.actors.values()]
      .filter((a) => a.t >= -0.8)
      .map((a) => a.bird.perch);
    const held = this.focus ? this.actors.get(this.focus) : undefined;
    const close = held !== undefined && held.phase !== "leaving" && held.phase !== "arriving";
    // An open scene sheet changes the shape of the visible window. Frame
    // for that window first, then extend the camera above and below it.
    const sheet = this.topPx > 0 && this.height > 0;
    const top = sheet ? Math.min(0.25, this.topPx / this.height) : 0;
    const bottom = this.height > 0 ? Math.min(sheet ? 0.57 : FLOOR_MAX_SHARE, this.floorPx / this.height) : 0;
    const aspect = sheet ? this.aspect / (1 - top - bottom) : this.aspect;
    const want = close
      ? focusFrame(
          this.layout,
          held.bird.perch,
          this.aspect,
          held.size,
          this.cardShare(),
          held.walker
            ? {
                x: held.root.position.x,
                tall: GROUND_BIRDS[held.walker.kind].tall,
                reach: GROUND_BIRDS[held.walker.kind].reach,
                near: held.root.position.z * Math.tan(THREE.MathUtils.degToRad(FOV / 2)),
              }
            : undefined,
        )
      : sceneFrame(this.layout, occupied, aspect, this.centered);
    // A squirrel at the post (#826): the camera comes down to the ground
    // for it, and takes in whatever birds are here too.
    if (this.critters.length && !close) {
      const chip = this.critters.length === 1 && this.critters[0].plan.kind === "chipmunk" ? this.critters[0] : null;
      const box = this.critterFrame(chip ? feedingAt(chip.plan) : null);
      if (occupied.length === 0) Object.assign(want, box);
      else {
        const x0 = Math.min(want.cx - want.halfW, box.cx - box.halfW);
        const x1 = Math.max(want.cx + want.halfW, box.cx + box.halfW);
        const y0 = Math.min(want.cy - want.halfH, box.cy - box.halfH);
        const y1 = Math.max(want.cy + want.halfH, box.cy + box.halfH);
        want.cx = (x0 + x1) / 2;
        want.cy = (y0 + y1) / 2;
        want.halfH = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect);
        want.halfW = want.halfH * aspect;
      }
      if (this.centered) {
        // Include a critter to either side without moving the feeder post.
        want.halfH = Math.max(want.halfH, (want.halfW + Math.abs(want.cx)) / aspect);
        want.halfW = want.halfH * aspect;
        want.cx = 0;
      }
    }
    const whole = sceneFrame(this.layout, [], aspect);
    // The visitor's wheel (#831), on top of all that: out toward the whole
    // feeder, or in on the same middle. Quick while the wheel is turning,
    // the camera's own pace once it eases home.
    // The two big buttons sit over the bottom of the screen: what the camera
    // chose to show goes above them, so nothing on the ground walks behind
    // them. Not for a close-up, which frames its bird clear of the card.
    if (!close) {
      Object.assign(want, overFloor(want, bottom + top, this.aspect));
      Object.assign(whole, overFloor(whole, bottom + top, this.aspect));
      want.cy += 2 * top * want.halfH;
      whole.cy += 2 * top * whole.halfH;
    }
    this.easeZoom(dt);
    this.zoomMax = lookZoomMax(want, whole);
    this.zoom = Math.min(this.zoom, Math.max(1, this.zoomMax));
    this.wanted = { ...want };
    this.wholeFrame = whole;
    const still = this.zoom === 1 && this.pan.x === 0 && this.pan.y === 0;
    const look = still ? want : lookFrame(want, whole, this.zoom, this.aspect, this.pan);
    if (!this.framed) {
      this.frame = { cx: look.cx, cy: look.cy, halfH: look.halfH };
      this.framed = true;
      Object.assign(this.cameraLead, this.frame);
    } else if (close || !still || this.zoomIdle < 0.6) {
      // Direct input keeps its quick response. Start the next automatic
      // move from the view the visitor actually left on screen.
      const pace = this.zoomIdle < 0.6 ? 9 : 2.2;
      this.frame.cx = approach(this.frame.cx, look.cx, pace, dt);
      this.frame.cy = approach(this.frame.cy, look.cy, pace, dt);
      this.frame.halfH = approach(this.frame.halfH, look.halfH, pace, dt);
      Object.assign(this.cameraLead, this.frame);
    } else {
      glideCamera(this.frame, this.cameraLead, look, dt);
    }
    const distance = this.frame.halfH / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // Pulling back for a phone sheet can put even the feeder beyond
    // the fog plane. Keep the haze at the same depth behind the birds.
    if (sheet || this.fogOffset) {
      const offset = sheet ? Math.max(0, distance - 24) : 0;
      const fog = this.scene.fog as THREE.Fog;
      fog.near += offset - this.fogOffset;
      fog.far += offset - this.fogOffset;
      this.fogOffset = offset;
    }
    this.camera.position.set(this.frame.cx, this.frame.cy, distance);
    this.camera.lookAt(this.frame.cx, this.frame.cy, 0);
  }

  private placeLabels(dt: number): void {
    const shown: Actor[] = [];
    const boxes: LabelBox[] = [];
    for (const a of this.actors.values()) {
      if (a.phase === "arriving" || a.phase === "leaving") continue;
      // Under its feet on a shelf; over the cage for the bird on the suet,
      // which may be anywhere round it.
      if (a.walker) {
        // Over its head, wherever it has strolled to: under its feet is
        // where the page's buttons are.
        this.tmp.set(a.root.position.x, GROUND_BIRDS[a.walker.kind].tall + 0.12, a.root.position.z);
      } else if (a.bird.perch === SUET_PERCH) {
        this.tmp.set(this.layout.cage.x, this.layout.cage.y + CAGE_SIZE / 2 + 0.3, CAGE_Z);
      } else {
        const perch = perchAt(this.layout, a.bird.perch);
        this.tmp.set(perch.x, perch.y - 0.2, PERCH_Z + 0.1);
        if (a.shift) {
          // Giving up the cage (#908): its name stays over the cage until
          // the bird lets go, and goes down to the shelf with it.
          const down = smooth(clamp01(a.shiftT / a.shift.durationS));
          this.tmp2.set(this.layout.cage.x, this.layout.cage.y + CAGE_SIZE / 2 + 0.3, CAGE_Z);
          this.tmp.lerpVectors(this.tmp2, this.tmp, down);
        }
      }
      this.tmp.project(this.camera);
      if (!a.labelW) {
        a.labelW = a.label.offsetWidth;
        a.labelH = a.label.offsetHeight;
      }
      shown.push(a);
      boxes.push({
        x: (this.tmp.x * 0.5 + 0.5) * this.width,
        y: (-this.tmp.y * 0.5 + 0.5) * this.height,
        w: a.labelW,
        h: a.labelH,
        up: a.walker !== null,
      });
    }
    // Neighbours whose names would run into each other are staggered
    // (#832); a name glides to its new row rather than jumping.
    const shift = stackLabels(boxes);
    shown.forEach((a, i) => {
      a.labelDy = approach(a.labelDy, shift[i], 10, dt);
      const { x, y } = boxes[i];
      a.label.style.transform = `translate(${x.toFixed(1)}px,${(y + a.labelDy).toFixed(1)}px) translate(-50%,${a.walker ? "-100%" : "0"})`;
    });
  }

  // --- The set --------------------------------------------------------------

  private perchPoint(index: number, out: THREE.Vector3): THREE.Vector3 {
    const p = perchAt(this.layout, index);
    const spot = groundAt(this.layout, index);
    if (spot) return out.set(spot.x, 0, spot.z);
    return out.set(p.x, p.y, index === SUET_PERCH ? CAGE_Z + CAGE_THICK / 2 + 0.03 : PERCH_Z);
  }

  /** Three-quarters toward the viewer, turned the way the perch faces. */
  private perchYaw(index: number): number {
    const p = perchAt(this.layout, index);
    return p.facing * (index === SUET_PERCH ? CLING_YAW : 0.95);
  }

  private flat(color: string): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ color, flatShading: true });
  }

  /** The feeder station: a post, a rail for each row of perches, a roofed
   * seed box on top. Rebuilt when the screen's shape changes the rows. */
  private buildFeeder(): void {
    for (const o of [...this.feeder.children]) {
      this.feeder.remove(o);
      o.traverse((part) => {
        const mesh = part as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose();
      });
    }
    this.feederSnow = [];
    const wood = "#7a5a3c";
    const dark = "#5c432c";
    const snow = "#f4f7fb";
    const xs = this.layout.perches.map((p) => p.x);
    const ys = [...new Set(this.layout.perches.map((p) => p.y))];
    const span = Math.max(...xs) - Math.min(...xs) + 1.5;
    const top = Math.max(...ys) + 1.75;
    const add = (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geometry, this.flat(color));
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.feeder.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(POST_HALF * 2, top, POST_HALF * 2), dark, 0, top / 2, POST_Z);
    for (const y of ys) {
      // A shelf, not a rail: somewhere for the seed to lie (and the birds'
      // shadows to fall).
      add(new THREE.BoxGeometry(span, 0.06, SHELF_DEPTH), wood, 0, y - 0.03, PERCH_Z + SHELF_Z);
      add(new THREE.BoxGeometry(0.12, 0.12, 0.3), dark, 0, y - 0.05, -0.1);
    }
    // Seed around every perch, thicker where a bird stands.
    const perches = this.layout.perches;
    const seeds = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.03, 0),
      new THREE.MeshLambertMaterial({ flatShading: true }),
      perches.length * SEEDS_PER_PERCH,
    );
    const at = new THREE.Object3D();
    const tint = new THREE.Color();
    perches.forEach((perch, k) => {
      seedScatter(k * 7919 + 13, SEEDS_PER_PERCH).forEach((seed, i) => {
        at.position.set(perch.x + seed.x, perch.y + 0.012, PERCH_Z + seed.z);
        at.rotation.set(0, seed.turn, 0);
        at.scale.set(1, 0.6, seed.kind === 0 ? 1.8 : 1.2);
        at.updateMatrix();
        seeds.setMatrixAt(k * SEEDS_PER_PERCH + i, at.matrix);
        seeds.setColorAt(k * SEEDS_PER_PERCH + i, tint.set(SEED_COLORS[seed.kind]));
      });
    });
    seeds.instanceMatrix.needsUpdate = true;
    if (seeds.instanceColor) seeds.instanceColor.needsUpdate = true;
    seeds.receiveShadow = true;
    this.feeder.add(seeds);
    // Remember where each seed lies: a knocked one comes back to its place.
    this.seeds = seeds;
    this.seedHome = [];
    this.seedOut.clear();
    for (let i = 0; i < seeds.count; i++) {
      const m = new THREE.Matrix4();
      seeds.getMatrixAt(i, m);
      this.seedHome.push(m);
    }
    this.buildDrifts(ys, span, top);
    this.buildGroundSeed(span / 2);
    add(new THREE.BoxGeometry(1.0, 0.5, 0.6), wood, 0, top + 0.25, -0.22);
    add(new THREE.BoxGeometry(1.5, 0.07, 0.95), dark, 0, top - 0.02, -0.22);
    const roof = add(new THREE.ConeGeometry(1.05, 0.55, 4), "#8a3a2e", 0, top + 0.78, -0.22);
    roof.rotation.y = Math.PI / 4;
    const cap = add(new THREE.ConeGeometry(0.62, 0.33, 4), snow, 0, top + 0.93, -0.22);
    cap.rotation.y = Math.PI / 4;
    this.feederSnow.push(cap);
    // The cage's parts hang in a group of their own, pivoted where the
    // chain meets the board, so the whole thing can swing (#768).
    const before = this.feeder.children.length;
    this.buildCage(add, top - 0.055);
    const hung = this.feeder.children.slice(before);
    const pivot = new THREE.Group();
    pivot.position.set(this.layout.cage.x, top - 0.055, CAGE_Z);
    this.feeder.add(pivot);
    pivot.updateMatrixWorld(true);
    for (const part of hung) pivot.attach(part);
    pivot.rotation.z = this.swing.angle;
    this.cagePivot = pivot;
    this.feeder.traverse(behindBirds);
    // The roof's snow and the cage's are new: in season, or not shown.
    this.applyYard();
  }

  // --- The cage's swing (#768) and the seeds that fall (#767) ---------------

  private cagePivot: THREE.Group | null = null;
  private swing: Swing = { angle: 0, vel: 0 };

  /** Give the cage a push, radians a second (positive toward screen right). */
  private pushCage(push: number): void {
    this.events.onSound?.({ kind: "clink", push });
    // However often it is pushed, it never whips.
    this.swing.vel = Math.max(-1.4, Math.min(1.4, this.swing.vel + push));
  }

  // --- A visitor's taps on the scenery (#769, #770, #771) -------------------

  private ray = new THREE.Raycaster();
  private tmpPlane = new THREE.Plane();
  private tmpBox = new THREE.Box3();

  /** Where the line of sight through a point of the canvas meets the
   * upright plane at depth `z`, or null. */
  private sightAt(x: number, y: number, z: number): THREE.Vector3 | null {
    this.tmp2.set((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1, 0.5);
    this.ray.setFromCamera(new THREE.Vector2(this.tmp2.x, this.tmp2.y), this.camera);
    this.tmpPlane.set(this.tmp.set(0, 0, 1), -z);
    return this.ray.ray.intersectPlane(this.tmpPlane, new THREE.Vector3());
  }

  /** The seeds on a shelf under a point of the canvas, nearest first. */
  private seedsAt(x: number, y: number): number[] {
    const p = this.sightAt(x, y, PERCH_Z + 0.2);
    if (!p || !this.seeds) return [];
    const found: { i: number; d: number }[] = [];
    for (let i = 0; i < this.seedHome.length; i++) {
      if (this.seedOut.has(i)) continue;
      const home = this.seedHome[i].elements;
      // A finger's width above and below the shelf's top counts.
      if (p.y < home[13] - 0.14 || p.y > home[13] + 0.16) continue;
      const d = Math.abs(home[12] - p.x);
      if (d <= TAP_SEED_REACH) found.push({ i, d });
    }
    return found.sort((a, b) => a.d - b.d).map((f) => f.i);
  }

  /** What a tap at this point of the canvas would touch, other than a
   * bird: the suet cage, the thermometer, seed on a shelf, or nothing. */
  touching(x: number, y: number): "squirrel" | "cage" | "thermometer" | "seeds" | null {
    // "squirrel" stands for either animal (#851): both are shooed alike.
    if (this.onCritter(x, y)) return "squirrel";
    if (this.cagePivot) {
      const c = this.cageTurn(this.layout.cage.x, this.layout.cage.y, this.swing.angle);
      const p = this.sightAt(x, y, CAGE_Z);
      const half = CAGE_SIZE / 2 + 0.06;
      if (p && Math.abs(p.x - c.x) <= half && Math.abs(p.y - c.y) <= half) return "cage";
      // A far cage on a phone is small, and a finger is not.
      this.tmp.set(c.x, c.y, CAGE_Z).project(this.camera);
      const sx = (this.tmp.x * 0.5 + 0.5) * this.width;
      const sy = (-this.tmp.y * 0.5 + 0.5) * this.height;
      if (Math.hypot(sx - x, sy - y) <= TAP_MIN_RADIUS) return "cage";
    }
    const t = this.thermo;
    if (t && t.root.visible) {
      const box = this.tmpBox.setFromObject(t.root);
      const p = this.sightAt(x, y, (box.min.z + box.max.z) / 2);
      if (p && p.x >= box.min.x - 0.03 && p.x <= box.max.x + 0.03 && p.y >= box.min.y && p.y <= box.max.y + 0.03) {
        return "thermometer";
      }
    }
    return this.seedsAt(x, y).length ? "seeds" : null;
  }

  /** A tap on the scenery: the cage is set swinging, the thermometer is
   * rapped and drops its snow, seed is knocked off a shelf. Returns what
   * was touched, as `touching` does. */
  poke(x: number, y: number): "squirrel" | "cage" | "thermometer" | "seeds" | null {
    const what = this.touching(x, y);
    if (what === "squirrel") this.shoo(x, y);
    // A visitor's tap is not part of the record: plain chance will do.
    const rnd = Math.random;
    if (what === "cage") {
      const c = this.cageTurn(this.layout.cage.x, this.layout.cage.y, this.swing.angle);
      const p = this.sightAt(x, y, CAGE_Z);
      const push = tapPush(p ? p.x - c.x : 0, rnd(), rnd());
      this.pushCage(push);
      if (Math.abs(push) >= TAP_PUSH_BIG) {
        for (const a of this.actors.values()) if (a.grip && !a.shift) a.flutter = FLUTTER_S;
      }
    } else if (what === "thermometer") {
      this.rap.vel += (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.25);
      this.dropSnow(rnd);
    } else if (what === "seeds") {
      const p = this.sightAt(x, y, PERCH_Z + 0.2);
      for (const i of this.seedsAt(x, y).slice(0, TAP_SEEDS)) {
        const home = this.seedHome[i].elements[12];
        this.flickSeed(i, p && home < p.x ? -1 : 1, rnd);
      }
    }
    return what;
  }

  /** The thermometer's rattle on its arms when rapped, and its snow: when
   * it was knocked off (clock time, or null), and the clumps that fell. */
  private rap: Swing = { angle: 0, vel: 0 };
  private snowOffAt: number | null = null;
  private clumps: { mesh: THREE.InstancedMesh; from: Vec3[]; vel: Vec3[]; t: number[] } | null = null;

  /** A clump of snow leaves `from` at `vel` and falls out of sight. */
  private throwClump(from: Vec3, vel: Vec3): void {
    if (!this.clumps) {
      const mesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.035, 0),
        new THREE.MeshLambertMaterial({ color: "#f4f7fb", flatShading: true }),
        CLUMP_POOL,
      );
      mesh.frustumCulled = false;
      const none = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < CLUMP_POOL; i++) mesh.setMatrixAt(i, none);
      this.scene.add(mesh);
      this.clumps = {
        mesh,
        from: Array.from({ length: CLUMP_POOL }, () => ({ x: 0, y: 0, z: 0 })),
        vel: Array.from({ length: CLUMP_POOL }, () => ({ x: 0, y: 0, z: 0 })),
        t: new Array<number>(CLUMP_POOL).fill(-1),
      };
    }
    const c = this.clumps;
    // A free place if there is one; otherwise the oldest clump gives way.
    let slot = c.t.indexOf(-1);
    if (slot < 0) slot = c.t.indexOf(Math.max(...c.t));
    c.from[slot] = from;
    c.vel[slot] = vel;
    c.t[slot] = 0;
  }

  /** The snow on the thermometer falls off in clumps, if there is any. */
  private dropSnow(rnd: () => number): void {
    const t = this.thermo;
    if (!t || !t.root.visible || !t.snowcap.visible || this.capShown < 0.35) return;
    const box = this.tmpBox.setFromObject(t.snowcap);
    for (let i = 0; i < SNOW_CLUMPS; i++) {
      this.throwClump(
        {
          x: box.min.x + rnd() * (box.max.x - box.min.x),
          y: box.min.y + rnd() * (box.max.y - box.min.y),
          z: box.max.z + 0.05,
        },
        { x: (rnd() - 0.5) * 0.7, y: 0.15 + rnd() * 0.5, z: 0.1 + rnd() * 0.35 },
      );
    }
    this.snowOffAt = this.clock;
    this.capShown = 0;
  }

  /** How much of the snow cap is showing, 0 to 1, and its own shape. */
  private capShown = 1;
  private capHome: { y: number; foot: number; scale: THREE.Vector3 } | null = null;

  /** The thermometer settles after a rap, its snow builds back, and the
   * clumps that fell drop out of sight. */
  private settleThermometer(dt: number): void {
    const t = this.thermo;
    if (!t) return;
    this.rap = swingStep(this.rap, dt);
    t.root.rotation.z = THERMO_ROLL + this.rap.angle * 0.45;
    if (this.snowOffAt !== null) {
      this.capShown = snowBack(this.clock - this.snowOffAt, this.weather.falling === "snow");
      if (this.capShown >= 1) this.snowOffAt = null;
    }
    if (!this.capHome) {
      // Where the cap sits on the board, so that it grows up from there.
      let foot = 0;
      const mesh = t.snowcap as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.computeBoundingBox();
        foot = mesh.geometry.boundingBox?.min.y ?? 0;
      }
      this.capHome = { y: t.snowcap.position.y, foot, scale: t.snowcap.scale.clone() };
    }
    const home = this.capHome;
    const s = Math.max(0.001, this.capShown);
    const wide = 0.55 + 0.45 * s;
    t.snowcap.scale.set(home.scale.x * wide, home.scale.y * s, home.scale.z * wide);
    t.snowcap.position.y = home.y + home.foot * home.scale.y * (1 - s);
    const c = this.clumps;
    if (!c) return;
    let moved = false;
    const o = this.tmpObject;
    for (let i = 0; i < CLUMP_POOL; i++) {
      if (c.t[i] < 0) continue;
      moved = true;
      c.t[i] += dt;
      const p = seedFlight(c.from[i], c.vel[i], c.t[i]);
      if (p.y <= 0.02 || c.t[i] > 4) {
        c.t[i] = -1;
        o.scale.set(0, 0, 0);
      } else {
        o.position.set(p.x, p.y, p.z);
        o.rotation.set(c.t[i] * 3, c.t[i] * 2, 0);
        o.scale.setScalar(1 + (i % 3) * 0.35);
      }
      o.updateMatrix();
      c.mesh.setMatrixAt(i, o.matrix);
    }
    if (moved) c.mesh.instanceMatrix.needsUpdate = true;
  }

  // --- Snow lying on the shelves and the roof board (#786) ------------------

  private drifts: Drift[] = [];
  private driftLevel: number[] = [];
  /** Seconds into its slide to the edge, or -1: one per patch. */
  private driftSlide: number[] = [];
  private driftMesh: THREE.InstancedMesh | null = null;
  private driftsPrimed = false;

  /** The patches for this feeder: along each shelf, clear of where the
   * birds stand, and a little blown in under the roof onto the board. */
  private buildDrifts(ys: number[], span: number, top: number): void {
    const z0 = PERCH_Z + SHELF_Z - SHELF_DEPTH / 2;
    const drifts: Drift[] = [];
    ys.forEach((y, row) => {
      const keep = this.layout.perches.filter((p) => p.y === y).map((p) => p.x);
      drifts.push(
        ...surfaceDrifts(4409 + row * 977, {
          x0: -span / 2,
          x1: span / 2,
          y,
          z0,
          z1: z0 + SHELF_DEPTH,
          keep,
          clear: DRIFT_CLEAR,
        }),
      );
    });
    for (const side of [-1, 1]) {
      const ledge = surfaceDrifts(6121 + side, {
        x0: side < 0 ? -0.75 : 0.5,
        x1: side < 0 ? -0.5 : 0.75,
        y: top + 0.015,
        z0: -0.22 - 0.475,
        z1: -0.22 + 0.475,
        keep: [],
        clear: 0,
      });
      // Off the board's own end, never in toward the seed box.
      drifts.push(...ledge.map((d) => ({ ...d, tall: d.tall * 0.7, way: { x: side, z: 0 } })));
    }
    const had = this.driftLevel;
    const mean = had.length ? had.reduce((a, b) => a + b, 0) / had.length : 0;
    this.drifts = drifts;
    if (had.length !== drifts.length) {
      // A new shape of feeder: about as much snow as the old one had.
      this.driftLevel = drifts.map(() => mean);
      if (this.weather.falling === "snow" && this.driftsPrimed) this.layDrifts();
    }
    this.driftSlide = drifts.map(() => -1);
    const dome = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    const mesh = new THREE.InstancedMesh(dome, this.flat("#f4f7fb"), Math.max(1, drifts.length));
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    behindBirds(mesh);
    this.feeder.add(mesh);
    this.driftMesh = mesh;
    this.driftSnow(0);
    this.layLeaves();
  }

  /** Snow already down when the page opens on a snowy day. */
  private layDrifts(): void {
    const shed = shedLevel(this.weather);
    this.driftLevel = this.drifts.map((_, i) => driftStart(4409, i) * shed);
  }

  /** Snow builds on the patches while it falls and goes when it stops. A
   * full patch by an edge slides to it and drops off in clumps, then starts
   * again. */
  private driftSnow(dt: number): void {
    const mesh = this.driftMesh;
    if (!mesh) return;
    const w = this.weather;
    const snowing = w.falling === "snow";
    const shed = shedLevel(w);
    const o = this.tmpObject;
    this.drifts.forEach((d, i) => {
      let level = this.driftLevel[i] ?? 0;
      let slid = 0;
      if (this.driftSlide[i] >= 0 && d.way) {
        this.driftSlide[i] += dt;
        const u = Math.min(1, this.driftSlide[i] / DRIFT_SLIDE_S);
        // It creeps, then goes.
        slid = u * u * DRIFT_SLIDE;
        if (u >= 1) {
          const rnd = rand01(Math.floor(this.clock * 733) + i * 31);
          const n = 2 + Math.floor(d.wide * 12);
          for (let k = 0; k < n; k++) {
            this.throwClump(
              {
                x: d.x + d.way.x * slid + (rnd() - 0.5) * d.wide,
                y: d.y + 0.02 + rnd() * d.tall,
                z: d.z + d.way.z * slid + (rnd() - 0.5) * d.deep,
              },
              {
                x: d.way.x * (0.15 + rnd() * 0.25) + (rnd() - 0.5) * 0.15 + this.gust * 0.3,
                y: rnd() * 0.15,
                z: d.way.z * (0.15 + rnd() * 0.25) + rnd() * 0.08,
              },
            );
          }
          this.driftSlide[i] = -1;
          level = DRIFT_LEFT;
          slid = 0;
        }
      } else {
        level = driftStep(level, dt, w, d.pace);
        if (d.way && snowing && dt > 0 && level >= shed) this.driftSlide[i] = 0;
      }
      this.driftLevel[i] = level;
      const shape = driftShape(d, level);
      o.position.set(d.x + (d.way?.x ?? 0) * slid, d.y, d.z + (d.way?.z ?? 0) * slid);
      o.rotation.set(0, (i % 3) * 0.3, 0);
      o.scale.set(shape.wide, shape.tall, shape.deep);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** The cage swings on its chain and settles; wind leans it, and its gusts
   * swing it, hard from 10 mph up (#806). */
  private swayCage(dt: number): void {
    const drive = cageBuffet(this.weather.wind, this.clock);
    this.swing = swingStep(this.swing, dt, this.gust * WIND_LEAN, drive);
    if (this.cagePivot) this.cagePivot.rotation.z = this.swing.angle;
  }

  /** A point of the hanging cage turned by `angle` about the chain's top. */
  private cageTurn(x: number, y: number, angle: number): { x: number; y: number } {
    const px = this.layout.cage.x;
    const py = this.cagePivot?.position.y ?? this.layout.cage.y + 0.43;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return { x: px + (x - px) * c - (y - py) * s, y: py + (x - px) * s + (y - py) * c };
  }

  // --- Seed on the ground (#835) ---------------------------------------------

  private groundSeeds: THREE.InstancedMesh | null = null;
  private groundSeedAt: GroundSeed[] = [];
  /** Seeds eaten off the ground, and when each is back. */
  private groundEaten = new Map<number, number>();

  /** Lay the spill under the shelves and the ground birds' patches. Part of
   * the feeder, so it is laid again when the feeder is rebuilt. */
  private buildGroundSeed(half: number): void {
    const at = groundScatter(4241, half, POST_Z, this.layout.ground, GROUND_WANDER);
    const mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.03, 0),
      new THREE.MeshLambertMaterial({ flatShading: true }),
      at.length,
    );
    const o = new THREE.Object3D();
    const tint = new THREE.Color();
    at.forEach((seed, i) => {
      o.position.set(seed.x, 0.012, seed.z);
      o.rotation.set(0, seed.turn, 0);
      o.scale.set(1, 0.6, seed.kind === 0 ? 1.8 : 1.2);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, tint.set(SEED_COLORS[seed.kind]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    this.feeder.add(mesh);
    this.groundSeeds = mesh;
    this.groundSeedAt = at;
    this.groundEaten.clear();
  }

  /** Seeds knocked off a shelf that have landed on the ground (#835): where
   * each lies, and until when. Taken in turn, the oldest first. */
  private fallen: { mesh: THREE.InstancedMesh; at: { x: number; z: number; until: number }[]; next: number } | null =
    null;

  private landSeed(x: number, z: number, turn: number, color: THREE.Color): void {
    if (!this.fallen) {
      const mesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.03, 0),
        new THREE.MeshLambertMaterial({ flatShading: true }),
        FALLEN_MAX,
      );
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      const none = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < FALLEN_MAX; i++) mesh.setMatrixAt(i, none);
      this.scene.add(mesh);
      this.fallen = { mesh, at: [], next: 0 };
    }
    const f = this.fallen;
    const slot = f.next;
    f.next = (f.next + 1) % FALLEN_MAX;
    f.at[slot] = { x, z, until: this.clock + FALLEN_S };
    const o = this.tmpObject;
    o.position.set(x, 0.012, z);
    o.rotation.set(0, turn, 0);
    o.scale.set(1, 0.6, 1.5);
    o.updateMatrix();
    f.mesh.setMatrixAt(slot, o.matrix);
    f.mesh.setColorAt(slot, color);
    f.mesh.instanceMatrix.needsUpdate = true;
    if (f.mesh.instanceColor) f.mesh.instanceColor.needsUpdate = true;
  }

  /** Take a fallen seed away: eaten, or its time is up. */
  private liftFallen(slot: number): void {
    const f = this.fallen;
    if (!f) return;
    f.at[slot].until = -1;
    f.mesh.setMatrixAt(slot, this.tmpMatrix.makeScale(0, 0, 0));
    f.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Something ate the seed nearest this point on the ground, if one is in
   * reach: it is gone until more has fallen. A seed knocked down from a
   * shelf goes first, as the freshest. */
  private eatGroundSeed(x: number, z: number): void {
    const f = this.fallen;
    if (f) {
      const gone = new Set<number>();
      f.at.forEach((s, i) => s.until < this.clock && gone.add(i));
      const k = nearestSeed(f.at, x, z, gone);
      if (k >= 0) {
        this.liftFallen(k);
        return;
      }
    }
    const mesh = this.groundSeeds;
    if (!mesh) return;
    const i = nearestSeed(this.groundSeedAt, x, z, new Set(this.groundEaten.keys()));
    if (i < 0) return;
    this.groundEaten.set(i, this.clock + GROUND_SEED_BACK_S);
    mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    mesh.instanceMatrix.needsUpdate = true;
  }

  private refillGroundSeed(): void {
    const f = this.fallen;
    if (f) f.at.forEach((s, i) => s.until >= 0 && s.until < this.clock && this.liftFallen(i));
    const mesh = this.groundSeeds;
    if (!mesh || this.groundEaten.size === 0) return;
    const o = this.tmpObject;
    for (const [i, backAt] of this.groundEaten) {
      if (this.clock < backAt) continue;
      const seed = this.groundSeedAt[i];
      o.position.set(seed.x, 0.012, seed.z);
      o.rotation.set(0, seed.turn, 0);
      o.scale.set(1, 0.6, seed.kind === 0 ? 1.8 : 1.2);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      this.groundEaten.delete(i);
    }
  }

  private seeds: THREE.InstancedMesh | null = null;
  private seedHome: THREE.Matrix4[] = [];
  /** Seeds off the shelf: index to the clock time each is back. */
  private seedOut = new Map<number, number>();
  private loose: { mesh: THREE.InstancedMesh; from: Vec3[]; vel: Vec3[]; t: number[]; spin: number[] } | null = null;
  private tmpMatrix = new THREE.Matrix4();
  private tmpObject = new THREE.Object3D();

  /** A peck sends the seed nearest the bird's beak over the shelf's edge. */
  private knockSeed(a: Actor): void {
    const k = a.bird.perch;
    if (k < 0 || k >= this.layout.perches.length) return;
    const perch = this.layout.perches[k];
    const beakX = perch.x + perch.facing * 0.14;
    let pick = -1;
    let best = Infinity;
    for (let i = k * SEEDS_PER_PERCH; i < (k + 1) * SEEDS_PER_PERCH; i++) {
      if (this.seedOut.has(i) || !this.seedHome[i]) continue;
      const d = Math.abs(this.seedHome[i].elements[12] - beakX);
      if (d < best) {
        best = d;
        pick = i;
      }
    }
    // Flicked a little the way the bird faces.
    if (pick >= 0) this.flickSeed(pick, perch.facing, rand01(a.seed + Math.floor(this.clock * 431)));
  }

  /** Seed `pick` leaves the shelf: up, out toward the viewer and a little
   * to one side (`way`), and its place is empty until it is back. */
  private flickSeed(pick: number, way: number, rnd: () => number): void {
    const seeds = this.seeds;
    if (!seeds || this.seedOut.has(pick) || !this.seedHome[pick]) return;
    if (!this.loose) {
      const mesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.03, 0),
        new THREE.MeshLambertMaterial({ flatShading: true }),
        LOOSE_SEEDS,
      );
      mesh.frustumCulled = false;
      const none = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < LOOSE_SEEDS; i++) mesh.setMatrixAt(i, none);
      this.scene.add(mesh);
      this.loose = {
        mesh,
        from: Array.from({ length: LOOSE_SEEDS }, () => ({ x: 0, y: 0, z: 0 })),
        vel: Array.from({ length: LOOSE_SEEDS }, () => ({ x: 0, y: 0, z: 0 })),
        t: new Array<number>(LOOSE_SEEDS).fill(-1),
        spin: new Array<number>(LOOSE_SEEDS).fill(0),
      };
    }
    const loose = this.loose;
    const slot = loose.t.findIndex((t) => t < 0);
    if (slot < 0) return;
    const home = this.seedHome[pick].elements;
    this.events.onSound?.({ kind: "tick", what: "seed", perch: Math.floor(pick / SEEDS_PER_PERCH) });
    loose.from[slot] = { x: home[12], y: home[13] + 0.02, z: home[14] };
    loose.vel[slot] = { x: way * (0.1 + rnd() * 0.5), y: 0.7 + rnd() * 0.6, z: 0.75 + rnd() * 0.6 };
    loose.t[slot] = 0;
    loose.spin[slot] = 6 + rnd() * 10;
    seeds.getColorAt(pick, this.tmpColor);
    loose.mesh.setColorAt(slot, this.tmpColor);
    if (loose.mesh.instanceColor) loose.mesh.instanceColor.needsUpdate = true;
    seeds.setMatrixAt(pick, this.tmpMatrix.makeScale(0, 0, 0));
    seeds.instanceMatrix.needsUpdate = true;
    this.seedOut.set(pick, this.clock + SEED_BACK_S.min + rnd() * SEED_BACK_S.more);
  }

  /** Knocked seeds tumble down to the snow and lie there a while (#835); the shelf gets
   * each one back in its own time. */
  private dropSeeds(dt: number): void {
    const loose = this.loose;
    if (loose) {
      let moved = false;
      const o = this.tmpObject;
      for (let i = 0; i < LOOSE_SEEDS; i++) {
        if (loose.t[i] < 0) continue;
        moved = true;
        loose.t[i] += dt;
        const p = seedFlight(loose.from[i], loose.vel[i], loose.t[i]);
        if (p.y <= 0.02) {
          loose.t[i] = -1;
          o.scale.set(0, 0, 0);
          // It lands in the snow and lies there with the rest (#835).
          loose.mesh.getColorAt(i, this.tmpColor);
          this.landSeed(p.x, p.z, loose.spin[i], this.tmpColor);
        } else {
          o.position.set(p.x, p.y, p.z);
          o.rotation.set(loose.t[i] * loose.spin[i], loose.t[i] * loose.spin[i] * 0.7, 0);
          o.scale.set(1.3, 0.6, 1.3);
        }
        o.updateMatrix();
        loose.mesh.setMatrixAt(i, o.matrix);
      }
      if (moved) loose.mesh.instanceMatrix.needsUpdate = true;
    }
    const seeds = this.seeds;
    if (!seeds || this.seedOut.size === 0) return;
    for (const [i, backAt] of this.seedOut) {
      if (this.clock < backAt) continue;
      seeds.setMatrixAt(i, this.seedHome[i]);
      seeds.instanceMatrix.needsUpdate = true;
      this.seedOut.delete(i);
    }
  }

  /** The suet cage (#762): a cake of suet in a green wire cage, on a chain
   * from the roof board. Part of the feeder, so it is rebuilt with it. */
  private buildCage(
    add: (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => THREE.Mesh,
    boardY: number,
  ): void {
    const { x, y } = this.layout.cage;
    const half = CAGE_SIZE / 2;
    const wire = "#2f5d46";
    // The cake, with seed pressed into its face.
    add(new THREE.BoxGeometry(CAGE_SIZE - 0.05, CAGE_SIZE - 0.05, CAGE_THICK - 0.04), "#e9dcc0", x, y, CAGE_Z);
    const specks = seedScatter(4177, 22, half - 0.05, CAGE_SIZE - 0.14);
    const bits = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.02, 0),
      new THREE.MeshLambertMaterial({ flatShading: true }),
      specks.length,
    );
    const at = new THREE.Object3D();
    const tint = new THREE.Color();
    specks.forEach((s, i) => {
      at.position.set(x + s.x, y - half + 0.03 + s.z, CAGE_Z + CAGE_THICK / 2 - 0.02);
      at.rotation.set(0, 0, s.turn);
      at.scale.set(1.5, 1, 0.5);
      at.updateMatrix();
      bits.setMatrixAt(i, at.matrix);
      bits.setColorAt(i, tint.set(["#3a2f27", "#b88a4a", "#8a5a34"][s.kind]));
    });
    bits.instanceMatrix.needsUpdate = true;
    if (bits.instanceColor) bits.instanceColor.needsUpdate = true;
    this.feeder.add(bits);
    // The wire: a grid on the front and the back, and a rim round the edge.
    const bars = 5;
    const t = 0.014;
    for (const z of [CAGE_Z + CAGE_THICK / 2, CAGE_Z - CAGE_THICK / 2]) {
      for (let i = 0; i < bars; i++) {
        const o = -half + (CAGE_SIZE * i) / (bars - 1);
        add(new THREE.BoxGeometry(t, CAGE_SIZE, t), wire, x + o, y, z);
        add(new THREE.BoxGeometry(CAGE_SIZE, t, t), wire, x, y + o, z);
      }
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        add(new THREE.BoxGeometry(t, t, CAGE_THICK), wire, x + sx * half, y + sy * half, CAGE_Z);
      }
    }
    // The chain to the roof board, and the snow that has settled on top.
    const up = boardY - (y + half);
    add(new THREE.BoxGeometry(0.018, up, 0.018), "#3b3f44", x, y + half + up / 2, CAGE_Z);
    this.feederSnow.push(
      add(new THREE.BoxGeometry(CAGE_SIZE * 0.8, 0.035, CAGE_THICK * 0.9), "#f4f7fb", x, y + half + 0.02, CAGE_Z),
    );
  }

  /** The yard the stage draws for itself: the ground, a line of firs and a
   * far ridge. Plain on purpose, and seeded so it never reshuffles. Its
   * materials are shared and named, so a season is a change of their
   * colours (lib/feederYard.ts, `BUILT_IN_SEASONS`), and the firs' snow
   * caps are the one part that comes and goes. A modelled yard takes its
   * place when one is loaded (`loadYard`). */
  private builtInYard(): Yard {
    const g = new THREE.Group();
    const rnd = rand01(725);
    const table = BUILT_IN_SEASONS;
    const colors = yardOn(table, this.yardDay).colors;
    const materials = new Map<string, THREE.MeshLambertMaterial>();
    const wearing = (name: string): THREE.MeshLambertMaterial => {
      let material = materials.get(name);
      if (!material) {
        material = this.flat(colors[name]);
        material.name = name;
        materials.set(name, material);
      }
      return material;
    };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), wearing("ground"));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -60);
    ground.receiveShadow = true;
    g.add(ground);
    for (let i = 0; i < 9; i++) {
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(14 + rnd() * 10, 5 + rnd() * 5, 5),
        wearing(i % 2 ? "ridge_a" : "ridge_b"),
      );
      hill.position.set(-70 + i * 17 + rnd() * 6, 1.5, -62 - rnd() * 10);
      g.add(hill);
    }
    const caps: THREE.Object3D[] = [];
    for (let i = 0; i < 26; i++) {
      const h = 3.5 + rnd() * 4.5;
      const x = -46 + i * 3.7 + rnd() * 2;
      const z = -16 - rnd() * 22;
      const fir = new THREE.Mesh(new THREE.ConeGeometry(h * 0.3, h, 5), wearing(rnd() < 0.5 ? "fir_a" : "fir_b"));
      fir.position.set(x, h / 2 + 0.3, z);
      g.add(fir);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 0.16, h * 0.42, 5), wearing("snow"));
      cap.position.set(x, h * 0.84 + 0.3, z);
      g.add(cap);
      caps.push(cap);
    }
    // The yard is painted first, so the thermometer can be painted on it
    // and under everything else (see loadThermometer).
    for (const o of g.children) o.renderOrder = -0.9;
    return { group: g, materials, parts: new Map([["fir_snow", caps]]), table, switching: partsThatSwitch(table) };
  }
}

const WHITE = new THREE.Color("#ffffff");

// --- What is in the air in the other seasons (#921) --------------------------

/** Petals or leaves in the air: one instanced mesh of them. */
type Flutter = {
  kind: FlutterKind;
  mesh: THREE.InstancedMesh;
  count: number;
  /** Each one's place in the box (x, y, z as 0 to 1), its own pace, its
   * place in its swing, and its size beside the others. */
  at: Float32Array;
  /** How far the whole lot has blown and fallen, in boxes. */
  x: number;
  y: number;
  /** How much of it is showing, 0 to 1. */
  level: number;
};
const FLUTTER_STRIDE = 6;
const PETAL_COLORS = ["#f7c6d9", "#fbe3ec", "#ffffff", "#f2a9c4"];
const LEAF_COLORS = ["#c8452c", "#e07b2a", "#e3a92f", "#a8632a", "#d9c04a", "#b5532a"];

/** One petal or leaf, a unit long: two flat faces folded along its spine,
 * so the light catches each side differently as it turns. A leaf is
 * narrow and nearly flat, a petal broad and cupped. */
function flutterShape(kind: FlutterKind): THREE.BufferGeometry {
  const wide = kind === "petals" ? 0.76 : 0.52;
  const mid = kind === "petals" ? 0.1 : -0.06;
  const fold = kind === "petals" ? 0.16 : 0.09;
  const base = [0, 0, -0.5];
  const tip = [0, 0, 0.5];
  const left = [-wide / 2, fold, mid];
  const right = [wide / 2, fold, mid];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([...base, ...tip, ...right, ...base, ...left, ...tip]), 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}

/** A leaf lying on the feeder or the ground: lit like everything else,
 * its colour its own. */
function lyingMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true, side: THREE.DoubleSide });
}

/** One in the air. A petal or a leaf is thin and the light comes through
 * it, so it is never the grey of a shaded wall: like the snow it takes the
 * day's colour whole (see `light`), whichever way it is turned. */
function flutterMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.DoubleSide });
}

function makeFlutter(kind: FlutterKind, most: number): Flutter {
  const count = Math.max(1, Math.floor(most));
  const rnd = rand01(kind === "petals" ? 9211 : 9212);
  const at = new Float32Array(count * FLUTTER_STRIDE);
  const mesh = new THREE.InstancedMesh(flutterShape(kind), flutterMaterial(), count);
  const colors = kind === "petals" ? PETAL_COLORS : LEAF_COLORS;
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const k = i * FLUTTER_STRIDE;
    at[k] = rnd();
    at[k + 1] = rnd();
    at[k + 2] = rnd();
    at[k + 3] = 0.75 + rnd() * 0.5;
    at[k + 4] = rnd();
    at[k + 5] = 0.8 + rnd() * 0.45;
    mesh.setColorAt(i, color.set(colors[Math.floor(rnd() * colors.length)]));
  }
  // The box follows the camera; there is nothing to cull.
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  return { kind, mesh, count, at, x: 0, y: 0, level: 0 };
}

/** The fireflies: points of light added to what is behind them. */
type Fireflies = {
  points: THREE.Points;
  count: number;
  /** Each one's own spot (x, y, z), the seconds between its flashes, where
   * in that beat it started, and its own wander. */
  home: Float32Array;
  positions: Float32Array;
  colors: Float32Array;
  level: number;
};
const FIREFLY_STRIDE = 6;
const FIREFLY_LIGHT = new THREE.Color("#d9ff5c");

function makeFireflies(most: number): Fireflies {
  const count = Math.max(1, Math.floor(most));
  const rnd = rand01(9213);
  const home = new Float32Array(count * FIREFLY_STRIDE);
  for (let i = 0; i < count; i++) {
    const k = i * FIREFLY_STRIDE;
    // Low over the yard, from just behind the feeder back to the firs.
    home[k] = (rnd() - 0.5) * 22;
    home[k + 1] = 0.3 + rnd() * 2.1;
    home[k + 2] = -1.4 - rnd() * 13;
    home[k + 3] = 2.6 + rnd() * 2.6;
    home[k + 4] = rnd();
    home[k + 5] = rnd() * 6.283;
  }
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 0.6,
      map: flakeTexture(),
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  points.frustumCulled = false;
  points.visible = false;
  return { points, count, home, positions, colors, level: 0 };
}

/** One butterfly: a body and two wings hinged along it. `t` is how far it
 * is through its visit and `beat` the clock its wings keep. */
type Butterfly = { plan: ButterflyPlan; t: number; beat: number; root: THREE.Group; wings: [THREE.Mesh, THREE.Mesh] };

/** Wing and wing-edge colours: orange with a dark edge, yellow, white. */
const BUTTERFLY_COLORS: [string, string][] = [
  ["#e8842a", "#2b1d14"],
  ["#f0d648", "#b89a2e"],
  ["#f4f1e6", "#9a968a"],
];

/** A wing lying flat, hinged along z at x = 0 and reaching out to +x (or
 * to -x, mirrored): a fore wing and a hind wing, each with an outer
 * margin that takes the edge colour. */
function wingShape(side: 1 | -1): THREE.BufferGeometry {
  type P = [number, number, number];
  const at = (p: P): P => [p[0] * side, p[1], p[2]];
  const part = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t];
  // Fore wing: A and D on the hinge, B and C out at the tip.
  const A: P = [0, 0, 0.11];
  const B: P = [0.3, 0, 0.2];
  const C: P = [0.25, 0, 0];
  const D: P = [0, 0, 0];
  // Hind wing: D and F on the hinge, G and E out.
  const G: P = [0.22, 0, -0.02];
  const E: P = [0.14, 0, -0.2];
  const F: P = [0, 0, -0.1];
  const Bi = part(A, B, 0.72);
  const Ci = part(D, C, 0.72);
  const Gi = part(D, G, 0.7);
  const Ei = part(F, E, 0.7);
  const inner: P[] = [A, Bi, Ci, A, Ci, D, D, Gi, Ei, D, Ei, F];
  const outer: P[] = [Bi, B, C, Bi, C, Ci, Gi, G, E, Gi, E, Ei];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([...inner, ...outer].flatMap(at)), 3),
  );
  geometry.addGroup(0, inner.length, 0);
  geometry.addGroup(inner.length, outer.length, 1);
  geometry.computeVertexNormals();
  return geometry;
}

function makeButterfly(plan: ButterflyPlan): Butterfly {
  const [wing, edge] = BUTTERFLY_COLORS[plan.kind];
  // A wing is thin and the light comes through it: lit like the rest, but
  // never duller than half its own colour, whichever way it is turned.
  const flat = (color: string) =>
    new THREE.MeshLambertMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.5,
      flatShading: true,
      side: THREE.DoubleSide,
    });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.26), flat("#2a211b"));
  body.position.z = 0.02;
  const wings: [THREE.Mesh, THREE.Mesh] = [
    new THREE.Mesh(wingShape(1), [flat(wing), flat(edge)]),
    new THREE.Mesh(wingShape(-1), [flat(wing), flat(edge)]),
  ];
  root.add(body, ...wings);
  root.scale.setScalar(plan.size);
  return { plan, t: 0, beat: 0, root, wings };
}

/** Everything of one kind that is falling. */
type Fall = {
  kind: "snow" | "rain";
  object: THREE.Points | THREE.LineSegments;
  count: number;
  /** Each one's place in the box (x, y, z as 0 to 1) and its own pace. */
  at: Float32Array;
  positions: Float32Array;
  /** How far the whole sheet has blown and fallen, in boxes. */
  x: number;
  y: number;
  /** How much of it is showing, 0 to 1. */
  level: number;
};

function makeFall(kind: "snow" | "rain", count: number): Fall {
  const rnd = rand01(kind === "snow" ? 737 : 7370);
  const at = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    at[i * 4] = rnd();
    at[i * 4 + 1] = rnd();
    at[i * 4 + 2] = rnd();
    at[i * 4 + 3] = 0.7 + rnd() * 0.6;
  }
  const positions = new Float32Array(count * (kind === "snow" ? 3 : 6));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  let object: Fall["object"];
  if (kind === "snow") {
    object = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.13,
        map: flakeTexture(),
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
  } else {
    object = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false }),
    );
  }
  // The box follows the camera; there is nothing to cull.
  object.frustumCulled = false;
  object.visible = false;
  return { kind, object, count, at, positions, x: 0, y: 0, level: 0 };
}

/** A soft round flake. */
function flakeTexture(): THREE.Texture {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/** The rim light's colour and strength, shared by every bird's material.
 * `front` is the soft light from behind the viewer (#858), its colour
 * already scaled by its strength; none is no light. */
export type Rim = { color: { value: THREE.Color }; strength: { value: number }; front?: { value: THREE.Color } };

/** One species' sRGB atlas (#863), by its file in public/models/. The
 * region colours remain a fallback for older models without UVs and
 * offline clients missing the artwork. */
export async function loadPlumage(file: string): Promise<THREE.Texture | undefined> {
  try {
    const texture = await new THREE.TextureLoader().loadAsync(`/models/${file}`);
    texture.name = file;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    return texture;
  } catch {
    return undefined;
  }
}

/** Every painted species' atlas (#867), by file name, for a scene that
 * may show any of them. One that fails to load is left out, and its
 * species is drawn in its plain colours. */
export async function loadPlumages(files: readonly string[] = PAINT_FILES): Promise<Map<string, THREE.Texture>> {
  const loaded = await Promise.all(files.map(async (file) => [file, await loadPlumage(file)] as const));
  const plumages = new Map<string, THREE.Texture>();
  for (const [file, texture] of loaded) if (texture) plumages.set(file, texture);
  return plumages;
}

/** The atlas a look is painted from, if it has one and it loaded. */
export function plumageFor(look: SpeciesLook, plumages: ReadonlyMap<string, THREE.Texture>): THREE.Texture | undefined {
  return look.paint ? plumages.get(look.paint) : undefined;
}

const painted = new Set(["back", "breast", "belly", "crown", "cheek", "throat",
  "wing", "wingtip", "wingedge", "tail", "tailtip"]);

/** Give a copy of the model one species' colours: a flat material per
 * region, the model's own colour where the species names none.
 *
 * And its marks (#801). The model carries every mark as geometry lying a
 * hair off the part it marks; one shows only when the species gives it a
 * colour, so a species with no marks, and a model with none (the ground
 * birds), is drawn as before. A mark is drawn with a depth offset as well
 * as its own small lift, so it never flickers against the facet under it
 * however far away the bird is. */
export function dressBird(
  model: THREE.Object3D,
  colors: Partial<Record<Region, string>>,
  rim: Rim,
  marks: Partial<Record<Mark, string>> = {},
  plumage?: THREE.Texture,
): THREE.Material[] {
  // A model may say it is painted all over (#909: the accipiter, in its
  // `bird` node's extras): its eyes, bill and feet are on the atlas too.
  const whole = model.userData.paint === "whole";
  // Keep the original marks when the browser has cached a pre-UV model.
  if (plumage) {
    let hasUV = false;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry.hasAttribute("uv")) hasUV = true;
    });
    if (!hasUV) plumage = undefined;
  }
  const duck = model.userData.paint === "duck";
  const drake = duck && plumage?.name === "mallard-male.png";
  if (duck) {
    const curl = model.getObjectByName("curl");
    if (curl) curl.visible = drake;
  }
  const made = new Map<string, THREE.Material>();
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const from = mesh.material as THREE.MeshStandardMaterial;
    const name = from.name;
    const mark = name.startsWith(MARK_PREFIX) ? marks[name.slice(MARK_PREFIX.length) as Mark] : undefined;
    if (name.startsWith(MARK_PREFIX) && (plumage || !mark)) {
      // Not this species' mark. It keeps the model's own material, which
      // every copy shares and nobody here may dispose of.
      mesh.visible = false;
      return;
    }
    let m = made.get(name);
    if (!m) {
      let color = (REGIONS as readonly string[]).includes(name) ? colors[name as Region] : mark;
      // The feathers' pale edges follow the species' wing colour.
      if (name === "wingedge" && colors.wing) color = wingEdgeColor(colors.wing);
      const customUV = ["cardinalCrest", "pileatedCrest", "paintedBill"].includes(mesh.geometry.name);
      const map = from.map ?? (painted.has(name) || customUV || whole || (duck && name === "beak") ? plumage : null);
      const green = drake && (name === "crown" || name === "cheek" || name === "throat");
      const lambert = new THREE.MeshLambertMaterial({
        map: map ?? null,
        color: map ? 0xffffff : color ? new THREE.Color(color) : from.color.clone(),
        flatShading: !green,
      });
      lambert.name = name;
      if (mark) {
        lambert.polygonOffset = true;
        lambert.polygonOffsetFactor = -2;
        lambert.polygonOffsetUnits = -2;
      }
      // The tom's bronze and blue-green breast shifts with the viewing angle.
      const bronze = !!from.map && (name === "breast" || name === "back" || name === "wing");
      const extension = map && name.startsWith("wing") ? wingExtension(model) : undefined;
      addRim(lambert, rim, green ? "emerald" : bronze ? "bronze" : undefined, extension);
      m = lambert;
      made.set(name, m);
    }
    mesh.material = m;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  return [...made.values()];
}

// --- Birds always in front of the feeder (#808) -----------------------------
//
// A bird at the feeder is drawn over every part of it, wherever the bird's
// path takes it: a woodpecker leaving the suet cage may swing back past the
// seed box or the roof, and the depth buffer alone would tuck its head
// behind them. So a visiting bird is painted first and marks the stencil
// where it shows; the feeder is painted after and skips those pixels. The
// birds still hide one another, and the yard, by depth as before. Birds
// flying over (#803) are not marked: they are far off, and pass behind it.

const BIRD_ORDER = 0;
const FEEDER_ORDER = 0.5;
const BIRD_STENCIL = 1;

function markAsBird(m: THREE.Material): void {
  m.stencilWrite = true;
  m.stencilRef = BIRD_STENCIL;
  m.stencilFunc = THREE.AlwaysStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
}

function behindBirds(o: THREE.Object3D): void {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh) return;
  mesh.renderOrder = FEEDER_ORDER;
  for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    m.stencilWrite = true;
    m.stencilRef = BIRD_STENCIL;
    m.stencilFunc = THREE.NotEqualStencilFunc;
    m.stencilFail = THREE.KeepStencilOp;
    m.stencilZFail = THREE.KeepStencilOp;
    m.stencilZPass = THREE.KeepStencilOp;
  }
}

// A broad highlight sweeps the drake's short green feathers as he turns.
// Work in view space like the front light. The green mask leaves the white
// neck ring and chestnut breast untouched, with no second texture sample.
const DRAKE_SHEEN = `
  float green = smoothstep(0.008, 0.05, diffuseColor.g - diffuseColor.r);
  float facing = saturate(dot(normal, normalize(normalize(vViewPosition) + vec3(-0.42, 0.46, 0.78))));
  float shine = smoothstep(0.65, 0.99, facing);
  vec3 shift = mix(vec3(0.33, 0.36, 0.72), vec3(0.80, 2.30, 1.62), shine);
  diffuseColor.rgb *= mix(vec3(1.0), shift, green);
  diffuseColor.rgb += vec3(0.008, 0.121, 0.098) * green * smoothstep(0.92, 1.0, facing);
`;

/** Light the bird's edges: faces turned away from the viewer pick up the
 * rim colour, the way backlit feathers glow. Added to the stock Lambert
 * shader, so everything else about the material is three.js's own.
 *
 * And the soft front light (#858): a lamp somewhere behind the viewer,
 * a little above and to the left, that lights only the birds. It is fixed
 * to the camera, so it follows the view, and it casts no shadow. Its
 * strength is in the units of a three.js light's intensity. */
function addRim(m: THREE.MeshLambertMaterial, rim: Rim, sheen?: "bronze" | "emerald", extension?: { value: number }): void {
  const front = rim.front ?? { value: new THREE.Color(0, 0, 0) };
  m.onBeforeCompile = (shader) => {
    // A woodpecker's folded wing rolls its underside outwards. Reveal
    // the underwing from tip to root as the vanes clear the flank. The
    // dorsal and ventral paintings are half an atlas apart. Only the
    // transition samples both, with no extra draw call or texture.
    if (extension) {
      shader.uniforms.wingOpen = extension;
      shader.fragmentShader = "uniform float wingOpen;\n" + shader.fragmentShader.replace(
        "#include <map_fragment>",
        `vec2 dorsal = vec2(mod(vMapUv.x, 0.5), vMapUv.y);
         if (wingOpen < 0.08) {
           diffuseColor *= texture2D(map, dorsal);
         } else if (wingOpen > 0.78) {
           diffuseColor *= texture2D(map, vMapUv);
         } else {
           float tip = smoothstep(0.52, 0.98, vMapUv.y);
           float reveal = smoothstep(0.45, 0.78, wingOpen + 0.37 * tip);
           diffuseColor *= mix(texture2D(map, dorsal), texture2D(map, vMapUv), reveal);
         }`,
      );
    }
    shader.uniforms.rimColor = rim.color;
    shader.uniforms.rimStrength = rim.strength;
    shader.uniforms.frontLight = front;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nuniform vec3 frontLight;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
          "float rimEdge = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );\n" +
          (sheen === "bronze"
            ? "diffuseColor.rgb *= mix(vec3(1.24, 0.99, 0.83), vec3(0.6, 1.27, 1.52), smoothstep(0.05, 0.58, rimEdge));\n"
            : sheen === "emerald" ? DRAKE_SHEEN : "") +
          "totalEmissiveRadiance += rimColor * pow( rimEdge, 2.5 ) * rimStrength * ( 0.35 + 0.65 * diffuseColor.rgb );\n" +
          // Wrapped a little past the edge, so the light falls off softly
          // rather than ending in a hard line across the bird.
          `float frontFace = saturate( ( dot( normal, vec3( ${FRONT_DIR.join(", ")} ) ) + 0.3 ) / 1.3 );\n` +
          "totalEmissiveRadiance += frontLight * frontFace * diffuseColor.rgb * RECIPROCAL_PI;",
      );
  };
  m.customProgramCacheKey = () => extension ? "feeder-rim-flicker" : sheen ? `feeder-rim-${sheen}` : "feeder-rim";
}

/** A broad power stroke and a tighter recovery. The wrist trails the
 * shoulder, sweeps back on the way up, and straightens for the glide. */
export function poseWing(
  arm: THREE.Object3D, wrist: THREE.Object3D, sign: number,
  fold: number, phase: number, amplitude: number, glide: number,
): void {
  const open = 1 - fold;
  const recovery = Math.max(0, Math.cos(phase)) * (1 - glide) * amplitude;
  const beat = Math.sin(phase) * amplitude;
  const bend = 0.28 * Math.sin(phase - 0.95) * amplitude - 0.44 * recovery;
  // Anchor the flight stroke inside the shoulder and wrap the folded wing around the flank.
  arm.position.x = sign * lerp(0.155, 0.25, fold);
  arm.rotation.set(
    FOLD_ROLL * fold + open * recovery * 0.19,
    sign * (FOLD_YAW * fold + open * recovery * 0.12),
    sign * open * lerp(beat + 0.12, 0.22, glide), "YXZ",
  );
  // Junco and House Finch primaries lie in a long, slim point along the tail.
  const slim = arm.userData.slimFold;
  arm.scale.set(lerp(1, slim ? 0.79 : FOLD_SCALE, fold), 1, lerp(1, slim ? 0.62 : FOLD_CHORD, fold));
  wrist.scale.z = lerp(1, slim ? 0.51 : 0.71, fold);
  woodpeckerFold(arm, wrist, fold);
  wrist.rotation.set(
    0.24 * recovery * open,
    sign * ((slim ? -0.19 : -0.05) * fold + 0.58 * recovery * open),
    sign * ((slim ? 0.27 : 0.17) * fold + open * lerp(bend, -0.09, glide)),
  );
}

/** Fold a copy of the model's wings the way a perched bird holds them, and
 * show or hide its crest: the still pose, for a picture of a look with no
 * stage around it (the looks sheet, #727). The stage animates its own. */
export function poseAtRest(model: THREE.Object3D, crest: boolean): void {
  const part = (name: string) => model.getObjectByName(name);
  const tuft = part("crest");
  if (tuft) tuft.visible = crest;
  for (const [side, sign] of [["L", 1], ["R", -1]] as const) {
    const w1 = part(`wing_${side}_1`);
    const w2 = part(`wing_${side}_2`);
    if (!w1 || !w2) continue;
    poseWing(w1, w2, sign, 1, 0, 0, 0);
  }
}

/** The soft front light's colour (#858): a little warm, like a porch lamp. */
const FRONT_COLOR = "#fff1e0";

/** Toward the front light, in the camera's frame (+z is toward the viewer):
 * behind the viewer, a little up and to the left. */
const FRONT_DIR = (() => {
  const [x, y, z] = [-0.3, 0.45, 1];
  const n = Math.hypot(x, y, z);
  return [x / n, y / n, z / n].map((v) => v.toFixed(4));
})();

/** How strong the soft front light on the birds is for the hour's light
 * (#858). None in bright sun, coming up as the day dims: dusk, dawn,
 * overcast and night. Midday's sun and sky together are about 3.4,
 * golden hour about 3.4, dusk about 1.9, night 1.7. */
export function frontFor(sun: number, fill: number): number {
  const dark = Math.min(1, Math.max(0, (3.2 - (sun + fill)) / 1.3));
  return 1.3 * dark;
}

/** The spotlight on a tapped bird for the hour's light (#824): how strong,
 * and how much the rest of the scene dims round it. Midday's sun and sky
 * together are about 3.4; night's are about 1.7. */
export function spotFor(sun: number, fill: number): { strength: number; dim: number } {
  const dark = Math.min(1, Math.max(0, (3.4 - (sun + fill)) / 1.7));
  return { strength: 0.8 + 2.0 * dark, dim: 0.08 + 0.3 * dark };
}
