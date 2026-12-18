// The feeder's guided tour (#843): when it opens by itself, and which bird
// it brings in.

import { describe, expect, it } from "vitest";
import { TOUR_STEPS, TOUR_VERSION, tourBird, tourDue } from "./feederTour";

describe("tourDue", () => {
  it("opens once per browser", () => {
    expect(tourDue(null, false, null)).toBe(true);
    expect(tourDue(TOUR_VERSION, false, null)).toBe(false);
  });

  it("opens again when the tour's version changes", () => {
    expect(tourDue("0", false, null)).toBe(true);
  });

  it("waits to be asked in the demo", () => {
    expect(tourDue(null, true, null)).toBe(false);
    expect(tourDue(TOUR_VERSION, true, "1")).toBe(true);
  });

  it("can be forced either way", () => {
    expect(tourDue(TOUR_VERSION, false, "1")).toBe(true);
    expect(tourDue(null, false, "0")).toBe(false);
  });
});

describe("tourBird", () => {
  it("is a cardinal by default", () => {
    expect(tourBird({}).sci).toBe("Cardinalis cardinalis");
  });

  it("is a jay where the yard has heard a jay and never a cardinal", () => {
    expect(tourBird({ "Cyanocitta cristata": { visits: 4 } }).sci).toBe("Cyanocitta cristata");
    expect(tourBird({ "Cyanocitta cristata": { visits: 4 }, "Cardinalis cardinalis": { visits: 1 } }).sci).toBe(
      "Cardinalis cardinalis",
    );
  });
});

describe("TOUR_STEPS", () => {
  it("has the bird step and ends on the ? button", () => {
    expect(TOUR_STEPS.some((s) => s.mark === "bird")).toBe(true);
    expect(TOUR_STEPS[TOUR_STEPS.length - 1].mark).toBe("help");
  });
});
