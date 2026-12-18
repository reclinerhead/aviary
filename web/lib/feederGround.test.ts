// Ground birds (#794): who walks, where they stand, what the camera holds
// and how the walk goes. The drawing is components/feederStage.ts.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BirdEvent } from "./bus";
import {
  GROUND_PERCH,
  GROUND_SHAPES,
  GROUND_SPOTS,
  GROUND_WANDER,
  PERCHES,
  SUET_PERCH,
  WALK_SWING,
  birdsFromRecent,
  expireBirds,
  focusFrame,
  groundAt,
  hearBird,
  isGround,
  perchAt,
  perchLayout,
  perchPan,
  sceneFrame,
  strideLength,
  walkPose,
  type FeederBird,
} from "./feeder";
import { REGIONS, groundKind } from "./feederSpecies";

const TURKEY = "Meleagris gallopavo";
const PHEASANT = "Phasianus colchicus";

function heard(sci: string, ts: number): BirdEvent {
  return {
    ts,
    source: "cam",
    kind: "detection",
    species_sci: sci,
    species_common: sci.toUpperCase(),
    confidence: 0.9,
    clip: null,
    wind_suspect: false,
    rms: null,
  };
}

function fold(events: BirdEvent[]): FeederBird[] {
  let birds: FeederBird[] = [];
  for (const e of events) birds = hearBird(birds, e).birds;
  return birds;
}

describe("groundKind", () => {
  it("knows the turkey and the pheasant by genus, and nobody else", () => {
    expect(groundKind(TURKEY)).toBe("turkey");
    expect(groundKind(PHEASANT)).toBe("pheasant");
    expect(groundKind("Cyanocitta cristata")).toBeNull();
    // Ducks walk too (#799); a goose or a swan has no shape yet.
    expect(groundKind("Bucephala clangula")).toBe("duck");
    expect(groundKind("Anas platyrhynchos")).toBe("duck");
    expect(groundKind("Branta canadensis")).toBeNull();
    expect(groundKind("Cygnus olor")).toBeNull();
    expect(groundKind("")).toBeNull();
  });
});

describe("hearBird with ground birds", () => {
  it("gives a ground bird a spot on the ground, not a perch", () => {
    const birds = fold([heard("Cyanocitta cristata", 10), heard(TURKEY, 20), heard(PHEASANT, 30)]);
    expect(birds.map((b) => b.perch)).toEqual([0, GROUND_PERCH, GROUND_PERCH - 1]);
    expect(birds.filter((b) => isGround(b.perch))).toHaveLength(2);
    expect(isGround(SUET_PERCH)).toBe(false);
    expect(isGround(0)).toBe(false);
  });

  it("never costs a bird on the feeder its perch", () => {
    const full = Array.from({ length: PERCHES }, (_, i) => heard(`Passer bird${i}`, 10 + i));
    const step = hearBird(fold(full), heard(TURKEY, 100));
    expect(step.changes.map((c) => c.kind)).toEqual(["arrive"]);
    expect(step.birds).toHaveLength(PERCHES + 1);
  });

  it("is not counted when a seventh songbird arrives", () => {
    const some = Array.from({ length: PERCHES - 1 }, (_, i) => heard(`Passer bird${i}`, 10 + i));
    const birds = fold([heard(TURKEY, 1), heard(PHEASANT, 2), ...some]);
    const step = hearBird(birds, heard("Passer last", 200));
    expect(step.changes.map((c) => c.kind)).toEqual(["arrive"]);
    // One more fills the feeder, and the oldest songbird goes: not the turkey.
    const next = hearBird(step.birds, heard("Passer extra", 300));
    expect(next.changes[0]).toEqual({ kind: "leave", species_sci: "Passer bird0" });
    expect(next.birds.some((b) => b.species_sci === TURKEY)).toBe(true);
  });

  it("gives up the ground bird heard longest ago when the ground is full", () => {
    const birds = fold([heard(TURKEY, 10), heard(PHEASANT, 20)]);
    expect(birds).toHaveLength(GROUND_SPOTS);
    const step = hearBird(birds, heard("Meleagris ocellata", 30));
    expect(step.changes.map((c) => c.kind)).toEqual(["leave", "arrive"]);
    expect(step.changes[0]).toEqual({ kind: "leave", species_sci: TURKEY });
    // The newcomer takes the spot that was given up.
    expect(step.birds.find((b) => b.species_sci === "Meleagris ocellata")?.perch).toBe(GROUND_PERCH);
    // A stale event evicts nobody.
    expect(hearBird(birds, heard("Meleagris ocellata", 5)).changes).toEqual([]);
  });

  it("hears a ground bird again where it stands, and lets it leave", () => {
    const birds = fold([heard(TURKEY, 10)]);
    const again = hearBird(birds, heard(TURKEY, 50));
    expect(again.changes.map((c) => c.kind)).toEqual(["heard"]);
    expect(again.birds[0].perch).toBe(GROUND_PERCH);
    expect(expireBirds(again.birds, 50 + 400).changes).toEqual([{ kind: "leave", species_sci: TURKEY }]);
    expect(birdsFromRecent([heard(TURKEY, 990), heard("Junco hyemalis", 995)], 1000).map((b) => b.perch)).toEqual([
      GROUND_PERCH,
      0,
    ]);
  });
});

describe("the ground in the layout", () => {
  it("has a spot either side of the post, in front of it, at height 0", () => {
    for (const aspect of [1.78, 0.46]) {
      const layout = perchLayout(aspect);
      expect(layout.ground).toHaveLength(GROUND_SPOTS);
      const [left, right] = layout.ground;
      expect(left.x).toBeLessThan(0);
      expect(right.x).toBeGreaterThan(0);
      expect(left.facing).toBe(1);
      expect(right.facing).toBe(-1);
      // Two that pass each other are at different depths.
      expect(left.z).not.toBe(right.z);
      for (const spot of layout.ground) expect(spot.z).toBeGreaterThan(0.5);
      expect(perchAt(layout, GROUND_PERCH)).toEqual({ x: left.x, y: 0, facing: 1 });
      expect(groundAt(layout, GROUND_PERCH - 1)).toBe(right);
      expect(groundAt(layout, 0)).toBeNull();
      expect(groundAt(layout, SUET_PERCH)).toBeNull();
      // Under the lowest shelf, whose span a strolling bird stays within.
      const reach = Math.max(...layout.perches.map((p) => Math.abs(p.x))) + 0.75;
      expect(Math.abs(right.x) + GROUND_WANDER).toBeLessThanOrEqual(reach + 0.3);
    }
  });

  it("pans a ground bird to its own side", () => {
    const layout = perchLayout(1.78);
    expect(perchPan(layout, GROUND_PERCH)).toBeLessThan(-0.3);
    expect(perchPan(layout, GROUND_PERCH - 1)).toBeGreaterThan(0.3);
    expect(Math.abs(perchPan(layout, GROUND_PERCH))).toBeLessThanOrEqual(0.8);
  });
});

describe("the camera and the ground", () => {
  it("leaves the ground out until a bird stands on it", () => {
    for (const aspect of [1.78, 0.46]) {
      const layout = perchLayout(aspect);
      const lowest = Math.min(...layout.perches.map((p) => p.y));
      const without = sceneFrame(layout, [0, 1], aspect);
      const withTurkey = sceneFrame(layout, [0, 1, GROUND_PERCH], aspect);
      expect(without.cy - without.halfH).toBeGreaterThan(lowest - 1);
      // With a turkey the view reaches below its feet, and is wider for it.
      expect(withTurkey.cy - withTurkey.halfH).toBeLessThan(0);
      expect(withTurkey.halfH).toBeGreaterThan(without.halfH);
    }
  });

  it("frames a lone ground bird with room over its head and under its feet", () => {
    const layout = perchLayout(1.78);
    const f = sceneFrame(layout, [GROUND_PERCH], 1.78);
    const spot = layout.ground[0];
    expect(f.cy - f.halfH).toBeLessThan(-0.5);
    expect(f.cy + f.halfH).toBeGreaterThan(1.31 + 0.5);
    expect(f.cx - f.halfW).toBeLessThan(spot.x - GROUND_WANDER - 0.9);
    expect(f.cx + f.halfW).toBeGreaterThan(spot.x + GROUND_WANDER + 0.9);
  });

  it("holds a tapped ground bird whole, left of the card", () => {
    const layout = perchLayout(1.78);
    const walker = { x: -1.3, tall: 1.31, reach: 0.95, near: 0.22 };
    const f = focusFrame(layout, GROUND_PERCH, 1.78, 1, 0.3, walker);
    expect(f.cy - f.halfH).toBeLessThan(0);
    expect(f.cy + f.halfH).toBeGreaterThan(walker.tall + 0.3);
    // The bird is left of the frame's middle, in the space the card leaves.
    expect(f.cx).toBeGreaterThan(walker.x);
    expect(f.cx - f.halfW).toBeLessThan(walker.x - walker.reach);
    // A bird nearer the viewer needs a wider frame than its size alone.
    const flat = focusFrame(layout, GROUND_PERCH, 1.78, 1, 0.3, { ...walker, near: 0 });
    expect(f.halfH).toBeCloseTo(flat.halfH + 0.22);
    // On a tall screen it is the lone bird's frame, held high.
    const tall = focusFrame(layout, GROUND_PERCH, 0.46, 1, 0.3, walker);
    expect(tall.cy - tall.halfH).toBeLessThan(0);
  });
});

describe("the walk", () => {
  it("swings the legs opposite one another and lifts the one coming forward", () => {
    for (let phase = 0; phase < Math.PI * 2; phase += 0.1) {
      const pose = walkPose(phase);
      expect(pose.legL).toBeCloseTo(-pose.legR);
      expect(Math.abs(pose.legL)).toBeLessThanOrEqual(WALK_SWING + 1e-9);
      // Never both feet in the air.
      expect(Math.min(pose.liftL, pose.liftR)).toBe(0);
      expect(pose.sink).toBeGreaterThanOrEqual(0);
      expect(pose.sink).toBeLessThan(0.12);
    }
    // The left foot is behind at a quarter turn and is then brought forward, lifted.
    expect(walkPose(Math.PI / 2).legL).toBeCloseTo(WALK_SWING);
    expect(walkPose(Math.PI).liftL).toBeCloseTo(1);
    expect(walkPose(Math.PI).liftR).toBe(0);
    expect(walkPose(0).liftR).toBeCloseTo(1);
  });

  it("covers a step with each foot in one turn", () => {
    expect(strideLength(0.44)).toBeCloseTo(4 * 0.44 * Math.sin(WALK_SWING));
    expect(strideLength(0.27)).toBeLessThan(strideLength(0.44));
  });
});

// The models are committed files: what the stage looks up in them must be
// there, and their materials must be regions the looks table can colour.
describe("the ground birds' models", () => {
  const PARTS = [
    "bird", "body", "neck", "head", "beak_upper", "beak_lower", "crest", "tail",
    "wing_L_1", "wing_L_2", "wing_R_1", "wing_R_2", "leg_L", "leg_R",
  ];
  const FIXED = ["glint", "wingedge", "wattle", "collar", "skin", "bronze"];

  type Node = { name: string; translation?: number[]; children?: number[] };

  function gltf(name: string): { nodes: Node[]; materials: { name: string }[] } {
    const data = readFileSync(join(__dirname, "..", "public", "models", name));
    expect(data.toString("latin1", 0, 4)).toBe("glTF");
    const size = data.readUInt32LE(12);
    return JSON.parse(data.toString("utf8", 20, 20 + size));
  }

  it.each(["turkey", "pheasant", "duck"] as const)("%s has every part and only known materials", (kind) => {
    const model = gltf(`${kind}.glb`);
    const nodes = model.nodes.map((n) => n.name);
    for (const part of PARTS) expect(nodes, part).toContain(part);
    expect(nodes.includes("fan")).toBe(kind === "turkey");
    for (const m of model.materials) {
      expect([...REGIONS, ...FIXED] as string[], m.name).toContain(m.name);
    }
    // The scene's sizes are the model's own: a leg as long as its hip is
    // high, and a head as high as its joints stack up (plus the skull).
    const at = (part: string) => model.nodes.find((n) => n.name === part)?.translation ?? [0, 0, 0];
    const shape = GROUND_SHAPES[kind];
    expect(at("leg_L")[1]).toBeCloseTo(shape.leg, 4);
    const headJoint = at("body")[1] + at("neck")[1] + at("head")[1];
    expect(shape.tall).toBeGreaterThan(headJoint + 0.05);
    expect(shape.tall).toBeLessThan(headJoint + 0.14);
    // Enough of the regions to be recognisably the species.
    const used = model.materials.map((m) => m.name);
    for (const region of ["back", "breast", "belly", "crown", "cheek", "throat", "wing", "tail", "leg", "beak", "eye"]) {
      expect(used, region).toContain(region);
    }
  });
});
