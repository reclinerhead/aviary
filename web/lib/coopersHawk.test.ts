// The Cooper's Hawk (#909): the first bird that flies over on a model of
// its own, painted from an atlas, in two forms. What is held together here
// is the species' row in the flying kinds, its row in the paint list, the
// model the web app ships and the two paintings beside it.

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { visitPlumage } from "./feederPair";
import {
  FLY_SHAPES,
  PAINTED_SHAPES,
  REGIONS,
  allowsCompanion,
  birdShow,
  flyKind,
  paintFitsSongbird,
  plumageChoices,
  plumageWeights,
  speciesLook,
} from "./feederSpecies";

const COOPERS = "Accipiter cooperii";
const MODELS = join(__dirname, "../public/models");

type Gltf = {
  nodes: { name: string; extras?: Record<string, unknown>; children?: number[] }[];
  meshes: { name: string; primitives: { attributes: Record<string, number>; material: number }[] }[];
  materials: { name: string }[];
};

function model(shape: string): Gltf {
  const data = readFileSync(join(MODELS, `flier-${shape}.glb`));
  expect(data.subarray(0, 4).toString("latin1")).toBe("glTF");
  return JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString("utf8"));
}

describe("the Cooper's Hawk flies on a model of its own (#909)", () => {
  it("is the accipiter, soaring, at the span it had; its relatives keep the plain hawk", () => {
    expect(flyKind(COOPERS)).toMatchObject({ shape: "accipiter", style: "soar", span: 1.7, flock: [1, 1] });
    // On its own model it still flies as its genus does (#905): flap, flap, glide.
    expect(flyKind(COOPERS)?.manner).toBe("accipiter");
    expect(flyKind(COOPERS)?.manner).toBe(flyKind("Accipiter striatus")?.manner);
    expect(flyKind("Accipiter striatus")).toMatchObject({ shape: "hawk", style: "soar", span: 1.7 });
    expect(flyKind("Astur atricapillus")?.shape).toBe("hawk");
    expect(flyKind("Buteo jamaicensis")?.shape).toBe("hawk");
    expect(FLY_SHAPES).toContain("accipiter");
    expect(PAINTED_SHAPES).toEqual(["accipiter"]);
    // It still never lands: the species page shows it in the air.
    expect(birdShow(COOPERS)).toMatchObject({ kind: "flier", fly: { shape: "accipiter" } });
  });

  it("has two forms, an adult twice as likely as an immature, one bird to a pass", () => {
    expect(plumageChoices(COOPERS)).toEqual(["adult", "immature"]);
    expect(plumageWeights(COOPERS)).toEqual([2, 1]);
    expect(allowsCompanion(COOPERS)).toBe(false);
    const adult = speciesLook(COOPERS);
    const immature = speciesLook(COOPERS, "immature");
    expect(adult.paint).toBe("coopers-hawk-adult.png");
    expect(speciesLook(COOPERS, "adult").paint).toBe("coopers-hawk-adult.png");
    expect(immature.paint).toBe("coopers-hawk-immature.png");
    // Without its painting an immature is still a brown bird with a yellow
    // eye, not a grey one with a red eye.
    for (const region of ["back", "crown", "wing", "eye", "breast"] as const) {
      expect(immature.colors[region], region).not.toBe(adult.colors[region]);
    }
    expect(immature.colors.beak).toBe(adult.colors.beak);
  });

  it("wears one form for a pass, the same however often the pass is watched", () => {
    const passes = Array.from({ length: 3000 }, (_, i) => 1790000000 + i * 61);
    let adults = 0;
    for (const ts of passes) {
      const form = visitPlumage(COOPERS, ts);
      expect(form).toEqual(visitPlumage(COOPERS, ts));
      expect(form?.companion).toBeUndefined();
      expect(["adult", "immature"]).toContain(form?.primary);
      if (form?.primary === "adult") adults++;
    }
    expect(adults / passes.length).toBeCloseTo(2 / 3, 1);
  });

  it("keeps its painting off the songbird, and the songbirds' paintings where they were", () => {
    expect(paintFitsSongbird(COOPERS)).toBe(false);
    expect(paintFitsSongbird("Cardinalis cardinalis")).toBe(true);
    expect(paintFitsSongbird("Poecile atricapillus")).toBe(true);
  });
});

describe("the accipiter model (#909)", () => {
  const PARTS = ["bird", "body", "head", "beak_upper", "beak_lower", "tail", "wing_L_1", "wing_L_2", "wing_R_1", "wing_R_2"];

  it("has the fliers' rig, is painted all over and carries no normals", () => {
    const gltf = model("accipiter");
    const names = gltf.nodes.map((n) => n.name);
    for (const part of PARTS) expect(names, part).toContain(part);
    const node = (name: string) => gltf.nodes.find((n) => n.name === name)!;
    const kids = (name: string) => (node(name).children ?? []).map((i) => gltf.nodes[i].name).sort();
    expect(kids("bird")).toEqual(["body"]);
    expect(kids("body")).toEqual(["head", "tail", "wing_L_1", "wing_R_1"]);
    expect(kids("head")).toEqual(["beak_lower", "beak_upper"]);
    expect(kids("wing_L_1")).toEqual(["wing_L_2"]);
    expect(kids("wing_R_1")).toEqual(["wing_R_2"]);
    // The scene reads this: every face is drawn from the atlas.
    expect(node("bird").extras?.paint).toBe("whole");
    for (const mesh of gltf.meshes) {
      for (const primitive of mesh.primitives) {
        expect(Object.keys(primitive.attributes).sort(), mesh.name).toEqual(["POSITION", "TEXCOORD_0"]);
      }
    }
    expect(statSync(join(MODELS, "flier-accipiter.glb")).size).toBeLessThan(200_000);
  });

  it("names its faces by the looks table's regions, so flat colours still dress a hawk", () => {
    const materials = model("accipiter").materials.map((m) => m.name);
    const fixed = ["glint", "cere", "pupil"];
    for (const name of materials) expect([...REGIONS, ...fixed], name).toContain(name);
    for (const region of ["back", "breast", "belly", "crown", "cheek", "throat", "eye", "beak", "wing", "wingtip", "tail", "tailtip", "leg"]) {
      expect(materials, region).toContain(region);
    }
  });

  it("leaves the plain fliers unpainted: they carry no UVs for an atlas to land on", () => {
    for (const shape of FLY_SHAPES) {
      if (PAINTED_SHAPES.includes(shape)) continue;
      const gltf = model(shape);
      expect(gltf.nodes.find((n) => n.name === "bird")?.extras?.paint, shape).toBeUndefined();
      for (const mesh of gltf.meshes) {
        for (const primitive of mesh.primitives) expect(primitive.attributes.TEXCOORD_0, `${shape} ${mesh.name}`).toBeUndefined();
      }
    }
  });
});
