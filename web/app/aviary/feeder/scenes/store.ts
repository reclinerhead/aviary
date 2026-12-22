import { DatabaseSync } from "node:sqlite";
import { sceneWeight, type SavedScene, type ScenePools } from "../../../../lib/feederDirector";
import { SEASON_NAMES } from "../../../../lib/feederYard";

export function parseScene(input: unknown, pools?: ScenePools): SavedScene | null {
  if (!input || typeof input !== "object") return null;
  const { name, season, weather, time, birds, seed } = input as SavedScene;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 60 || /\p{Cc}/u.test(name) ||
      !SEASON_NAMES.includes(season) || !["morning", "afternoon", "evening", "night"].includes(time) ||
      !["outside", "clear", "cloudy", "rain", "snow"].includes(weather) ||
      (weather === "snow" && season !== "winter") ||
      !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff ||
      !Array.isArray(birds) || !birds.length || new Set(birds).size !== birds.length ||
      !birds.every((sci) => typeof sci === "string" && (!pools || pools[season].some((b) => b.sci === sci)))) {
    return null;
  }
  // Freeze the station’s preferences with the seed. Changes in the real
  // record shouldn't reshuffle a favourite saved scene. Never trust a
  // submitted weight, and keep old saves readable without this field.
  const weights = pools
    ? Object.fromEntries(pools[season].filter(b => birds.includes(b.sci)).map(b => [b.sci, sceneWeight(b)]))
    : (input as SavedScene).weights;
  return { name: name.trim(), season, weather, time, birds, seed, weights };
}

export function withStore<T>(path: string, operation: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(path, { timeout: 2000 });
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS feeder_scenes (
      name TEXT PRIMARY KEY COLLATE NOCASE, settings TEXT NOT NULL
    )`);
    return operation(db);
  } finally {
    db.close();
  }
}

export function listScenes(db: DatabaseSync): SavedScene[] {
  const saved: SavedScene[] = [];
  for (const row of db.prepare("SELECT settings FROM feeder_scenes ORDER BY rowid DESC").iterate()) {
    try {
      const scene = parseScene(JSON.parse(String(row.settings)));
      if (scene) saved.push(scene);
    } catch {
      // One damaged row shouldn't hide the rest.
    }
  }
  return saved;
}

export function saveScene(db: DatabaseSync, scene: SavedScene) {
  // The cap and the insert are one statement even if two screens save together.
  const result = db.prepare(`INSERT OR IGNORE INTO feeder_scenes (name, settings)
    SELECT ?, ? WHERE (SELECT count(*) FROM feeder_scenes) < 100`).run(scene.name, JSON.stringify(scene));
  if (result.changes) return 201;
  return db.prepare("SELECT 1 FROM feeder_scenes WHERE name = ?").get(scene.name) ? 409 : 429;
}
