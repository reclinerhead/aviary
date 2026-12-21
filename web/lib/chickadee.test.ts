import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Mesh, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { CHICKADEE, featherColumn, tailRow } from "./chickadee";
import { plumageChoices, speciesLook } from "./feederSpecies";
import { cloneBird } from "./songbird";
import { wingExtension, woodpeckerFold } from "./woodpecker";

async function songbird(): Promise<Object3D> {
  const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
  return (await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "")).scene;
}

const part = (bird: Object3D, name: string) => bird.getObjectByName(name) as Mesh;

/** Where one face of a mesh's feathers lies on the 512 px painting. */
function span(mesh: Mesh, side: 0 | 1, feather?: number) {
  const { uv } = mesh.geometry.attributes;
  const index = mesh.geometry.index!;
  const box = { left: 512, right: 0, top: 512, bottom: 0 };
  for (let i = 0; i < index.count; i++) {
    if (Math.floor((i % 6) / 3) !== side) continue;
    if (feather !== undefined && Math.floor(i / 42) !== feather) continue;
    const x = uv.getX(index.getX(i)) * 512;
    const y = uv.getY(index.getX(i)) * 512;
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  }
  return box;
}

describe("Black-capped Chickadee", () => {
  it("gives each kind of wing feather a column and each kind of tail feather a row", () => {
    // An arm lists its seven secondaries, then its coverts.
    expect([0, 1, 2, 6, 7, 12].map((i) => featherColumn("wing", true, i))).toEqual([2, 2, 3, 3, 0, 0]);
    expect(featherColumn("wing", false, 0)).toBe(7);
    expect(featherColumn("wingedge", true, 3)).toBe(1);
    expect(featherColumn("wingedge", false, 1)).toBe(1);
    expect([0, 2, 3, 5, 6, 8].map((i) => featherColumn("wingtip", false, i))).toEqual([4, 4, 5, 5, 6, 6]);
    // The tail is the same from either side: white only on the outer pairs.
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => tailRow(i, false))).toEqual([2, 1, 0, 0, 0, 1, 2]);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => tailRow(i, true))).toEqual([4, 3, 3, 3, 3, 3, 4]);
  });

  it("wraps the painting round the body and lays each feather on its own place", async () => {
    const scene = await songbird();
    const first = cloneBird(scene, CHICKADEE);
    const second = cloneBird(scene, CHICKADEE);
    const jay = cloneBird(scene, "Cyanocitta cristata");

    for (const name of ["body_1", "body_2", "body_3"]) {
      const body = part(first, name);
      expect(body.geometry).not.toBe(part(scene, name).geometry);
      expect(part(second, name).geometry).toBe(body.geometry);
      expect(part(jay, name).geometry).toBe(part(scene, name).geometry);
      const { uv } = body.geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        expect(uv.getX(i) * 512).toBeGreaterThan(256);
        expect(uv.getY(i) * 512).toBeLessThan(256);
      }
    }

    for (const side of ["L", "R"]) {
      for (const name of [`wing_${side}_1_4`, `wing_${side}_1_5`, `wing_${side}_2_3`, `wing_${side}_2_4`, `wing_${side}_2_5`]) {
        const wing = part(first, name);
        const original = part(scene, name).geometry;
        expect(wing.geometry).not.toBe(original);
        expect(part(second, name).geometry).toBe(wing.geometry);
        expect(part(jay, name).geometry).toBe(original);
        // Upper faces: the feather rows at the foot of the left half.
        const upper = span(wing, 0);
        expect(upper.left).toBeGreaterThanOrEqual(0);
        expect(upper.right).toBeLessThanOrEqual(256);
        expect(upper.top).toBeGreaterThanOrEqual(448);
        expect(upper.bottom).toBeLessThanOrEqual(512);
        // Under faces: the flat layout in the right half. Half a painting
        // to the left of it is the folded wing, clear of the feather rows.
        const under = span(wing, 1);
        expect(under.left).toBeGreaterThanOrEqual(256);
        expect(under.right).toBeLessThanOrEqual(512);
        expect(under.top).toBeGreaterThan(250);
        expect(under.bottom).toBeLessThan(448);
        const { uv } = wing.geometry.attributes;
        const flat = original.attributes.uv;
        const index = wing.geometry.index!;
        for (let i = 3; i < index.count; i += 6) {
          expect(uv.getX(index.getX(i))).toBeCloseTo(flat.getX(index.getX(i)) + 0.5);
          expect(uv.getY(index.getX(i))).toBeCloseTo(flat.getY(index.getX(i)) - 31 / 512);
        }
      }
      // A feather keeps inside its 32 px column, shaft down the middle.
      const arm = part(first, `wing_${side}_1_4`);
      for (const [feather, column] of [[0, 2], [1, 2], [2, 3], [6, 3], [7, 0], [12, 0]]) {
        const box = span(arm, 0, feather);
        expect(box.left).toBeCloseTo(column * 32 + 2);
        expect(box.right).toBeCloseTo(column * 32 + 30);
      }
      const hand = part(first, `wing_${side}_2_5`);
      expect(span(hand, 0, 0).left).toBeCloseTo(4 * 32 + 2);
      expect(span(hand, 0, 8).right).toBeCloseTo(6 * 32 + 30);
      expect(first.getObjectByName(`wing_${side}_1`)!.userData.slimFold).toBe(true);
      expect(jay.getObjectByName(`wing_${side}_1`)!.userData.slimFold).toBeUndefined();
    }

    for (const name of ["tail_2", "tail_3"]) {
      const tail = part(first, name);
      expect(tail.geometry).not.toBe(part(scene, name).geometry);
      expect(part(jay, name).geometry).toBe(part(scene, name).geometry);
      // Seven feathers from one side to the other, upper rows above under rows.
      for (let feather = 0; feather < 7; feather++) {
        for (const side of [0, 1] as const) {
          const box = span(tail, side, feather);
          const row = tailRow(feather, side === 1);
          expect(box.left).toBeCloseTo(262);
          expect(box.right).toBeCloseTo(506);
          expect(box.top).toBeCloseTo(448 + 12 * row + 1.5);
          expect(box.bottom).toBeCloseTo(448 + 12 * row + 10.5);
        }
      }
    }
  });

  it("is a short-billed, round little bird whose underwing shows as the wing opens", async () => {
    const scene = await songbird();
    const bird = cloneBird(scene, CHICKADEE);
    const jay = cloneBird(scene, "Cyanocitta cristata");
    for (const name of ["beak_upper", "beak_lower"]) {
      expect(part(bird, name).scale.toArray()).toEqual([0.74, 0.78, 0.6]);
      expect(part(jay, name).scale.toArray()).toEqual(part(scene, name).scale.toArray());
    }
    // Deeper and shorter, but no wider: a wider body shows through the folded wing.
    for (const name of ["body_1", "body_2", "body_3"]) {
      expect(part(bird, name).scale.toArray()).toEqual([1, 1.05, 0.95]);
      expect(part(jay, name).scale.toArray()).toEqual([1, 1, 1]);
    }
    expect(bird.getObjectByName("tail")!.scale.x).toBe(0.9);

    // The fold sets how far the wing is open and leaves the songbird's own fold alone.
    const extension = wingExtension(bird)!;
    expect(extension).toMatchObject({ value: 0, barred: false, songbird: true });
    expect(wingExtension(jay)).toBeUndefined();
    const arm = bird.getObjectByName("wing_L_1")!;
    const wrist = bird.getObjectByName("wing_L_2")!;
    const before = [arm.scale.toArray(), wrist.scale.toArray(), arm.rotation.toArray()];
    woodpeckerFold(arm, wrist, 0.25);
    expect(extension.value).toBe(0.75);
    woodpeckerFold(bird.getObjectByName("wing_R_1")!, bird.getObjectByName("wing_R_2")!, 1);
    expect(extension.value).toBe(0);
    expect([arm.scale.toArray(), wrist.scale.toArray(), arm.rotation.toArray()]).toEqual(before);
  });

  it("is painted from the list in one plumage, with its bib and buff flanks kept for the plain bird", async () => {
    const look = speciesLook(CHICKADEE);
    expect(plumageChoices(CHICKADEE)).toBeUndefined();
    expect(look).toMatchObject({ paint: "black-capped-chickadee.png", size: 0.85, crest: false });
    expect(look.colors).toMatchObject({ crown: "#141418", cheek: "#fbfaf6", beak: "#1b1b20", leg: "#59626f" });
    expect(look.marks).toEqual({ bib: look.colors.crown, flanks: "#e2be88" });
    const png = readFileSync(join(__dirname, "../public/models", look.paint!));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);
    // A model without a painting layout is left as it is.
    const scene = await songbird();
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, CHICKADEE)).not.toThrow();
  });
});
