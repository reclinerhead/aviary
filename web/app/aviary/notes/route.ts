// Improvement notes on the feeder's birds (#810).
//
// GET  /aviary/notes                      every note, newest first
// GET  /aviary/notes?species=<sci>        one species' open notes (the card's count)
//   -> { station, notes: FeederNote[] }   each with its photos' ids (#814)
// POST /aviary/notes  { species_sci, species_common, kind, text }
//   -> 201 { note, open }                 open = that species' open notes now
//
// The store is the web app's own, quiz.db (MERLE_QUIZ_DB), never earl.db:
// any device on the household's network can post a note, and those writes
// must not touch the bird record. A note is credited to this box's station
// (MERLE_STATION_ID, else the hostname), never to a person.
//
// Posture: no MERLE_QUIZ_DB is 404 (the card shows no note button); a
// malformed or oversized body is 400; a store already holding NOTE_OPEN_CAP
// open notes is 429; a store that cannot be opened or written is 500.

import { NOTE_OPEN_CAP, noteFromRow, parseNewNote, withPhotos, type FeederNote } from "@/lib/feederNotes";
import { NOTE_COLUMNS, json, notesDbPath, openNotes, readBody, status, thisStation } from "./store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const path = notesDbPath();
  if (!path) return status(404);
  const species = new URL(req.url).searchParams.get("species");
  let notes: FeederNote[];
  try {
    const db = openNotes(path);
    try {
      const rows = (
        species
          ? db
              .prepare(`SELECT ${NOTE_COLUMNS} FROM feeder_notes WHERE species_sci = ? AND status = 'open' ORDER BY ts, id`)
              .all(species)
          : db.prepare(`SELECT ${NOTE_COLUMNS} FROM feeder_notes ORDER BY ts DESC, id DESC`).all()
      ) as Record<string, unknown>[];
      const photos = db
        .prepare("SELECT id, note_id, width, height FROM feeder_note_photos ORDER BY id")
        .all() as Record<string, unknown>[];
      notes = withPhotos(
        rows.map(noteFromRow).filter((n): n is FeederNote => n !== null),
        photos,
      );
    } finally {
      db.close();
    }
  } catch {
    return status(500);
  }
  return json({ station: thisStation(), notes });
}

export async function POST(req: Request) {
  const path = notesDbPath();
  if (!path) return status(404);
  const body = await readBody(req);
  const note = parseNewNote(body);
  if (!note) return status(400);
  const station = thisStation();
  const ts = Math.floor(Date.now() / 1000);
  let saved: FeederNote | null = null;
  let open = 0;
  let full = false;
  try {
    const db = openNotes(path);
    try {
      db.exec("BEGIN IMMEDIATE");
      try {
        const n = db.prepare("SELECT COUNT(*) AS n FROM feeder_notes WHERE status = 'open'").get() as { n: number };
        if (Number(n.n) >= NOTE_OPEN_CAP) full = true;
        else {
          const r = db
            .prepare(
              "INSERT INTO feeder_notes (species_sci, species_common, kind, text, station, ts)" +
                " VALUES (?,?,?,?,?,?)",
            )
            .run(note.species_sci, note.species_common, note.kind, note.text, station, ts);
          saved = noteFromRow(
            db.prepare(`SELECT ${NOTE_COLUMNS} FROM feeder_notes WHERE id = ?`).get(r.lastInsertRowid) as Record<
              string,
              unknown
            >,
          );
          const c = db
            .prepare("SELECT COUNT(*) AS n FROM feeder_notes WHERE species_sci = ? AND status = 'open'")
            .get(note.species_sci) as { n: number };
          open = Number(c.n);
        }
        db.exec("COMMIT");
      } catch (e) {
        try {
          db.exec("ROLLBACK");
        } catch {}
        throw e;
      }
    } finally {
      db.close();
    }
  } catch {
    return status(500);
  }
  if (full) return status(429);
  if (!saved) return status(500);
  return json({ note: saved, open }, 201);
}
