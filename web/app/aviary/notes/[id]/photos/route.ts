// A reference photo for an improvement note (#814).
//
// POST /aviary/notes/<id>/photos   multipart: photo, thumb (JPEG files), width, height
//   -> 201 { photo: { id, width, height } }
//
// The browser shrinks the picture first (PHOTO_EDGE, THUMB_EDGE), so what
// arrives is a modest JPEG and its thumbnail. Both are stored as bytes in
// the notes store, private to this box: they are served only to the card and
// the notes page, never anywhere else on the site.
//
// Posture: no MERLE_QUIZ_DB is 404; a bad id, a form that is not two JPEGs
// of a sane size, or an oversized body is 400; a note that is missing is
// 404; a fixed note, or one already holding NOTE_PHOTO_MAX photos, is 409; a
// box already holding NOTE_PHOTO_CAP photos is 429; a store fault is 500.

import {
  NOTE_PHOTO_CAP,
  NOTE_PHOTO_MAX,
  PHOTO_MAX_BYTES,
  THUMB_MAX_BYTES,
  edgeFrom,
  isJpeg,
  noteIdFrom,
  type NotePhoto,
} from "@/lib/feederNotes";
import { json, notesDbPath, openNotes, status } from "../../store";

export const dynamic = "force-dynamic";

async function bytesOf(v: FormDataEntryValue | null, max: number): Promise<Uint8Array | null> {
  if (!v || typeof v === "string" || v.size === 0 || v.size > max) return null;
  const b = new Uint8Array(await v.arrayBuffer());
  return isJpeg(b) ? b : null;
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const path = notesDbPath();
  if (!path) return status(404);
  const id = noteIdFrom((await ctx.params).id);
  if (id === null) return status(400);
  if (Number(req.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES + THUMB_MAX_BYTES + 8192) return status(400);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return status(400);
  }
  const photo = await bytesOf(form.get("photo"), PHOTO_MAX_BYTES);
  const thumb = await bytesOf(form.get("thumb"), THUMB_MAX_BYTES);
  const width = edgeFrom(form.get("width"));
  const height = edgeFrom(form.get("height"));
  if (!photo || !thumb || !width || !height) return status(400);

  let out: NotePhoto | null = null;
  let code = 500;
  try {
    const db = openNotes(path);
    try {
      db.exec("BEGIN IMMEDIATE");
      try {
        const note = db.prepare("SELECT status FROM feeder_notes WHERE id = ?").get(id) as
          | { status: string }
          | undefined;
        const mine = db.prepare("SELECT COUNT(*) AS n FROM feeder_note_photos WHERE note_id = ?").get(id) as { n: number };
        const all = db.prepare("SELECT COUNT(*) AS n FROM feeder_note_photos").get() as { n: number };
        if (!note) code = 404;
        else if (note.status !== "open" || Number(mine.n) >= NOTE_PHOTO_MAX) code = 409;
        else if (Number(all.n) >= NOTE_PHOTO_CAP) code = 429;
        else {
          const r = db
            .prepare(
              "INSERT INTO feeder_note_photos (note_id, ts, width, height, photo, thumb) VALUES (?,?,?,?,?,?)",
            )
            .run(id, Math.floor(Date.now() / 1000), width, height, photo, thumb);
          out = { id: Number(r.lastInsertRowid), width, height };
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
  return out ? json({ photo: out }, 201) : status(code);
}
