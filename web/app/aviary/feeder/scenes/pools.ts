// Only the station adapter knows about Earl. No network, inference or writes.
import { DatabaseSync } from "node:sqlite";
import { RARE_RETURN_MATURITY_S, RARE_RETURN_MAX_VISITS, VISIT_GAP_S } from "../../../../lib/aviary";
import cards from "../../../../data/species-cards.json";
import paint from "../../../../data/feeder-paint.json";
import type { SceneBird, ScenePools } from "../../../../lib/feederDirector";
import { SEASON_NAMES, type SeasonName } from "../../../../lib/feederYard";

function season(month: number): SeasonName {
  return SEASON_NAMES[Math.floor((month % 12) / 3)];
}

type Candidate = SceneBird & {
  visits: number;
  previous?: number;
  previousDay?: string;
  range: Set<SeasonName>;
  days: Map<SeasonName, number>;
  pairs: Map<string, number>;
};

function seasonPools(db: DatabaseSync): ScenePools {
  const birds = new Map<string, Candidate>();
  for (const row of db.prepare("SELECT species_sci, species_common, first_clip FROM life_list").iterate()) {
    const sci = String(row.species_sci);
    birds.set(sci, {
      sci, common: String(row.species_common), clips: row.first_clip ? [String(row.first_clip)] : [],
      visits: 0, range: new Set(), days: new Map(), pairs: new Map(),
    });
  }
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
  if (tables.has("species_showcase")) {
    for (const row of db.prepare("SELECT species_sci, slot, clip FROM species_showcase ORDER BY slot").iterate()) {
      const bird = birds.get(String(row.species_sci));
      if (!bird || !row.clip) continue;
      if (row.slot === 1) bird.clips = [];
      bird.clips.push(String(row.clip));
    }
  }
  if (tables.has("region_prior")) {
    // BirdNET has four weeks per month. Any qualifying week admits a bird.
    for (const row of db.prepare("SELECT species_sci, week FROM region_prior WHERE geo >= 0.03").iterate()) {
      birds.get(String(row.species_sci))?.range.add(season(Math.ceil(Number(row.week) / 4)));
    }
  }
  let first = Infinity;
  if (tables.has("sightings")) {
    // One reverse walk. The same gap as the roster separates visits,
    // so a long song heard by several microphones only counts once.
    const rows = db.prepare(`SELECT ts, species_sci, date(ts,'unixepoch','localtime') AS day
      FROM sightings ORDER BY ts DESC`);
    let last = -1;
    let count = 0;
    const seen = new Set<Candidate>();
    for (const row of rows.iterate()) {
      const bird = birds.get(String(row.species_sci));
      if (!bird) continue;
      const ts = Number(row.ts);
      first = ts;
      if (bird.previous === undefined || bird.previous - ts > VISIT_GAP_S) bird.visits++;
      bird.previous = ts;
      const day = String(row.day);
      if (bird.previousDay !== day) {
        const s = season(Number(day.slice(5, 7)));
        bird.days.set(s, (bird.days.get(s) ?? 0) + 1);
        bird.previousDay = day;
      }
      // Count a pair once per ten-minute interval over the latest 10,000 rows.
      if (++count > 10000) continue;
      const interval = Math.floor(ts / 600);
      if (interval !== last) seen.clear();
      last = interval;
      if (seen.has(bird)) continue;
      for (const other of seen) {
        bird.pairs.set(other.sci, (bird.pairs.get(other.sci) ?? 0) + 1);
        other.pairs.set(bird.sci, (other.pairs.get(bird.sci) ?? 0) + 1);
      }
      seen.add(bird);
    }
  }
  const mature = Date.now() / 1000 - first >= RARE_RETURN_MATURITY_S;
  const pools: ScenePools = { winter: [], spring: [], summer: [], fall: [] };
  for (const s of SEASON_NAMES) {
    const days = (bird: Candidate) => bird.days.get(s) ?? 0;
    pools[s] = [...birds.values()]
      .filter((bird) => bird.range.has(s) || days(bird) >= 2 || (!bird.range.size && days(bird) > 0))
      .sort((a, b) => days(b) - days(a) || a.common.localeCompare(b.common))
      .map(({ sci, common, clips, pairs, visits }) => ({
        sci, common, clips, visits,
        rare: mature && visits > 0 && visits <= RARE_RETURN_MAX_VISITS,
        refined: Object.hasOwn(cards, sci) || Object.hasOwn(paint, sci),
        company: [...pairs].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name]) => name),
      }));
  }
  return pools;
}

export function readPools(): ScenePools {
  const path = process.env["MERLE_EARL_DB"]?.trim();
  if (path) {
    try {
      const db = new DatabaseSync(path, { readOnly: true, timeout: 2000 });
      try {
        return seasonPools(db);
      } finally {
        db.close();
      }
    } catch {
      // As on the roster page, the station may not have its first record yet.
    }
  }
  return { winter: [], spring: [], summer: [], fall: [] };
}
