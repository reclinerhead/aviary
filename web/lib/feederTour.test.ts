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
  const row = (sci: string, visits: number, image = true) => ({
    species_sci: sci,
    species_common: sci,
    visits,
    image_file: image ? `${sci}.jpg` : null,
  });
  const roster = (...rows: ReturnType<typeof row>[]) => Object.fromEntries(rows.map((r) => [r.species_sci, r]));

  it("is a cardinal with no record at all", () => {
    expect(tourBird({}).sci).toBe("Cardinalis cardinalis");
  });

  it("is a jay where the yard has heard a jay and never a cardinal", () => {
    expect(tourBird(roster(row("Cyanocitta cristata", 4))).sci).toBe("Cyanocitta cristata");
    expect(tourBird(roster(row("Cyanocitta cristata", 4), row("Cardinalis cardinalis", 1))).sci).toBe(
      "Cardinalis cardinalis",
    );
  });

  it("is the yard's own most-visited feeder bird with a portrait where it has heard neither", () => {
    const yard = roster(
      row("Poecile atricapillus", 40),
      row("Meleagris gallopavo", 90),
      row("Sitta carolinensis", 60, false),
    );
    expect(tourBird(yard, (sci) => sci !== "Meleagris gallopavo").sci).toBe("Poecile atricapillus");
  });
});

describe("TOUR_STEPS", () => {
  it("explains both ways to make a scene", () => {
    const step = TOUR_STEPS.find((s) => s.mark === "scenes");
    expect(step?.body.join(" ")).toMatch(/Surprise me.*Build my own/);
  });

  it("has the bird step and ends on the ? button", () => {
    expect(TOUR_STEPS.some((s) => s.mark === "bird")).toBe(true);
    expect(TOUR_STEPS[TOUR_STEPS.length - 1].mark).toBe("help");
  });
});
