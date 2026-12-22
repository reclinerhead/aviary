import { flyKind, groundKind, suetAppeal } from "./feederSpecies";
import { isSingleGroup } from "./sceneChoices";
import { SEASON_NAMES, type SeasonName } from "./feederYard";
import { GROUND_SPOTS, PERCHES, type ReplayCue } from "./feeder";
import { critterCast, type CritterCall } from "./feederCritter";

export type SceneTime = "morning" | "afternoon" | "evening" | "night";
export type SceneWeather = "clear" | "cloudy" | "rain" | "snow" | "outside";
export type Scene = { season: SeasonName; time: SceneTime; weather: SceneWeather; birds: string[]; seed: number; weights?: Record<string, number> };
export type SavedScene = Scene & { name: string };
export type SceneBird = {
  sci: string; common: string; clips: string[]; company?: string[];
  visits?: number; refined?: boolean; rare?: boolean;
};
export type ScenePools = Record<SeasonName, SceneBird[]>;
export type SceneCritters = { atMs: number; seed: number; calls: CritterCall[] };
export type SceneTrack = { cues: ReplayCue[]; critters: SceneCritters[]; durationMs: number; presentS: number };

// A private stream per decision, independent of the stage's animation clock.
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

// The first forty visits earn half the regular's bonus. Thousands more
// never give any one species a lock on a place. Keep an extra chance for
// the station's rare visitors and for birds with a finished model or paint.
export function sceneWeight(bird: SceneBird): number {
  const visits = bird.visits ?? 0;
  return 1 + 1.25 * visits / (visits + 40) + (bird.rare ? 0.25 : 0) + (bird.refined ? 0.35 : 0);
}

// Mixed feeding flocks, winter ground feeders and corvids. A station's
// repeated encounters add weight, but one noisy encounter never decides it.
const families = [
  ["Poecile", "Sitta", "Baeolophus", "Certhia", "Dryobates", "Regulus"],
  ["Junco", "Zonotrichia", "Spizella", "Cardinalis", "Zenaida"],
  ["Spinus", "Haemorhous", "Passer"],
  ["Corvus", "Cyanocitta"],
];

function companion(pool: SceneBird[], group: SceneBird[], random: () => number, scene?: Scene) {
  const weights = pool.map((bird) => {
    const genus = bird.sci.split(" ")[0];
    const related = group.some((other) =>
      families.some((family) => family.includes(genus) && family.includes(other.sci.split(" ")[0])),
    );
    const familiar = !scene && group.some((other) => other.company?.includes(bird.sci));
    const preference = scene?.weights?.[bird.sci] ?? sceneWeight(bird);
    return preference + (related ? 1 : 0) + (familiar ? 0.75 : 0);
  });
  let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
  return pool.find((_, i) => (draw -= weights[i]) < 0) ?? pool[0];
}

// One cage, the board, the ground and a crossing overhead. The crossing
// can itself be a flock. Only a suet eater can unlock the extra place.
const places = PERCHES + 1 + GROUND_SPOTS + 1;
function fits(group: SceneBird[], bird: SceneBird, crossings = 1) {
  if (flyKind(bird.sci)) return group.filter((b) => flyKind(b.sci)).length < crossings;
  if (groundKind(bird.sci)) return group.filter((b) => groundKind(b.sci)).length < GROUND_SPOTS;
  const feeder = group.filter((b) => !flyKind(b.sci) && !groundKind(b.sci));
  // hearBird gives the first woodpecker the cage. The others can feed
  // on the board just as they do in Live and Earlier visits.
  const cage = suetAppeal(bird.sci) || feeder.some((b) => suetAppeal(b.sci));
  return feeder.length < PERCHES + (cage ? 1 : 0);
}

/** Start with station regulars. Sometimes deal enough for a full house. */
export function pickBirds(pool: SceneBird[], seed: number): string[] {
  const random = randomFrom(seed ^ 0x51ec7);
  const group: SceneBird[] = [];
  const residents = pool.filter((b) => !flyKind(b.sci));
  if (residents.length) group.push(companion(residents, group, random));
  const target = pick([6, 6, 7, 8, places], random);
  while (group.length < target) {
    const next = pool.filter((b) => !group.includes(b) && fits(group, b));
    if (!next.length) break;
    group.push(companion(next, group, random));
  }
  return group.map((b) => b.sci);
}

export function surpriseScene(pools: ScenePools, seed: number): Scene | null {
  const random = randomFrom(seed);
  const seasons = SEASON_NAMES.filter((s) => pools[s].length);
  if (!seasons.length) return null;
  const season = pick(seasons, random);
  const time = pick<SceneTime>(["morning", "morning", "morning", "afternoon", "afternoon",
    "afternoon", "evening", "evening", "evening", "night"], random);
  const weather = pick<SceneWeather>(["clear", "clear", "cloudy", season === "winter" ? "snow" : "rain"], random);
  return { season, time, weather, birds: pickBirds(pools[season], seed), seed };
}

// One visit every few minutes, with the same solo and paired casts as a
// replay. Choose only gatherings with clear ground. Leave space at the
// seam, too, so the last visit never runs straight into the first.
function planCritters(seed: number, openings: number[], durationMs: number): SceneCritters[] {
  const random = randomFrom(seed ^ 0xc417);
  const visits: SceneCritters[] = [];
  const gap = 120_000;
  let next = Math.min(durationMs * 0.4, 60_000) * random();
  for (const atMs of openings) {
    if (atMs < next || (visits.length && durationMs + visits[0].atMs - atMs < gap)) continue;
    visits.push({ atMs, seed: Math.floor(random() * 2 ** 31), calls: critterCast(random, ["squirrel", "chipmunk"]) });
    next = atMs + gap + random() * 90_000;
  }
  return visits;
}

const passSeconds = { soar: 32, dash: 9, glide: 15, skein: 23, line: 24, flap: 17, dart: 16 };

/** A track uses relative time only. The player supplies the wall clock
 * when handing each cue to the ordinary replay path. */
export function directScene(scene: Scene, pool: SceneBird[]): SceneTrack {
  const random = randomFrom(scene.seed);
  const songs = randomFrom(scene.seed ^ 0xc0ffee);
  const byName = new Map(pool.map((b) => [b.sci, b]));
  const cast = [...new Set(scene.birds)].flatMap((name) => byName.get(name) ?? []);
  const singleGroup = isSingleGroup(cast);
  // Two solo birds can share the sky in a dedicated scene. A flock
  // already has several birds, so keep those crossings separate.
  const pairedFlights = singleGroup && cast.every(b => flyKind(b.sci)?.flock[1] === 1);
  const cues: ReplayCue[] = [];
  const openings: number[] = [];
  const presentS = 26;
  let seconds = 0;
  let remaining = [...cast];
  // Deal without replacement so even a large selection gets its turn.
  // A small cast comes back for at least six gatherings.
  for (let round = 0; cast.length && (round < 6 || remaining.length); round++) {
    if (!remaining.length) remaining = [...cast];
    const group: SceneBird[] = [];
    // Most gatherings stay small. Occasionally fill every available
    // place, even when the last deal has only a few birds left.
    const roll = random();
    const usual = roll < 0.8
      ? 2 + Math.floor(roll / 0.8 * 4)
      : 6 + Math.floor((roll - 0.8) / 0.2 * (places - 5));

    // Show the chosen group together on the first visit, up to the
    // available places. Later gatherings keep their usual variety.
    const count = singleGroup && round === 0 ? places : usual;
    const fitsHere = (bird: SceneBird) => fits(group, bird, pairedFlights ? 2 : 1);
    while (group.length < count) {
      let candidates = remaining.filter(fitsHere);
      // A weighted encore can fill a spare place, without ever bumping
      // a bird still waiting for its first turn.
      if (!candidates.length && (count >= 6 || group.length < 2)) {
        candidates = cast.filter((b) => !group.includes(b) && fitsHere(b));
      }
      if (!candidates.length) break;
      // Use current company for the initial selection only. A new
      // encounter tomorrow must not reorder yesterday’s saved track.
      const bird = companion(candidates, group, random, scene);
      group.push(bird);
      const index = remaining.indexOf(bird);
      if (index >= 0) remaining.splice(index, 1);
    }
    // Bring in a perching bird first, especially if the other is a
    // swift. A passing bird does not keep the feeder occupied.
    group.sort((a, b) => Number(!!flyKind(a.sci)) - Number(!!flyKind(b.sci)));
    const start = seconds;
    // Keep the camera on the sky during a pair of crossings.
    if (!pairedFlights && !group.some((b) => groundKind(b.sci))) openings.push((start + 6) * 1000);
    // Allow time for the last bird to land before the first departs.
    // Soaring birds stay overhead long enough to stagger their entrances.
    let spacing = group.length > 8 ? 2 : group.length > 6 || singleGroup ? 3 : 4;
    if (pairedFlights && flyKind(group[0].sci)?.style === "soar") spacing = 8;
    for (const [i, bird] of group.entries()) {
      const ts = start + i * spacing;
      const fly = flyKind(bird.sci);
      cues.push({ atMs: ts * 1000, event: {
        ts, species_sci: bird.sci, species_common: bird.common, source: "scene",
        kind: "detection", confidence: 1, wind_suspect: false, rms: null,
        clip: bird.clips.length ? pick(bird.clips, songs) : null,
      } });
      seconds = Math.max(seconds, ts + (fly ? passSeconds[fly.style] : presentS + 5));
    }
  }
  const durationMs = seconds * 1000;
  return { cues, critters: planCritters(scene.seed, openings, durationMs), durationMs, presentS };
}
