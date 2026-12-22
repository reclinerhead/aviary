import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nameplate, sparePerch, visitPlumage } from "./feederPair";
import paintTable from "../data/feeder-paint.json";
import type { BirdEvent } from "./bus";
import {
  OVERHEAD_EXIT_SHARE,
  overheadExit,
  CHAT_CHANCE,
  CHAT_DEMO_REST_MS,
  CHAT_REST_MS,
  chatNext,
  chatOpens,
  chatPauseMs,
  chatReplies,
  BEAK_DEFAULTS,
  BUSY_DEFAULTS,
  REPLAY_DEFAULTS,
  busyPeriods,
  olderCursor,
  pageOf,
  RECORD_PAGE,
  replayCues,
  SPELL_ROWS_MAX,
  SPELLS_PER_PAGE,
  spellsPerPage,
  CLIP_RETRY_MS,
  ENVELOPE_FRAME_S,
  PERCHES,
  PRESENT_S,
  bandEnvelope,
  beakAt,
  beakTrack,
  birdsFromRecent,
  biquad,
  GAIN_DEFAULTS,
  backgroundRatio,
  clipGainCurve,
  CLEAN_RATIO,
  gainFloorFor,
  NOISY_FLOOR,
  NOISY_RATIO,
  clipRetryAt,
  demoSong,
  perchPan,
  expireBirds,
  hearBird,
  SNOW_BACK_S,
  TAP_PUSH,
  TAP_PUSH_BIG,
  snowBack,
  tapPush,
  SEED_GRAVITY,
  FILL_LEVEL,
  fillerGapMs,
  fillerPick,
  SEED_KNOCK_CHANCE,
  SWING_MAX,
  seedFlight,
  swingStep,
  CAGE_SIZE,
  SUET_HOLDS,
  SUET_PERCH,
  GROUND_PERCH,
  nextSuetHold,
  perchAt,
  lerpAngle,
  nextPhase,
  perchLayout,
  sceneFrame,
  type FeederBird,
  FRESH_SONG_MS,
  PECK_HOLD,
  peckBoutS,
  peckPose,
  seedScatter,
  songWaitMs,
  cardBlurb,
  focusFrame,
  lookFrame,
  lookPan,
  stackLabels,
  LABEL_GAP,
  lookWheel,
  lookZoomMax,
  overFloor,
  LOOK_ZOOM_MIN,
  LOOK_ZOOM_REACH,
  FOCUS_WIDE_ASPECT,
  tappedBird,
  TAP_MIN_RADIUS,
  SPECIAL_MAX,
  SPECIAL_WINDOW_S,
  specialLabel,
  specialPeriod,
  specialReason,
  specialVisits,
  AFTER_SONG_PECK_S,
  UNFED_SONG_S,
  songMayStart,
} from "./feeder";
import type { RosterEntry } from "./aviary";
import {
  cardColors,
  REGIONS,
  MARKS,
  speciesLook,
  plumageChoices,
  plumageWeights,
  MAX_FORMS,
  singleVisitor,
  lookFrom,
  PLAIN_LOOK,
  DRESSED_SPECIES,
  LOOK_ENTRIES,
  PAINTS,
  PAINT_FILES,
  PAINTED_SHAPES,
  flyKind,
  paintFitsSongbird,
  groundKind,
  wingEdgeColor,
  suetAppeal,
  speciesWithoutLooks,
} from "./feederSpecies";

function heard(sci: string, ts: number, clip: string | null = `cam/${ts}-${sci}.wav`): BirdEvent {
  return {
    ts,
    source: "cam",
    kind: "detection",
    species_sci: sci,
    species_common: sci.toUpperCase(),
    confidence: 0.9,
    clip,
    wind_suspect: false,
    rms: null,
  };
}

function fold(events: BirdEvent[], perches = PERCHES): FeederBird[] {
  let birds: FeederBird[] = [];
  for (const e of events) birds = hearBird(birds, e, perches).birds;
  return birds;
}

describe("hearBird", () => {
  it("lands a new species on the lowest free perch", () => {
    const a = hearBird([], heard("jay", 100));
    expect(a.changes).toEqual([{ kind: "arrive", bird: a.birds[0] }]);
    expect(a.birds[0]).toMatchObject({ species_sci: "jay", perch: 0, arrived_ts: 100, last_heard_ts: 100 });
    const b = hearBird(a.birds, heard("cardinal", 110));
    expect(b.birds.map((x) => x.perch)).toEqual([0, 1]);
  });

  it("reuses a perch a departed bird left", () => {
    const birds = fold([heard("a", 1), heard("b", 2), heard("c", 3)]).filter((b) => b.species_sci !== "b");
    expect(hearBird(birds, heard("d", 4)).birds.at(-1)?.perch).toBe(1);
  });

  it("hears a present species again: same perch, new clock, new clip", () => {
    const first = fold([heard("jay", 100)]);
    const again = hearBird(first, heard("jay", 250));
    expect(again.changes.map((c) => c.kind)).toEqual(["heard"]);
    expect(again.birds).toHaveLength(1);
    expect(again.birds[0]).toMatchObject({ perch: 0, arrived_ts: 100, last_heard_ts: 250, clip: "cam/250-jay.wav" });
  });

  it("keeps the old clip when the new visit's clip write failed", () => {
    const again = hearBird(fold([heard("jay", 100)]), heard("jay", 250, null));
    expect(again.birds[0].clip).toBe("cam/100-jay.wav");
  });

  it("treats the same or an older event as a no-op (hydration meeting the live topic)", () => {
    const first = fold([heard("jay", 100)]);
    expect(hearBird(first, heard("jay", 100)).changes).toEqual([]);
    expect(hearBird(first, heard("jay", 90)).changes).toEqual([]);
  });

  it("gives up the bird heard longest ago when the feeder is full", () => {
    const full = fold([heard("a", 10), heard("b", 5), heard("c", 20)], 3);
    const step = hearBird(full, heard("d", 30), 3);
    expect(step.changes.map((c) => c.kind)).toEqual(["leave", "arrive"]);
    expect(step.changes[0]).toEqual({ kind: "leave", species_sci: "b" });
    expect(step.birds.find((x) => x.species_sci === "d")?.perch).toBe(1);
  });

  it("never evicts for an event older than everyone present", () => {
    const full = fold([heard("a", 10), heard("b", 15)], 2);
    expect(hearBird(full, heard("c", 5), 2).changes).toEqual([]);
  });
});

describe("expireBirds", () => {
  it("keeps a bird for the presence window and not a second longer", () => {
    const birds = fold([heard("jay", 1000), heard("cardinal", 1200)]);
    expect(expireBirds(birds, 1000 + PRESENT_S - 1).changes).toEqual([]);
    const step = expireBirds(birds, 1000 + PRESENT_S);
    expect(step.changes).toEqual([{ kind: "leave", species_sci: "jay" }]);
    expect(step.birds.map((b) => b.species_sci)).toEqual(["cardinal"]);
  });

  it("restarts the clock when the bird is heard again", () => {
    const birds = fold([heard("jay", 1000), heard("jay", 1250)]);
    expect(expireBirds(birds, 1400).birds).toHaveLength(1);
    expect(expireBirds(birds, 1550).birds).toHaveLength(0);
  });
});

describe("birdsFromRecent", () => {
  it("opens on who was heard inside the window, whatever order the record came in", () => {
    const now = 10_000;
    const birds = birdsFromRecent(
      [heard("jay", now - 30), heard("old", now - 900), heard("cardinal", now - 200), heard("jay", now - 250)],
      now,
    );
    expect(birds.map((b) => [b.species_sci, b.perch, b.last_heard_ts])).toEqual([
      ["jay", 0, now - 30],
      ["cardinal", 1, now - 200],
    ]);
  });
});

describe("busyPeriods", () => {
  const at = (min: number, sci = "jay") => heard(sci, 100_000 + min * 60);

  it("groups visits with no long gap, newest period first", () => {
    const periods = busyPeriods([at(0), at(5), at(9), at(60), at(62), at(70, "cardinal")]);
    expect(periods.map((p) => p.events.length)).toEqual([3, 3]);
    expect(periods[0].start).toBe(at(60).ts);
    expect(periods[0].end).toBe(at(70).ts);
    expect(periods[1].start).toBe(at(0).ts);
  });

  it("takes the record in any order and lists each period oldest first", () => {
    const periods = busyPeriods([at(9), at(0), at(5)]);
    expect(periods[0].events.map((e) => e.ts)).toEqual([at(0).ts, at(5).ts, at(9).ts]);
  });

  it("leaves out gatherings too small to be busy, when there are busy ones", () => {
    const periods = busyPeriods([at(0), at(1), at(2), at(100), at(200), at(201)]);
    expect(periods).toHaveLength(1);
    expect(periods[0].start).toBe(at(0).ts);
  });

  it("offers the small gatherings on a day with nothing busy", () => {
    const periods = busyPeriods([at(0), at(100), at(101)]);
    expect(periods.map((p) => p.events.length)).toEqual([2, 1]);
  });

  it("splits a morning with no gaps into periods of bounded length", () => {
    const morning = Array.from({ length: 40 }, (_, i) => at(i * 5));
    const periods = busyPeriods(morning, { max: 99 });
    expect(periods.length).toBeGreaterThan(3);
    for (const p of periods) expect(p.end - p.start).toBeLessThanOrEqual(BUSY_DEFAULTS.maxSpanS);
    expect(periods.reduce((n, p) => n + p.events.length, 0)).toBe(40);
  });

  it("offers every busy spell of the record, back to the first (#899)", () => {
    const day = Array.from({ length: 10 }, (_, k) => [at(k * 100), at(k * 100 + 1), at(k * 100 + 2)]).flat();
    const periods = busyPeriods(day);
    expect(periods).toHaveLength(10);
    expect(periods[0].start).toBe(at(900).ts);
    expect(periods[9].start).toBe(at(0).ts);
  });

  it("offers only the most recent few when told how many", () => {
    const day = Array.from({ length: 10 }, (_, k) => [at(k * 100), at(k * 100 + 1), at(k * 100 + 2)]).flat();
    const periods = busyPeriods(day, { max: 6 });
    expect(periods).toHaveLength(6);
    expect(periods[0].start).toBe(at(900).ts);
    expect(periods[5].start).toBe(at(400).ts);
  });

  it("says who came, most visits first", () => {
    const [p] = busyPeriods([at(0, "jay"), at(1, "cardinal"), at(2, "cardinal"), at(3, "wren")]);
    expect(p.species.map((s) => [s.species_sci, s.visits])).toEqual([
      ["cardinal", 2],
      ["jay", 1],
      ["wren", 1],
    ]);
  });

  it("is empty for an empty record", () => {
    expect(busyPeriods([])).toEqual([]);
  });
});

describe("the busy spells, a page at a time (#899)", () => {
  const day = Array.from({ length: 13 }, (_, i) => i);

  it("cuts the list into pages, the newest first", () => {
    expect(pageOf(day, 0, 6)).toEqual({ items: [0, 1, 2, 3, 4, 5], page: 0, pages: 3 });
    expect(pageOf(day, 1, 6)).toEqual({ items: [6, 7, 8, 9, 10, 11], page: 1, pages: 3 });
    expect(pageOf(day, 2, 6)).toEqual({ items: [12], page: 2, pages: 3 });
  });

  it("holds the page inside the list", () => {
    expect(pageOf(day, 7, 6).page).toBe(2);
    expect(pageOf(day, -1, 6).page).toBe(0);
    expect(pageOf(day, Number.NaN, 6).page).toBe(0);
    // The list got shorter under the reader: the last page there still is.
    expect(pageOf(day.slice(0, 5), 2, 6)).toEqual({ items: [0, 1, 2, 3, 4], page: 0, pages: 1 });
  });

  it("is one empty page for an empty list", () => {
    expect(pageOf([], 0, 6)).toEqual({ items: [], page: 0, pages: 1 });
  });

  it("never divides by a page of nothing", () => {
    expect(pageOf(day, 0, 0).items).toEqual([0]);
  });

  it("fills the rows there is room for, and never fewer tiles than before", () => {
    expect(spellsPerPage(2, 3)).toBe(6);
    expect(spellsPerPage(2, 4.9)).toBe(8);
    expect(spellsPerPage(2, 5)).toBe(10);
    // A short screen, or special visitors taking the room: still six.
    expect(spellsPerPage(2, 1.2)).toBe(SPELLS_PER_PAGE);
    expect(spellsPerPage(2, -3)).toBe(SPELLS_PER_PAGE);
    // A panel that could not be measured.
    expect(spellsPerPage(2, Number.NaN)).toBe(SPELLS_PER_PAGE);
    expect(spellsPerPage(2, Infinity)).toBe(SPELLS_PER_PAGE);
    // A very tall one: no more rows than the ceiling.
    expect(spellsPerPage(2, 40)).toBe(2 * SPELL_ROWS_MAX);
  });

  it("gives a phone's one column its six tiles, whatever fits", () => {
    expect(spellsPerPage(1, 2)).toBe(SPELLS_PER_PAGE);
    expect(spellsPerPage(1, 5)).toBe(SPELLS_PER_PAGE);
    expect(spellsPerPage(1, 40)).toBe(SPELLS_PER_PAGE);
  });
});

describe("reading the record back a page at a time (#899)", () => {
  const page = (newest: number, n: number) => Array.from({ length: n }, (_, i) => ({ ts: newest - i * 10 }));

  it("stops at a page that came back short", () => {
    expect(olderCursor(page(5000, RECORD_PAGE - 1), null)).toBeNull();
    expect(olderCursor([], null)).toBeNull();
  });

  it("asks next from the oldest row of a full page", () => {
    expect(olderCursor(page(5000, RECORD_PAGE), null)).toBe(5000 - (RECORD_PAGE - 1) * 10);
    expect(olderCursor(page(5000, 4), 6000, 4, 4)).toBe(4970);
  });

  it("goes by how many rows were sent, not how many were kept", () => {
    // A full page with a row this page could not read: there is still more.
    expect(olderCursor(page(5000, 3), null, 4, 4)).toBe(4980);
    expect(olderCursor([], null, 4, 4)).toBeNull();
  });

  it("stops when a page gets no further back than the last", () => {
    const stuck = Array.from({ length: 4 }, () => ({ ts: 4970 }));
    expect(olderCursor(stuck, 4970, 4, 4)).toBeNull();
  });
});

describe("replayCues", () => {
  const at = (s: number, sci = "jay") => heard(sci, 100_000 + s);
  const period = (events: BirdEvent[]) => busyPeriods(events, { minVisits: 1, gapS: 1e9, maxSpanS: 1e9 })[0];

  it("keeps the real order and starts promptly", () => {
    const cues = replayCues(period([at(0, "a"), at(120, "b"), at(400, "c")]));
    expect(cues.map((c) => c.event.species_sci)).toEqual(["a", "b", "c"]);
    expect(cues[0].atMs).toBeLessThan(1000);
  });

  it("shortens the waits, but never below or above its limits", () => {
    const cues = replayCues(period([at(0), at(1), at(150), at(3000)]));
    const gaps = cues.slice(1).map((c, i) => c.atMs - cues[i].atMs);
    expect(gaps[0]).toBe(REPLAY_DEFAULTS.minGapMs);
    expect(gaps[1]).toBeCloseTo((149 * 1000) / REPLAY_DEFAULTS.speed, -1);
    expect(gaps[2]).toBe(REPLAY_DEFAULTS.maxGapMs);
  });

  it("cuts a very long period short", () => {
    const cues = replayCues(period(Array.from({ length: 80 }, (_, i) => at(i * 10))));
    expect(cues).toHaveLength(REPLAY_DEFAULTS.maxCues);
    expect(cues[0].event.ts).toBe(at(0).ts);
  });
});

describe("lerpAngle", () => {
  it("turns the short way round and answers within half a turn of zero", () => {
    expect(lerpAngle(0.2, 1, 0.5)).toBeCloseTo(0.6);
    expect(lerpAngle(1, 0.2, 1)).toBeCloseTo(0.2);
    // Across the back: from 3 to -3 is a quarter of a radian on, not six back.
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(3 + (Math.PI * 2 - 6) / 2);
    expect(lerpAngle(3, -3, 1)).toBeCloseTo(-3);
    for (const a of [-9, -4, -3, -1, 0, 2, 3.1, 5, 11]) {
      for (const b of [-7, -3.1, -0.95, 0, 0.95, 1.32, 3, 8]) {
        for (const t of [0, 0.3, 1]) {
          const to = lerpAngle(a, b, t);
          expect(to, `${a} to ${b} by ${t}`).toBeGreaterThan(-Math.PI - 1e-9);
          expect(to, `${a} to ${b} by ${t}`).toBeLessThanOrEqual(Math.PI + 1e-9);
        }
        // All the way is the same facing as `b`.
        expect(Math.cos(lerpAngle(a, b, 1)), `${a} to ${b}`).toBeCloseTo(Math.cos(b));
        expect(Math.sin(lerpAngle(a, b, 1)), `${a} to ${b}`).toBeCloseTo(Math.sin(b));
      }
    }
  });

  it("lands a bird on its perch's own facing, not a whole turn off it (#906)", () => {
    // A perch faces 0.95 or -0.95. A bird that flies in past the viewer's
    // shoulder is heading away and across, more than half a turn from that
    // as the numbers read, and its landing flare ends on the perch's facing.
    for (const [heading, facing] of [[-2.5, 0.95], [-3, 0.95], [2.5, -0.95], [3.1, -0.95]]) {
      const landed = lerpAngle(heading, facing, 1);
      expect(landed, `${heading} to ${facing}`).toBeCloseTo(facing);
      // So the rule that turns a bird round with a hop leaves it be, and it
      // can eat: the same side as its perch, and no turn left to make.
      expect(Math.sign(landed)).toBe(Math.sign(facing));
      expect(Math.abs(facing - landed)).toBeLessThan(0.8);
    }
  });
});

describe("nextPhase", () => {
  it("walks the life of a visit", () => {
    let p = nextPhase("arriving", "landed");
    expect(p).toBe("perched");
    p = nextPhase(p, "sing");
    expect(p).toBe("singing");
    p = nextPhase(p, "song_over");
    expect(p).toBe("perched");
    p = nextPhase(p, "depart");
    expect(p).toBe("leaving");
    expect(nextPhase(p, "departed")).toBe("gone");
  });

  it("holds a song until the bird has landed", () => {
    expect(nextPhase("arriving", "sing")).toBe("arriving");
  });

  it("lets a bird leave mid-song or mid-arrival, and never calls it back", () => {
    expect(nextPhase("singing", "depart")).toBe("leaving");
    expect(nextPhase("arriving", "depart")).toBe("leaving");
    expect(nextPhase("leaving", "sing")).toBe("leaving");
    expect(nextPhase("leaving", "landed")).toBe("leaving");
    expect(nextPhase("gone", "sing")).toBe("gone");
  });
});

describe("perchLayout and sceneFrame", () => {
  it("sits the birds closer three across than two across, and frames a crowd closer (#749)", () => {
    const wide = perchLayout(16 / 9).perches;
    const tall = perchLayout(9 / 19.5).perches;
    expect(wide[1].x - wide[0].x).toBeLessThan(tall[1].x - tall[0].x);
    expect(wide[0].y - wide[3].y).toBeLessThan(tall[0].y - tall[2].y);
    // Room for a bird each: never shoulder to shoulder.
    expect(wide[1].x - wide[0].x).toBeGreaterThan(1.0);
    // A full feeder on a squarish screen is as wide as its perches and
    // 0.9 a side, and so are three birds; two keep the roomier 1.05.
    const layout = perchLayout(1.2);
    const span = layout.perches[2].x - layout.perches[0].x;
    expect(sceneFrame(layout, [0, 1, 2, 3, 4, 5], 1.2).halfW).toBeCloseTo(span / 2 + 0.9);
    expect(sceneFrame(layout, [0, 1, 2], 1.2).halfW).toBeCloseTo(span / 2 + 0.9);
    expect(sceneFrame(layout, [0, 2], 1.2).halfW).toBeCloseTo(span / 2 + 1.05);
    // A crowd also has less sky over it than a single bird has.
    const one = sceneFrame(layout, [0], 3);
    const four = sceneFrame(layout, [0, 1, 2, 3], 3);
    const top = layout.perches[0].y;
    expect(four.cy + four.halfH - top).toBeLessThan(one.cy + one.halfH - top);
  });

  it("is three across on a wide screen and two across on a tall one", () => {
    expect(perchLayout(16 / 9)).toMatchObject({ cols: 3, rows: 2 });
    expect(perchLayout(9 / 19.5)).toMatchObject({ cols: 2, rows: 3 });
    expect(perchLayout(16 / 9).perches).toHaveLength(PERCHES);
  });

  it("fills the top row first and faces outer birds inward", () => {
    const { perches } = perchLayout(16 / 9);
    expect(perches[0].y).toBeGreaterThan(perches[3].y);
    expect(perches[0].facing).toBe(1);
    expect(perches[2].facing).toBe(-1);
  });

  it("frames one bird tighter than the whole feeder, at the screen's shape", () => {
    const aspect = 16 / 9;
    const layout = perchLayout(aspect);
    const one = sceneFrame(layout, [0], aspect);
    const empty = sceneFrame(layout, [], aspect);
    expect(one.halfH).toBeLessThan(empty.halfH / 2);
    expect(one.halfW / one.halfH).toBeCloseTo(aspect);
    expect(one.cx).toBeCloseTo(layout.perches[0].x);
  });

  it("holds every occupied perch in view", () => {
    const aspect = 0.5;
    const layout = perchLayout(aspect);
    const f = sceneFrame(layout, [0, 5], aspect);
    for (const i of [0, 5]) {
      expect(Math.abs(layout.perches[i].x - f.cx)).toBeLessThan(f.halfW);
      expect(Math.abs(layout.perches[i].y - f.cy)).toBeLessThan(f.halfH);
    }
  });
});

describe("clipRetryAt", () => {
  it("asks on a rising schedule and then stops", () => {
    expect(clipRetryAt(0)).toBe(CLIP_RETRY_MS[0]);
    for (let i = 1; i < CLIP_RETRY_MS.length; i++) {
      expect(clipRetryAt(i)).toBeGreaterThan(clipRetryAt(i - 1) as number);
    }
    expect(clipRetryAt(CLIP_RETRY_MS.length)).toBeNull();
    expect(clipRetryAt(-1)).toBeNull();
  });
});

const RATE = 22050;

function tone(hz: number, seconds: number, amp = 0.5): Float32Array {
  const out = new Float32Array(Math.floor(RATE * seconds));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * hz * i) / RATE) * amp;
  return out;
}

function rms(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

describe("the bird band", () => {
  it("passes a whistle and drops a plane's rumble and a hiss above the band", () => {
    const steady = (x: Float32Array) => rms(bandEnvelope(x, RATE).slice(10));
    const whistle = steady(tone(4000, 0.5));
    expect(whistle).toBeGreaterThan(0.3);
    expect(steady(tone(150, 0.5))).toBeLessThan(whistle * 0.03);
    expect(steady(tone(400, 0.5))).toBeLessThan(whistle * 0.15);
  });

  it("is a plain filter: a low-pass keeps the low tone", () => {
    expect(rms(biquad(tone(200, 0.3), RATE, "lowpass", 2000))).toBeCloseTo(rms(tone(200, 0.3)), 1);
    expect(rms(biquad(tone(200, 0.3), RATE, "highpass", 2000))).toBeLessThan(0.02);
  });

  it("gives one value per frame", () => {
    expect(bandEnvelope(tone(3000, 1), RATE)).toHaveLength(Math.floor(RATE / Math.round(RATE * ENVELOPE_FRAME_S)));
  });
});

describe("beakTrack", () => {
  /** Quiet background with a loud stretch from frame `from` to `to`. */
  function envelope(frames: number, from: number, to: number, loud = 1, quiet = 0.01): Float32Array {
    const e = new Float32Array(frames).fill(quiet);
    e.fill(loud, from, to);
    return e;
  }

  it("stays shut in the background and opens on the note", () => {
    const track = beakTrack(envelope(300, 100, 130));
    expect(Math.max(...track.slice(0, 100))).toBe(0);
    expect(track[129]).toBeGreaterThan(0.95);
    expect(track[299]).toBeLessThan(0.01);
  });

  it("opens faster than it closes", () => {
    const track = beakTrack(envelope(300, 100, 130));
    expect(track[101]).toBeGreaterThan(0.5);
    expect(track[131]).toBeGreaterThan(0.5);
    expect(BEAK_DEFAULTS.attackS).toBeLessThan(BEAK_DEFAULTS.releaseS);
  });

  it("never leaves 0..1", () => {
    const e = envelope(300, 100, 130);
    e[110] = 50;
    const track = beakTrack(e);
    expect(Math.max(...track)).toBeLessThanOrEqual(1);
    expect(Math.min(...track)).toBeGreaterThanOrEqual(0);
  });

  it("follows a quiet recording as far as a loud one", () => {
    const loud = beakTrack(envelope(300, 100, 130, 1, 0.01));
    const faint = beakTrack(envelope(300, 100, 130, 0.02, 0.0002));
    expect(faint[129]).toBeCloseTo(loud[129], 5);
  });

  it("keeps the beak shut on steady noise with no song in it", () => {
    const e = new Float32Array(300);
    for (let i = 0; i < e.length; i++) e[i] = 0.2 + 0.05 * Math.sin(i);
    expect(Math.max(...beakTrack(e))).toBe(0);
    expect(Math.max(...beakTrack(new Float32Array(300)))).toBe(0);
  });

  it("reads shut outside the clip", () => {
    const track = beakTrack(envelope(300, 100, 130));
    expect(beakAt(track, -1)).toBe(0);
    expect(beakAt(track, 300 * ENVELOPE_FRAME_S + 1)).toBe(0);
    expect(beakAt(track, 120 * ENVELOPE_FRAME_S)).toBe(track[120]);
  });
});

describe("clipGainCurve", () => {
  function track(frames: number, from: number, to: number): Float32Array {
    const t = new Float32Array(frames);
    t.fill(1, from, to);
    return t;
  }

  it("is up for the note and down, but not silent, between notes", () => {
    const curve = clipGainCurve(track(600, 200, 260));
    expect(curve[230]).toBeGreaterThan(0.95);
    expect(curve[120]).toBeCloseTo(GAIN_DEFAULTS.floor, 2);
    expect(curve[500]).toBeCloseTo(GAIN_DEFAULTS.floor, 1);
  });

  it("opens before the note starts and holds after it ends", () => {
    const curve = clipGainCurve(track(600, 200, 260));
    expect(curve[199]).toBeGreaterThan(0.6);
    expect(curve[265]).toBeGreaterThan(0.6);
  });

  it("starts and ends at nothing, so the hiss never snaps on or off", () => {
    const curve = clipGainCurve(track(600, 0, 600));
    expect(curve[0]).toBeLessThan(0.05);
    expect(curve[599]).toBeLessThan(0.05);
    for (let i = 1; i < 20; i++) expect(curve[i]).toBeGreaterThan(curve[i - 1]);
  });

  it("plays a clip with no song in it at one modest level", () => {
    const curve = clipGainCurve(new Float32Array(600));
    expect(curve[300]).toBeCloseTo(GAIN_DEFAULTS.flat);
    expect(Math.max(...curve)).toBeCloseTo(GAIN_DEFAULTS.flat);
  });

  it("never exceeds 1 and survives a clip shorter than its fades", () => {
    expect(Math.max(...clipGainCurve(track(600, 100, 500)))).toBeLessThanOrEqual(1);
    const tiny = clipGainCurve(track(10, 0, 10));
    expect(tiny).toHaveLength(10);
    expect(tiny.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
  });
});

describe("perchPan", () => {
  it("puts left perches left and right perches right, short of the edges", () => {
    const layout = perchLayout(16 / 9);
    expect(perchPan(layout, 0)).toBeLessThan(-0.5);
    expect(perchPan(layout, 1)).toBe(0);
    expect(perchPan(layout, 2)).toBeGreaterThan(0.5);
    expect(Math.abs(perchPan(layout, 2))).toBeLessThan(0.8);
    expect(perchPan(layout, 99)).toBe(0);
  });
});

describe("demoSong", () => {
  it("is the same song for the same seed, and moves the beak", () => {
    const a = demoSong(RATE, 7);
    expect(demoSong(RATE, 7)).toEqual(a);
    expect(demoSong(RATE, 8)).not.toEqual(a);
    const track = beakTrack(bandEnvelope(a, RATE));
    const open = track.filter((v) => v > 0.5).length / track.length;
    expect(open).toBeGreaterThan(0.1);
    expect(open).toBeLessThan(0.8);
  });
});

describe("the paint list (#867)", () => {
  it("names a species with a look, and a 512 px PNG that is there", () => {
    expect(PAINTS.get("Cyanocitta cristata")).toBe("blue-jay.png");
    // Every row of the file is kept: none was dropped for a bad name.
    expect(PAINTS.size).toBe(Object.keys(paintTable).length);
    expect(PAINT_FILES.length).toBeGreaterThan(0);
    for (const species of PAINTS.keys()) {
      expect(DRESSED_SPECIES, species).toContain(species);
      // Ducks and painted fliers use their own layouts, never the songbird's.
      const ground = groundKind(species);
      if (ground) expect(ground, species).toBe("duck");
      const fly = flyKind(species);
      if (fly) expect(PAINTED_SHAPES, species).toContain(fly.shape);
      expect(paintFitsSongbird(species), species).toBe(fly === null && ground === null);
    }
    for (const [sci, row] of Object.entries(paintTable)) {
      if (typeof row === "string") continue;
      expect(plumageChoices(sci)).toEqual(Object.keys(row.forms));
      // At most four forms (#878), and a weight, where given, is a positive number.
      expect(Object.keys(row.forms).length, sci).toBeLessThanOrEqual(MAX_FORMS);
      for (const [label, form] of Object.entries(row.forms)) {
        const weight = (form as { weight?: unknown }).weight;
        if (weight !== undefined) expect(typeof weight === "number" && weight > 0, `${sci} ${label}`).toBe(true);
        expect(speciesLook(sci, label).paint).toBe(form.paint);
        expect(PAINT_FILES).toContain(form.paint);
      }
    }
    for (const file of PAINT_FILES) {
      const png = readFileSync(join(__dirname, "../public/models", file));
      expect(png.subarray(1, 4).toString("latin1"), file).toBe("PNG");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([512, 512]);
    }
  });
});

describe("weighted plumage (#878)", () => {
  it("shows a female on half of House Finch visits and yellow on one in six male visits", () => {
    const bird = "Haemorhous mexicanus";
    expect(plumageWeights(bird)).toEqual([5, 1, 6]);
    const visits = Array.from({ length: 6000 }, (_, i) => visitPlumage(bird, 1700000000 + i * 37)!.primary);
    const males = visits.filter((form) => form !== "Female");
    expect(males.length / visits.length).toBeCloseTo(0.5, 1);
    expect(males.filter((form) => form === "Male Yellow").length / males.length).toBeCloseTo(1 / 6, 1);
  });

  it("shows a junco's forms in proportion to their weights, and leaves unweighted species alone", () => {
    expect(plumageWeights("Junco hyemalis")).toEqual([5, 1]);
    expect(plumageWeights("Cardinalis cardinalis")).toEqual([1, 1]);
    expect(plumageWeights("Cyanocitta cristata")).toBeUndefined();
    const visits = Array.from({ length: 6000 }, (_, i) => visitPlumage("Junco hyemalis", 1700000000 + i * 37)!);
    const red = visits.filter((v) => v.primary === "red-backed").length;
    // One in six, give or take.
    expect(red).toBeGreaterThan(850);
    expect(red).toBeLessThan(1150);
    // Equal weights keep the draw they had before weights existed.
    for (const t of [1700000000, 1700000001, 1765432100, 1766170000]) {
      let n = Math.imul(t ^ (t >>> 16), 0x45d9f3b);
      n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
      expect(visitPlumage("Colaptes auratus", t)!.primary).toBe(plumageChoices("Colaptes auratus")![(n >>> 0) % 2]);
    }
  });
});

describe("the form on a nameplate (#935)", () => {
  const cardinal = { species_sci: "Cardinalis cardinalis", species_common: "Northern Cardinal" };
  const jay = { species_sci: "Cyanocitta cristata", species_common: "Blue Jay" };

  it("names the form under the name, in parentheses, for a species with several", () => {
    expect(nameplate(cardinal, "female")).toBe("Northern Cardinal\n(female)");
    expect(nameplate({ species_sci: "Spinus tristis", species_common: "American Goldfinch" }, "Breeding Male")).toBe(
      "American Goldfinch\n(Breeding Male)",
    );
  });

  it("keeps a replay's time and a companion's caption under the form", () => {
    expect(nameplate(cardinal, "male", "9:41 AM")).toBe("Northern Cardinal\n(male)\n9:41 AM");
    expect(nameplate(cardinal, "male", "companion")).toBe("Northern Cardinal\n(male)\ncompanion");
  });

  it("leaves a one-form bird's nameplate as it was", () => {
    expect(nameplate(jay)).toBe("Blue Jay");
    expect(nameplate(jay, undefined, "9:41 AM")).toBe("Blue Jay\n9:41 AM");
    // A form the species does not have is never printed.
    expect(nameplate(jay, "female")).toBe("Blue Jay");
    expect(nameplate(cardinal, "immature")).toBe("Northern Cardinal");
    expect(nameplate(cardinal)).toBe("Northern Cardinal");
  });

  it("names every form of every species that has more than one", () => {
    for (const sci of DRESSED_SPECIES) {
      for (const form of plumageChoices(sci) ?? []) {
        expect(nameplate({ species_sci: sci, species_common: "Bird" }, form)).toBe(`Bird\n(${form})`);
      }
    }
  });
});

describe("alternate plumage", () => {
  const sci = "Cardinalis cardinalis";

  it("keeps one species, two paintings and distinct fallback colours", () => {
    const male = speciesLook(sci);
    const female = speciesLook(sci, "female");
    expect(DRESSED_SPECIES.filter((s) => s === sci)).toHaveLength(1);
    expect(male.paint).toBe("northern-cardinal-male.png");
    expect(female.paint).toBe("northern-cardinal-female.png");
    expect(PAINT_FILES).toEqual(expect.arrayContaining([male.paint, female.paint]));
    expect(female.colors.breast).not.toEqual(male.colors.breast);
    expect(female.colors.beak).toBe(male.colors.beak);
    expect(speciesLook(sci)).toBe(male);
    expect(visitPlumage("Cyanocitta cristata", 100)).toBeUndefined();
  });

  it("varies by arrival, keeps the appearance on repeat hearings and pairs opposite looks", () => {
    const visits = Array.from({ length: 500 }, (_, i) => visitPlumage(sci, 1700000000 + i)!);
    expect(new Set(visits.map((v) => v.primary))).toEqual(new Set(["female", "male"]));
    const pairs = visits.filter((v) => v.companion);
    expect(pairs.length).toBeGreaterThan(0);
    expect(pairs.length).toBeLessThan(visits.length / 2);
    expect(pairs.every((v) => v.primary !== v.companion)).toBe(true);
    const [again] = fold([heard(sci, 1700000000), heard(sci, 1700000003)]);
    expect(visitPlumage(sci, again.arrived_ts)).toEqual(visits[0]);
  });

  it.each([
    { bird: "Anas platyrhynchos", forms: ["Male", "Female"], perch: GROUND_PERCH },
    { bird: "Colaptes auratus", forms: ["yellow-shafted", "red-shafted"], perch: SUET_PERCH },
    { bird: "Dryobates pubescens", forms: ["male", "female"], perch: SUET_PERCH },
    { bird: "Dryobates villosus", forms: ["male", "female"], perch: SUET_PERCH },
    { bird: "Haemorhous mexicanus", forms: ["Male Red", "Male Yellow", "Female"], perch: 0 },
    { bird: "Passer domesticus", forms: ["Male", "Male Breeding", "Female"], perch: 0 },
    { bird: "Spinus tristis", forms: ["Breeding Male", "Male", "Female"], perch: 0 },
    { bird: "Junco hyemalis", forms: ["slate-colored", "red-backed"], perch: 0 },
  ])("keeps one $bird through repeat hearings, even with spare perches", ({ bird, forms, perch }) => {
    expect(plumageChoices(bird)).toEqual(forms);
    expect(singleVisitor(bird)).toBe(true);
    expect(singleVisitor(sci)).toBe(false);
    const visits = Array.from({ length: 512 }, (_, i) => visitPlumage(bird, 1700000000 + i)!);
    expect(new Set(visits.map((v) => v.primary))).toEqual(new Set(forms));
    expect(visits.every((v) => v.companion === undefined)).toBe(true);
    const start = 1700000000;
    const next = start + visits.findIndex((v) => v.primary !== visits[0].primary);
    const first = hearBird([], heard(bird, start));
    const again = hearBird(first.birds, heard(bird, next));
    expect(again.birds).toHaveLength(1);
    expect(again.birds[0]).toMatchObject({ perch, arrived_ts: start, last_heard_ts: next });
    expect(again.changes.map((c) => c.kind)).toEqual(["heard"]);
    expect(visitPlumage(bird, again.birds[0].arrived_ts)).toEqual(visits[0]);
  });

  it("keeps the Mallard forms distinct when the duck texture is unavailable", () => {
    const male = speciesLook("Anas platyrhynchos");
    const female = speciesLook("Anas platyrhynchos", "Female");
    expect(male.paint).toBe("mallard-male.png");
    expect(female.paint).toBe("mallard-female.png");
    for (const region of ["crown", "cheek", "throat", "beak", "wing", "breast"] as const) {
      expect(female.colors[region]).not.toBe(male.colors[region]);
    }
    expect(female.marks?.bib).toBeUndefined();
  });

  it("keeps all three House Finch fallbacks streaked and free of raised wing bars", () => {
    const bird = "Haemorhous mexicanus";
    const red = speciesLook(bird);
    const yellow = speciesLook(bird, "Male Yellow");
    const female = speciesLook(bird, "Female");
    expect(red).toEqual(speciesLook(bird, "Male Red"));
    expect(red.paint).toBe("house-finch-red.png");
    expect(yellow.paint).toBe("house-finch-yellow.png");
    expect(female.paint).toBe("house-finch-female.png");
    for (const look of [red, yellow, female]) {
      expect(look.marks?.streaks).toBe("#725846");
      expect(look.marks?.wingbars).toBeUndefined();
    }
    expect(red.marks).toMatchObject({ forehead: "#dc3b40", rump: "#dc3b40" });
    expect(yellow.marks).toMatchObject({ forehead: "#edb641", rump: "#edb641" });
    expect(female.marks?.forehead).toBeUndefined();
    expect(female.marks?.rump).toBeUndefined();
    expect(female.colors).toMatchObject({ cheek: "#b19d86", throat: "#cbbda9", breast: "#d3c4ae" });
  });

  it("keeps the Goldfinch cap on the breeding male alone when textures are unavailable", () => {
    const bird = "Spinus tristis";
    const breeding = speciesLook(bird);
    const male = speciesLook(bird, "Male");
    const female = speciesLook(bird, "Female");
    expect(plumageWeights(bird)).toEqual([1, 1, 2]);
    expect(breeding).toEqual(speciesLook(bird, "Breeding Male"));
    expect(breeding.marks?.forehead).toBe("#1c1b1e");
    expect(male.marks?.forehead).toBeUndefined();
    expect(female.marks?.forehead).toBeUndefined();
    expect(male.colors.beak).not.toBe(female.colors.beak);
    const forms = [breeding, male, female];
    expect(new Set(forms.map((form) => form.colors.back)).size).toBe(3);
    for (const look of forms) {
      expect(look.size).toBe(0.85);
      expect(look.marks?.wingbars).toBeUndefined();
    }
  });

  it("distinguishes the House Sparrow forms even without textures", () => {
    const bird = "Passer domesticus";
    const male = speciesLook(bird);
    const breeding = speciesLook(bird, "Male Breeding");
    const female = speciesLook(bird, "Female");
    expect(plumageWeights(bird)).toEqual([1, 1, 2]);
    expect(male).toEqual(speciesLook(bird, "Male"));
    expect(male.marks?.bib).toBeUndefined();
    expect(breeding.marks?.bib).toBe(breeding.colors.throat);
    expect(breeding.colors.beak).not.toBe(male.colors.beak);
    expect(female.marks?.nape).toBeUndefined();
    expect(female.marks?.eyebrow).toBe("#edce99");
    for (const look of [male, breeding, female]) {
      expect(look.size).toBe(1);
      expect(look.marks?.wingbars).toBeUndefined();
    }
  });

  it("keeps a Junco's dark eye feathers and white tail edges in both fallback looks", () => {
    const slate = speciesLook("Junco hyemalis");
    const red = speciesLook("Junco hyemalis", "red-backed");
    expect(slate.paint).toBe("dark-eyed-junco-slate.png");
    expect(red.paint).toBe("dark-eyed-junco-red.png");
    expect(red.colors.back).not.toBe(slate.colors.back);
    expect(red.colors.beak).not.toBe(slate.colors.beak);
    expect(slate.marks).toMatchObject({ eyestripe: "#24232c", tailsides: "#f3f1ea" });
    expect(red.marks).toEqual(slate.marks);
  });

  it("gives each form its own face even without a texture", () => {
    const sci = "Colaptes auratus";
    const red = speciesLook(sci, "red-shafted");
    const yellow = speciesLook(sci);
    expect(red.paint).toBe("northern-flicker-red.png");
    expect(yellow.paint).toBe("northern-flicker-yellow.png");
    expect(red.marks?.nape).toBeUndefined();
    expect(red.marks?.moustache).toBe("#e43422");
    expect(yellow.marks?.nape).toBe("#d42a1f");
    expect(yellow.marks?.moustache).toBe("#1c1b1e");
    expect(red.marks?.bib).toEqual(yellow.marks?.bib);
    expect(speciesLook(sci, "female")).toBe(yellow);
    expect(PAINT_FILES).toEqual(expect.arrayContaining([red.paint, yellow.paint]));
  });

  it("leaves the detection roster untouched and counts suet, but not ground birds", () => {
    const birds = fold([heard(sci, 100), heard("Meleagris gallopavo", 101)]);
    expect(sparePerch(birds, 0, 2)).toBe(1);
    const next = hearBird(birds, heard("Cyanocitta cristata", 102));
    expect(next.birds.at(-1)?.perch).toBe(1);
    expect(next.changes.map((c) => c.kind)).toEqual(["arrive"]);
    const full = fold([sci, "a", "b", "c", "d", "Sitta carolinensis"].map((s, i) => heard(s, 200 + i)));
    expect(full.some((b) => b.perch === SUET_PERCH)).toBe(true);
    expect(sparePerch(full, 0, 3)).toBeNull();
    expect(sparePerch(fold([sci, "a", "b", "c", "d", "e"].map((s, i) => heard(s, 200 + i))), 0, 3)).toBeNull();
  });
});

describe("speciesLook", () => {
  it("keeps the Red-bellied Woodpecker's scarlet cap and barred back without raised wing marks", () => {
    const sci = "Melanerpes carolinus";
    const look = speciesLook(sci);
    expect(plumageChoices(sci)).toBeUndefined();
    expect(look).toMatchObject({ paint: "red-bellied-woodpecker.png", size: 1.2, crest: false });
    expect(look.colors).toMatchObject({ crown: "#e41f1e", eye: "#19141a" });
    expect(look.marks).toEqual({ forehead: look.colors.crown, nape: "#f94a1e", backbars: "#f3f1ea" });
    expect(hearBird([], heard(sci, 100)).birds[0].perch).toBe(SUET_PERCH);
  });

  it("paints one Pileated Woodpecker, as large as a feeder bird is drawn, with its crest", () => {
    const sci = "Dryocopus pileatus";
    const look = speciesLook(sci);
    expect(plumageChoices(sci)).toBeUndefined();
    expect(look).toMatchObject({ paint: "pileated-woodpecker.png", size: 1.5, crest: true });
    expect(look.colors).toMatchObject({ crown: "#e21f21", crest: "#e21f21", eye: "#15110f" });
    expect(look.marks).toEqual({ eyestripe: look.colors.back, eyebrow: look.colors.cheek, moustache: look.colors.crown });
    for (const other of DRESSED_SPECIES) {
      if (suetAppeal(other) === 2) expect(speciesLook(other).size, other).toBeLessThanOrEqual(look.size!);
    }
    expect(hearBird([], heard(sci, 100)).birds[0].perch).toBe(SUET_PERCH);
  });

  it("paints a male and a female Downy Woodpecker, the smallest woodpecker at the feeder", () => {
    const sci = "Dryobates pubescens";
    const male = speciesLook(sci);
    const female = speciesLook(sci, "female");
    expect(plumageChoices(sci)).toEqual(["male", "female"]);
    expect(plumageWeights(sci)).toEqual([1, 1]);
    expect(speciesLook(sci, "male")).toEqual(male);
    expect(male).toMatchObject({ paint: "downy-woodpecker-male.png", size: 0.8, crest: false });
    expect(female).toMatchObject({ paint: "downy-woodpecker-female.png", size: 0.8, crest: false });
    // Only the red at the back of the crown tells them apart.
    const { nape, ...shared } = male.marks!;
    expect(nape).toBe("#d42a2a");
    expect(female.marks).toEqual(shared);
    expect(female.marks).not.toHaveProperty("nape");
    expect(female.colors).toEqual(male.colors);
    for (const other of DRESSED_SPECIES) {
      if (suetAppeal(other) === 2) expect(speciesLook(other).size, other).toBeGreaterThanOrEqual(male.size!);
    }
    // Two thirds the size of the Hairy Woodpecker it is taken for and of the
    // Red-bellied, as 16 cm is of 24 cm (#904).
    expect(male.size! / speciesLook("Dryobates villosus").size!).toBeCloseTo(2 / 3);
    expect(male.size! / speciesLook("Melanerpes carolinus").size!).toBeCloseTo(2 / 3);
  });

  it("paints a male and a female Hairy Woodpecker, the Downy's twin at the Red-bellied's size", () => {
    const sci = "Dryobates villosus";
    const male = speciesLook(sci);
    const female = speciesLook(sci, "female");
    expect(plumageChoices(sci)).toEqual(["male", "female"]);
    expect(plumageWeights(sci)).toEqual([1, 1]);
    expect(speciesLook(sci, "male")).toEqual(male);
    expect(male).toMatchObject({ paint: "hairy-woodpecker-male.png", size: 1.2, crest: false });
    expect(female).toMatchObject({ paint: "hairy-woodpecker-female.png", size: 1.2, crest: false });
    // Only the red at the back of the crown tells them apart.
    const { nape, ...shared } = male.marks!;
    expect(nape).toBe("#d62a1e");
    expect(female.marks).toEqual(shared);
    expect(female.marks).not.toHaveProperty("nape");
    expect(female.colors).toEqual(male.colors);
    // The same marks as the Downy, which has its own paintings.
    const downy = speciesLook("Dryobates pubescens");
    expect(Object.keys(male.marks!)).toEqual(Object.keys(downy.marks!));
    expect(male.paint).not.toBe(downy.paint);
    // A Red-bellied Woodpecker's size, and a suet bird like it.
    expect(male.size).toBe(speciesLook("Melanerpes carolinus").size);
    expect(suetAppeal(sci)).toBe(2);
    expect(hearBird([], heard(sci, 100)).birds[0].perch).toBe(SUET_PERCH);
  });

  it("dresses a known species and leaves a stranger plain", () => {
    expect(speciesLook("Cyanocitta cristata")).toMatchObject({ crest: true, paint: "blue-jay.png" });
    expect(DRESSED_SPECIES.filter((id) => speciesLook(id).paint)).toEqual([...PAINTS.keys()]);
    expect(speciesLook("Nobody nowhere")).toBe(PLAIN_LOOK);
    expect(DRESSED_SPECIES).toContain("Cyanocitta cristata");
  });

  it("drops what the model cannot draw instead of failing the bird", () => {
    const look = lookFrom({
      species_sci: "A a",
      species_common: "Aa",
      source: "hand",
      model: null,
      generated: null,
      basis: null,
      plumage: null,
      crest: false,
      size: Number.NaN,
      colors: { back: "#112233", wingbar: "#ffffff", breast: "blue" },
      marks: { nape: "#c8202a", monocle: "#ffffff", eyering: "white" },
    });
    expect(look).toEqual({ colors: { back: "#112233" }, marks: { nape: "#c8202a" }, crest: false, size: 1 });
  });

  it("gives a look written before the marks none of them", () => {
    const look = lookFrom({
      species_sci: "A a",
      species_common: "Aa",
      source: "generated",
      model: null,
      generated: null,
      basis: null,
      plumage: null,
      crest: false,
      size: 1,
      colors: {},
    });
    expect(look.marks).toEqual({});
  });
});

// The table is data/feeder-looks.json (#727), written by
// tools/feeder_looks.py. Its own validator is in test_feeder_looks.py; this
// is the same promise from the side that draws it.
describe("the looks table", () => {
  it("names every region the model has, and only those, in colours three.js can read", () => {
    expect(LOOK_ENTRIES.length).toBeGreaterThan(0);
    for (const entry of LOOK_ENTRIES) {
      expect(Object.keys(entry.colors).sort(), entry.species_sci).toEqual([...REGIONS].sort());
      for (const color of Object.values(entry.colors)) expect(color, entry.species_sci).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("names only marks the model has, in colours three.js can read", () => {
    for (const entry of LOOK_ENTRIES) {
      for (const [mark, color] of Object.entries(entry.marks ?? {})) {
        expect(MARKS as readonly string[], entry.species_sci).toContain(mark);
        expect(color, entry.species_sci).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it("keeps sizes gentle and says where each look came from", () => {
    for (const entry of LOOK_ENTRIES) {
      expect(entry.size, entry.species_sci).toBeGreaterThanOrEqual(0.8);
      expect(entry.size, entry.species_sci).toBeLessThanOrEqual(1.5);
      expect(typeof entry.crest, entry.species_sci).toBe("boolean");
      expect(["generated", "hand"], entry.species_sci).toContain(entry.source);
    }
  });

  it("lists each species once", () => {
    expect(new Set(DRESSED_SPECIES).size).toBe(DRESSED_SPECIES.length);
  });
});

describe("songWaitMs", () => {
  it("sings an unsung clip at once and waits out an encore otherwise", () => {
    expect(songWaitMs(true, 60000)).toBe(FRESH_SONG_MS);
    expect(songWaitMs(false, 60000)).toBe(60000);
  });
});

describe("peckPose", () => {
  it("starts and ends upright with the beak shut", () => {
    expect(peckPose(0, 3)).toEqual({ dip: 0, beak: 0, done: false });
    expect(peckPose(peckBoutS(3) + 0.01, 3)).toEqual({ dip: 0, beak: 0, done: true });
  });

  it("touches the seed once per peck and holds a crouch between", () => {
    const pecks = 3;
    let touches = 0;
    let down = false;
    let lowest = 1;
    for (let t = 0; t < peckBoutS(pecks); t += 0.005) {
      const { dip } = peckPose(t, pecks);
      expect(dip).toBeGreaterThanOrEqual(0);
      expect(dip).toBeLessThanOrEqual(1);
      if (dip > 0.97 && !down) touches++;
      down = dip > 0.97;
      if (t > 0.3 && t < 0.22 + pecks * 0.36) lowest = Math.min(lowest, dip);
    }
    expect(touches).toBe(pecks);
    expect(lowest).toBeGreaterThanOrEqual(PECK_HOLD - 0.01);
  });

  it("moves without a jump from frame to frame", () => {
    let prev = peckPose(0, 4).dip;
    for (let t = 0.004; t < peckBoutS(4); t += 0.004) {
      const { dip } = peckPose(t, 4);
      expect(Math.abs(dip - prev)).toBeLessThan(0.06);
      prev = dip;
    }
  });

  it("works the seed in its beak after straightening", () => {
    const t = peckBoutS(2) - 0.4;
    const pose = peckPose(t, 2);
    expect(pose.dip).toBe(0);
    let opened = 0;
    for (let x = peckBoutS(2) - 0.75; x < peckBoutS(2); x += 0.01) opened = Math.max(opened, peckPose(x, 2).beak);
    expect(opened).toBeGreaterThan(0.2);
  });
});

describe("seedScatter", () => {
  it("is the same every time for a seed and stays on the shelf", () => {
    const a = seedScatter(7, 40);
    expect(seedScatter(7, 40)).toEqual(a);
    expect(seedScatter(8, 40)).not.toEqual(a);
    for (const s of a) {
      expect(Math.abs(s.x)).toBeLessThanOrEqual(0.55);
      expect(s.z).toBeGreaterThanOrEqual(0.04);
      expect(s.z).toBeLessThanOrEqual(0.4);
      expect([0, 1, 2]).toContain(s.kind);
    }
  });
});


describe("wingEdgeColor", () => {
  const luma = (hex: string) =>
    [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.2126, 0.7152, 0.0722][k], 0) / 255;

  it("is the wing's colour brought most of the way to a warm white", () => {
    const edge = wingEdgeColor("#7f8489");
    expect(edge).toMatch(/^#[0-9a-f]{6}$/);
    expect(luma(edge)).toBeGreaterThan(luma("#7f8489") + 0.2);
    // A red wing's edges are still reddish, not grey.
    const red = wingEdgeColor("#b03020");
    expect(parseInt(red.slice(1, 3), 16)).toBeGreaterThan(parseInt(red.slice(5, 7), 16));
  });

  it("barely lifts a very dark wing", () => {
    const edge = wingEdgeColor("#141414");
    expect(luma(edge)).toBeGreaterThan(luma("#141414"));
    expect(luma(edge)).toBeLessThan(0.35);
  });

  it("gives every species in the table a readable edge", () => {
    for (const entry of LOOK_ENTRIES) {
      const wing = entry.colors.wing;
      // Paler than the wing, or on a white wing a shade darker.
      expect(Math.abs(luma(wingEdgeColor(wing)) - luma(wing)), entry.species_sci).toBeGreaterThan(0.08);
    }
  });

  it("shades a white wing, which cannot go paler", () => {
    expect(luma(wingEdgeColor("#fafafa"))).toBeLessThan(luma("#fafafa") - 0.1);
  });

  it("falls back to the pale edge for a colour it cannot read", () => {
    expect(wingEdgeColor("blue")).toBe("#f4f0e6");
  });
});

describe("tapping a bird (#752)", () => {
  const layout = perchLayout(16 / 9);

  it("frames the tapped bird close, in the space beside its card (#761)", () => {
    const aspect = 16 / 9;
    const alone = sceneFrame(layout, [0], aspect);
    const perch = layout.perches[0];
    const wide = focusFrame(layout, 0, aspect, 1, 0.25);
    // Much closer than a lone bird's frame.
    expect(wide.halfH).toBeLessThan(alone.halfH * 0.6);
    expect(wide.halfW).toBeCloseTo(wide.halfH * aspect);
    // The whole bird is in it, feet to crest, with its name's room below.
    expect(wide.cy - wide.halfH).toBeLessThan(perch.y - 0.25);
    expect(wide.cy + wide.halfH).toBeGreaterThan(perch.y + 0.7);
    // Card at the right covering a quarter: the bird stands at the middle
    // of the other three quarters.
    const left = wide.cx - wide.halfW;
    const cardEdge = wide.cx + wide.halfW - 2 * wide.halfW * 0.25;
    expect(perch.x).toBeCloseTo((left + cardEdge) / 2);
    // A bigger bird gets a bigger frame; a smaller one a closer look.
    expect(focusFrame(layout, 0, aspect, 1.4, 0.25).halfH).toBeGreaterThan(wide.halfH);
    expect(focusFrame(layout, 0, aspect, 0.8, 0.25).halfH).toBeLessThan(wide.halfH);
  });

  it("backs the zoom off where the card leaves the bird little room", () => {
    // A window just wide enough for a side card, which takes 42% of it and more.
    const squeezed = focusFrame(layout, 0, 1.2, 1, 0.48);
    const roomy = focusFrame(layout, 0, 1.2, 1, 0.2);
    expect(squeezed.halfH).toBeGreaterThan(roomy.halfH);
    const perch = layout.perches[0];
    const cardEdge = squeezed.cx + squeezed.halfW - 2 * squeezed.halfW * 0.48;
    // Tail and beak both clear: the open space is at least a bird wide.
    expect(cardEdge - perch.x).toBeGreaterThan(0.5);
    expect(perch.x - (squeezed.cx - squeezed.halfW)).toBeGreaterThan(0.5);
  });

  it("leaves a tall screen's tapped bird as it was: a lone bird's frame, held high", () => {
    const tallLayout = perchLayout(9 / 19);
    const tallAlone = sceneFrame(tallLayout, [0], 9 / 19);
    const tall = focusFrame(tallLayout, 0, 9 / 19, 1.3, 0.3);
    // Card at the bottom: the camera looks below the bird, so it sits high.
    expect(tall.halfH).toBe(tallAlone.halfH);
    expect(tall.cy).toBeLessThan(tallAlone.cy);
    expect(tall.cx).toBe(tallAlone.cx);
    expect(FOCUS_WIDE_ASPECT).toBeCloseTo(23 / 20);
  });

  it("finds the bird under a finger, and nothing under a tap on the scenery", () => {
    const birds = [
      { id: "jay", x: 100, y: 200, r: 60 },
      { id: "wren", x: 400, y: 200, r: 12 },
    ];
    expect(tappedBird(birds, 110, 240)).toBe("jay");
    expect(tappedBird(birds, 250, 200)).toBeNull();
    // A small, far bird still answers to a finger.
    expect(tappedBird(birds, 400 + TAP_MIN_RADIUS - 1, 200)).toBe("wren");
    expect(tappedBird(birds, 400 + TAP_MIN_RADIUS + 1, 200)).toBeNull();
    expect(tappedBird([], 0, 0)).toBeNull();
  });

  it("gives the nearer of two birds that both hold the point", () => {
    const birds = [
      { id: "a", x: 100, y: 100, r: 80 },
      { id: "b", x: 180, y: 100, r: 80 },
    ];
    expect(tappedBird(birds, 150, 100)).toBe("b");
    expect(tappedBird(birds, 130, 100)).toBe("a");
  });

  it("cuts a description to whole sentences that fit the card", () => {
    expect(cardBlurb(null)).toBe("");
    expect(cardBlurb("  A small   bird. ")).toBe("A small bird.");
    const long = "The first sentence is here. The second one follows it. " + "More words about the bird go on. ".repeat(20);
    const cut = cardBlurb(long, 60);
    expect(cut).toBe("The first sentence is here. The second one follows it.");
    const one = cardBlurb("word ".repeat(100), 40);
    expect(one.length).toBeLessThanOrEqual(41);
    expect(one.endsWith("…")).toBe(true);
  });

  it("takes a card's colours from the bird's own", () => {
    const cardinal = cardColors({ colors: { crown: "#c8321e", back: "#b02a1a", breast: "#d23c28", wing: "#8e2a20" } });
    expect(cardinal.band).toBe("#c8321e");
    expect(cardinal.ink).toBe("#ffffff");
    const goldfinch = cardColors({ colors: { crown: "#141414", back: "#f2d21c", breast: "#f5d820" } });
    expect(goldfinch.band).toBe("#141414");
    expect(["#f2d21c", "#f5d820"]).toContain(goldfinch.trim);
    // A pale band takes dark ink.
    expect(cardColors({ colors: { crown: "#f0f0f0" } }).ink).toBe("#17212c");
    // The plain bird gets the Aviary's own.
    expect(cardColors(PLAIN_LOOK)).toEqual({ band: "#33475b", ink: "#ffffff", trim: "#d9a441" });
  });

  it("gives every species in the table a readable band", () => {
    for (const entry of LOOK_ENTRIES) {
      const c = cardColors(lookFrom(entry));
      expect(c.band, entry.species_sci).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.trim, entry.species_sci).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});

describe("the suet cage (#762)", () => {
  const DOWNY = "Dryobates pubescens";
  const HAIRY = "Dryobates villosus";
  const CHICKADEE = "Poecile atricapillus";
  const JAY = "Cyanocitta cristata";

  it("knows who eats suet", () => {
    expect(suetAppeal(DOWNY)).toBe(2);
    expect(suetAppeal("Melanerpes carolinus")).toBe(2);
    expect(suetAppeal("Sitta carolinensis")).toBe(1);
    expect(suetAppeal(CHICKADEE)).toBe(1);
    expect(suetAppeal(JAY)).toBe(0);
    expect(suetAppeal("jay")).toBe(0);
  });

  it("sends a suet eater to the free cage and everyone else to the shelves", () => {
    const birds = fold([heard(JAY, 1), heard(DOWNY, 2), heard("Junco hyemalis", 3)]);
    expect(birds.map((b) => b.perch)).toEqual([0, SUET_PERCH, 1]);
  });

  it("gives a second woodpecker a shelf perch", () => {
    const birds = fold([heard(DOWNY, 1), heard(HAIRY, 2)]);
    expect(birds.map((b) => b.perch)).toEqual([SUET_PERCH, 0]);
  });

  it("lets a woodpecker put a smaller suet eater down on the shelf", () => {
    const before = fold([heard(JAY, 1), heard(CHICKADEE, 2)]);
    expect(before[1].perch).toBe(SUET_PERCH);
    const step = hearBird(before, heard(DOWNY, 3));
    expect(step.changes.map((c) => c.kind)).toEqual(["move", "arrive"]);
    const at = Object.fromEntries(step.birds.map((b) => [b.species_sci, b.perch]));
    expect(at).toEqual({ [JAY]: 0, [CHICKADEE]: 1, [DOWNY]: SUET_PERCH });
  });

  it("does not let a chickadee move a chickadee, and still holds six birds", () => {
    const birds = fold([heard(CHICKADEE, 1), heard("Poecile carolinensis", 2)]);
    expect(birds.map((b) => b.perch)).toEqual([SUET_PERCH, 0]);
    const full = fold(["a", "b", "c", "d", "e", "f"].map((s, i) => heard(s, i + 1)));
    const step = hearBird(full, heard(DOWNY, 10));
    expect(step.birds).toHaveLength(PERCHES);
    expect(step.changes.map((c) => c.kind)).toEqual(["leave", "arrive"]);
    expect(step.birds.at(-1)?.perch).toBe(SUET_PERCH);
  });

  it("hangs the cage right of the post, above the top shelf, on any screen", () => {
    for (const aspect of [16 / 9, 9 / 19.5]) {
      const layout = perchLayout(aspect);
      const top = Math.max(...layout.perches.map((p) => p.y));
      expect(layout.cage.x).toBeGreaterThan(0.2);
      expect(layout.cage.y - CAGE_SIZE / 2).toBeGreaterThan(top + 0.9);
      expect(perchAt(layout, SUET_PERCH)).toBe(layout.suet);
      expect(perchAt(layout, 2)).toBe(layout.perches[2]);
      expect(perchPan(layout, SUET_PERCH)).toBeGreaterThan(0);
    }
  });

  it("frames the cage when a bird is on it", () => {
    const layout = perchLayout(16 / 9);
    const frame = sceneFrame(layout, [SUET_PERCH], 16 / 9);
    expect(frame.cy + frame.halfH).toBeGreaterThan(layout.cage.y + CAGE_SIZE / 2 + 0.3);
    expect(frame.cy - frame.halfH).toBeLessThan(layout.cage.y - CAGE_SIZE / 2 - 0.3);
    const both = sceneFrame(layout, [3, SUET_PERCH], 16 / 9);
    expect(both.cy - both.halfH).toBeLessThan(layout.perches[3].y);
    expect(both.cy + both.halfH).toBeGreaterThan(layout.cage.y);
  });

  it("holds the cage, not a shelf, for a tapped bird on the suet (#765)", () => {
    for (const aspect of [16 / 9, 1.34, 9 / 19.5]) {
      const layout = perchLayout(aspect);
      for (const size of [0.85, 1.5]) {
        const f = focusFrame(layout, SUET_PERCH, aspect, size);
        const { x, y } = layout.cage;
        // The cage and a bird under it or beside it are inside the frame.
        expect(f.cy + f.halfH).toBeGreaterThan(y + CAGE_SIZE / 2 + 0.3);
        expect(f.cy - f.halfH).toBeLessThan(y - CAGE_SIZE / 2 - 0.45 * size);
        expect(f.cx - f.halfW).toBeLessThan(x - CAGE_SIZE / 2);
        if (aspect >= FOCUS_WIDE_ASPECT) {
          // And left of where the card stands.
          const cardEdge = f.cx + f.halfW - 2 * f.halfW * 0.34;
          expect(x + CAGE_SIZE / 2 + 0.5 * size).toBeLessThan(cardEdge);
        }
      }
    }
  });

  it("works round the cake without repeating a hold", () => {
    expect(SUET_HOLDS[0].roll).toBe(0);
    expect(SUET_HOLDS.some((h) => Math.abs(Math.abs(h.roll) - Math.PI / 2) < 1e-9)).toBe(true);
    for (let current = 0; current < SUET_HOLDS.length; current++) {
      const seen = new Set<number>();
      for (let r = 0; r < 1; r += 0.01) {
        const next = nextSuetHold(current, r);
        expect(next).not.toBe(current);
        seen.add(next);
        expect(nextSuetHold(current, r, true)).not.toBe(current);
      }
      expect(seen.size).toBe(SUET_HOLDS.length - 1);
    }
    expect(nextSuetHold(0, 0.999)).toBeLessThan(SUET_HOLDS.length);
  });
});

describe("special visitors (#759)", () => {
  const NOW = 1_800_000_000;
  const DAY = 86400;
  const entry = (sci: string, over: Partial<RosterEntry>): RosterEntry => ({
    species_sci: sci,
    species_common: sci,
    first_ts: NOW - 200 * DAY,
    first_source: "yard",
    first_clip: `${sci}-first.wav`,
    visits: 400,
    today: 0,
    week: 0,
    last_ts: NOW - 3600,
    ...over,
  });
  const heard = (sci: string, ts: number, clip: string): BirdEvent => ({
    ts,
    source: "yard",
    kind: "detection",
    species_sci: sci,
    species_common: sci,
    confidence: 0.8,
    clip,
    wind_suspect: false,
    rms: null,
  });
  const regular = entry("Regular", {});

  it("offers a species first heard this week as a new bird, on its first clip", () => {
    const out = specialVisits([regular, entry("Lifer", { first_ts: NOW - 2 * DAY, visits: 1, last_ts: NOW - 2 * DAY })], [], NOW);
    expect(out).toHaveLength(1);
    expect(out[0].kind).toBe("new");
    expect(out[0].event).toMatchObject({ ts: NOW - 2 * DAY, clip: "Lifer-first.wav", species_sci: "Lifer" });
    expect(specialLabel(out[0].kind)).toBe("New bird");
    expect(specialReason(out[0])).toBe("First time heard here");
  });

  it("offers a lone night visit by a seldom-heard bird as a rare visitor", () => {
    const owl = entry("Owl", { first_ts: NOW - 90 * DAY, visits: 3, last_ts: NOW - 9 * 3600, best_clip: "Owl-best.wav" });
    const out = specialVisits([regular, owl], [], NOW);
    expect(out.map((v) => [v.kind, v.event.ts, v.event.clip])).toEqual([["rare", NOW - 9 * 3600, "Owl-best.wav"]]);
    expect(specialReason(out[0])).toBe("Only its 3rd visit ever");
    expect(specialLabel("rare")).toBe("Rare visitor");
  });

  it("takes a rare bird's latest visit from the record when it is there", () => {
    const owl = entry("Owl", { first_ts: NOW - 90 * DAY, visits: 3, last_ts: NOW - 9 * 3600 });
    const record = [heard("Owl", NOW - 9 * 3600, "old.wav"), heard("Owl", NOW - 8 * 3600, "night.wav"), heard("Regular", NOW - 600, "r.wav")];
    expect(specialVisits([regular, owl], record, NOW)[0].event.clip).toBe("night.wav");
  });

  it("leaves out regulars, old visits, and rare birds on a young record", () => {
    const stale = entry("Stale", { first_ts: NOW - 90 * DAY, visits: 2, last_ts: NOW - 8 * DAY });
    const often = entry("Often", { first_ts: NOW - 90 * DAY, visits: 6, last_ts: NOW - 3600 });
    expect(specialVisits([regular, stale, often], [], NOW)).toEqual([]);
    // A record ten days old has every bird at a few visits: none is rare yet.
    const young = [
      entry("A", { first_ts: NOW - 10 * DAY, visits: 2, last_ts: NOW - 3600 }),
      entry("B", { first_ts: NOW - 9 * DAY, visits: 40, last_ts: NOW - 3600 }),
    ];
    expect(specialVisits(young, [], NOW)).toEqual([]);
  });

  it("holds a bird back while it is still at the feeder", () => {
    const lifer = entry("Lifer", { first_ts: NOW - 60, visits: 1, last_ts: NOW - 60 });
    expect(specialVisits([regular, lifer], [], NOW)).toEqual([]);
    expect(specialVisits([regular, lifer], [], NOW + 600)).toHaveLength(1);
  });

  it("offers the newest few, newest first, and none past the window", () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      entry(`Lifer${i}`, { first_ts: NOW - (i + 1) * DAY, visits: 1, last_ts: NOW - (i + 1) * DAY }),
    );
    const out = specialVisits([regular, ...many], [], NOW);
    expect(out.map((v) => v.event.species_sci)).toEqual(["Lifer0", "Lifer1", "Lifer2", "Lifer3"]);
    expect(out).toHaveLength(SPECIAL_MAX);
    const gone = entry("Gone", { first_ts: NOW - SPECIAL_WINDOW_S - 60, visits: 1, last_ts: NOW - SPECIAL_WINDOW_S - 60 });
    expect(specialVisits([regular, gone], [], NOW)).toEqual([]);
  });

  it("replays as a period of one", () => {
    const [v] = specialVisits([regular, entry("Lifer", { first_ts: NOW - DAY, visits: 1 })], [], NOW);
    const period = specialPeriod(v);
    expect(period.events).toEqual([v.event]);
    expect(replayCues(period)).toHaveLength(1);
  });
});

describe("the swinging cage (#768) and falling seeds (#767)", () => {
  it("hangs still until it is pushed", () => {
    const still = swingStep({ angle: 0, vel: 0 }, 1);
    expect(still.angle).toBe(0);
    expect(still.vel).toBe(0);
  });

  it("swings both ways after a push and settles within a few seconds", () => {
    let s = { angle: 0, vel: 0.6 };
    let high = 0;
    let low = 0;
    for (let i = 0; i < 60; i++) {
      s = swingStep(s, 1 / 60);
      high = Math.max(high, s.angle);
      low = Math.min(low, s.angle);
    }
    expect(high).toBeGreaterThan(0.08);
    expect(high).toBeLessThan(0.2);
    expect(low).toBeLessThan(-0.02);
    for (let i = 0; i < 60 * 7; i++) s = swingStep(s, 1 / 60);
    expect(Math.abs(s.angle)).toBeLessThan(0.005);
    expect(Math.abs(s.vel)).toBeLessThan(0.02);
  });

  it("never swings past its limit, and survives a long frame", () => {
    let s = { angle: 0, vel: 50 };
    for (let i = 0; i < 30; i++) {
      s = swingStep(s, 1 / 60);
      expect(Math.abs(s.angle)).toBeLessThanOrEqual(SWING_MAX);
    }
    const late = swingStep({ angle: 0.1, vel: 0 }, 5);
    expect(Number.isFinite(late.angle)).toBe(true);
    expect(Math.abs(late.angle)).toBeLessThanOrEqual(0.1);
  });

  it("leans with the wind", () => {
    let s = { angle: 0, vel: 0 };
    for (let i = 0; i < 60 * 10; i++) s = swingStep(s, 1 / 60, 0.1);
    expect(s.angle).toBeCloseTo(0.1, 2);
  });

  it("keeps swinging while something shoves it, and settles once it stops (#806)", () => {
    let s = { angle: 0, vel: 0 };
    let most = 0;
    for (let i = 0; i < 60 * 10; i++) {
      s = swingStep(s, 1 / 60, 0, 0.5 * Math.sin((i / 60) * 4));
      if (i > 60 * 5) most = Math.max(most, Math.abs(s.angle));
    }
    expect(most).toBeGreaterThan(0.05);
    for (let i = 0; i < 60 * 8; i++) s = swingStep(s, 1 / 60);
    expect(Math.abs(s.angle)).toBeLessThan(0.005);
  });

  it("drops a knocked seed in an arc: up a little, then down", () => {
    const from = { x: 1, y: 3, z: 0.2 };
    const vel = { x: 0.3, y: 0.9, z: 1 };
    expect(seedFlight(from, vel, 0)).toEqual(from);
    expect(seedFlight(from, vel, 0.1).y).toBeGreaterThan(3);
    const later = seedFlight(from, vel, 1);
    expect(later.y).toBeCloseTo(3 + 0.9 - SEED_GRAVITY / 2);
    expect(later.x).toBeCloseTo(1.3);
    expect(later.z).toBeCloseTo(1.2);
    expect(SEED_KNOCK_CHANCE).toBeGreaterThan(0);
    expect(SEED_KNOCK_CHANCE).toBeLessThan(0.5);
  });
});

describe("taps on the scenery (#769, #770)", () => {
  it("pushes the cage away from the finger, and by the toss of a coin on its middle", () => {
    expect(tapPush(-0.2, 0, 0)).toBeGreaterThan(0);
    expect(tapPush(0.2, 0, 0)).toBeLessThan(0);
    expect(tapPush(0, 0.5, 0.1)).toBeLessThan(0);
    expect(tapPush(0, 0.5, 0.9)).toBeGreaterThan(0);
    expect(Math.abs(tapPush(0.2, 0, 0))).toBeCloseTo(TAP_PUSH.min);
    expect(Math.abs(tapPush(0.2, 0.999, 0))).toBeLessThan(TAP_PUSH.min + TAP_PUSH.more);
  });

  it("shakes a bird off with some taps and not others, and never whips the cage", () => {
    expect(Math.abs(tapPush(0.2, 0, 0))).toBeLessThan(TAP_PUSH_BIG);
    expect(Math.abs(tapPush(0.2, 0.95, 0))).toBeGreaterThanOrEqual(TAP_PUSH_BIG);
    let s = { angle: 0, vel: tapPush(0.2, 0.999, 0) };
    for (let i = 0; i < 120; i++) {
      s = swingStep(s, 1 / 60);
      expect(Math.abs(s.angle)).toBeLessThanOrEqual(SWING_MAX);
    }
  });

  it("builds the thermometer's snow back slowly, sooner while it snows", () => {
    expect(snowBack(0, false)).toBe(0);
    expect(snowBack(10, false)).toBe(0);
    expect(snowBack(SNOW_BACK_S.fair / 2, false)).toBeGreaterThan(0.3);
    expect(snowBack(SNOW_BACK_S.fair / 2, false)).toBeLessThan(0.6);
    expect(snowBack(SNOW_BACK_S.fair, false)).toBe(1);
    expect(snowBack(9999, false)).toBe(1);
    expect(snowBack(SNOW_BACK_S.snowing, true)).toBe(1);
    expect(snowBack(60, true)).toBeGreaterThan(snowBack(60, false));
  });
});

describe("filling a quiet spell", () => {
  it("waits six to twelve seconds of silence", () => {
    expect(fillerGapMs(0)).toBe(6000);
    expect(fillerGapMs(1)).toBe(12000);
  });
  it("is a little softer than a real song", () => {
    expect(FILL_LEVEL).toBeLessThan(1);
    expect(FILL_LEVEL).toBeGreaterThan(0.8);
  });
  it("picks nobody when nobody can", () => {
    expect(fillerPick([], null, 0.5)).toBeNull();
  });
  it("does not pick the same bird twice running when another can", () => {
    for (const r of [0, 0.3, 0.6, 0.999, 1]) expect(fillerPick(["a", "b"], "a", r)).toBe("b");
  });
  it("lets a lone bird fill again", () => {
    expect(fillerPick(["a"], "a", 0.7)).toBe("a");
  });
  it("spreads over the birds able to", () => {
    expect(fillerPick(["a", "b", "c"], null, 0)).toBe("a");
    expect(fillerPick(["a", "b", "c"], null, 0.99)).toBe("c");
  });
});

describe("a noisy clip's volume", () => {
  // An envelope of `n` frames: background everywhere, notes on a tenth of them.
  const envelope = (background: number, note: number, n = 900) =>
    Float32Array.from({ length: n }, (_, i) => (i % 10 === 0 ? note : background));

  it("measures the background beside the notes", () => {
    expect(backgroundRatio(envelope(0.001, 0.1))).toBeCloseTo(0.01, 3);
    expect(backgroundRatio(envelope(0.007, 0.1))).toBeCloseTo(0.07, 3);
    expect(backgroundRatio(new Float32Array(100))).toBe(0);
    expect(backgroundRatio(new Float32Array(0))).toBe(0);
  });
  it("dips fully between the notes of a clean clip", () => {
    expect(gainFloorFor(0.01)).toBe(GAIN_DEFAULTS.floor);
    expect(gainFloorFor(CLEAN_RATIO)).toBe(GAIN_DEFAULTS.floor);
  });
  it("stays nearly steady on a noisy clip", () => {
    expect(gainFloorFor(NOISY_RATIO)).toBeCloseTo(NOISY_FLOOR, 6);
    expect(gainFloorFor(0.09)).toBeCloseTo(NOISY_FLOOR, 6);
    expect(gainFloorFor(1)).toBeCloseTo(NOISY_FLOOR, 6);
  });
  it("moves smoothly between the two", () => {
    const mid = gainFloorFor((CLEAN_RATIO + NOISY_RATIO) / 2);
    expect(mid).toBeGreaterThan(GAIN_DEFAULTS.floor);
    expect(mid).toBeLessThan(NOISY_FLOOR);
  });
  it("leaves the curve of a noisy clip with little swing between notes", () => {
    const track = Float32Array.from({ length: 600 }, (_, i) => (i >= 200 && i < 260 ? 1 : 0));
    const clean = clipGainCurve(track);
    const noisy = clipGainCurve(track, undefined, { floor: gainFloorFor(0.08) });
    expect(clean[230] / clean[450]).toBeGreaterThan(5);
    expect(noisy[230] / noisy[450]).toBeLessThan(1.3);
  });
});

describe("a conversation between birds", () => {
  it("needs two or three birds, all settled", () => {
    expect(chatOpens(1, 1, Infinity, 0)).toBe(false);
    expect(chatOpens(2, 2, Infinity, 0)).toBe(true);
    expect(chatOpens(3, 3, Infinity, 0)).toBe(true);
    expect(chatOpens(4, 4, Infinity, 0)).toBe(false);
    expect(chatOpens(3, 2, Infinity, 0)).toBe(false);
  });
  it("is occasional", () => {
    expect(chatOpens(2, 2, Infinity, CHAT_CHANCE - 0.01)).toBe(true);
    expect(chatOpens(2, 2, Infinity, CHAT_CHANCE)).toBe(false);
    expect(chatOpens(2, 2, CHAT_REST_MS - 1, 0)).toBe(false);
    expect(CHAT_CHANCE).toBeLessThanOrEqual(0.3);
  });
  it("always opens with the demo switch, after a short rest", () => {
    expect(chatOpens(2, 2, CHAT_DEMO_REST_MS, 0.99, true)).toBe(true);
    expect(chatOpens(2, 2, CHAT_DEMO_REST_MS - 1, 0, true)).toBe(false);
    expect(chatOpens(4, 4, Infinity, 0, true)).toBe(false);
  });
  it("goes back and forth two or three times", () => {
    expect(chatReplies(0)).toBe(2);
    expect(chatReplies(0.99)).toBe(3);
    expect(chatReplies(1)).toBe(3);
  });
  it("pauses a beat before each answer", () => {
    expect(chatPauseMs(0)).toBe(600);
    expect(chatPauseMs(1)).toBe(1500);
  });
  it("alternates between two birds", () => {
    expect(chatNext(["a", "b"], ["a"])).toBe("b");
    expect(chatNext(["a", "b"], ["a", "b"])).toBe("a");
  });
  it("goes round three birds", () => {
    expect(chatNext(["a", "b", "c"], ["a"])).toBe("b");
    expect(chatNext(["a", "b", "c"], ["a", "b"])).toBe("c");
    expect(chatNext(["a", "b", "c"], ["a", "b", "c"])).toBe("a");
  });
  it("has nobody to answer a lone bird", () => {
    expect(chatNext(["a"], ["a"])).toBeNull();
  });
});

describe("zooming the scene with the wheel (#831)", () => {
  const aspect = 16 / 9;
  const layout = perchLayout(aspect);
  const whole = sceneFrame(layout, [], aspect);
  const close = focusFrame(layout, 0, aspect, 1, 0.25);

  it("steps out and in evenly, within its limits", () => {
    const max = lookZoomMax(close, whole);
    const out = lookWheel(1, 100, max);
    expect(out).toBeGreaterThan(1);
    expect(lookWheel(out, -100, max)).toBeCloseTo(1);
    expect(lookWheel(1, 1e6, max)).toBe(max);
    expect(lookWheel(1, -1e6, max)).toBe(LOOK_ZOOM_MIN);
  });

  it("lets a close-up pull back past the whole feeder, and a wide view no further", () => {
    expect(lookZoomMax(close, whole)).toBeCloseTo((whole.halfH * LOOK_ZOOM_REACH) / close.halfH);
    expect(lookZoomMax(whole, whole)).toBeCloseTo(LOOK_ZOOM_REACH);
    const wider = { ...whole, halfH: whole.halfH * 2, halfW: whole.halfW * 2 };
    expect(lookZoomMax(wider, whole)).toBe(1);
  });

  it("pulls a close-up back to the feeder, not to the sky beside the bird", () => {
    expect(lookFrame(close, whole, 1, aspect)).toEqual({ ...close, halfW: close.halfH * aspect });
    const back = lookFrame(close, whole, whole.halfH / close.halfH, aspect);
    expect(back.cx).toBeCloseTo(whole.cx);
    expect(back.cy).toBeCloseTo(whole.cy);
    expect(back.halfH).toBeCloseTo(whole.halfH);
    // Halfway out, the middle is on its way.
    const half = lookFrame(close, whole, (1 + whole.halfH / close.halfH) / 2, aspect);
    expect(Math.abs(half.cx - whole.cx)).toBeLessThan(Math.abs(close.cx - whole.cx));
    expect(Math.abs(half.cx - whole.cx)).toBeGreaterThan(0);
  });

  it("zooms toward the cursor, keeping the point under it still (#837)", () => {
    // Cursor at the right, a third of the way up from the middle.
    const ux = 0.8;
    const uy = 0.3;
    const under = { x: whole.cx + ux * whole.halfW, y: whole.cy + uy * whole.halfH };
    for (const zoom of [0.6, 0.8, 1.3]) {
      const next = lookFrame(whole, whole, zoom, aspect);
      const pan = lookPan(whole, aspect, ux, uy, next);
      const f = lookFrame(whole, whole, zoom, aspect, pan);
      if (zoom < 1) {
        expect(f.cx + ux * f.halfW).toBeCloseTo(under.x);
        expect(f.cy + uy * f.halfH).toBeCloseTo(under.y);
        expect(f.cx).toBeGreaterThan(whole.cx);
      }
      // Never off the scene: inside the furthest the wheel can see.
      expect(f.cx + f.halfW).toBeLessThanOrEqual(whole.cx + whole.halfW * LOOK_ZOOM_REACH + 1e-9);
    }
    // The cursor in the middle is the plain zoom.
    const next = lookFrame(whole, whole, 0.6, aspect);
    expect(lookPan(whole, aspect, 0, 0, next)).toEqual({ x: 0, y: 0 });
  });

  it("closes in on the same middle", () => {
    const near = lookFrame(whole, whole, 0.5, aspect);
    expect(near.cx).toBe(whole.cx);
    expect(near.cy).toBe(whole.cy);
    expect(near.halfH).toBeCloseTo(whole.halfH / 2);
    expect(near.halfW).toBeCloseTo(near.halfH * aspect);
  });
});

describe("names that would sit on each other (#832)", () => {
  const box = (x: number, w = 200, up = false) => ({ x, y: 400, w, h: 20, up });

  it("leaves names that are clear of each other where they are", () => {
    expect(stackLabels([box(100), box(400), box(700)])).toEqual([0, 0, 0]);
  });

  it("staggers three long names on one shelf, the middle one a row down", () => {
    // As on Todd's screen: nuthatch, woodpecker and chickadee side by side.
    const shift = stackLabels([box(300, 260), box(100, 260), box(500, 260)]);
    expect(shift[1]).toBe(0);
    expect(shift[0]).toBe(20 + LABEL_GAP);
    expect(shift[2]).toBe(0);
  });

  it("lifts a ground bird's name, which hangs over its head", () => {
    expect(stackLabels([box(100, 200, true), box(150, 200, true)])).toEqual([0, -(20 + LABEL_GAP)]);
  });

  it("gives up rather than send a name far from its bird", () => {
    const shift = stackLabels(Array.from({ length: 6 }, () => box(100)));
    expect(Math.max(...shift.map(Math.abs))).toBeLessThanOrEqual(3 * (20 + LABEL_GAP));
    expect(shift.filter((d) => d === 0).length).toBe(3);
  });
});

describe("speciesWithoutLooks (#829)", () => {
  it("lists heard species with no look, once each, by common name", () => {
    const dressed = LOOK_ENTRIES[0].species_sci;
    expect(
      speciesWithoutLooks([
        { species_sci: dressed, species_common: "Has a look" },
        { species_sci: "Zz vagrantus", species_common: "Zebra Vagrant" },
        { species_sci: "Aa migrans", species_common: null },
        { species_sci: "Zz vagrantus", species_common: "Zebra Vagrant" },
        { species_sci: " ", species_common: "nobody" },
        { species_sci: "Bb passerus", species_common: "Atlantic Passer" },
      ]),
    ).toEqual([
      { species_sci: "Aa migrans", species_common: "Aa migrans" },
      { species_sci: "Bb passerus", species_common: "Atlantic Passer" },
      { species_sci: "Zz vagrantus", species_common: "Zebra Vagrant" },
    ]);
  });

  it("is empty when every heard bird has a look", () => {
    expect(speciesWithoutLooks(LOOK_ENTRIES.map((e) => ({ species_sci: e.species_sci, species_common: e.species_common })))).toEqual([]);
  });
});

describe("a bird eats between two songs (#841)", () => {
  const idle = { pecking: false, fed: true, sinceSongS: 0, attending: false, force: false };

  it("lets a fed bird sing, but never cuts a bout short", () => {
    expect(songMayStart(idle)).toBe(true);
    expect(songMayStart({ ...idle, pecking: true })).toBe(false);
  });

  it("holds a bird that has just sung until it has eaten", () => {
    expect(songMayStart({ ...idle, fed: false, sinceSongS: 1 })).toBe(false);
    expect(songMayStart({ ...idle, fed: true, sinceSongS: 1 })).toBe(true);
  });

  it("never leaves a bird mute for long if it cannot get to the seed", () => {
    expect(songMayStart({ ...idle, fed: false, sinceSongS: UNFED_SONG_S })).toBe(true);
  });

  it("sings at once for the viewer and in a conversation", () => {
    const busy = { ...idle, pecking: true, fed: false };
    expect(songMayStart({ ...busy, force: true })).toBe(true);
    expect(songMayStart({ ...busy, attending: true })).toBe(true);
  });

  it("fits a whole bout between replay cues", () => {
    // Back to the seed and through the longest bout before the next cue
    // at the shortest replay gap, with a fresh song's wait to spare.
    const longest = AFTER_SONG_PECK_S.min + AFTER_SONG_PECK_S.more + peckBoutS(4);
    expect(longest * 1000).toBeLessThan(REPLAY_DEFAULTS.minGapMs + FRESH_SONG_MS + 1500);
    expect(longest).toBeLessThan(UNFED_SONG_S);
  });
});

describe("overheadExit (#848)", () => {
  const rng = (seed: number) => () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const bez = (a: number, b: number, c: number, u: number) =>
    (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;

  it("is a real share of departures, not most of them", () => {
    expect(OVERHEAD_EXIT_SHARE).toBeGreaterThan(0.15);
    expect(OVERHEAD_EXIT_SHARE).toBeLessThan(0.5);
  });

  it("ends just above and behind the viewer, nearly in line", () => {
    for (let i = 1; i < 200; i++) {
      const { toFromEye } = overheadExit({ x: 0.8, y: 1.2, z: 0 }, { x: 0, y: 1, z: 8 }, rng(i));
      expect(toFromEye.z).toBeGreaterThan(0);
      expect(toFromEye.y).toBeGreaterThanOrEqual(0.3);
      expect(toFromEye.y).toBeLessThanOrEqual(0.6);
      expect(Math.abs(toFromEye.x)).toBeLessThanOrEqual(0.4);
    }
  });

  it("comes on toward the viewer the whole way and leaves over the top edge", () => {
    const tanHalf = Math.tan((13 * Math.PI) / 180);
    for (const [perch, eye] of [
      [{ x: -1.1, y: 0.6, z: 0 }, { x: 0, y: 1.2, z: 13 }],
      [{ x: 0.6, y: 1.8, z: 0 }, { x: 0.6, y: 1.8, z: 3.5 }],
    ]) {
      for (let i = 1; i < 50; i++) {
        const { ctrl, toFromEye } = overheadExit(perch, eye, rng(i));
        const to = { x: eye.x + toFromEye.x, y: eye.y + toFromEye.y, z: eye.z + toFromEye.z };
        let lastZ = -Infinity;
        let exitedTop = false;
        for (let u = 0; u <= 1; u += 0.01) {
          const z = bez(perch.z, ctrl.z, to.z, u);
          const y = bez(perch.y, ctrl.y, to.y, u);
          expect(z).toBeGreaterThan(lastZ);
          lastZ = z;
          const ahead = eye.z - z;
          // Never through the camera: above the eye line by the time it is close.
          if (ahead < 0.5 && ahead > -0.5) expect(y - eye.y).toBeGreaterThan(0.15);
          if (ahead > 0.2 && (y - eye.y) / ahead > tanHalf) exitedTop = true;
        }
        expect(exitedTop).toBe(true);
      }
    }
  });
});

describe("the frame over the buttons (#860)", () => {
  const frame = { cx: 0.3, cy: 1.2, halfH: 1, halfW: 1.6 };

  it("keeps the top and puts the old bottom where the buttons start", () => {
    const share = 0.12;
    const out = overFloor(frame, share, 1.6);
    expect(out.cy + out.halfH).toBeCloseTo(frame.cy + frame.halfH);
    // The old bottom, as a share of the new frame's height from its bottom.
    const oldBottom = frame.cy - frame.halfH;
    expect((oldBottom - (out.cy - out.halfH)) / (2 * out.halfH)).toBeCloseTo(share);
    expect(out.halfW).toBeCloseTo(out.halfH * 1.6);
    expect(out.cx).toBe(frame.cx);
  });

  it("leaves the frame alone with no buttons", () => {
    expect(overFloor(frame, 0, 1.6)).toBe(frame);
  });
});
