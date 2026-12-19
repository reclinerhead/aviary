import { Group } from "three";
import { describe, expect, it } from "vitest";
import { cloneBird, looksOut } from "./songbird";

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
