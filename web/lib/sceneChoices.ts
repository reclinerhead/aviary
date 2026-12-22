import type { SceneBird } from "./feederDirector";
import { groundKind, PILEATED, suetAppeal } from "./feederSpecies";

// A group is one choice. Playback and saves keep every selected species.
export type SceneChoice = { common: string; icon: string; members: string[] };

// Use familiar names rather than grouping by the body used for rendering.
// For instance, a vulture shares the hawk body, and a junco remains a junco.
const labels = new Map([
  ["Sparrow", "Sparrows"], ["Hawk", "Hawks"], ["Eagle", "Eagles"],
  ["Warbler", "Warblers"], ["Vireo", "Vireos"], ["Wren", "Wrens"],
  ["Swallow", "Swallows"], ["Flycatcher", "Flycatchers"], ["Owl", "Owls"],
  ["Gull", "Gulls"], ["Tern", "Terns"], ["Heron", "Herons"],
  ["Goose", "Geese"], ["Swan", "Swans"], ["Sandpiper", "Sandpipers"],
  ["Thrush", "Thrushes"], ["Kinglet", "Kinglets"], ["Nuthatch", "Nuthatches"],
  ["Chickadee", "Chickadees"], ["Oriole", "Orioles"], ["Tanager", "Tanagers"],
  ["Finch", "Finches"], ["Blackbird", "Blackbirds"], ["Grebe", "Grebes"],
  ["Grosbeak", "Grosbeaks"], ["Cuckoo", "Cuckoos"], ["Vulture", "Vultures"],
]);

function groupName(bird: SceneBird) {
  if (groundKind(bird.sci)) return "Ground birds";
  // Includes the flicker and sapsucker, just like the cage rule.
  if (suetAppeal(bird.sci) === 2) return "Woodpeckers";
  return labels.get(bird.common.split(/[ -]/).at(-1) ?? "");
}

/** A cast can come from an older save with only part of a group. */
export function isSingleGroup(cast: SceneBird[]): boolean {
  if (cast.length < 2) return false;
  const label = groupName(cast[0]);
  return label !== undefined && cast.every(bird => groupName(bird) === label);
}

// These five categories have a consistent icon even when only one of
// their species is in season. The icon never adds a species to the pool.
const icons = new Map([
  ["Woodpeckers", PILEATED],
  ["Ground birds", "Meleagris gallopavo"],
  ["Sparrows", "Passer domesticus"],
  ["Hawks", "Accipiter cooperii"],
  ["Eagles", "Haliaeetus leucocephalus"],
]);

/** First occurrence keeps the group's position in the station's ranking.
 * With a selection, keep the order chosen for the controls' thumbnail strip. */
export function sceneChoices(pool: SceneBird[], birds?: string[]): SceneChoice[] {
  const groups = new Map<string, SceneChoice>();
  for (const bird of pool) {
    const label = groupName(bird);
    const key = label ?? bird.sci;
    const existing = groups.get(key);
    if (existing) {
      existing.members.push(bird.sci);
      existing.common = key;
    } else {
      const icon = label ? icons.get(label) : undefined;
      groups.set(key, {
        icon: icon ?? bird.sci, common: icon ? key : bird.common, members: [bird.sci],
      });
    }
  }
  const choices = [...groups.values()];
  return birds ? selectedChoices(choices, birds) : choices;
}

export function selectedChoices(choices: SceneChoice[], birds: string[]): SceneChoice[] {
  const bySpecies = new Map<string, SceneChoice>();
  for (const choice of choices) {
    for (const sci of choice.members) bySpecies.set(sci, choice);
  }
  return [...new Set(birds.flatMap(sci => bySpecies.get(sci) ?? []))];
}

export function toggleChoice(birds: string[], choice: SceneChoice): string[] {
  return choice.members.some(sci => birds.includes(sci))
    ? birds.filter(sci => !choice.members.includes(sci))
    : [...birds, ...choice.members];
}

/** Follow a whole group into its new season. Preserve partial selections
 * from surprises or older saves without silently adding other species. */
export function birdsForSeason(pool: SceneBird[], birds: string[], next: SceneBird[]): string[] {
  const available = new Set(next.map(b => b.sci));
  const selected = new Set(birds.filter(sci => available.has(sci)));
  const whole = new Set(sceneChoices(pool, birds)
    .filter(choice => choice.members.every(sci => birds.includes(sci)))
    .map(choice => choice.common));
  for (const bird of next) {
    const label = groupName(bird);
    if (label && whole.has(label)) selected.add(bird.sci);
  }
  return [...selected];
}
