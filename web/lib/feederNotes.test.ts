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
        note({ id: 1 }),
        note({ id: 2, kind: "moves", text: "Fan the tail\nand flap", station: "kestrel", ts: 2000 }),
        note({ id: 3, status: "fixed" }),
      ],
      "Dec 18, 2026",
    );
    expect(text).toBe(
      [
        "Feeder touch-up notes, Dec 18, 2026: 2 open notes on 1 species.",
        "Work only on these species. Mark each note fixed with the PR once it merges.",
        "",
        "## Wild Turkey (Meleagris gallopavo)",
        "Looks:",
        "- [#1] ORCHID: Tail fan needs more detail",
        "Moves:",
        "- [#2] KESTREL: Fan the tail and flap",
      ].join("\n"),
    );
  });
});

describe("waitingText", () => {
  it("counts", () => {
    expect(waitingText(0)).toBeNull();
    expect(waitingText(1)).toBe("1 note waiting");
    expect(waitingText(3)).toBe("3 notes waiting");
  });
});
