import { expireBirds, hearBird, isGround, PERCHES, type FeederBird, type FeederStep } from "./feeder";
import type { CritterKind } from "./feederCritter";
import type { Scene, SceneTrack } from "./feederDirector";
import { flyKind } from "./feederSpecies";
import { daylight, skyAtHour } from "./feederSky";
import { sampleWeather, type SceneWeather } from "./feederWeather";
import { madeUpTempF, SEASON_DAYS } from "./feederYard";

export function sceneLight(scene: Scene) {
  const day = SEASON_DAYS[scene.season];
  const sun = daylight(day);
  const hours = { morning: sun.rise + 2, afternoon: 14, evening: sun.set + 0.25, night: 23 };
  return { day, sky: skyAtHour(hours[scene.time], day) };
}

export function sceneConditions(scene: Scene, outside: SceneWeather): SceneWeather {
  const w = scene.weather === "outside" ? outside : sampleWeather(scene.weather);
  if (scene.season === "winter") return w;
  return {
    ...w,
    falling: w.falling === "snow" ? "rain" : w.falling,
    tempF: madeUpTempF(SEASON_DAYS[scene.season], w.cloud > 0.5 || w.haze > 0.5),
  };
}

type SceneStep = FeederStep & { critter?: SceneTrack["critters"][number] };
type StageState = { dark: boolean; visiting: boolean; groundBirds: number; loaded: CritterKind[] };

// Allow a few ticks for a model to load, but never replay missed visits.
const CRITTER_WINDOW_MS = 2000;

/** The scene runs on its own clock. Reuse the feeder's presence and seating
 * rules, with stable visit stamps for plumage and flight. A sleeping tab
 * resumes in the current gathering without playing missed visits in a burst. */
export function scenePlayer(track: SceneTrack, seed: number) {
  let lap = 0;
  let next = 0;
  let nextCritter = 0;
  let cast: FeederBird[] = [];
  return (elapsedMs: number, stage?: StageState): SceneStep => {
    if (!track.durationMs) return { birds: [], changes: [] };
    const cycle = Math.floor(elapsedMs / track.durationMs);
    const offset = elapsedMs % track.durationMs;
    const now = seed + offset / 1000;
    const step: SceneStep = expireBirds(cast, cycle === lap ? now : Infinity, track.presentS);
    if (cycle !== lap) {
      lap = cycle;
      next = 0;
      nextCritter = 0;
    }
    while (next < track.cues.length && track.cues[next].atMs <= offset) {
      const { atMs, event } = track.cues[next++];
      // On waking, skip missed crossings instead of launching them all
      // together. In normal playback even paired passes start seconds apart.
      if (flyKind(event.species_sci) && track.cues[next]?.atMs <= offset) continue;
      if (offset - atMs >= track.presentS * 1000) continue;
      // The director reserves the seventh place for the suet cage.
      const arrival = hearBird(step.birds, { ...event, ts: seed + atMs / 1000 }, PERCHES + 1);
      step.birds = arrival.birds;
      step.changes.push(...arrival.changes);
    }
    cast = step.birds;
    while (nextCritter < track.critters.length && track.critters[nextCritter].atMs <= offset) {
      const visit = track.critters[nextCritter];
      if (offset - visit.atMs <= CRITTER_WINDOW_MS && !stage?.dark) {
        // Check both the stage and this tick's cast. A turkey may be
        // walking in now, or still leaving the previous gathering.
        if (stage?.visiting || stage?.groundBirds || cast.some((b) => isGround(b.perch))) break;
        if (stage && !visit.calls.every((call) => stage.loaded.includes(call.kind))) break;
        step.critter = visit;
      }
      nextCritter++;
    }
    return step;
  };
}
