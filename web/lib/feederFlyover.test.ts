// Birds that fly over (#803): who flies over, that they never take a perch,
// and how a pass is planned and flown. The drawing is
// components/feederStage.ts; the models are tools/blender/flier.py's.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BirdEvent } from "./bus";
import { birdsFromRecent, focusFrame, hearBird, perchLayout, PERCHES, sceneFrame, type FeederBird } from "./feeder";
import {
  FLY_AGAIN_S,
  FLY_FRESH_S,
  MANNERS,
  ROLL_CHANCE,
  STYLES,
  SWOOP_BANK_MAX,
  SWOOP_CLEAR,
  SWOOP_CHANCE,
  SWOOP_GAP_S,
  canSwoop,
  flockMates,
  flyoverClipAt,
  flyoverDue,
  flyoverPan,
  flyoverPose,
  planFlyover,
  rollLength,
  rolling,
  swoopDue,
  swoopStage,
  wingsAt,
  type FlyPlan,
  type FlyView,
  type SoarFigure,
  type Vec3,
} from "./feederFlyover";
import { FLY_SHAPES, REGIONS, flyKind, groundKind, suetAppeal, type FlyKind } from "./feederSpecies";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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
          // (But for one rolling for the viewer, #905.)
          if (pose.tip === 1) expect(Math.abs(pose.bank)).toBeLessThanOrEqual(0.7);
        }
      }
    }
  });

  it("takes as long as its way of flying says", () => {
    const merlin = planFlyover(flyKind("Falco columbarius")!, VIEW, rand(3));
    expect(merlin.durationS).toBeLessThan(8);
    for (let seed = 1; seed <= 40; seed++) {
      const hawk = planFlyover(flyKind("Buteo jamaicensis")!, VIEW, rand(seed));
      // A kettle drifts across slowly; a bird with no circle to fly is quicker.
      const circling = hawk.figure === "circles" || hawk.figure === "eight";
      expect(hawk.durationS, hawk.figure!).toBeGreaterThanOrEqual(STYLES.soar.duration[0] * (circling ? 1 : 0.6));
      expect(hawk.durationS).toBeLessThanOrEqual(STYLES.soar.duration[1]);
      if (circling) {
        expect(hawk.loops).toBeGreaterThan(1);
        expect(hawk.radius).toBeGreaterThan(1);
      }
    }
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

// --- Soaring with more variety, and the swoop (#905) ---------------------------

/** A plan of the given figure for a species, from the first seed that cuts one. */
function planOf(sci: string, figure: SoarFigure): FlyPlan {
  for (let seed = 1; seed <= 400; seed++) {
    const plan = planFlyover(flyKind(sci)!, VIEW, rand(seed));
    if (plan.figure === figure) return plan;
  }
  throw new Error(`no ${figure} for ${sci}`);
}

describe("a soaring bird's figures", () => {
  const soarers = ["Buteo jamaicensis", "Haliaeetus leucocephalus", "Cathartes aura", "Circus hudsonius", "Pandion haliaetus", "Accipiter striatus"];

  it("gives every bird that soars a manner, and nobody else one", () => {
    for (const sci of soarers) expect(MANNERS[flyKind(sci)!.manner!], sci).toBeDefined();
    expect(flyKind("Branta canadensis")!.manner).toBeUndefined();
    expect(planFlyover(flyKind("Branta canadensis")!, VIEW, rand(1)).figure).toBeNull();
    expect(planFlyover(flyKind("Strix varia")!, VIEW, rand(1)).manner).toBeNull();
  });

  it("flies more than one figure, and each kind its own mix", () => {
    const seen = (sci: string) => {
      const figures = new Set<SoarFigure>();
      for (let seed = 1; seed <= 200; seed++) figures.add(planFlyover(flyKind(sci)!, VIEW, rand(seed)).figure!);
      return figures;
    };
    expect([...seen("Buteo jamaicensis")].sort()).toEqual(["circles", "drift", "eight", "hang"]);
    // An eagle and a vulture are too heavy to hang on the wind.
    expect(seen("Haliaeetus leucocephalus").has("hang")).toBe(false);
    expect(seen("Cathartes aura").has("hang")).toBe(false);
    expect(seen("Circus hudsonius").has("hang")).toBe(true);
  });

  it("circles either way round", () => {
    const hands = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const plan = planFlyover(flyKind("Buteo jamaicensis")!, VIEW, rand(seed));
      if (plan.figure === "circles") hands.add(plan.hand);
    }
    expect([...hands].sort()).toEqual([-1, 1]);
  });

  it("turns one way and then the other in a figure of eight", () => {
    const plan = planOf("Buteo jamaicensis", "eight");
    const banks: number[] = [];
    for (let t = plan.durationS * 0.25; t <= plan.durationS * 0.75; t += 0.25) banks.push(flyoverPose(plan, 0, t)!.bank);
    expect(Math.max(...banks)).toBeGreaterThan(0.3);
    expect(Math.min(...banks)).toBeLessThan(-0.3);
  });

  it("all but stops to hang on the wind, in the middle of the picture, and goes on", () => {
    const plan = planOf("Buteo jamaicensis", "hang");
    const speed = (t: number) => {
      const a = flyoverPose(plan, 0, t - 0.5)!;
      const b = flyoverPose(plan, 0, t + 0.5)!;
      return Math.hypot(b.x - a.x, b.z - a.z);
    };
    const held = plan.hangAt * plan.durationS;
    expect(speed(held)).toBeLessThan(speed(plan.durationS * 0.15) * 0.3);
    const there = flyoverPose(plan, 0, held)!;
    expect(Math.abs(there.x - plan.cx)).toBeLessThan(plan.halfW * 0.5);
    // Its tail is spread wide while it hangs.
    expect(there.fan).toBeGreaterThan(0.9);
    // It never goes back the way it came.
    let last = flyoverPose(plan, 0, 0)!.x;
    for (let t = 1; t <= plan.durationS; t += 1) {
      const x = flyoverPose(plan, 0, t)!.x;
      expect((x - last) * plan.dir).toBeGreaterThan(-0.3);
      last = x;
    }
  });

  it("flies a drift with no circle in it", () => {
    const plan = planOf("Accipiter striatus", "drift");
    for (let t = 0.5; t < plan.durationS; t += 0.5) {
      // Always going its own way across: a circle would turn it back.
      expect(Math.sign(Math.sin(flyoverPose(plan, 0, t)!.heading))).toBe(plan.dir);
    }
  });

  it("moves without a jump, whatever the figure", () => {
    for (const figure of ["circles", "eight", "drift", "hang"] as const) {
      const plan = planOf("Buteo jamaicensis", figure);
      let before = flyoverPose(plan, 0, 0)!;
      for (let t = 1 / 30; t <= plan.durationS; t += 1 / 30) {
        const pose = flyoverPose(plan, 0, t)!;
        expect(Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z), `${figure} at ${t.toFixed(2)}`).toBeLessThan(0.25);
        // It rolls from one turn into the next, a figure of eight's two
        // circles too. (Where its circles ease away at either end of the
        // pass, far off and out of the picture, it may still flick.)
        if (t > plan.durationS * 0.2 && t < plan.durationS * 0.8) {
          expect(Math.abs(pose.bank - before.bank), `${figure}'s bank at ${t.toFixed(2)}`).toBeLessThan(0.1);
        }
        if (pose.tip === 1) expect(Math.abs(pose.bank)).toBeLessThanOrEqual(0.7);
        before = pose;
      }
    }
  });

  it("holds a vulture's wings in a V and an eagle's flat, and rocks the vulture", () => {
    // Between beats: both are on still wings.
    const still = (manner: "vulture" | "eagle") => {
      for (let t = 0; t < 30; t += 0.1) {
        const w = wingsAt("soar", t, 0, manner);
        if (w.gliding === 1) return w.arm;
      }
      throw new Error("never still");
    };
    expect(still("vulture")).toBeGreaterThan(still("eagle") + 0.2);
    const sway = (sci: string) => {
      const plan = planOf(sci, "drift");
      const banks: number[] = [];
      for (let t = plan.durationS * 0.4; t < plan.durationS * 0.6; t += 0.1) banks.push(flyoverPose(plan, 0, t)!.bank);
      return Math.max(...banks) - Math.min(...banks);
    };
    expect(MANNERS.vulture.rock).toBeGreaterThan(MANNERS.eagle.rock * 4);
    expect(sway("Cathartes aura")).toBeGreaterThan(0.1);
  });

  it("beats its wings by its own clock, and a buteo with no manner named as it always did", () => {
    // The species page asks with no manner: a few beats every seven seconds.
    for (const t of [0.2, 0.4, 0.9, 3, 6.5]) {
      expect(wingsAt("soar", t, 0).gliding).toBeCloseTo(wingsAt("soar", t + 7, 0).gliding, 9);
    }
    expect(wingsAt("soar", 0.65, 0).gliding).toBeLessThan(0.1);
    expect(wingsAt("soar", 3, 0).gliding).toBe(1);
    // An accipiter flaps far more of the time than a vulture.
    const flapping = (manner: "accipiter" | "vulture") => {
      let n = 0;
      for (let t = 0; t < 60; t += 0.1) if (wingsAt("soar", t, 0, manner).gliding < 0.99) n++;
      return n;
    };
    expect(flapping("accipiter")).toBeGreaterThan(flapping("vulture") * 3);
  });
});

describe("a roll for the viewer", () => {
  const soarers = ["Buteo jamaicensis", "Haliaeetus leucocephalus", "Cathartes aura", "Circus hudsonius", "Pandion haliaetus", "Accipiter cooperii"];
  const SEEDS = 60;
  /** Every plan of a species that has a roll in it. */
  const rollers = (sci: string, opts: { swoop?: boolean } = {}) => {
    const plans: FlyPlan[] = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = planFlyover(flyKind(sci)!, VIEW, rand(seed * 7919), undefined, opts);
      if (plan.roll) plans.push(plan);
    }
    return plans;
  };
  /** Which of the bird's sides the viewer is on, as the scene works it out:
   * 1 its left, -1 its right. */
  const sideOf = (pose: { x: number; z: number; heading: number }) => {
    const cx = VIEW.cx - pose.x;
    const cz = VIEW.halfH / VIEW.tanHalfFov - pose.z;
    return (Math.cos(pose.heading) * cx - Math.sin(pose.heading) * cz) / Math.hypot(cx, cz);
  };
  /** The middle of each time a roll is held over, seconds into the pass. */
  const holds = (plan: FlyPlan) => {
    const roll = plan.roll!;
    const times: number[] = [];
    for (let t = 0; t < rollLength(roll); t += 1 / 30) {
      const { way, weight } = rolling(roll, t);
      if (weight === 1 && Math.abs(way) === 1) times.push(t);
    }
    // One run of them, or two with a gap between.
    const gap = times.findIndex((t, i) => i > 0 && t - times[i - 1] > 0.1);
    const runs = gap < 0 ? [times] : [times.slice(0, gap), times.slice(gap)];
    return runs.map((run) => roll.at + (run[0] + run[run.length - 1]) / 2);
  };

  it("is a soaring bird's, in most of its passes, and nobody else's", () => {
    for (const sci of soarers) {
      const n = rollers(sci).length;
      expect(n, sci).toBeGreaterThan(SEEDS * 0.5);
      expect(n, sci).toBeLessThanOrEqual(SEEDS * (ROLL_CHANCE + 0.1));
    }
    for (const sci of ["Branta canadensis", "Strix varia", "Falco columbarius", "Tachycineta bicolor"]) {
      for (let seed = 1; seed <= 20; seed++) {
        const plan = planFlyover(flyKind(sci)!, VIEW, rand(seed));
        expect(plan.roll, sci).toBeNull();
        expect(flyoverPose(plan, 0, plan.durationS / 2)!.tip).toBe(1);
      }
    }
  });

  it("goes over, holds, comes back through level to the other side, and levels out", () => {
    const both = { first: 1 as const, both: true };
    const long = rollLength(both);
    expect(rolling(both, -1)).toEqual({ way: 0, weight: 0 });
    expect(rolling(both, long + 1)).toEqual({ way: 0, weight: 0 });
    const ways = [];
    for (let t = 0; t <= long; t += 0.05) ways.push(rolling(both, t).way);
    expect(Math.max(...ways)).toBe(1);
    expect(Math.min(...ways)).toBe(-1);
    // The underside first, then the top: and it is the other way about
    // for one that shows its top first.
    expect(ways.indexOf(1)).toBeLessThan(ways.indexOf(-1));
    const top = [];
    for (let t = 0; t <= long; t += 0.05) top.push(rolling({ first: -1, both: true }, t).way);
    expect(top.indexOf(-1)).toBeLessThan(top.indexOf(1));
    // One side only is shorter, and never crosses over.
    const one = { first: -1 as const, both: false };
    expect(rollLength(one)).toBeLessThan(long - 1.5);
    for (let t = 0; t <= rollLength(one); t += 0.05) expect(rolling(one, t).way).toBeLessThanOrEqual(0);
  });

  it("turns its underside to the viewer, or its back and the top of its wings: right over, wings spread, in the picture", () => {
    let unders = 0;
    let tops = 0;
    let twos = 0;
    let ones = 0;
    for (const sci of soarers) {
      for (const plan of rollers(sci)) {
        const roll = plan.roll!;
        const at = holds(plan);
        expect(at.length).toBe(roll.both ? 2 : 1);
        if (roll.both) twos++;
        else ones++;
        at.forEach((t, k) => {
          const pose = flyoverPose(plan, 0, t)!;
          const way = k === 0 ? roll.first : -roll.first;
          if (way > 0) unders++;
          else tops++;
          // Side on to the viewer, on the side the roll was planned for.
          const side = sideOf(pose);
          expect(side * roll.side, `${sci} at ${t.toFixed(2)}`).toBeGreaterThan(0.6);
          // The wing nearer the viewer is up to show the underside, down
          // to show the top: far over either way, and the scene adds no
          // tip of its own.
          expect(pose.bank * roll.side * way).toBeGreaterThan(0.65);
          expect(pose.tip).toBeCloseTo(0, 5);
          // From where the viewer looks up at it, it is as far over one
          // way as the other.
          const up = Math.atan2(pose.y - VIEW.cy, Math.hypot(pose.x - VIEW.cx, VIEW.halfH / VIEW.tanHalfFov - pose.z));
          expect(pose.bank * roll.side + up).toBeCloseTo(way * roll.deep, 5);
          // Wings out still and tail spread, and it is there to be seen.
          expect(Math.abs(pose.arm)).toBeLessThan(0.25);
          expect(pose.fan).toBeGreaterThan(0.9);
          const halfW = (VIEW.halfH / VIEW.tanHalfFov - pose.z) * VIEW.tanHalfFov * VIEW.aspect;
          expect(Math.abs(pose.x - VIEW.cx)).toBeLessThan(halfW * 0.8);
        });
      }
    }
    // Both sides are shown, across a year of hawks; and some show the two
    // of them and some the one.
    expect(unders).toBeGreaterThan(20);
    expect(tops).toBeGreaterThan(20);
    expect(twos).toBeGreaterThan(10);
    expect(ones).toBeGreaterThan(10);
  });

  it("rolls into it and out of it, and is level the rest of the time", () => {
    for (const sci of soarers) {
      for (const plan of rollers(sci)) {
        const roll = plan.roll!;
        const end = roll.at + rollLength(roll);
        let before = null;
        for (let t = roll.at - 0.5; t < end + 0.5; t += 1 / 30) {
          const pose = flyoverPose(plan, 0, t)!;
          if (before) expect(Math.abs(pose.bank - before.bank), `${sci} at ${t.toFixed(2)}`).toBeLessThan(0.1);
          before = pose;
        }
        for (let t = 0; t <= plan.durationS; t += 0.25) {
          if (t < roll.at || t > end) expect(flyoverPose(plan, 0, t)!.tip).toBe(1);
        }
      }
    }
  });

  it("is done, in a swoop, before the bird turns for the viewer", () => {
    let n = 0;
    for (const sci of soarers) {
      for (const plan of rollers(sci, { swoop: true })) {
        n++;
        const s = plan.swoop!;
        expect(plan.roll!.at + rollLength(plan.roll!)).toBeLessThanOrEqual(s.peelS - 1.4);
        // And from then on it is the swoop's own lean.
        for (let t = s.peelS - 1; t <= plan.durationS; t += 0.1) expect(flyoverPose(plan, 0, t)!.tip).toBe(1);
      }
    }
    expect(n).toBeGreaterThan(20);
  });
});

describe("who comes close, and when", () => {
  it("is the birds that soar and the flocks", () => {
    for (const sci of ["Buteo jamaicensis", "Haliaeetus leucocephalus", "Cathartes aura", "Branta canadensis", "Cygnus columbianus", "Antigone canadensis"]) {
      expect(canSwoop(flyKind(sci)!), sci).toBe(true);
    }
    for (const sci of ["Falco columbarius", "Strix varia", "Ardea herodias", "Larus argentatus", "Tachycineta bicolor"]) {
      expect(canSwoop(flyKind(sci)!), sci).toBe(false);
      // Asked to anyway, it flies the pass it always did.
      expect(planFlyover(flyKind(sci)!, VIEW, rand(2), undefined, { swoop: true }).swoop, sci).toBeNull();
    }
  });

  it("is now and then, never twice close together, and never over a card", () => {
    const hawk = flyKind("Buteo jamaicensis")!;
    const ask = { kind: hawk, nowMs: 1_000_000, lastMs: 0, covered: false, roll: 0 };
    expect(swoopDue(ask)).toBe(true);
    expect(swoopDue({ ...ask, roll: SWOOP_CHANCE })).toBe(false);
    expect(swoopDue({ ...ask, roll: SWOOP_CHANCE - 0.01 })).toBe(true);
    expect(swoopDue({ ...ask, covered: true })).toBe(false);
    expect(swoopDue({ ...ask, lastMs: ask.nowMs - (SWOOP_GAP_S - 1) * 1000 })).toBe(false);
    expect(swoopDue({ ...ask, lastMs: ask.nowMs - SWOOP_GAP_S * 1000 })).toBe(true);
    expect(swoopDue({ ...ask, kind: flyKind("Falco columbarius")! })).toBe(false);
    expect(SWOOP_CHANCE).toBeLessThan(0.5);
  });
});

describe("a swoop", () => {
  // The feeder as the stage builds it for a wide screen, roughly.
  const FEEDER = { halfW: 2, top: 3 };
  const WIDE: FlyView = { ...VIEW, cy: 2.45, halfH: 2.45, aspect: 1.78, feeder: FEEDER };
  // A phone held upright, and the camera close on one bird.
  const TALL: FlyView = { ...VIEW, cy: 2.6, halfH: 4.2, aspect: 0.5, feeder: { halfW: 1.4, top: 3.6 } };
  const TIGHT: FlyView = { ...VIEW, cx: 1.2, cy: 3.2, halfH: 1.1, aspect: 1.78, feeder: FEEDER };
  const views: [string, FlyView][] = [
    ["a wide screen", WIDE],
    ["a phone held upright", TALL],
    ["a close-up", TIGHT],
  ];
  const swoopers = ["Buteo jamaicensis", "Haliaeetus leucocephalus", "Branta canadensis", "Cygnus columbianus"];
  const cases = views.flatMap(([name, view]) => swoopers.map((sci): [string, string, FlyView] => [sci, name, view]));
  const SEEDS = 8;

  const swoopOf = (sci: string, view: FlyView, seed: number, side?: 1 | -1) =>
    planFlyover(flyKind(sci)!, view, rand(seed * 7919), undefined, { swoop: true, side });
  /** Where a point is in the picture: -1 to 1 across and up it, and how far off. */
  const seen = (view: FlyView, p: Vec3, eye?: Vec3) => {
    const e = eye ?? { x: view.cx, y: view.cy, z: view.halfH / view.tanHalfFov };
    const d = e.z - p.z;
    return { sx: (p.x - e.x) / (d * view.tanHalfFov * view.aspect), sy: (p.y - e.y) / (d * view.tanHalfFov), d };
  };
  const each = (plan: FlyPlan, see: (pose: NonNullable<ReturnType<typeof flyoverPose>>, i: number, t: number) => void, step = 1 / 15) => {
    for (let i = 0; i < plan.mates.length; i++) {
      for (let t = 0; t <= plan.durationS; t += step) {
        const pose = flyoverPose(plan, i, t);
        if (pose) see(pose, i, t);
      }
    }
  };

  it.each(cases)("%s on %s starts as any pass does: out of sight, far behind the feeder", (sci, _name, view) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, view, seed);
      const s = plan.swoop!;
      expect(s).not.toBeNull();
      const first = flyoverPose(plan, 0, 0)!;
      expect(Math.abs(first.x - view.cx)).toBeGreaterThan(plan.halfW);
      // It is in the far sky for a good while before it turns for the viewer.
      expect(s.peelS).toBeGreaterThan(4);
      for (let t = 0; t <= s.peelS; t += 0.25) {
        const pose = flyoverPose(plan, 0, t)!;
        expect(pose.z).toBeLessThan(-2);
        expect(pose.y).toBeGreaterThan(view.cy);
        if (pose.tip === 1) expect(Math.abs(pose.bank)).toBeLessThanOrEqual(0.7);
      }
      expect(plan.durationS).toBeLessThan(45);
    }
  });

  it.each(cases)("%s on %s comes close: big, and not the whole picture", (sci, _name, view) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, view, seed);
      const s = plan.swoop!;
      const short = view.tanHalfFov * Math.min(1, view.aspect);
      // At its nearest point on the camera's line: in front of the feeder,
      // in the upper half of the picture, near the middle of it.
      const at = flyoverPose(plan, 0, s.peelS + s.legs[0] + s.legs[1])!;
      const place = seen(view, at);
      expect(at.z).toBeGreaterThan(1.5);
      expect(place.d).toBeGreaterThan(1.5);
      expect(Math.abs(place.sx)).toBeLessThan(0.35);
      expect(place.sy).toBeGreaterThan(0.15);
      expect(place.sy).toBeLessThan(0.5);
      // Its wings, held level, would cross this much of the short side.
      const fill = (plan.span * at.size) / (2 * place.d * short);
      // Far off it is a fifth of the picture or so; here it is two or three times that.
      expect(fill).toBeGreaterThan(0.4);
      expect(fill).toBeLessThan(1);
      // And it is never so near, while it is in the picture, that it is all there is.
      each(plan, (pose) => {
        const p = seen(view, pose);
        if (p.d > 0 && Math.abs(p.sx) < 1 && Math.abs(p.sy) < 1) expect((plan.span * pose.size) / (2 * p.d * short)).toBeLessThan(1.7);
      });
    }
  });

  it.each(cases)("%s on %s goes round the feeder, not through it", (sci, _name, view) => {
    const feeder = view.feeder!;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, view, seed);
      each(plan, (pose, i, t) => {
        // The shelves, the post and the birds on them, with a little room.
        const inBox = Math.abs(pose.x) < feeder.halfW + 0.15 && pose.y < feeder.top + 0.75 && Math.abs(pose.z) < 0.6;
        expect(inBox, `bird ${i} at ${t.toFixed(2)}: ${pose.x.toFixed(2)}, ${pose.y.toFixed(2)}, ${pose.z.toFixed(2)}`).toBe(false);
        // And it never comes down to the ground.
        expect(pose.y).toBeGreaterThan(Math.min(view.cy, feeder.top));
      });
    }
  });

  it.each(cases)("%s on %s leaves by the edge of the picture, every bird of it", (sci, _name, view) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, view, seed);
      for (let i = 0; i < plan.mates.length; i++) {
        let last = null;
        for (let t = 0; t <= plan.durationS + 0.001; t += 1 / 30) last = flyoverPose(plan, i, t) ?? last;
        const p = seen(view, last!);
        // In front of the camera still, and past the edge by a wing: off
        // the side by half its span, or over the top with its wings level.
        expect(p.d).toBeGreaterThan(1);
        const reach = plan.span * last!.size;
        const side = (Math.abs(p.sx) - 1) * p.d * view.tanHalfFov * view.aspect;
        const top = (p.sy - 1) * p.d * view.tanHalfFov;
        expect(side > reach * 0.5 || top > reach * 0.25, `bird ${i}: ${side.toFixed(2)} aside, ${top.toFixed(2)} over, span ${reach.toFixed(2)}`).toBe(true);
      }
      expect(flyoverPose(plan, 0, plan.durationS + 0.1)).toBeNull();
    }
  });

  it.each(cases)("%s on %s is flown without a jump, and not too fast to see", (sci, _name, view) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, view, seed);
      const s = plan.swoop!;
      for (let i = 0; i < plan.mates.length; i++) {
        let before = null;
        for (let t = 0; t <= plan.durationS; t += 1 / 30) {
          const pose = flyoverPose(plan, i, t);
          if (pose && before) {
            const step = Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z);
            expect(step, `bird ${i} at ${t.toFixed(2)}`).toBeLessThan(0.3);
            // From its turn for the viewer on, it rolls: never a flick.
            if (t - plan.mates[i].lag > s.peelS - 1) {
              expect(Math.abs(pose.bank - before.bank), `bank of ${i} at ${t.toFixed(2)}`).toBeLessThan(0.1);
            }
            if (pose.tip === 1) expect(Math.abs(pose.bank)).toBeLessThanOrEqual(Math.max(0.7, SWOOP_BANK_MAX) + 1e-9);
          }
          before = pose;
        }
      }
      // Each part of the way down takes long enough to be watched.
      expect(s.legs[0]).toBeGreaterThanOrEqual(3);
      expect(s.legs[1]).toBeGreaterThanOrEqual(1.6);
      expect(s.legs[2]).toBeGreaterThanOrEqual(1.5);
      expect(s.legs[0] + s.legs[1] + s.legs[2]).toBeLessThan(11);
    }
  });

  it("is counted in stages: 0 in the far sky, 1 beside the feeder, 2 at its nearest, 3 gone", () => {
    const plan = swoopOf("Buteo jamaicensis", WIDE, 1);
    const s = plan.swoop!;
    expect(swoopStage(plan, s.peelS - 1)).toBe(0);
    expect(swoopStage(plan, s.peelS + s.legs[0])).toBeCloseTo(1, 5);
    expect(swoopStage(plan, s.peelS + s.legs[0] + s.legs[1])).toBeCloseTo(2, 5);
    expect(swoopStage(plan, plan.durationS + 5)).toBe(3);
    const by = flyoverPose(plan, 0, s.peelS + s.legs[0])!;
    expect(by.x).toBeCloseTo(s.by.x, 5);
    expect(Math.abs(by.x)).toBeGreaterThan(FEEDER.halfW);
    // An ordinary pass has no stages.
    expect(swoopStage(planFlyover(flyKind("Buteo jamaicensis")!, WIDE, rand(1)), 10)).toBe(0);
  });

  it("keeps its near end from the camera, wherever the camera has got to", () => {
    const plan = swoopOf("Buteo jamaicensis", WIDE, 3);
    const s = plan.swoop!;
    const moved = { x: s.eye.x + 1.5, y: s.eye.y + 0.6, z: s.eye.z + 3 };
    const t = s.peelS + s.legs[0] + s.legs[1];
    const a = flyoverPose(plan, 0, t)!;
    const b = flyoverPose(plan, 0, t, moved)!;
    expect(b.x - moved.x).toBeCloseTo(a.x - s.eye.x, 5);
    expect(b.y - moved.y).toBeCloseTo(a.y - s.eye.y, 5);
    expect(b.z - moved.z).toBeCloseTo(a.z - s.eye.z, 5);
    // The far sky is where it was.
    expect(flyoverPose(plan, 0, s.peelS - 2, moved)).toEqual(flyoverPose(plan, 0, s.peelS - 2));
  });

  it("stays in front of the feeder when the camera closes in while it is on its way", () => {
    // The scene's own frames: the whole feeder, then one bird landing on it
    // (or being tapped), which the camera eases in on from the moment the
    // hawk turns for the viewer.
    for (const aspect of [0.46, 1.0, 1.33, 1.78]) {
      const layout = perchLayout(aspect);
      const xs = layout.perches.map((p) => p.x);
      const feeder = { halfW: (Math.max(...xs) - Math.min(...xs) + 1.5) / 2, top: Math.max(...layout.perches.map((p) => p.y)) };
      const eyeOf = (f: { cx: number; cy: number; halfH: number }) => ({ x: f.cx, y: f.cy, z: f.halfH / VIEW.tanHalfFov });
      const whole = sceneFrame(layout, [], aspect);
      const moves = [sceneFrame(layout, [1], aspect), sceneFrame(layout, [0, 1, 4], aspect), focusFrame(layout, 1, aspect)];
      for (const to of moves) {
        for (const sci of swoopers) {
          for (let seed = 1; seed <= 2; seed++) {
            const view: FlyView = { cx: whole.cx, cy: whole.cy, halfH: whole.halfH, aspect, tanHalfFov: VIEW.tanHalfFov, feeder };
            const plan = swoopOf(sci, view, seed);
            const s = plan.swoop!;
            const a = eyeOf(whole);
            const b = eyeOf(to);
            const eyeAt = (t: number) => {
              const k = 1 - Math.exp(-2.2 * Math.max(0, t - s.peelS));
              return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) };
            };
            for (let i = 0; i < plan.mates.length; i++) {
              let last = null;
              for (let t = s.peelS; t <= plan.durationS; t += 1 / 15) {
                const eye = eyeAt(t);
                const pose = flyoverPose(plan, i, t, eye);
                if (!pose) continue;
                const where = `${sci} at ${t.toFixed(2)}, aspect ${aspect}: ${pose.x.toFixed(2)}, ${pose.y.toFixed(2)}, ${pose.z.toFixed(2)}`;
                // Never through the feeder, and once past it never behind it.
                const inBox = Math.abs(pose.x) < feeder.halfW + 0.1 && pose.y < feeder.top + 0.6 && Math.abs(pose.z) < 0.6;
                expect(inBox, where).toBe(false);
                if (swoopStage(plan, t - plan.mates[i].lag) > 1.3) expect(pose.z, where).toBeGreaterThan(0.5);
                // Never in the lens, and no bigger in the picture for it.
                const d = eye.z - pose.z;
                expect(d, where).toBeGreaterThan(0.35);
                last = { pose, eye };
              }
              // And it still leaves by the edge of the picture.
              const d = last!.eye.z - last!.pose.z;
              const reach = plan.span * last!.pose.size;
              const outAcross = Math.abs(last!.pose.x - last!.eye.x) - d * VIEW.tanHalfFov * aspect;
              const outUp = last!.pose.y - last!.eye.y - d * VIEW.tanHalfFov;
              expect(outAcross > reach * 0.4 || outUp > reach * 0.2, `${sci} bird ${i}, aspect ${aspect}`).toBe(true);
            }
          }
        }
      }
    }
  });

  it("keeps to the far sky when the camera is close up on one bird: no room to come by", () => {
    const close: FlyView = { ...TIGHT, halfH: (SWOOP_CLEAR - 0.3) * VIEW.tanHalfFov };
    for (const sci of swoopers) {
      const plan = swoopOf(sci, close, 1);
      expect(plan.swoop, sci).toBeNull();
      for (let t = 0; t <= plan.durationS; t += 0.5) expect(flyoverPose(plan, 0, t)!.z).toBeLessThan(0);
    }
    expect(swoopOf("Buteo jamaicensis", { ...TIGHT, halfH: (SWOOP_CLEAR + 0.3) * VIEW.tanHalfFov }, 1).swoop).not.toBeNull();
  });

  it("opens its wings and spreads its tail as it comes by, after half closing them to come down", () => {
    const plan = swoopOf("Buteo jamaicensis", WIDE, 2);
    const s = plan.swoop!;
    const down = flyoverPose(plan, 0, s.peelS + s.legs[0] * 0.8)!;
    const by = flyoverPose(plan, 0, s.peelS + s.legs[0] + s.legs[1] + s.legs[2] * 0.3)!;
    expect(down.sweep).toBeGreaterThan(0.4);
    expect(by.sweep).toBeLessThan(0.05);
    expect(by.fan).toBeGreaterThan(0.9);
  });

  it("brings a flock down one behind another", () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf("Branta canadensis", WIDE, seed);
      expect(plan.mates.length).toBeGreaterThanOrEqual(5);
      for (let i = 1; i < plan.mates.length; i++) {
        expect(plan.mates[i].lag).toBeGreaterThan(plan.mates[i - 1].lag + 0.3);
        expect(plan.mates[i].back).toBe(0);
        // Close in behind the leader's path, to either side by turns.
        expect(Math.abs(plan.mates[i].side)).toBeLessThan(plan.span * 0.35);
      }
      // No two of them in the same air: at the same moment they are apart.
      const s = plan.swoop!;
      for (let t = s.peelS; t <= plan.durationS; t += 0.2) {
        const poses = plan.mates.map((_, i) => flyoverPose(plan, i, t)).filter((p) => p !== null);
        for (let a = 0; a < poses.length; a++) {
          for (let b = a + 1; b < poses.length; b++) {
            expect(Math.hypot(poses[a].x - poses[b].x, poses[a].y - poses[b].y, poses[a].z - poses[b].z)).toBeGreaterThan(plan.span * 0.4);
          }
        }
      }
    }
  });

  it.each(swoopers)("%s keeps to the left of the picture when asked", (sci) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const plan = swoopOf(sci, WIDE, seed, -1);
      const s = plan.swoop!;
      expect(s.side).toBe(-1);
      expect(s.out).toBe(-1);
      // From beside the feeder on, the leader is never right of the middle.
      for (let t = s.peelS + s.legs[0]; t <= s.peelS + s.legs[0] + s.legs[1] + s.legs[2]; t += 0.1) {
        expect(seen(WIDE, flyoverPose(plan, 0, t)!).sx).toBeLessThan(0.1);
      }
    }
  });

  it("is heard as it comes down, panned where it is", () => {
    const plan = swoopOf("Buteo jamaicensis", WIDE, 4);
    const s = plan.swoop!;
    const at = flyoverClipAt(plan, 3);
    // Three seconds of it are over the moment it comes past the feeder.
    expect(at).toBeGreaterThan(s.peelS);
    expect(at + 1.5).toBeCloseTo(s.peelS + s.legs[0] + s.legs[1] / 2, 5);
    // A clip longer than the whole pass still starts once it is in sight.
    expect(flyoverClipAt(plan, 120)).toBeGreaterThanOrEqual(0.3);
    for (let t = 0; t <= plan.durationS; t += 0.5) expect(Math.abs(flyoverPan(plan, t))).toBeLessThanOrEqual(0.85);
  });
});
