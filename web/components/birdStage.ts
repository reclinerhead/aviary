// The bird on a species page (#812): one of the feeder's birds, alone, with
// no feeder, sky or weather round it. The same model, the same species look
// (dressBird), the same rest pose and the same moves (lib/feeder.ts's
// pecks, walk and beak; feederStage.ts's folds and ground-bird numbers),
// put together here for one bird that never leaves. The feeder itself is
// untouched by it.
//
// A songbird sits on a bare branch, looks about, pecks at the bark, hops
// round and preens. A turkey, pheasant or duck stands on a patch of ground
// and feeds, and a tom fans his tail. A hawk, owl or goose flies in place,
// as it is only ever seen passing over the feeder. Any of them sings, beak
// moving, while the page plays one of its recordings; and the viewer can
// turn it round by hand to see it from any side.
//
// It comes in when the panel is first seen (#874), from the left, the right
// or the top: a songbird flies to its branch as it would to the feeder, a
// ground bird walks briskly to its patch from one side, and a flier glides
// to the middle and stays. About a second (lib/speciesBird.ts).

import * as THREE from "three";
import { duckWingPose } from "@/lib/duck";
import { cloneBird, crestPitch, juncoFlick } from "@/lib/songbird";
import { poseTurkey, strutRest, STRUT_EASE_S, STRUT_S } from "@/lib/turkey";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BEAK_MAX_RAD, beakAt, peckPose, walkPose } from "@/lib/feeder";
import { wingsAt } from "@/lib/feederFlyover";
import { woodpeckerPose } from "@/lib/woodpecker";
import { JUNCO, MARK_PREFIX, RED_BELLIED, birdShow, plumageChoices, speciesLook, type BirdShow, type SpeciesLook } from "@/lib/feederSpecies";
import {
  BEAT_ROOM,
  ENTRANCE_S,
  QUIET,
  RESTING_TILT,
  SETTLE_AFTER_S,
  drawRatio,
  entranceAt,
  entrancePlan,
  entranceSide,
  fitTipped,
  preenPose,
  restingWings,
  settleTurn,
  songPose,
  wingExtension,
  wingStretch,
  type EntrancePlan,
  type EntrancePose,
  type EntranceSide,
  type WingStretch,
} from "@/lib/speciesBird";
import {
  FLIER_MODEL_URLS,
  poseWing,
  loadPlumages,
  plumageFor,
  FOLD_YAW,
  GROUND_BIRDS,
  GROUND_MODEL_URLS,
  GROUND_PECK,
  MODEL_URL,
  PECK_BODY,
  PECK_HEAD,
  PECK_TAIL,
  STAND_YAW,
  WALK_YAW,
  dressBird,
  type Rim,
  type Song,
} from "@/components/feederStage";

const FOV = 24;
/** How far back the camera stands, as a share of the distance that just
 * holds the bird at rest: room round a songbird for its hop, more round a
 * ground bird for its peck and strut, and round a flier for its banking. */
const FRAME = { perch: 0.95, ground: 1.1, flier: 1.0 } as const;
/** Seen three-quarters on, as on the looks sheet; it hops round to face
 * the other way now and then. */
const PERCH_YAW = 0.95;
/** The branch: radius and length as shares of the bird's height. */
const BRANCH_R = 0.05;
const BRANCH_LEN = 5;
const BARK = "#5c432c";
const GROUND = "#6b5a3e";
const GRASS = "#56703f";

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);
const approach = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** A flier's own heading at rest, radians: a little toward the viewer. */
const FLIER_YAW = 0.6;
/** Folding the wings after landing, seconds, and how many steps a second
 * a ground bird takes walking in. */
const FOLD_S = 0.3;
const WALK_IN_HZ = 2.6;

function rand01(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Parts = {
  body: THREE.Object3D;
  head: THREE.Object3D;
  beakUpper: THREE.Object3D;
  beakLower: THREE.Object3D;
  tail: THREE.Object3D;
  wingL1: THREE.Object3D;
  wingL2: THREE.Object3D;
  wingR1: THREE.Object3D;
  wingR2: THREE.Object3D;
  crest: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  fan: THREE.Object3D | null;
};

export class BirdStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
  private rim: Rim = { color: { value: new THREE.Color("#fff1d6") }, strength: { value: 0.35 } };
  private show: BirdShow;
  private look: SpeciesLook;
  /** The bird's own turn on its perch, and the hand's turn over it. */
  private spin = new THREE.Group();
  private root = new THREE.Group();
  private parts: Parts | null = null;
  private bodyRestY = 0;
  private plumages = new Map<string, THREE.Texture>();
  private wings: WingStretch = restingWings(0, Math.random());
  /** Includes clip loading and the gaps between calls in Sing to Me. */
  playback = false;
  private extension = 0;
  private duckWings: number[][] = [];
  private changePlumage?: (choice: string) => void;

  setPlumage(choice: string): void {
    this.changePlumage?.(choice);
    this.draw();
  }

  /** Hold the bird in a wing stretch so either side can be inspected.
   * A stopped viewer (reduced motion) goes straight to the chosen pose. */
  setWings(out: boolean): void {
    this.wings = { out, until: null };
    if (out) {
      this.peckT = this.preenT = this.stepT = -1;
      this.hop = 1;
      this.idle = 0;
    }
    if (!this.running) {
      this.extension = out ? 1 : 0;
      this.step(0);
    }
  }

  private materials: THREE.Material[] = [];
  private settingMaterials: THREE.Material[] = [];
  private target = new THREE.Vector3();
  private distance = 4;
  private radius = 1;
  /** The bird's box at rest, half-sizes. */
  private half = { w: 0.5, h: 0.5, d: 0.5 };
  private aspect = 1;
  private raf = 0;
  private last = 0;
  private clock = 0;
  private disposed = false;
  private rnd: () => number;
  private song: Song | null = null;
  private voice = QUIET;

  /** The hand's turn (radians about the upright, and the view's tilt), and
   * seconds since it last moved. */
  turn = { yaw: 0, tilt: 0 };
  /** The wheel's zoom: a share of the distance that frames the bird. */
  zoom = 1;
  private idle = 99;
  private held = false;
  /** The enlarged panel (#917): the view stays where the hand left it. */
  keepTurn = false;
  private homing = false;

  // What the bird is doing.
  private yaw = PERCH_YAW;
  private yawTo = PERCH_YAW;
  private headYaw = 0;
  private headYawTo = 0;
  private headTilt = 0;
  private headTiltTo = 0;
  private lookIn = 1;
  private peckIn = 4;
  private peckT = -1;
  private pecks = 3;
  private dip = 0;
  private hopIn = 9;
  private hop = 1;
  private preenIn = 7;
  private preenT = -1;
  private preenSide: 1 | -1 = 1;
  private strutIn = 10;
  private strutT = -1;
  private strut = 0;
  private stepT = -1;
  private gait = 0;

  // Coming in (#874): the path while it is on its way, and null once it
  // is down. `waiting` hides it until the panel is seen.
  private entrance: { plan: EntrancePlan; t: number } | null = null;
  private waiting = false;
  private flap = 0;
  /** Wings folded, 0 (flying) to 1; and the last of the landing's lean. */
  private fold = 1;
  private landed = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    readonly species_sci: string,
    // The My scenes picker draws stills serially through a single context.
    private thumbnailRenderer?: THREE.WebGLRenderer,
  ) {
    this.show = birdShow(species_sci);
    this.look = speciesLook(species_sci);
    this.rnd = rand01(species_sci.length * 7919 + species_sci.charCodeAt(0));
    // A small canvas, drawn on demand: antialiased, no shadows, and the
    // page's own panel shows through behind it.
    this.renderer = thumbnailRenderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    this.renderer.setClearColor(0x000000, 0);
    // Plain daylight from the front and above, the same for every bird, so
    // the colours can be held up against the photo beside it.
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#9fb4cc", 1.55));
    const sun = new THREE.DirectionalLight("#fff4e0", 1.8);
    sun.position.set(3, 6, 5);
    this.scene.add(sun);
    this.spin.add(this.root);
    this.scene.add(this.spin);
  }

  /** Fetch the model and dress it. */
  async load(): Promise<void> {
    const url =
      this.show.kind === "ground"
        ? GROUND_MODEL_URLS[this.show.ground]
        : this.show.kind === "flier"
          ? FLIER_MODEL_URLS[this.show.fly.shape]
          : MODEL_URL;
    const files = this.look.paint ? [this.look.paint] : [];
    const choices = this.thumbnailRenderer ? undefined : plumageChoices(this.species_sci);
    for (const choice of choices?.slice(1) ?? []) {
      const file = speciesLook(this.species_sci, choice).paint;
      if (file) files.push(file);
    }
    const [gltf, plumages] = await Promise.all([
      new GLTFLoader().loadAsync(url),
      loadPlumages(files),
    ]);
    if (this.disposed) {
      for (const texture of plumages.values()) texture.dispose();
      return;
    }
    this.plumages = plumages;
    const source = gltf.scene.getObjectByName("bird") ?? gltf.scene;
    const model = cloneBird(source, this.species_sci);
    const dress = (look: SpeciesLook) => dressBird(model, look.colors, this.rim, look.marks, plumageFor(look, plumages));
    if (choices) {
      // Keep the rig, pose, zoom and audio clock. Restore the original materials
      // before dressing so a previous paint never becomes a baked-in map.
      const original = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) original.set(o, o.material);
      });
      this.changePlumage = (choice) => {
        for (const m of this.materials) m.dispose();
        for (const [mesh, material] of original) {
          mesh.material = material;
          if (material instanceof THREE.Material && material.name.startsWith(MARK_PREFIX)) mesh.visible = true;
        }
        this.materials = dress(speciesLook(this.species_sci, choice));
      };
    }
    this.materials = dress(this.look);
    if (this.show.kind === "flier") {
      // The long neck is painted from the region the species names, as
      // over the feeder (#803).
      const neck = this.materials.find((m) => m.name === "neck") as THREE.MeshLambertMaterial | undefined;
      const from = (this.show.fly.neck && this.look.colors[this.show.fly.neck]) || this.look.colors.back;
      if (neck && from) neck.color.set(from);
    }
    model.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
    });
    const part = (name: string) => model.getObjectByName(name) ?? null;
    const need = (name: string) => {
      const o = part(name);
      if (!o) throw new Error(`the model has no part "${name}"`);
      return o;
    };
    this.parts = {
      body: need("body"),
      head: need("head"),
      beakUpper: need("beak_upper"),
      beakLower: need("beak_lower"),
      tail: need("tail"),
      wingL1: need("wing_L_1"),
      wingL2: need("wing_L_2"),
      wingR1: need("wing_R_1"),
      wingR2: need("wing_R_2"),
      crest: part("crest"),
      legL: part("leg_L"),
      legR: part("leg_R"),
      neck: part("neck"),
      fan: part("fan"),
    };
    if (this.parts.crest) this.parts.crest.visible = Boolean(this.look.crest);
    if (this.parts.fan) this.parts.fan.visible = false;
    this.bodyRestY = this.parts.body.position.y;
    for (const w of [this.parts.wingL1, this.parts.wingR1]) w.rotation.order = "YXZ";
    if (model.userData.paint === "duck") {
      // glTF splits each wing by material. Bind its feather groups once.
      for (const wing of [this.parts.wingL1, this.parts.wingR1]) {
        wing.traverse((part) => {
          if (part instanceof THREE.Mesh && part.morphTargetInfluences) {
            this.duckWings.push(part.morphTargetInfluences);
          }
        });
      }
    }
    this.root.add(model);

    if (this.show.kind === "perch") {
      // The species' own size against the branch, as at the feeder.
      this.root.scale.setScalar(this.look.size ?? 1);
      this.pose(0);
    } else if (this.show.kind === "flier") {
      this.root.scale.setScalar(this.show.fly.span);
      this.yaw = this.yawTo = FLIER_YAW;
      this.pose(0);
    } else {
      this.yaw = this.yawTo = STAND_YAW;
      this.pose(0);
    }
    this.frameBird();
    if (!this.thumbnailRenderer) this.setting();
    this.draw();
  }

  get ready(): boolean {
    return this.parts !== null;
  }

  /** Frame the bird close, as it stands: its box at rest fills the
   * picture's width or height, with room for a peck or a strut. Turned by
   * hand it may pass the edges; the wheel steps back. */
  private frameBird(): void {
    this.root.updateWorldMatrix(true, true);
    // Morph bounds combine the fan deltas and leave the bird tiny. Fit the
    // folded mesh plus room for a fully raised and spread fan.
    const turkey = this.parts?.fan && this.parts.neck;
    const box = new THREE.Box3().setFromObject(this.root, !!turkey || this.duckWings.length > 0);
    if (turkey) {
      box.expandByPoint(new THREE.Vector3(0.96, 1.65, 0));
      box.expandByPoint(new THREE.Vector3(-0.96, 0, 0));
    }
    const size = box.getSize(new THREE.Vector3());
    box.getCenter(this.target);
    // It hops round to face the other way, which mirrors the box: hold
    // both by centring it across.
    this.target.x = 0;
    const w = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
    this.half = { w, h: size.y / 2, d: size.z / 2 };
    if (this.species_sci === "Cardinalis cardinalis") this.half.d *= 1.13;
    // Keep the extra room for these birds in their folded poses.
    if (woodpeckerPose(this.species_sci) || this.species_sci === JUNCO) this.half.w *= 1.15;
    if (this.duckWings.length) this.half.w *= 1.18;
    this.radius = Math.hypot(Math.max(size.x, size.z), size.y) / 2;
    this.place();
  }

  /** A bare branch under its feet, or a patch of ground. Nothing else. */
  private setting(): void {
    const tall = this.radius * 2;
    if (this.show.kind === "perch") {
      const r = tall * BRANCH_R;
      const bark = new THREE.MeshLambertMaterial({ color: BARK, flatShading: true });
      this.settingMaterials.push(bark);
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 1.2, tall * BRANCH_LEN, 10, 1), bark);
      branch.rotation.z = Math.PI / 2 + 0.07;
      branch.position.y = -r * 0.95;
      // A side twig, up and back, and a stub: a branch, not a rail.
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.5, tall * 0.9, 5, 1), bark);
      twig.position.set(tall * 0.85, tall * 0.3, -r);
      twig.rotation.set(-0.35, 0, -0.55);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.4, tall * 0.35, 5, 1), bark);
      stub.position.set(-tall * 0.9, -tall * 0.14, r * 0.3);
      stub.rotation.set(0.4, 0, -2.3);
      this.scene.add(branch, twig, stub);
    } else if (this.show.kind === "ground") {
      const earth = new THREE.MeshLambertMaterial({ color: GROUND, flatShading: true });
      const grass = new THREE.MeshLambertMaterial({ color: GRASS, flatShading: true });
      this.settingMaterials.push(earth, grass);
      const patch = new THREE.Mesh(new THREE.CircleGeometry(tall * 0.62, 11), earth);
      patch.rotation.x = -Math.PI / 2;
      patch.position.y = -0.002;
      this.scene.add(patch);
      // A few tufts of grass round the edge.
      const rnd = rand01(7);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
        const d = tall * (0.4 + rnd() * 0.2);
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(tall * 0.03, tall * (0.08 + rnd() * 0.07), 4), grass);
        tuft.position.set(Math.cos(a) * d, tall * 0.05, Math.sin(a) * d);
        this.scene.add(tuft);
      }
    }
  }

  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.aspect = width / height;
    // Old iPads have a fine screen and a slow GPU: never more than 2x, and
    // less for a very large picture (the enlarged panel, #917).
    // The ratio and the size are set together: one allocation of the
    // drawing buffer, where `setPixelRatio` then `setSize` would make two.
    this.renderer.setDrawingBufferSize(width, height, drawRatio(width, height, window.devicePixelRatio || 1));
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.place();
    this.draw();
  }

  /** How far back holds the bird, turned as it is, in a picture of this
   * aspect: a flier with room for its wingbeat. */
  private fit(aspect: number): number {
    const rest = RESTING_TILT[this.show.kind];
    // A My scenes still does not beat, and is framed as it always was.
    const beat = this.show.kind === "flier" && !this.thumbnailRenderer ? this.half.w * BEAT_ROOM : 0;
    // The hand turns it about the upright through the stage's middle.
    const off = Math.hypot(this.target.x, this.target.z);
    return fitTipped(this.half, FOV, aspect, rest, rest + this.turn.tilt, beat, off);
  }

  /** The camera, on its sphere round the bird: tipped by the hand's tilt. */
  private place(): void {
    // Base the distance on the resting bird even while its wings are out.
    // A zoom chosen in either pose carries through the next change of pose.
    // Tipped far over, it steps back as far as the bird then needs (#917).
    const tilt = RESTING_TILT[this.show.kind] + this.turn.tilt;
    this.distance = this.fit(this.aspect) * FRAME[this.show.kind] * this.zoom;
    this.camera.position.set(
      this.target.x,
      this.target.y + Math.sin(tilt) * this.distance,
      this.target.z + Math.cos(tilt) * this.distance,
    );
    this.camera.lookAt(this.target);
  }

  // --- Asked of it by the page ------------------------------------------------

  /** A recording is playing (or has stopped, with null): sing along. */
  sing(song: Song | null): void {
    this.song = song;
  }

  /** Keep the bird out of sight until `arrive()`: the panel is not yet
   * where the visitor can see it come in. */
  hideForEntrance(): void {
    if (!this.parts) return;
    this.waiting = true;
    this.root.visible = false;
    this.draw();
  }

  /** Come in now, from `side` or a random one. Answers how long a
   * songbird's wings will be heard, seconds (0 for a walk or a glide). */
  arrive(side?: EntranceSide, random: () => number = Math.random): number {
    if (!this.parts) return 0;
    const kind = this.show.kind;
    const halfH = Math.tan((FOV * Math.PI) / 360) * this.distance;
    // A margin on each: the camera looks a little down on the bird.
    const view = {
      halfW: halfH * this.aspect * 1.1,
      top: this.target.y + halfH * 1.15,
      reach: kind === "ground" ? this.half.w * 0.8 : this.radius * 1.3,
    };
    const plan = entrancePlan(kind, side ?? entranceSide(kind, random()), view, random());
    this.entrance = { plan, t: 0 };
    this.waiting = false;
    this.root.visible = true;
    this.turn = { yaw: 0, tilt: 0 };
    this.peckT = this.preenT = this.stepT = -1;
    this.hop = 1;
    this.fold = kind === "perch" ? 0 : 1;
    // It lands facing the way it came in from, as at the feeder.
    const rest = kind === "perch" ? PERCH_YAW : kind === "ground" ? STAND_YAW : FLIER_YAW;
    this.yaw = this.yawTo = plan.dir * rest;
    this.place();
    this.step(0);
    return kind === "perch" ? ENTRANCE_S.perch : 0;
  }

  /** Down at once, wherever it was: the viewer asked for no motion. */
  land(): void {
    if (!this.parts) return;
    if (this.wings.until !== null) this.wings = restingWings(this.clock, Math.random());
    this.extension = this.wings.out ? 1 : 0;
    this.entrance = null;
    this.waiting = false;
    this.root.visible = true;
    this.root.position.set(0, 0, 0);
    this.fold = 1;
    this.landed = 0;
    this.hop = 1;
    this.step(0);
  }

  /** On its way in, or waiting to be: the hand cannot turn it yet. */
  get entering(): boolean {
    return this.entrance !== null || this.waiting;
  }

  /** The hand has hold of it: no turning back until it lets go. */
  hold(on: boolean): void {
    this.held = on;
    this.idle = 0;
    if (on) this.homing = false;
  }

  /** The hand has turned it to this. */
  turnTo(turn: { yaw: number; tilt: number }): void {
    this.turn = turn;
    this.idle = 0;
    this.homing = false;
    this.place();
    this.draw();
  }

  /** Back to its own pose now ("Reset view"), whatever `keepTurn` says and
   * with its wings out too: eased if it is moving, at once if it is not. */
  home(): void {
    if (this.raf) this.homing = true;
    else this.turnTo({ yaw: 0, tilt: 0 });
  }

  /** How large the bird is drawn in a picture of this size, pixels per
   * scene unit as it is now turned: for matching two sizes of panel (#917). */
  scaleFor(width: number, height: number): number {
    return height / this.fit(width / Math.max(1, height));
  }

  /** The wheel has zoomed it to this (kept until the page is left). */
  zoomTo(zoom: number): void {
    if (!this.wings.out) this.idle = 0;
    this.zoom = zoom;
    this.place();
    this.draw();
  }

  start(): void {
    if (this.raf || this.disposed) return;
    this.last = performance.now();
    const tick = (now: number) => {
      // A tab come back after minutes away does not run all of them.
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get running(): boolean {
    return this.raf !== 0;
  }

  /** One frame: `dt` seconds on. */
  step(dt: number): void {
    if (!this.parts) return;
    if (!this.waiting) this.clock += dt;
    if (dt && !this.entering && this.fold === 1) this.moveWings(dt);
    const loose = !this.held && !this.wings.out;
    if (loose) this.idle += dt;
    if (this.homing || (loose && !this.keepTurn)) {
      const before = this.turn;
      this.turn = settleTurn(this.turn, this.homing ? SETTLE_AFTER_S : this.idle, dt);
      if (this.turn !== before) this.place();
      if (!this.turn.yaw && !this.turn.tilt) this.homing = false;
    }
    const e = this.entrance;
    const coming = e ? entranceAt(e.plan, (e.t += dt)) : null;
    this.pose(dt, coming);
    // Each pose sets the bird where it rests; the way in is added to that.
    if (this.show.kind === "perch") this.root.position.y = 0;
    this.root.position.x = coming?.x ?? 0;
    this.root.position.y += coming?.y ?? 0;
    if (coming?.done) {
      this.entrance = null;
      if (this.show.kind === "perch") {
        // A bounce on the branch, and the lean of the flare eases out.
        this.hop = 0;
        this.landed = 1;
      }
    }
    this.draw();
  }

  private moveWings(dt: number): void {
    // Keep an automatic pose still in the hand. A button press always wins.
    if (this.wings.until !== null && this.held) return;
    const free = this.idle >= SETTLE_AFTER_S && !this.playback && !this.song && !this.voice.lift &&
      this.peckT < 0 && this.preenT < 0 && this.hop === 1 && this.stepT < 0 && this.strutT < 0 && !this.strut;
    this.wings = wingStretch(this.wings, this.clock, free, Math.random);
    if (this.extension !== (this.wings.out ? 1 : 0)) {
      this.extension = wingExtension(this.extension, this.wings.out, dt);
    }
  }

  private draw(): void {
    if (this.disposed) return;
    this.spin.rotation.y = this.turn.yaw;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const texture of this.plumages.values()) texture.dispose();
    this.disposed = true;
    this.stop();
    for (const m of this.materials) m.dispose();
    for (const m of this.settingMaterials) m.dispose();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    if (!this.thumbnailRenderer) this.renderer.dispose();
  }

  // --- The bird, one frame ----------------------------------------------------

  /** Looking about, in snaps: birds do not pan their heads. */
  private lookAbout(dt: number, wide: number): void {
    this.lookIn -= dt;
    if (this.lookIn > 0) return;
    this.headYawTo = (this.rnd() - 0.5) * wide;
    this.headTiltTo = (this.rnd() - 0.5) * 0.5;
    this.lookIn = 0.5 + this.rnd() * 2.4;
  }

  /** The two feeding poses share a clock. A song pauses it, but opening
   * the wings cancels the peck and lets the lean unwind underneath. */
  private peck(dt: number, free: boolean): number {
    const ground = this.show.kind === "ground";
    let dipTo = 0;
    let beak = 0;
    if (!free) {
      this.peckT = -1;
    } else if (this.peckT < 0) {
      this.peckIn -= dt;
      if (this.peckIn <= 0) {
        this.peckT = 0;
        this.pecks = 2 + Math.floor(this.rnd() * (ground ? 4 : 3));
        this.peckIn = ground ? 3 + this.rnd() * 6 : 5 + this.rnd() * 8;
      }
    } else {
      this.peckT += dt;
      const pose = peckPose(this.peckT, this.pecks);
      if (pose.done) this.peckT = -1;
      dipTo = pose.dip;
      beak = pose.beak;
      if (dipTo > 0) {
        this.headYawTo = this.headTiltTo = 0;
        this.lookIn = Math.max(this.lookIn, 0.25);
      }
    }
    this.dip = approach(this.dip, dipTo, ground ? 22 : 30, dt);
    return beak;
  }

  private pose(dt: number, coming: EntrancePose | null = null): void {
    let beak: number | null = null;
    if (this.song) {
      const at = this.song.clock();
      if (at >= this.song.durationS) this.song = null;
      else beak = beakAt(this.song.track, at);
    }
    // A songbird still flying in starts lifting its head as it lands.
    const arriving = coming && this.show.kind === "perch";
    this.voice = songPose(this.voice, beak, arriving ? 0 : dt);
    if (this.show.kind === "ground") this.poseGround(dt, this.show.ground, coming);
    else if (this.show.kind === "flier") this.poseFlier(this.show, coming);
    else if (coming) this.poseArriving(dt, coming);
    else this.posePerched(dt);
  }

  /** In the air on its way to the branch: an arrival at the feeder, with
   * the feeder's numbers (feederStage.ts's "arriving"). It holds its line,
   * sets its wings and glides a moment, then flares, legs forward. */
  private poseArriving(dt: number, c: EntrancePose): void {
    const p = this.parts!;
    const flare = c.flare;
    const yaw = c.dir * lerp(Math.PI / 2, PERCH_YAW, flare);
    const flapAmp = lerp(0.95, 1.2, flare);
    this.flap += dt * lerp(7, 11, flare) * Math.PI * 2;
    const effort = 1 - c.glide;
    this.root.rotation.set(0, yaw, 0, "ZYX");
    p.body.rotation.x = lerp(-c.climb * 0.6 - 0.1, -0.85, flare);
    p.body.position.y = this.bodyRestY - 0.019 * effort * Math.sin(this.flap);
    p.body.scale.setScalar(1);
    p.head.rotation.set(lerp(0.1, 0.6, flare), 0, 0, "YXZ");
    p.tail.scale.x = 1.68;
    p.tail.rotation.x = lerp(0, -0.5, flare) + 0.06 * effort * Math.sin(this.flap - 0.7);
    p.beakLower.rotation.x = (this.voice.beak ?? 0) * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -p.beakLower.rotation.x * 0.3;
    if (p.crest) p.crest.rotation.x = crestPitch(this.species_sci, this.clock) - 0.3;
    const legs = lerp(1.25, -0.35, flare);
    if (p.legL) p.legL.rotation.x = legs;
    if (p.legR) p.legR.rotation.x = legs;
    poseWing(p.wingL1, p.wingL2, 1, 0, this.flap, flapAmp, c.glide);
    poseWing(p.wingR1, p.wingR2, -1, 0, this.flap, flapAmp, c.glide);
    this.headYaw = this.headYawTo = 0;
    this.headTilt = this.headTiltTo = 0;
  }

  /** On the branch: folded, breathing, looking about, pecking at the bark,
   * hopping round now and then, preening. The feeder's perched numbers. */
  private posePerched(dt: number): void {
    const p = this.parts!;
    const { lift: singing, accent, beak: note } = this.voice;
    const rest = 1 - singing;
    const idleDt = singing && !this.extension ? 0 : dt;
    let bodyPitch = -0.5 + Math.sin(this.clock * 1.7) * 0.02;
    let headPitch = 0.42;
    const woodpecker = woodpeckerPose(this.species_sci);
    const barred = this.species_sci === RED_BELLIED;
    if (woodpecker) {
      bodyPitch += woodpecker.body;
      headPitch += woodpecker.head;
    }
    let tailPitch = 0.22;
    let beak = 0;
    let lift = 0;
    let roll = 0;
    let wingLift = 0;
    let fluff = 0;
    const spread = THREE.MathUtils.smoothstep(this.extension, 0, 1);
    // Just down (#874): the wings fold and the flare's lean eases away.
    const folding = this.fold < 1;
    if (folding) {
      this.fold = Math.min(1, this.fold + dt / FOLD_S);
      this.flap += dt * 11 * Math.PI * 2;
    }
    this.landed = approach(this.landed, 0, 9, dt);
    if (this.landed < 0.002) this.landed = 0;
    bodyPitch -= 0.35 * this.landed;
    headPitch += 0.18 * this.landed;
    tailPitch -= 0.72 * this.landed;
    // Pause the peck or preen where it was interrupted. Blend that pose
    // back in before advancing its clock. A hop already in progress lands.
    const free = this.hop >= 1 && spread === 0 && !folding;

    this.lookAbout(idleDt, 1.9);

    // Preening: round to one wing, nibbling, back, and a shake.
    if (this.preenT < 0 && free && this.peckT < 0) {
      this.preenIn -= idleDt;
      if (this.preenIn <= 0) {
        this.preenT = 0;
        this.preenSide = this.rnd() < 0.5 ? 1 : -1;
        this.preenIn = 12 + this.rnd() * 12;
      }
    }
    let preening = false;
    if (this.preenT >= 0) {
      this.preenT += idleDt;
      const pp = preenPose(this.preenT, this.preenSide);
      if (pp.done) this.preenT = -1;
      else {
        preening = true;
        this.headYawTo = pp.headYaw;
        this.headTiltTo = pp.headYaw * 0.15;
        this.lookIn = Math.max(this.lookIn, 0.3);
        headPitch += pp.headPitch * rest;
        bodyPitch += pp.headPitch * 0.25 * rest;
        wingLift = pp.wing * rest;
        beak = pp.beak;
        roll = pp.shake * rest;
        fluff = pp.fluff * rest;
      }
    }

    const peckBeak = this.peck(idleDt, free && !preening);
    if (!preening) beak = peckBeak;
    const dip = this.dip * rest;
    bodyPitch += dip * (PECK_BODY + (woodpecker?.peck ?? 0));
    headPitch += dip * PECK_HEAD;
    tailPitch += dip * PECK_TAIL;
    lift -= dip * 0.05;

    // Now and then it hops round to face the other way.
    if (!spread) this.hopIn -= idleDt;
    if (this.hopIn <= 0 && !singing && free && this.peckT < 0 && !preening) {
      this.hop = 0;
      this.yawTo = -this.yawTo;
      this.hopIn = 9 + this.rnd() * 9;
    }
    if (this.hop < 1) {
      this.hop = Math.min(1, this.hop + dt / 0.45);
      lift += -Math.sin(this.hop * Math.PI * 2) * (1 - this.hop) * 0.09;
      lift += Math.sin(this.hop * Math.PI) * 0.05;
    }
    this.yaw = approach(this.yaw, this.yawTo, 9, dt);

    const motion = singing * accent + rest * beak;
    beak = note ?? beak * rest;
    headPitch -= singing * (0.28 + accent * 0.12);
    bodyPitch -= singing * 0.08;
    tailPitch -= singing * accent * 0.3;

    this.headYaw = approach(this.headYaw, this.headYawTo, preening ? 9 : 16, idleDt);
    this.headTilt = approach(this.headTilt, this.headTiltTo, 16, idleDt);

    // The shoulders lift first. Keep the feet planted and fan the tail.
    const yaw = this.yaw * (1 - spread);
    bodyPitch -= (barred ? 0.13 : 0.18) * spread;
    headPitch += (barred ? 0.115 : 0.15) * spread;
    this.root.rotation.set(0, yaw, roll, "ZYX");
    p.body.rotation.x = bodyPitch;
    p.body.position.y = this.bodyRestY + lift;
    p.body.scale.set(1 + motion * 0.035 + fluff * 0.06, 1 + motion * 0.035 + fluff * 0.04, 1 + motion * 0.035 + fluff * 0.06);
    p.head.rotation.set(headPitch, this.headYaw * rest + spread * 0.4, this.headTilt * rest, "YXZ");
    const flick = juncoFlick(this.species_sci, this.clock) * (1 - spread);
    p.tail.scale.x = 1 + 1.45 * spread + 0.75 * flick + 0.68 * this.landed;
    p.tail.rotation.x = tailPitch + 0.21 * flick + Math.max(0, Math.sin(this.clock * 0.9)) ** 12 * 0.25;
    p.beakLower.rotation.x = beak * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -beak * BEAK_MAX_RAD * 0.3;
    if (p.crest) p.crest.rotation.x = crestPitch(this.species_sci, this.clock) - motion * 0.25;
    const stretch = spread ? (0.59 + 0.035 * Math.sin(this.clock * 2.4)) * spread : 0;
    if (p.legL) p.legL.rotation.x = 0;
    if (p.legR) p.legR.rotation.x = 0;
    for (const [w1, w2, sign] of [
      [p.wingL1, p.wingL2, 1],
      [p.wingR1, p.wingR2, -1],
    ] as const) {
      // Folded, as on the feeder; the one being preened held a little out.
      const out = sign === this.preenSide ? wingLift : 0;
      if (folding && !spread) poseWing(w1, w2, sign, smooth(this.fold), this.flap, 1.2, 0);
      else poseWing(w1, w2, sign, 1 - spread, 1.7, stretch, 0);
      if (spread > 0) {
        w1.scale.x *= 1 + 0.15 * spread;
        w1.scale.z *= 1 + 0.18 * spread;
        w1.rotation.x -= 0.39 * spread;
        if (barred) {
          // Raise the shoulders to show the pale checks under the primaries.
          w1.rotation.z += sign * 0.18 * spread;
          w2.rotation.z -= sign * 0.08 * spread;
        }
      }
      w1.rotation.y -= sign * FOLD_YAW * out * 0.18;
      w1.rotation.z += sign * out * 0.35;
    }
  }

  /** On the ground: the feeder's ground-bird numbers, standing at its spot.
   * It feeds, looks about, turns round with a few steps, and a tom struts. */
  private poseGround(dt: number, kind: keyof typeof GROUND_BIRDS, coming: EntrancePose | null): void {
    const p = this.parts!;
    const shape = GROUND_BIRDS[kind];
    const { lift: singing, accent, beak: note } = this.voice;
    const rest = 1 - singing;
    const idleDt = singing && !this.extension ? 0 : dt;
    let bodyPitch = shape.body + Math.sin(this.clock * 1.3) * 0.012;
    let neckPitch = shape.neck;
    let headPitch = shape.head;
    let tailPitch = shape.tail;
    const spread = smooth(this.extension);
    const stepping = this.stepT >= 0;
    const free = !spread && !stepping && this.strutT < 0 && this.strut === 0 && !coming;

    if (coming) this.headYawTo = this.headTiltTo = 0;
    else this.lookAbout(idleDt, 1.5);

    let beak = this.peck(idleDt, free);
    const dip = this.dip * rest;
    const peck = GROUND_PECK[kind];
    bodyPitch += dip * peck.body;
    neckPitch += dip * peck.neck;
    headPitch += dip * peck.head;
    tailPitch -= dip * peck.body * 0.75;

    // Now and then it turns round where it stands, in a few steps.
    if (!spread) this.hopIn -= idleDt;
    if (this.hopIn <= 0 && !singing && free && this.peckT < 0) {
      this.stepT = 0;
      this.yawTo = -this.yawTo;
      this.hopIn = 11 + this.rnd() * 10;
    }
    let moving = 0;
    if (this.stepT >= 0) {
      this.stepT += dt;
      moving = Math.sin(clamp01(this.stepT / 1.6) * Math.PI);
      this.gait += dt * Math.PI * 2 * 1.1;
      if (this.stepT >= 1.6) this.stepT = -1;
    }
    if (coming) {
      // Walking in (#874): side on and brisk, slowing to a stand turned a
      // little toward the viewer.
      moving = 1 - coming.flare;
      this.gait += dt * Math.PI * 2 * WALK_IN_HZ * (0.35 + 0.65 * moving);
      this.yaw = this.yawTo = coming.dir * lerp(WALK_YAW, STAND_YAW, coming.flare);
    }
    this.yaw = approach(this.yaw, this.yawTo, 2.4, dt);

    // The tom struts: tail up and spread, wings dropped, chest out.
    if (p.fan && !spread) {
      if (this.strutT < 0) {
        this.strutIn -= idleDt;
        if (this.strutIn <= 0 && !singing && free && this.peckT < 0 && this.stepT < 0) this.strutT = 0;
      }
      if (this.strutT >= 0) {
        this.strutT += dt;
        if (this.strutT >= STRUT_S && !singing) {
          this.strutT = -1;
          this.strutIn = strutRest(this.rnd());
        }
      }
      this.strut = clamp01(this.strut + ((this.strutT >= 0 ? 1 : -1) * dt) / STRUT_EASE_S);
    }
    const strut = smooth(this.strut);

    const motion = singing * accent + rest * beak;
    beak = note ?? beak * rest;
    neckPitch += singing * (0.12 + accent * 0.1);
    headPitch -= singing * (0.3 + accent * 0.15);
    bodyPitch -= singing * 0.05;

    this.headYaw = approach(this.headYaw, this.headYawTo, 14, idleDt);
    this.headTilt = approach(this.headTilt, this.headTiltTo, 14, idleDt);

    const walk = walkPose(this.gait);
    this.root.position.y = -shape.leg * walk.sink * moving;
    if (p.legL && p.legR) {
      p.legL.rotation.x = walk.legL * moving;
      p.legR.rotation.x = walk.legR * moving;
      p.legL.scale.y = 1 - 0.16 * walk.liftL * moving;
      p.legR.scale.y = 1 - 0.16 * walk.liftR * moving;
    }
    neckPitch += walk.nod * 0.14 * moving;
    headPitch -= walk.nod * 0.14 * moving;

    this.root.rotation.set(0, this.yaw * (1 - spread), 0);
    p.body.rotation.set(bodyPitch, 0, Math.cos(this.gait) * shape.waddle * moving);
    p.body.scale.setScalar(1 + motion * 0.02);
    if (p.neck) p.neck.rotation.x = neckPitch;
    p.head.rotation.set(headPitch, this.headYaw * rest, this.headTilt * rest, "YXZ");
    p.beakLower.rotation.x = beak * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -beak * BEAK_MAX_RAD * 0.3;
    p.tail.rotation.x = tailPitch;
    if (p.fan && p.neck) poseTurkey(p, p.neck, p.fan, strut);
    if (this.duckWings.length) {
      const pose = duckWingPose(spread);
      for (const weights of this.duckWings) weights[0] = pose.spread;
      p.wingL1.rotation.set(pose.pitch, 0, pose.lift);
      p.wingR1.rotation.set(pose.pitch, 0, -pose.lift);
      return;
    }
    // Older ground models have one folded wing per shoulder, pointing back.
    // Roll its broad face up as it sweeps out. Blend from a tom's
    // dropped wings if the user caught him in the middle of a strut.
    for (const [wing, side] of [[p.wingL1, 1], [p.wingR1, -1]] as const) {
      const r = wing.rotation;
      if (!p.fan) r.set(0, 0, 0);
      r.set(lerp(r.x, 0.5, spread), lerp(r.y, -side * 1.42, spread), lerp(r.z, -side * 0.4, spread));
      wing.scale.set(1, 1 + 0.55 * spread, 1 + (kind === "turkey" ? 0.96 : 1.35) * spread);
    }
  }

  /** In the air: the way it flies over the feeder, held in one place,
   * banking gently from side to side. */
  private poseFlier(show: Extract<BirdShow, { kind: "flier" }>, coming: EntrancePose | null): void {
    const p = this.parts!;
    const { lift: singing, accent, beak } = this.voice;
    const t = this.clock;
    const wings = wingsAt(show.fly.style, t, 0.7);
    // Gliding in (#874): wings set, side on, then it banks round to its
    // own heading as it reaches the middle and takes up its beat.
    // Ease the wingbeats and bank into a level glide for inspection.
    const spread = smooth(this.extension);
    const k = coming ? coming.flare : 1 - spread;
    const turning = coming ? Math.sin(coming.raw * Math.PI) : 0;
    const bank = Math.sin(t * 0.35) * 0.22 * k - (coming?.dir ?? 0) * 0.3 * turning;
    const pitch = Math.sin(t * 0.5) * 0.05 * k + (coming ? coming.climb * 0.35 * (1 - k) : 0);
    const yaw = coming ? lerp(coming.dir * Math.PI / 2, this.yaw, k) : this.yaw * k;
    wings.arm = lerp(0.12, wings.arm, k);
    wings.hand = lerp(0.04, wings.hand, k);
    wings.gliding = lerp(1, wings.gliding, k);
    this.root.rotation.set(-pitch, yaw + Math.sin(t * 0.21) * 0.2 * k, bank, "YXZ");
    this.root.position.y = Math.sin(t * 0.9) * this.radius * 0.03 * (1 - spread);
    p.head.rotation.set(-singing * (0.15 + accent * 0.1), -bank * 0.4, 0);
    p.beakLower.rotation.x = (beak ?? 0) * BEAK_MAX_RAD;
    p.beakUpper.rotation.x = -(beak ?? 0) * BEAK_MAX_RAD * 0.3;
    p.tail.scale.set(1 + clamp01(Math.abs(bank) * 1.6 + 0.5 * wings.gliding) * 0.45, 1, 1);
    p.wingL1.rotation.z = wings.arm;
    p.wingL2.rotation.z = wings.hand;
    p.wingR1.rotation.z = -wings.arm;
    p.wingR2.rotation.z = -wings.hand;
  }
}
