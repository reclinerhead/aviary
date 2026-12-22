// The feeder's guided tour (#843): what a first-time visitor is shown, in
// plain words, one step at a time. The panel is components/FeederTour.tsx;
// components/FeederScene.tsx lights the part of the page each step is about
// and brings the tour's bird in. Pure, so the rules here are Vitest-covered.

import type { RosterEntry } from "./aviary";

/** What a step points at on the page, if anything. */
export type TourMark = "sound" | "watch" | "scenes" | "earlier" | "bird" | "help" | null;

export type TourStep = {
  title: string;
  /** Paragraphs, each a sentence or two. */
  body: string[];
  mark: TourMark;
  /** The page's own buttons, drawn small in the panel beside what each
   * one does, so the words and the buttons below are plainly the same. */
  rows?: { button: "live" | "earlier"; text: string }[];
  /** The words for a tall screen, where the step shares the screen with a
   * bird and its card and has room for only a line or two. */
  short?: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: "Welcome to your bird feeder",
    body: [
      "The birds you see in Live now are real birds, heard by the microphone in your yard.",
      "When a bird is heard, it comes to the feeder and stays for 5 minutes after it was last heard. Then it flies off.",
    ],
    mark: null,
  },
  {
    title: "Hear the birds sing",
    body: [
      "The sound comes on by itself with your first tap on the page. Each bird sings the very song it sang in your yard.",
      "The sound button at the top turns it off and on again. It says Sound is on while you can hear the birds.",
    ],
    mark: "sound",
  },
  {
    title: "Live now, or Earlier visits",
    body: ["Choose one of these buttons to watch birds heard in your yard."],
    rows: [
      { button: "live", text: "The birds in your yard right now." },
      {
        button: "earlier",
        text: "Quiet out there? Watch again: rare birds, birds new to your yard, and the busiest times of the last day.",
      },
    ],
    mark: "watch",
  },
  {
    // The earlier visits open beside this step and close after it, so the
    // tiles are seen, not just described.
    title: "Pick a visit to watch",
    body: [],
    short:
      "These are the earlier visits. Gold tiles are special visitors: rare birds and birds new to your yard. The others are busy times. Tap any tile to watch it.",
    mark: "earlier",
  },
  {
    title: "My scenes",
    body: [
      "Tap Surprise me for a scene that plays over and over. Or tap Build my own to choose a season, the weather and the birds.",
      "A bird arriving in your yard gets a message on screen. Your scene keeps playing until you switch away.",
    ],
    mark: "scenes",
  },
  {
    title: "Tap a bird to meet it",
    body: [
      "Birds come to the feeder and to the suet cage. Tap any of them to see it up close, with its own card.",
      "Tap Best song on the card to hear it sing.",
    ],
    short: "Tap any bird, at the feeder or the suet cage, to see its card. Best song plays its song.",
    mark: "bird",
  },
  {
    title: "Have fun exploring",
    body: [
      "A few other things in the yard like being tapped too. See what you can find!",
      "To see this tour again, tap the ? button at the top.",
    ],
    mark: "help",
  },
];

/** Where the browser remembers that the tour has been seen. Bump the
 * version to show a changed tour to everyone once more. */
export const TOUR_KEY = "aviary.feeder.tour";
export const TOUR_VERSION = "1";

/** Where the browser remembers whether the sound was left on or off. With
 * nothing stored, or "on", the page's first tap turns the sound on. */
export const SOUND_KEY = "aviary.feeder.sound";

/** Whether the tour opens by itself when the page loads. `?tour=1` always
 * shows it and `?tour=0` never does; the demo is for looking at the scene,
 * so it waits to be asked; otherwise, once per browser. */
export function tourDue(stored: string | null, demo: boolean, param: string | null): boolean {
  if (param === "1") return true;
  if (param === "0" || demo) return false;
  return stored !== TOUR_VERSION;
}

/** The bird brought in for the "tap a bird" step: a cardinal, or a blue
 * jay if the yard has heard a jay and never a cardinal. A yard that has
 * heard neither gets its own most-visited bird that perches at the feeder
 * and has a portrait, so the card it opens is full; with no record at all,
 * the cardinal. `perches` says which species sit on a shelf (not the ground
 * birds or the ones that fly over). */
export const TOUR_BIRDS: readonly { sci: string; common: string }[] = [
  { sci: "Cardinalis cardinalis", common: "Northern Cardinal" },
  { sci: "Cyanocitta cristata", common: "Blue Jay" },
];

type TourRow = Pick<RosterEntry, "species_sci" | "species_common" | "visits" | "image_file">;

export function tourBird(
  roster: Readonly<Record<string, TourRow>>,
  perches: (sci: string) => boolean = () => true,
): { sci: string; common: string } {
  const known = TOUR_BIRDS.find((b) => (roster[b.sci]?.visits ?? 0) > 0);
  if (known) return known;
  const own = Object.values(roster)
    .filter((r) => r.visits > 0 && r.image_file && perches(r.species_sci))
    .sort((a, b) => b.visits - a.visits)[0];
  return own ? { sci: own.species_sci, common: own.species_common } : TOUR_BIRDS[0];
}
