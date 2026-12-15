import { describe, expect, it } from "vitest";
import { isWinterSeason } from "./season";

describe("isWinterSeason", () => {
  it("opens on December 1 and not a day sooner", () => {
    expect(isWinterSeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(isWinterSeason(new Date(2026, 11, 1, 0, 0))).toBe(true);
  });

  it("carries across the new year and closes after January 6", () => {
    expect(isWinterSeason(new Date(2026, 11, 31, 23, 59))).toBe(true);
    expect(isWinterSeason(new Date(2027, 0, 1))).toBe(true);
    expect(isWinterSeason(new Date(2027, 0, 6, 23, 59))).toBe(true);
    expect(isWinterSeason(new Date(2027, 0, 7, 0, 0))).toBe(false);
  });

  it("is off for the rest of the year", () => {
    expect(isWinterSeason(new Date(2026, 6, 4))).toBe(false);
    expect(isWinterSeason(new Date(2027, 0, 31))).toBe(false);
    expect(isWinterSeason(new Date(2027, 1, 1))).toBe(false);
  });
});
