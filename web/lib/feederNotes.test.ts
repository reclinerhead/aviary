import { describe, expect, it } from "vitest";
import {
  NOTE_TEXT_MAX,
  changeSql,
  groupBySpecies,
  noteFromRow,
  noteIdFrom,
  parseNewNote,
  parseNoteChange,
  passList,
  PASS_MODEL,
  edgeFrom,
  fitWithin,
  isJpeg,
  photoUrl,
  withPhotos,
  stationLabel,
  waitingText,
  type FeederNote,
} from "./feederNotes";

const note = (over: Partial<FeederNote>): FeederNote => ({
  id: 1,
  species_sci: "Meleagris gallopavo",
  species_common: "Wild Turkey",
  kind: "looks",
  text: "Tail fan needs more detail",
  station: "orchid",
  ts: 1000,
  status: "open",
  fixed_ts: null,
  fixed_ref: null,
  photos: [],
  ...over,
});

describe("parseNewNote", () => {
  const ok = { species_sci: "Meleagris gallopavo", species_common: "Wild Turkey", kind: "moves", text: "  Fan the tail and flap  " };
  it("accepts a note and trims it", () => {
    expect(parseNewNote(ok)).toEqual({ ...ok, text: "Fan the tail and flap" });
  });
  it("keeps newlines and drops other control characters", () => {
    expect(parseNewNote({ ...ok, text: "one\r\ntwo\u0007" })?.text).toBe("one\ntwo");
  });
  it("rejects a bad kind, an empty or overlong text, or an odd name", () => {
    expect(parseNewNote({ ...ok, kind: "sounds" })).toBeNull();
    expect(parseNewNote({ ...ok, text: "   " })).toBeNull();
    expect(parseNewNote({ ...ok, text: "x".repeat(NOTE_TEXT_MAX + 1) })).toBeNull();
    expect(parseNewNote({ ...ok, text: "x".repeat(NOTE_TEXT_MAX) })).not.toBeNull();
    expect(parseNewNote({ ...ok, species_sci: "'; DROP TABLE" })).toBeNull();
    expect(parseNewNote({ ...ok, species_common: "A\nB" })).toBeNull();
    expect(parseNewNote(null)).toBeNull();
    expect(parseNewNote("text")).toBeNull();
  });
  it("accepts a subspecies name", () => {
    expect(parseNewNote({ ...ok, species_sci: "Junco hyemalis hyemalis" })).not.toBeNull();
  });
});

describe("parseNoteChange", () => {
  it("reads each field", () => {
    expect(parseNoteChange({ kind: "moves" })).toEqual({ kind: "moves" });
    expect(parseNoteChange({ text: " Bigger " })).toEqual({ text: "Bigger" });
    expect(parseNoteChange({ status: "fixed", fixed_ref: "PR 812" })).toEqual({ status: "fixed", fixed_ref: "PR 812" });
    expect(parseNoteChange({ status: "fixed", fixed_ref: "" })).toEqual({ status: "fixed", fixed_ref: null });
  });
  it("rejects bad values and empty changes", () => {
    expect(parseNoteChange({})).toBeNull();
    expect(parseNoteChange({ status: "done" })).toBeNull();
    expect(parseNoteChange({ text: "" })).toBeNull();
    expect(parseNoteChange({ kind: "looks", text: 5 })).toBeNull();
  });
});

describe("changeSql", () => {
  it("stamps fixed_ts when fixed", () => {
    expect(changeSql({ status: "fixed", fixed_ref: "PR 9" }, 50)).toEqual({
      set: "status = ?, fixed_ts = ?, fixed_ref = ?",
      values: ["fixed", 50, "PR 9"],
    });
  });
  it("forgets the fix when reopened", () => {
    expect(changeSql({ status: "open" }, 50)).toEqual({
      set: "status = ?, fixed_ts = ?, fixed_ref = NULL",
      values: ["open", null],
    });
  });
});

describe("stationLabel", () => {
  it("prefers the station id, else the hostname, lowercase", () => {
    expect(stationLabel("Kestrel", "box")).toBe("kestrel");
    expect(stationLabel(undefined, "orchid")).toBe("orchid");
    expect(stationLabel("  ", "orchid.lan")).toBe("orchid");
    expect(stationLabel(undefined, "")).toBe("aviary");
  });
});

describe("noteIdFrom", () => {
  it("takes positive integers only", () => {
    expect(noteIdFrom("12")).toBe(12);
    expect(noteIdFrom("0")).toBeNull();
    expect(noteIdFrom("1e3")).toBeNull();
    expect(noteIdFrom("-1")).toBeNull();
  });
});

describe("noteFromRow", () => {
  it("checks the kind and coerces ids", () => {
    expect(noteFromRow({ ...note({}), id: BigInt(3) })?.id).toBe(3);
    expect(noteFromRow({ ...note({}), kind: "other" })).toBeNull();
  });
});

describe("groupBySpecies", () => {
  it("puts the busiest species first, notes oldest first", () => {
    const g = groupBySpecies([
      note({ id: 1, species_sci: "Cardinalis cardinalis", species_common: "Northern Cardinal" }),
      note({ id: 2, ts: 3000 }),
      note({ id: 3, ts: 2000 }),
    ]);
    expect(g.map((x) => x.species_common)).toEqual(["Wild Turkey", "Northern Cardinal"]);
    expect(g[0].notes.map((n) => n.id)).toEqual([3, 2]);
  });
});

describe("passList", () => {
  it("lists open notes by species, looks and moves apart, credited to stations", () => {
    const text = passList(
      [
        note({ id: 1, photos: [{ id: 7, width: 800, height: 600 }] }),
        note({ id: 2, kind: "moves", text: "Fan the tail\nand flap", station: "kestrel", ts: 2000 }),
        note({ id: 3, status: "fixed" }),
        note({ id: 4, species_sci: "Cardinalis cardinalis", species_common: "Northern Cardinal", text: "Taller crest" }),
      ],
      "Dec 18, 2026",
      (sci) => (sci.startsWith("Meleagris") ? "turkey (tools/blender/gamebird.py)" : null),
    );
    expect(text).toBe(
      [
        "Feeder touch-up notes, Dec 18, 2026: 3 open notes on 2 species, with 1 reference photo.",
        "Work only on these species, never the whole flock. Mark each note fixed with the PR once it merges.",
        "",
        "Songbird looks, on orchid with aviary-web's environment (the tool reads these notes and their photos from quiz.db):",
        `python -m tools.feeder_looks --notes --model ${PASS_MODEL} --out ~/feeder-looks.json --refresh "Cardinalis cardinalis"`,
        "",
        "The photos, for code work: python -m tools.feeder_looks --note-photos ~/note-photos (on orchid).",
        "",
        "## Wild Turkey (Meleagris gallopavo) -- its own model: turkey (tools/blender/gamebird.py)",
        "Looks:",
        "- [#1] ORCHID: Tail fan needs more detail (1 photo)",
        "Moves:",
        "- [#2] KESTREL: Fan the tail and flap",
        "",
        "## Northern Cardinal (Cardinalis cardinalis)",
        "Looks:",
        "- [#4] ORCHID: Taller crest",
      ].join("\n"),
    );
  });
  it("names no command when only moves are asked for", () => {
    expect(passList([note({ kind: "moves" })], "today")).not.toContain("tools.feeder_looks");
  });
});

describe("photos", () => {
  it("attaches each note's photos, oldest first", () => {
    const [a, b] = withPhotos(
      [note({ id: 1 }), note({ id: 2 })],
      [
        { id: 9, note_id: 1, width: 10, height: 20 },
        { id: 3, note_id: 1, width: 30, height: 40 },
      ],
    );
    expect(a.photos.map((p) => p.id)).toEqual([3, 9]);
    expect(b.photos).toEqual([]);
  });
  it("knows a JPEG by its first bytes", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });
  it("shrinks to fit and never grows", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(900, 1800, 320)).toEqual({ width: 160, height: 320 });
    expect(fitWithin(200, 100, 1600)).toEqual({ width: 200, height: 100 });
  });
  it("takes a sane size from a form", () => {
    expect(edgeFrom("1600")).toBe(1600);
    expect(edgeFrom("1601")).toBeNull();
    expect(edgeFrom("0")).toBeNull();
    expect(edgeFrom(null)).toBeNull();
  });
  it("serves from the notes routes", () => {
    expect(photoUrl(4)).toBe("/aviary/notes/photos/4");
    expect(photoUrl(4, true)).toBe("/aviary/notes/photos/4?size=thumb");
  });
});

describe("waitingText", () => {
  it("counts", () => {
    expect(waitingText(0)).toBeNull();
    expect(waitingText(1)).toBe("1 note waiting");
    expect(waitingText(3)).toBe("3 notes waiting");
  });
});
