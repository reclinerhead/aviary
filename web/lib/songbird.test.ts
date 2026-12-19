import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { canSpreadWings, FLICKER, JUNCO } from "./feederSpecies";
import { flickerFold, wingExtension } from "./flicker";
import { Group, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { cloneBird, crestPitch, juncoFlick, looksOut } from "./songbird";

const nuthatch = "Sitta carolinensis";

describe("White-breasted Nuthatch", () => {
  it("adjusts the clone without changing another species or the shared joints", () => {
    const source = new Group();
    for (const name of ["head", "tail", "beak_upper", "beak_lower"]) {
      const joint = new Group();
      joint.name = name;
      source.add(joint);
    }
    const bird = cloneBird(source, nuthatch);
    const jay = cloneBird(source, "Cyanocitta cristata");
    for (const name of ["beak_upper", "beak_lower"]) {
      expect(bird.getObjectByName(name)!.scale.z).toBeGreaterThan(1);
      expect(bird.getObjectByName(name)!.scale.y).toBeLessThan(1);
    }
    expect(bird.getObjectByName("tail")!.scale.z).toBeLessThan(0.6);
    for (const other of [source, jay]) {
      expect(other.getObjectByName("head")!.position.y).toBe(0);
      expect(other.children.every((joint) => joint.scale.lengthSq() === 3)).toBe(true);
    }
  });

  it("looks out only on a head-down pause, before a peck or change of grip", () => {
    expect(looksOut(nuthatch, "head-down", 1.5, 4)).toBe(true);
    expect(looksOut(nuthatch, "head-down", 0.4, 4)).toBe(false);
    expect(looksOut(nuthatch, "head-down", 1.5, 0.4)).toBe(false);
    expect(looksOut(nuthatch, "upright", 1.5, 4)).toBe(false);
    expect(looksOut("Sitta canadensis", "head-down", 1.5, 4)).toBe(false);
  });
});

describe("Northern Cardinal", () => {
  it("shares the feather mesh between independent crests and leaves the original alone", () => {
    const source = new Group();
    const crest = new Mesh();
    crest.name = "crest";
    source.add(crest);
    const sci = "Cardinalis cardinalis";
    const first = cloneBird(source, sci).getObjectByName("crest") as Mesh;
    const second = cloneBird(source, sci).getObjectByName("crest") as Mesh;
    expect(first.geometry).toBe(second.geometry);
    expect(first.geometry).not.toBe(crest.geometry);
    expect(first.geometry.hasAttribute("uv")).toBe(true);
    first.rotation.x = crestPitch(sci, 1.4);
    expect(first.rotation.x).toBeGreaterThan(crestPitch(sci, 0));
    expect(second.rotation.x).toBeCloseTo(0);
    expect(crestPitch("Cyanocitta cristata", 1.4)).toBe(0);
  });
});

describe("Dark-eyed Junco", () => {
  it("shares its short painted bill across plumages and keeps the Flicker's curve separate", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, JUNCO);
    const flicker = cloneBird(scene, FLICKER);
    const second = cloneBird(scene, JUNCO);
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = first.getObjectByName(name) as Mesh;
      const original = (scene.getObjectByName(name) as Mesh).geometry;
      const curved = (flicker.getObjectByName(name) as Mesh).geometry;
      expect(bill.scale.z).toBeLessThan(1);
      expect(bill.geometry).toBe((second.getObjectByName(name) as Mesh).geometry);
      expect(bill.geometry).not.toBe(original);
      expect(bill.geometry.attributes.position.array).toEqual(original.attributes.position.array);
      expect(bill.geometry.attributes.position.array).not.toEqual(curved.attributes.position.array);
      expect(bill.geometry.attributes.uv.array).toEqual(curved.attributes.uv.array);
      const uv = bill.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) expect(uv.getY(i) * 512).toBeLessThan(23);
    }
    expect(first.getObjectByName("wing_L_1")!.userData.junco).toBe(true);
    expect(scene.getObjectByName("wing_L_1")!.userData.junco).toBeUndefined();
  });

  it("can spread its wings and briefly flashes the outer tail at rest", () => {
    expect(canSpreadWings(JUNCO)).toBe(true);
    expect(canSpreadWings(FLICKER)).toBe(true);
    expect(canSpreadWings(nuthatch)).toBe(false);
    expect(juncoFlick(JUNCO, 0)).toBe(0);
    expect(juncoFlick(JUNCO, 0.3)).toBeCloseTo(1);
    expect(juncoFlick(JUNCO, 0.7)).toBe(0);
    expect(juncoFlick(FLICKER, 0.3)).toBe(0);
  });
});

describe("Northern Flicker", () => {
  it("maps shafts to both wings on the actual songbird and keeps other copies folded", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, "Colaptes auratus");
    const second = cloneBird(scene, "Colaptes auratus");
    for (const side of ["L", "R"]) {
      const arm = first.getObjectByName(`wing_${side}_1`)!;
      const wrist = first.getObjectByName(`wing_${side}_2`)!;
      const tip = wrist.children.find((m) => m instanceof Mesh && m.material.name === "wingtip") as Mesh;
      const other = second.getObjectByName(tip.name) as Mesh;
      const shared = scene.getObjectByName(tip.name) as Mesh;
      const mapped = tip.geometry;
      expect(mapped).not.toBe(shared.geometry);
      expect(mapped).toBe(other.geometry);
      // bird.py emits seven triangles per face per feather, in pairs.
      expect(mapped.index?.count).toBe(9 * 7 * 6);
      expect(mapped.attributes.position.count).toBe(mapped.index?.count);
      flickerFold(arm, wrist, 0);
      expect(wingExtension(first)?.value).toBe(1);
      expect(wingExtension(second)?.value).toBe(0);
      expect(wingExtension(scene)).toBeUndefined();
      expect(other.geometry).toBe(mapped);
      const { index, attributes } = tip.geometry;
      const p = attributes.position;
      const uv = attributes.uv;
      for (let j = 0; j < index!.count; j += 6) {
        // The raised ridge is on the dorsal surface. Its lower twin has
        // the same shaft coordinate in the coloured half of the atlas.
        const ridge = index!.getX(j + (side === "L" ? 2 : 0));
        const lower = index!.getX(j + (side === "L" ? 3 : 5));
        expect(p.getY(ridge)).toBeGreaterThan(p.getY(lower));
        expect(uv.getX(ridge)).toBeCloseTo(160 / 512);
        expect(uv.getX(lower)).toBeCloseTo(416 / 512);
      }
      flickerFold(arm, wrist, 1);
      expect(wingExtension(first)?.value).toBe(0);
      expect(tip.geometry).toBe(mapped);
    }
  });
});
