// Birds that fly over (#803): who flies over, that they never take a perch,
// and how a pass is planned and flown. The drawing is
// components/feederStage.ts; the models are tools/blender/flier.py's.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BirdEvent } from "./bus";
import { birdsFromRecent, hearBird, PERCHES, type FeederBird } from "./feeder";
import {
  FLY_AGAIN_S,
  FLY_FRESH_S,
  STYLES,
  flockMates,
  flyoverClipAt,
  flyoverDue,
  flyoverPan,
  flyoverPose,
  planFlyover,
  wingsAt,
  type FlyView,
} from "./feederFlyover";
import { FLY_SHAPES, REGIONS, flyKind, groundKind, suetAppeal, type FlyKind } from "./feederSpecies";

function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function event(species_sci: string, ts: number, species_common = species_sci): BirdEvent {
  return {
    ts,
    source: "test",
    kind: "detection",
    species_sci,
    species_common,
    confidence: 0.9,
    clip: `clips/${ts}.mp3`,
    wind_suspect: false,
    rms: null,
  };
}

// A wide screen with an empty feeder, roughly as the stage frames it.
const VIEW: FlyView = { cx: 0, cy: 3, halfH: 3.2, aspect: 1.6, tanHalfFov: Math.tan((13 * Math.PI) / 180) };

describe("who flies over", () => {
  it("takes the birds of prey, owls, geese, herons, gulls and swallows", () => {
    expect(flyKind("Buteo jamaicensis")?.style).toBe("soar");
    expect(flyKind("Haliaeetus leucocephalus")?.shape).toBe("hawk");
    expect(flyKind("Falco columbarius")?.style).toBe("dash");
    expect(flyKind("Strix varia")?.shape).toBe("owl");
    expect(flyKind("Branta canadensis")?.style).toBe("skein");
    expect(flyKind("Cygnus olor")?.style).toBe("line");
    expect(flyKind("Antigone canadensis")?.shape).toBe("crane");
    expect(flyKind("Ardea herodias")?.shape).toBe("heron");
    expect(flyKind("Larus delawarensis")?.style).toBe("flap");
    expect(flyKind("Tachycineta bicolor")?.style).toBe("dart");
    expect(flyKind("Charadrius vociferus")?.style).toBe("dash");
  });

  it("leaves the feeder's birds, and the ground birds, where they were", () => {
    for (const sci of [
      "Poecile atricapillus",
      "Cardinalis cardinalis",
      "Corvus brachyrhynchos",
      "Columba livia",
      "Dryocopus pileatus",
      "Meleagris gallopavo",
      "Anas platyrhynchos",
    ]) {
      expect(flyKind(sci), sci).toBeNull();
    }
  });

  it("never sends a bird both to the ground and over it, or over and to the suet", () => {
    const looks = JSON.parse(readFileSync(join(__dirname, "../data/feeder-looks.json"), "utf8")) as {
      species: { species_sci: string }[];
    };
    for (const { species_sci } of looks.species) {
      if (!flyKind(species_sci)) continue;
      expect(groundKind(species_sci), species_sci).toBeNull();
      expect(suetAppeal(species_sci), species_sci).toBe(0);
    }
  });

  it("gives a species entry the last word over its genus", () => {
    expect(flyKind("Anser albifrons")?.neck).toBe("crown");
    expect(flyKind("Anser caerulescens")?.neck).toBe("throat");
  });

  it("paints a long neck from one of the looks table's regions", () => {
    const looks = JSON.parse(readFileSync(join(__dirname, "../data/feeder-looks.json"), "utf8")) as {
      species: { species_sci: string }[];
    };
    for (const { species_sci } of looks.species) {
      const kind = flyKind(species_sci);
      if (kind?.neck) expect(REGIONS, species_sci).toContain(kind.neck);
    }
  });

  it("has a committed model for every shape", () => {
    for (const shape of FLY_SHAPES) {
      expect(existsSync(join(__dirname, `../public/models/flier-${shape}.glb`)), shape).toBe(true);
    }
  });
});

describe("a bird passing over takes no perch", () => {
  it("is a flyover, and the feeder is as it was", () => {
    const birds: FeederBird[] = hearBird([], event("Poecile atricapillus", 100)).birds;
    const step = hearBird(birds, event("Buteo jamaicensis", 110, "Red-tailed Hawk"));
    expect(step.birds).toEqual(birds);
    expect(step.changes).toEqual([
      {
        kind: "flyover",
        bird: { species_sci: "Buteo jamaicensis", species_common: "Red-tailed Hawk", ts: 110, clip: "clips/110.mp3" },
      },
    ]);
  });

  it("never costs a bird on a full feeder its perch", () => {
    let birds: FeederBird[] = [];
    const feeders = ["A a", "B b", "C c", "D d", "E e", "F f"];
    feeders.forEach((sci, i) => (birds = hearBird(birds, event(sci, 100 + i)).birds));
    expect(birds).toHaveLength(PERCHES);
    const step = hearBird(birds, event("Branta canadensis", 200));
    expect(step.birds).toEqual(birds);
    expect(step.changes.some((c) => c.kind === "leave")).toBe(false);
  });

  it("is never at the feeder when the page opens on the record", () => {
    const now = 1000;
    const birds = birdsFromRecent([event("Buteo jamaicensis", 900), event("Poecile atricapillus", 950)], now);
    expect(birds.map((b) => b.species_sci)).toEqual(["Poecile atricapillus"]);
  });

  it("flies when heard just now, and at most once a minute and a half", () => {
    expect(flyoverDue(undefined, 1000, 1005)).toBe(true);
    expect(flyoverDue(1000, 1000 + FLY_AGAIN_S - 1, 1100)).toBe(false);
    expect(flyoverDue(1000, 1000 + FLY_AGAIN_S, 1100)).toBe(true);
    // What the record held when the page opened is not a bird passing now.
    expect(flyoverDue(undefined, 1000, 1000 + FLY_FRESH_S + 1)).toBe(false);
  });
});

describe("a pass", () => {
  const kinds: [string, FlyKind][] = [
    "Buteo jamaicensis",
    "Falco columbarius",
    "Strix varia",
    "Branta canadensis",
    "Cygnus columbianus",
    "Ardea herodias",
    "Larus argentatus",
    "Tachycineta bicolor",
  ].map((sci) => [sci, flyKind(sci)!]);

  it.each(kinds)("%s comes in out of sight and leaves out of sight", (_sci, kind) => {
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planFlyover(kind, VIEW, rand(seed));
      const hw = (VIEW.halfH / VIEW.tanHalfFov - plan.z) * VIEW.tanHalfFov * VIEW.aspect;
      for (let i = 0; i < plan.mates.length; i++) {
        // Find each bird's first and last moments in the air.
        let first = null;
        let last = null;
        for (let t = 0; t <= plan.durationS; t += 0.05) {
          const pose = flyoverPose(plan, i, t);
          if (!pose) continue;
          first ??= pose;
          last = pose;
        }
        expect(first, `bird ${i}`).not.toBeNull();
        expect(Math.abs(first!.x - VIEW.cx)).toBeGreaterThan(hw);
        expect(Math.abs(last!.x - VIEW.cx)).toBeGreaterThan(hw);
        expect(Math.sign(last!.x - first!.x)).toBe(plan.dir);
      }
      expect(flyoverPose(plan, 0, -0.1)).toBeNull();
      expect(flyoverPose(plan, 0, plan.durationS + 0.1)).toBeNull();
    }
  });

  it.each(kinds)("%s keeps to the sky over the feeder, behind it", (_sci, kind) => {
    for (let seed = 1; seed <= 20; seed++) {
      const plan = planFlyover(kind, VIEW, rand(seed));
      for (let t = 0; t <= plan.durationS; t += 0.25) {
        for (let i = 0; i < plan.mates.length; i++) {
          const pose = flyoverPose(plan, i, t);
          if (!pose) continue;
          // Above the frame's middle, where the sky is, and never between
          // the feeder and the viewer.
          expect(pose.y).toBeGreaterThan(VIEW.cy);
          expect(pose.z).toBeLessThan(0);
          expect(Math.abs(pose.bank)).toBeLessThanOrEqual(0.7);
        }
      }
    }
  });

  it("takes as long as its way of flying says", () => {
    const hawk = planFlyover(flyKind("Buteo jamaicensis")!, VIEW, rand(3));
    const merlin = planFlyover(flyKind("Falco columbarius")!, VIEW, rand(3));
    expect(hawk.durationS).toBeGreaterThanOrEqual(STYLES.soar.duration[0]);
    expect(merlin.durationS).toBeLessThan(8);
    expect(hawk.loops).toBeGreaterThan(1);
    expect(hawk.radius).toBeGreaterThan(1);
  });

  it("brings a skein of geese in a V that holds its shape", () => {
    const mates = flockMates("skein", 7, 2.6, rand(5));
    expect(mates[0]).toMatchObject({ back: 0, side: 0 });
    for (let i = 1; i < mates.length; i++) {
      expect(mates[i].back).toBeGreaterThan(0);
      // Each arm of the V on its own side, further out the further back.
      expect(Math.sign(mates[i].side)).toBe(i % 2 === 0 ? 1 : -1);
      expect(Math.abs(mates[i].side)).toBeCloseTo(mates[i].back * (0.45 / 0.5), 5);
    }
    const plan = planFlyover(flyKind("Branta canadensis")!, VIEW, rand(9), 7);
    expect(plan.mates).toHaveLength(7);
  });

  it("flies a flock within the species' numbers", () => {
    for (let seed = 1; seed <= 30; seed++) {
      expect(planFlyover(flyKind("Branta canadensis")!, VIEW, rand(seed)).mates.length).toBeGreaterThanOrEqual(5);
      expect(planFlyover(flyKind("Branta canadensis")!, VIEW, rand(seed)).mates.length).toBeLessThanOrEqual(9);
      expect(planFlyover(flyKind("Buteo jamaicensis")!, VIEW, rand(seed)).mates).toHaveLength(1);
    }
  });

  it("faces the way it is going", () => {
    const plan = planFlyover(flyKind("Ardea herodias")!, VIEW, rand(2));
    const pose = flyoverPose(plan, 0, plan.durationS / 2)!;
    // Heading 0 faces the viewer (+z); a bird going right faces +x.
    expect(Math.sign(Math.sin(pose.heading))).toBe(plan.dir);
  });
});

describe("the wings", () => {
  it("hold still when soaring, and give a few beats now and then", () => {
    let still = 0;
    let beating = 0;
    for (let t = 0; t < 28; t += 0.1) {
      const w = wingsAt("soar", t, 0);
      if (w.gliding > 0.99) still++;
      else beating++;
    }
    expect(still).toBeGreaterThan(beating * 2);
    expect(beating).toBeGreaterThan(0);
  });

  it("beat faster for a swallow than for a heron", () => {
    expect(STYLES.dart.hz).toBeGreaterThan(STYLES.flap.hz * 2);
  });

  it("stay within their swing", () => {
    for (const style of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      for (let t = 0; t < 10; t += 0.07) {
        const w = wingsAt(style, t, 1.3);
        expect(Math.abs(w.arm)).toBeLessThanOrEqual(STYLES[style].amp + STYLES[style].dihedral + 1e-9);
      }
    }
  });
});

describe("its sound", () => {
  const plan = planFlyover(flyKind("Ardea herodias")!, VIEW, rand(4));

  it("pans from the side it comes in on to the side it leaves by", () => {
    expect(flyoverPan(plan, 0)).toBeCloseTo(-0.85 * plan.dir, 5);
    expect(flyoverPan(plan, plan.durationS)).toBeCloseTo(0.85 * plan.dir, 5);
  });

  it("is heard while the bird is overhead, never before it is in sight", () => {
    const short = flyoverClipAt(plan, 3);
    const pose = flyoverPose(plan, 0, short + 1.5)!;
    // Its middle is near the frame's middle.
    expect(Math.abs(pose.x - plan.cx)).toBeLessThan(plan.halfW * 0.6);
    const long = flyoverClipAt(plan, 40);
    expect(long).toBeGreaterThan(0.29);
    const entering = flyoverPose(plan, 0, long)!;
    expect(Math.abs(entering.x - plan.cx)).toBeLessThan(plan.halfW * 1.2);
  });
});
