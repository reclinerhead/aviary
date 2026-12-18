// One improvement note (#810), from the notes page at /aviary/feeder/notes.
//
// PATCH  /aviary/notes/<id>  { kind?, text?, status?, fixed_ref? }  -> { note }
// DELETE /aviary/notes/<id>                                          -> 204, its photos too
//
// Marking a note fixed stamps fixed_ts and keeps the row: fixed notes are
// the history of what changed and why. Reopening one clears both.
//
// Posture: no MERLE_QUIZ_DB is 404; a bad id or body is 400; an id that is
// not in the store is 404; a store that cannot be opened or written is 500.

import { changeSql, noteFromRow, noteIdFrom, parseNoteChange, withPhotos, type FeederNote } from "@/lib/feederNotes";
import { NOTE_COLUMNS, json, notesDbPath, openNotes, readBody, status } from "../store";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const path = notesDbPath();
  if (!path) return status(404);
  const id = noteIdFrom((await ctx.params).id);
  if (id === null) return status(400);
  const change = parseNoteChange(await readBody(req));
  if (!change) return status(400);
  const { set, values } = changeSql(change, Math.floor(Date.now() / 1000));
  let note: FeederNote | null = null;
  try {
    const db = openNotes(path);
    try {
      const r = db.prepare(`UPDATE feeder_notes SET ${set} WHERE id = ?`).run(...values, id);
      if (Number(r.changes) > 0) {
        const row = noteFromRow(
          db.prepare(`SELECT ${NOTE_COLUMNS} FROM feeder_notes WHERE id = ?`).get(id) as Record<string, unknown>,
        );
        const photos = db
          .prepare("SELECT id, note_id, width, height FROM feeder_note_photos WHERE note_id = ?")
          .all(id) as Record<string, unknown>[];
        note = row && withPhotos([row], photos)[0];
      }
    } finally {
      db.close();
    }
  } catch {
    return status(500);
  }
  if (!note) return status(404);
  return json({ note });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const path = notesDbPath();
  if (!path) return status(404);
  const id = noteIdFrom((await ctx.params).id);
  if (id === null) return status(400);
  let gone = 0;
  try {
    const db = openNotes(path);
    try {
      db.exec("BEGIN IMMEDIATE");
      try {
        gone = Number(db.prepare("DELETE FROM feeder_notes WHERE id = ?").run(id).changes);
        // Its photos go with it (#814).
        db.prepare("DELETE FROM feeder_note_photos WHERE note_id = ?").run(id);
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
  return gone ? new Response(null, { status: 204 }) : status(404);
}
