import { readFileSync } from "node:fs";
import { join } from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BEAK_MAX_RAD } from "./feeder";
import { DOWNY, FLICKER, HAIRY, JUNCO, PILEATED, RED_BELLIED, speciesLook } from "./feederSpecies";
import { woodpeckerFold, woodpeckerPose, wingExtension } from "./woodpecker";
import { Box3, Group, Mesh, Object3D, Vector3 } from "three";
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

describe("House Finch", () => {
  const sci = "Haemorhous mexicanus";
  it("shares wrapped streaks, notched tail and painted bill without reshaping other birds", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, sci);
    const second = cloneBird(scene, sci);
    const purple = cloneBird(scene, "Haemorhous purpureus");
    const material = (name: string, region: string) =>
      first.getObjectByName(name)!.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
    const breast = material("body", "breast");
    const tip = material("tail", "tailtip");
    for (const mesh of [breast, tip, first.getObjectByName("beak_upper") as Mesh, first.getObjectByName("beak_lower") as Mesh]) {
      const source = (scene.getObjectByName(mesh.name) as Mesh).geometry;
      expect((purple.getObjectByName(mesh.name) as Mesh).geometry).toBe(source);
      expect(mesh.geometry).not.toBe(source);
      expect((second.getObjectByName(mesh.name) as Mesh).geometry).toBe(mesh.geometry);
      expect(mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count).toBe(source.index!.count);
    }
    const uv = breast.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 3) {
      const v = [uv.getY(i), uv.getY(i + 1), uv.getY(i + 2)];
      expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.25);
    }
    const pos = tip.geometry.attributes.position;
    const tips = Array.from({ length: pos.count }, (_, i) => ({ x: Math.abs(pos.getX(i)), z: pos.getZ(i) }));
    const center = Math.min(...tips.filter((t) => t.x < 0.001).map((t) => t.z));
    expect(Math.min(...tips.filter((t) => t.x > 0.09).map((t) => t.z))).toBeLessThan(center);
    expect(first.getObjectByName("wing_L_1")!.userData.slimFold).toBe(true);
    expect(purple.getObjectByName("wing_L_1")!.userData.slimFold).toBeUndefined();
  });

  it("still loads an older model without texture coordinates", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, sci)).not.toThrow();
  });
});

describe("American Goldfinch", () => {
  const sci = "Spinus tristis";

  it("keeps a compact head above the finch's wrapped breast, slim folds and forked tail", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const gold = cloneBird(scene, sci);
    const house = cloneBird(scene, "Haemorhous mexicanus");
    expect(speciesLook(sci).size).toBe(0.85);
    const head = gold.getObjectByName("head")!;
    expect(head.scale.y).toBeLessThan(scene.getObjectByName("head")!.scale.y);
    expect(head.scale.z).toBeLessThan(house.getObjectByName("head")!.scale.z);
    const second = cloneBird(scene, sci);
    for (const region of ["cheek", "throat"]) {
      const part = head.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      const source = (scene.getObjectByName(part.name) as Mesh).geometry;
      expect(part.geometry).toBe((second.getObjectByName(part.name) as Mesh).geometry);
      expect(part.geometry.boundingBox!.min.y).toBeLessThan(source.boundingBox!.min.y);
      expect(part.geometry.attributes.uv.array).toEqual(source.attributes.uv.array);
      expect(part.geometry.index!.array).toEqual(source.index!.array);
    }
    for (const name of ["body", "tail"]) {
      for (const part of gold.getObjectByName(name)!.children) {
        if (!(part instanceof Mesh)) continue;
        expect(part.geometry).toBe((house.getObjectByName(part.name) as Mesh).geometry);
      }
    }
    for (const side of ["L", "R"]) {
      const wing = "wing_" + side + "_1";
      expect(gold.getObjectByName(wing)!.userData.slimFold).toBe(true);
      expect(scene.getObjectByName(wing)!.userData.slimFold).toBeUndefined();
    }
  });

  it("opens both halves of the short, painted cone at a common hinge", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const gold = cloneBird(scene, sci);
    const sparrow = cloneBird(scene, "Passer domesticus");
    const upper = gold.getObjectByName("beak_upper") as Mesh;
    const lower = gold.getObjectByName("beak_lower") as Mesh;
    for (const bill of [upper, lower]) {
      expect(bill.geometry).toBe((sparrow.getObjectByName(bill.name) as Mesh).geometry);
      expect(bill.scale.y).toBeGreaterThan(1);
      expect(bill.scale.z).toBeLessThan(1);
    }
    const tip = (bill: Mesh) => bill.localToWorld(new Vector3(0, 0, bill.geometry.boundingBox!.max.z));
    expect(tip(upper).y).toBeCloseTo(tip(lower).y);
    upper.rotation.x = -BEAK_MAX_RAD * 0.3;
    lower.rotation.x = BEAK_MAX_RAD;
    expect(upper.getWorldPosition(new Vector3())).toEqual(lower.getWorldPosition(new Vector3()));
    expect(tip(upper).y - tip(lower).y).toBeGreaterThan(0.07);
    expect(sparrow.getObjectByName("beak_lower")!.rotation.x).toBeCloseTo(0);
  });
});

describe("House Sparrow", () => {
  it("shares the finch's paint layout while keeping its own silhouette and joints", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const sparrow = cloneBird(scene, "Passer domesticus");
    const finch = cloneBird(scene, "Haemorhous mexicanus");
    const breast = (bird: Object3D) => bird.getObjectByName("body")!.children.find(
      (part) => part instanceof Mesh && part.material.name === "breast",
    ) as Mesh;
    expect(breast(sparrow).geometry).toBe(breast(finch).geometry);
    expect(breast(sparrow).scale.y).toBeGreaterThan(breast(finch).scale.y);
    expect(sparrow.getObjectByName("head")!.scale.y).toBeLessThan(1);
    for (const side of ["L", "R"]) {
      const wing = "wing_" + side + "_1";
      expect(sparrow.getObjectByName(wing)!.userData.slimFold).toBe(true);
      expect(sparrow.getObjectByName(wing)!.position.y).toBeGreaterThan(finch.getObjectByName(wing)!.position.y);
      const foot = (bird: Object3D) => new Box3().setFromObject(bird.getObjectByName("leg_" + side)!);
      expect(foot(sparrow)).toEqual(foot(scene));
    }
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = sparrow.getObjectByName(name) as Mesh;
      const other = finch.getObjectByName(name) as Mesh;
      expect(bill.geometry).toBe(other.geometry);
      expect(bill.geometry.name).toBe("paintedBill");
      expect(bill.scale.y).toBeGreaterThan(1);
      expect(bill.scale.z).toBeLessThan(1);
      expect(bill.position).toEqual(scene.getObjectByName(name)!.position);
      bill.rotation.x = 0.2;
      expect(other.rotation.x).toBeCloseTo(0);
    }
  });
});

describe("Dark-eyed Junco", () => {
  it("reshapes only the Junco's profile and preserves the painted triangles", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const regions = ["crown", "cheek", "throat", "back", "breast"].map((region) => {
      const head = region !== "back" && region !== "breast";
      const parts = scene.getObjectByName(head ? "head" : "body")!.children;
      const source = parts.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      return { head, source, before: source.geometry.attributes.position.array.slice() };
    });
    const junco = cloneBird(scene, JUNCO);
    const finch = cloneBird(scene, "Haemorhous mexicanus");
    const second = cloneBird(scene, JUNCO);
    const { scale } = junco.getObjectByName("head")!;
    expect(scale.x).toBeLessThan(1.06);
    expect(scale.y).toBeLessThan(1.16);
    expect(scale.z).toBeLessThan(1.01);
    for (const { head, source, before } of regions) {
      const shaped = (junco.getObjectByName(source.name) as Mesh).geometry;
      const other = (finch.getObjectByName(source.name) as Mesh).geometry;
      expect(source.geometry.attributes.position.array).toEqual(before);
      expect(shaped).not.toBe(other);
      expect((second.getObjectByName(source.name) as Mesh).geometry).toBe(shaped);
      expect(shaped.attributes.uv.array).toEqual(source.geometry.attributes.uv.array);
      expect(shaped.index!.array).toEqual(source.geometry.index!.array);
      if (head) {
        expect(shaped.attributes.position.array).not.toEqual(before);
        expect(other).toBe(source.geometry);
      }
    }
  });

  it("shares its short painted bill across plumages and keeps the Flicker's curve separate", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, JUNCO);
    const flicker = cloneBird(scene, FLICKER);
    const second = cloneBird(scene, JUNCO);
    const head = first.getObjectByName("head")!;
    const face = head.localToWorld(head.position.clone().set(0, 0.08, 0.305));
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = first.getObjectByName(name) as Mesh;
      const original = (scene.getObjectByName(name) as Mesh).geometry;
      const curved = (flicker.getObjectByName(name) as Mesh).geometry;
      // Both halves inherit the smaller head. Keep the old dimensions and hinge inset.
      const scale = bill.getWorldScale(bill.scale.clone());
      expect(scale.x).toBeCloseTo(1.22 * 1.06, 6);
      expect(scale.y).toBeCloseTo(1.2 * 1.16, 6);
      expect(scale.z).toBeCloseTo(0.77 * 1.01, 6);
      expect(bill.getWorldPosition(bill.position.clone()).distanceTo(face)).toBeCloseTo(0.03 * 1.01, 6);
      expect(bill.geometry).toBe((second.getObjectByName(name) as Mesh).geometry);
      expect(bill.geometry).not.toBe(original);
      expect(bill.geometry.attributes.position.array).toEqual(original.attributes.position.array);
      expect(bill.geometry.attributes.position.array).not.toEqual(curved.attributes.position.array);
      expect(bill.geometry.attributes.uv.array).toEqual(curved.attributes.uv.array);
      const uv = bill.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) expect(uv.getY(i) * 512).toBeLessThan(23);
    }
    expect(first.getObjectByName("wing_L_1")!.userData.slimFold).toBe(true);
    expect(scene.getObjectByName("wing_L_1")!.userData.slimFold).toBeUndefined();
  });

  it("briefly flashes the outer tail at rest", () => {
    expect(juncoFlick(JUNCO, 0)).toBe(0);
    expect(juncoFlick(JUNCO, 0.3)).toBeCloseTo(1);
    expect(juncoFlick(JUNCO, 0.7)).toBe(0);
    expect(juncoFlick(FLICKER, 0.3)).toBe(0);
  });
});

describe("painted woodpeckers", () => {
  it("gives both Flicker forms a lower crown, swept nape and smaller eyes on the same painted triangles", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, FLICKER);
    const second = cloneBird(scene, FLICKER);
    const head = first.getObjectByName("head")!;
    for (const region of ["crown", "cheek", "throat", "mark_nape", "mark_moustache", "eye", "glint"]) {
      const mesh = head.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      const original = (scene.getObjectByName(mesh.name) as Mesh).geometry;
      expect((second.getObjectByName(mesh.name) as Mesh).geometry).toBe(mesh.geometry);
      expect(mesh.geometry).not.toBe(original);
      expect(mesh.geometry.attributes.uv.array).toEqual(original.attributes.uv.array);
      expect(mesh.geometry.index!.array).toEqual(original.index!.array);
      const box = mesh.geometry.boundingBox!, before = original.boundingBox!;
      if (region === "crown") expect(box.max.y).toBeLessThan(before.max.y - 0.015);
      if (region === "cheek") expect(box.min.z).toBeLessThan(before.min.z - 0.04);
      if (region === "throat") expect(box.min.y).toBeLessThan(-0.1);
      if (region === "eye" || region === "glint") {
        expect(box.getSize(new Vector3()).y / before.getSize(new Vector3()).y).toBeCloseTo(0.85);
      }
    }
    // The new profile still meets both mandibles at the old inset.
    const face = head.localToWorld(new Vector3(0, 0.08, 0.305));
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = first.getObjectByName(name) as Mesh;
      const length = bill.geometry.boundingBox!.max.z;
      const tip = bill.localToWorld(new Vector3(0, 0, length));
      expect(tip.distanceTo(face)).toBeCloseTo((length * 1.72 - 0.03) * 1.02, 6);
    }
  });

  it("keeps the Red-bellied Woodpecker's head separate and preserves both bill lengths", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const shaped = cloneBird(scene, RED_BELLIED);
    const head = shaped.getObjectByName("head")!;
    expect(head.scale.toArray()).toEqual([0.87, 0.945, 1.03].map((n) => n * 0.9));
    const second = cloneBird(scene, RED_BELLIED);
    const flicker = cloneBird(scene, FLICKER);
    const jay = cloneBird(scene, "Cyanocitta cristata");
    for (const region of ["crown", "cheek", "throat"]) {
      const mesh = head.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      const original = (scene.getObjectByName(mesh.name) as Mesh).geometry;
      expect((flicker.getObjectByName(mesh.name) as Mesh).geometry).not.toBe(mesh.geometry);
      expect((jay.getObjectByName(mesh.name) as Mesh).geometry).toBe(original);
      expect((second.getObjectByName(mesh.name) as Mesh).geometry).toBe(mesh.geometry);
      expect(mesh.geometry.attributes.position.array).not.toEqual(original.attributes.position.array);
      expect(mesh.geometry.attributes.uv.array).toEqual(original.attributes.uv.array);
      expect(mesh.geometry.index!.count).toBe(original.index!.count);
    }
    // Measure after the head and bill transforms, including the inset at the gape.
    const face = head.localToWorld(new Vector3(0, 0.08, 0.305));
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = shaped.getObjectByName(name) as Mesh;
      const length = bill.geometry.boundingBox!.max.z;
      const tip = bill.localToWorld(new Vector3(0, 0, length));
      expect(tip.distanceTo(bill.getWorldPosition(new Vector3()))).toBeCloseTo(length * 1.83 * 1.03, 6);
      expect(tip.distanceTo(face)).toBeCloseTo((length * 1.83 - 0.03) * 1.03, 6);
    }
  });

  it.each([
    { species: FLICKER, shafts: [160, 160, 160, 160, 160, 160, 160, 160, 160] },
    { species: RED_BELLIED, shafts: [80, 80, 80, 112, 112, 144, 144, 144, 144] },
    { species: PILEATED, shafts: [80, 80, 80, 112, 112, 144, 144, 144, 144] },
    { species: DOWNY, shafts: [80, 80, 80, 112, 112, 144, 144, 144, 144] },
    { species: HAIRY, shafts: [80, 80, 80, 112, 112, 144, 144, 144, 144] },
  ])("maps both faces of each primary on $species and keeps other copies folded", async ({ species, shafts }) => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, species);
    const second = cloneBird(scene, species);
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
      woodpeckerFold(arm, wrist, 0);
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
        const x = shafts[Math.floor(j / 42)];
        expect(uv.getX(ridge)).toBeCloseTo(x / 512);
        expect(uv.getX(lower)).toBeCloseTo((x + 256) / 512);
      }
      woodpeckerFold(arm, wrist, 1);
      expect(wingExtension(first)?.value).toBe(0);
      expect(tip.geometry).toBe(mapped);
    }
  });

  it("keeps the Red-bellied Woodpecker's straight bill and barred tail separate from the Flicker", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const flicker = cloneBird(scene, FLICKER);
    const barred = cloneBird(scene, RED_BELLIED);
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = barred.getObjectByName(name) as Mesh;
      expect(bill.geometry.name).toBe("paintedBill");
      expect(bill.geometry.attributes.position.array).toEqual((scene.getObjectByName(name) as Mesh).geometry.attributes.position.array);
      expect(bill.geometry).not.toBe((flicker.getObjectByName(name) as Mesh).geometry);
    }
    for (const feather of barred.getObjectByName("tail")!.children) {
      if (!(feather instanceof Mesh) || !["tail", "tailtip"].includes(feather.material.name)) continue;
      const { index, attributes } = feather.geometry;
      const shafts = [240, 208, 208, 176, 208, 208, 240];
      for (const [i, x] of shafts.entries()) {
        expect(attributes.uv.getX(index.getX(i * 42 + 2))).toBeCloseTo(x / 512);
      }
      expect(feather.geometry).not.toBe((flicker.getObjectByName(feather.name) as Mesh).geometry);
    }
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, RED_BELLIED)).not.toThrow();
  });

  it("gives only the Pileated Woodpecker its hooded crest, small eyes and longer bill", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const first = cloneBird(scene, PILEATED);
    const second = cloneBird(scene, PILEATED);
    const barred = cloneBird(scene, RED_BELLIED);
    const jay = cloneBird(scene, "Cyanocitta cristata");
    const part = (bird: Object3D, name: string) => bird.getObjectByName(name) as Mesh;

    // One crest mesh for every Pileated, painted from the strip under the head.
    const crest = part(first, "crest").geometry;
    expect(crest.name).toBe("pileatedCrest");
    expect(part(second, "crest").geometry).toBe(crest);
    for (const other of [scene, barred, jay]) expect(part(other, "crest").geometry).toBe(part(scene, "crest").geometry);
    const { position, uv } = crest.attributes;
    expect(uv.count).toBe(position.count);
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i) * 512).toBeGreaterThanOrEqual(20);
      expect(uv.getX(i) * 512).toBeLessThanOrEqual(236);
      expect(uv.getY(i) * 512).toBeGreaterThan(234);
      expect(uv.getY(i) * 512).toBeLessThan(254);
      // It keeps to the middle of the head and never comes ahead of the bill.
      expect(Math.abs(position.getX(i))).toBeLessThan(0.1);
      expect(position.getZ(i)).toBeLessThan(0.25);
    }
    crest.computeBoundingBox();
    expect(crest.boundingBox!.min.z).toBeLessThan(-0.3);
    expect(crestPitch(PILEATED, 0)).toBe(0);
    expect(crestPitch(PILEATED, Math.PI / 1.4)).toBeCloseTo(0.22);
    expect(crestPitch(PILEATED, Math.PI / 1.4)).toBeLessThan(crestPitch("Cardinalis cardinalis", Math.PI / 2.2));

    // The pupils shrink about each eye; the head's painted triangles are kept.
    const head = first.getObjectByName("head")!;
    for (const region of ["eye", "glint", "crown", "cheek", "throat"]) {
      const mesh = head.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      const original = part(scene, mesh.name).geometry;
      expect(mesh.geometry).not.toBe(original);
      expect(part(second, mesh.name).geometry).toBe(mesh.geometry);
      expect(part(barred, mesh.name).geometry).not.toBe(mesh.geometry);
      expect(part(jay, mesh.name).geometry).toBe(original);
      expect(mesh.geometry.attributes.uv.array).toEqual(original.attributes.uv.array);
      expect(mesh.geometry.index!.array).toEqual(original.index!.array);
      if (region !== "eye") continue;
      expect(part(barred, mesh.name).geometry).toBe(original);
      original.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new Vector3());
      const before = original.boundingBox!.getSize(new Vector3());
      expect(size.y / before.y).toBeCloseTo(0.56);
      expect(size.z / before.z).toBeCloseTo(0.56);
      expect(mesh.geometry.boundingBox!.max.x).toBeGreaterThan(0.14);
      expect(mesh.geometry.boundingBox!.min.x).toBeCloseTo(-mesh.geometry.boundingBox!.max.x);
    }

    // A longer, deeper bill than the Red-bellied Woodpecker's, hinged at the same place.
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = part(first, name);
      const other = part(barred, name);
      expect(bill.geometry.name).toBe("paintedBill");
      expect(bill.geometry).toBe(other.geometry);
      expect(bill.scale.toArray()).toEqual(new Vector3(1.2, 1.3, 1.95).divideScalar(0.9).toArray());
      expect(bill.scale.z).toBeGreaterThan(other.scale.z);
      expect(bill.position.toArray()).toEqual(other.position.toArray());
    }
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, PILEATED)).not.toThrow();
  });

  it("builds the Downy Woodpecker like the Red-bellied, with a short bill and tail", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const downy = cloneBird(scene, DOWNY);
    const barred = cloneBird(scene, RED_BELLIED);
    const jay = cloneBird(scene, "Cyanocitta cristata");
    const part = (bird: Object3D, name: string) => bird.getObjectByName(name) as Mesh;

    // The same reshaped head, breast and feathers, from the same cache.
    const head = downy.getObjectByName("head")!;
    expect(head.scale.toArray()).toEqual(barred.getObjectByName("head")!.scale.toArray());
    downy.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || mesh.name.startsWith("beak")) return;
      expect(mesh.geometry, mesh.name).toBe(part(barred, mesh.name).geometry);
    });
    for (const region of ["crown", "cheek", "throat"]) {
      const mesh = head.children.find((m) => m instanceof Mesh && m.material.name === region) as Mesh;
      expect(mesh.geometry).not.toBe(part(scene, mesh.name).geometry);
      expect(part(jay, mesh.name).geometry).toBe(part(scene, mesh.name).geometry);
    }

    // A bill about a third the length of its head, hinged where the
    // Red-bellied's is and half as long.
    const face = head.localToWorld(new Vector3(0, 0.08, 0.305));
    const nape = head.localToWorld(new Vector3(0, 0.08, -0.11));
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = part(downy, name);
      const other = part(barred, name);
      expect(bill.geometry.name).toBe("paintedBill");
      expect(bill.geometry).toBe(other.geometry);
      expect(bill.scale.toArray()).toEqual(new Vector3(0.85, 0.85, 0.92).divideScalar(0.9).toArray());
      expect(bill.position.toArray()).toEqual(other.position.toArray());
      const length = bill.geometry.boundingBox!.max.z;
      const shown = bill.localToWorld(new Vector3(0, 0, length)).distanceTo(face);
      expect(shown).toBeCloseTo((length * 0.92 - 0.03) * 1.03, 6);
      expect(shown / face.distanceTo(nape)).toBeGreaterThan(0.25);
      expect(shown / face.distanceTo(nape)).toBeLessThan(0.4);
      expect(shown).toBeLessThan(other.localToWorld(new Vector3(0, 0, length)).distanceTo(face) / 2);
    }
    expect(downy.getObjectByName("tail")!.scale.z).toBe(0.9);
    expect(barred.getObjectByName("tail")!.scale.z).toBe(1);

    // It stands like the Red-bellied but dips as far as any songbird.
    expect(woodpeckerPose(DOWNY)).toEqual({ ...woodpeckerPose(RED_BELLIED), peck: 0 });
    expect(woodpeckerPose("Cyanocitta cristata")).toBeUndefined();
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, DOWNY)).not.toThrow();
  });

  it("builds the Hairy Woodpecker like the Downy, with a bill almost as long as its head", async () => {
    const bytes = readFileSync(join(__dirname, "../public/models/songbird.glb"));
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
    const hairy = cloneBird(scene, HAIRY);
    const downy = cloneBird(scene, DOWNY);
    const barred = cloneBird(scene, RED_BELLIED);
    const part = (bird: Object3D, name: string) => bird.getObjectByName(name) as Mesh;

    // The same reshaped head, breast and feathers as the other two, from
    // the same cache.
    const head = hairy.getObjectByName("head")!;
    expect(head.scale.toArray()).toEqual(downy.getObjectByName("head")!.scale.toArray());
    hairy.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      expect(mesh.geometry, mesh.name).toBe(part(downy, mesh.name).geometry);
      expect(mesh.geometry, mesh.name).toBe(part(barred, mesh.name).geometry);
    });

    // The bill is the field mark: more than twice the length of the
    // Downy's and longer than the Red-bellied's, on the same head. The
    // mesh's nape sits inside the neck, so two thirds of that distance
    // shows as almost the length of the head.
    const face = head.localToWorld(new Vector3(0, 0.08, 0.305));
    const nape = head.localToWorld(new Vector3(0, 0.08, -0.11));
    for (const name of ["beak_upper", "beak_lower"]) {
      const bill = part(hairy, name);
      expect(bill.geometry.name).toBe("paintedBill");
      expect(bill.scale.toArray()).toEqual(new Vector3(1.14, 1.2, 1.9).divideScalar(0.9).toArray());
      expect(bill.position.toArray()).toEqual(part(downy, name).position.toArray());
      const length = bill.geometry.boundingBox!.max.z;
      const shown = (mesh: Mesh) => mesh.localToWorld(new Vector3(0, 0, length)).distanceTo(face);
      expect(shown(bill)).toBeCloseTo((length * 1.9 - 0.03) * 1.03, 6);
      expect(shown(bill) / face.distanceTo(nape)).toBeGreaterThan(0.6);
      expect(shown(bill) / face.distanceTo(nape)).toBeLessThan(0.75);
      expect(shown(bill)).toBeGreaterThan(2 * shown(part(downy, name)));
      expect(shown(bill)).toBeGreaterThan(shown(part(barred, name)));
    }
    expect(hairy.getObjectByName("tail")!.scale.z).toBe(1);

    // Bill tip to tail tip as drawn, it is as long as the Red-bellied, as in
    // life. The Downy is two thirds of its size (#904), so with the long
    // bill it is about 1.7 times the Downy.
    const drawn = (bird: Object3D, species: string) => {
      bird.updateWorldMatrix(true, true);
      const box = new Box3();
      bird.traverse((mesh) => {
        if (!(mesh instanceof Mesh)) return;
        mesh.geometry.computeBoundingBox();
        box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
      });
      return (box.max.z - box.min.z) * speciesLook(species).size!;
    };
    const length = drawn(hairy, HAIRY);
    expect(length / drawn(downy, DOWNY)).toBeGreaterThan(1.6);
    expect(length / drawn(downy, DOWNY)).toBeLessThan(1.8);
    expect(length / drawn(barred, RED_BELLIED)).toBeGreaterThan(0.98);
    expect(length / drawn(barred, RED_BELLIED)).toBeLessThan(1.03);

    // It stands like the Red-bellied and dips a little less to the seed.
    expect(woodpeckerPose(HAIRY)).toEqual({ ...woodpeckerPose(RED_BELLIED), peck: -0.3 });
    scene.traverse((m) => { if (m instanceof Mesh) m.geometry.deleteAttribute("uv"); });
    expect(() => cloneBird(scene, HAIRY)).not.toThrow();
  });
});
