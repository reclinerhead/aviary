import { Group, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { cloneBird, crestPitch, looksOut } from "./songbird";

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
