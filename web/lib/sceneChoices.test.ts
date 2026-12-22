import { describe, expect, it } from "vitest";
import { directScene, type SceneBird } from "./feederDirector";
import { DOWNY, FLICKER, LOOK_ENTRIES, PILEATED } from "./feederSpecies";
import { birdsForSeason, sceneChoices, selectedChoices, toggleChoice } from "./sceneChoices";

const bird = (sci: string, common: string): SceneBird => ({ sci, common, clips: [] });
const downy = bird(DOWNY, "Downy Woodpecker");
const flicker = bird(FLICKER, "Northern Flicker");
const jay = bird("Cyanocitta cristata", "Blue Jay");
const mallard = bird("Anas platyrhynchos", "Mallard");
const turkey = bird("Meleagris gallopavo", "Wild Turkey");
const song = bird("Melospiza melodia", "Song Sparrow");
const tree = bird("Spizelloides arborea", "American Tree Sparrow");
const field = bird("Spizella pusilla", "Field Sparrow");

describe("My scenes bird choices", () => {
  it("uses one tile at the first member's rank and keeps icons out of the cast", () => {
    const pool = [downy, jay, mallard, flicker];
    const choices = sceneChoices(pool);
    expect(choices).toEqual([
      { common: "Woodpeckers", icon: PILEATED, members: [DOWNY, FLICKER] },
      { common: jay.common, icon: jay.sci, members: [jay.sci] },
      { common: "Ground birds", icon: turkey.sci, members: [mallard.sci] },
    ]);
    const birds = toggleChoice(toggleChoice([], choices[0]), choices[2]);
    const track = directScene({ season: "spring", weather: "clear", time: "morning", seed: 2, birds }, pool);
    expect(new Set(track.cues.map(c => c.event.species_sci))).toEqual(new Set([DOWNY, FLICKER, mallard.sci]));
  });

  it("gives hawks and eagles distinct tiles and leaves other flyovers alone", () => {
    const choices = sceneChoices([
      bird("Buteo jamaicensis", "Red-tailed Hawk"), bird("Chordeiles minor", "Common Nighthawk"),
      bird("Haliaeetus leucocephalus", "Bald Eagle"), bird("Accipiter cooperii", "Cooper’s Hawk"),
      bird("Aquila chrysaetos", "Golden Eagle"), bird("Cathartes aura", "Turkey Vulture"),
    ]);
    expect(choices.map(c => c.common)).toEqual(["Hawks", "Common Nighthawk", "Eagles", "Turkey Vulture"]);
    expect(choices.map(c => c.members.length)).toEqual([2, 1, 2, 1]);
  });

  it("counts checked groups once in selection order, even for partial older saves", () => {
    const choices = sceneChoices([jay, song, field, tree]);
    const saved = [field.sci, jay.sci, tree.sci];
    expect(selectedChoices(choices, saved).map(c => c.common)).toEqual(["Sparrows", jay.common]);
    const off = toggleChoice(saved, choices[1]);
    expect(off).toEqual([jay.sci]);
    expect(toggleChoice(off, choices[1])).toEqual([jay.sci, song.sci, field.sci, tree.sci]);
    expect(saved).toEqual([field.sci, jay.sci, tree.sci]);
  });

  it("follows fully chosen groups across seasons, preserving partial casts and removing unavailable birds", () => {
    const winter = [tree, song, jay];
    const summer = [song, field];
    expect(birdsForSeason(winter, [tree.sci, song.sci, jay.sci], summer)).toEqual([song.sci, field.sci]);
    expect(birdsForSeason(winter, [song.sci], summer)).toEqual([song.sci]);
    expect(birdsForSeason([tree], [tree.sci], summer)).toEqual([song.sci, field.sci]);
    expect(birdsForSeason(winter, [], summer)).toEqual([]);
  });

  it("keeps every model available through one unambiguous tile", () => {
    const pool = LOOK_ENTRIES.map(b => bird(b.species_sci, b.species_common));
    const choices = sceneChoices(pool);
    expect(choices.flatMap(c => c.members).sort()).toEqual(pool.map(b => b.sci).sort());
    expect(new Set(choices.map(c => c.icon)).size).toBe(choices.length);
    expect(choices.find(c => c.common === "Woodpeckers")?.members).toContain("Sphyrapicus varius");
    expect(choices.find(c => c.common === "Ground birds")?.members).toEqual(
      expect.arrayContaining([turkey.sci, mallard.sci, "Phasianus colchicus"]),
    );
  });
});
