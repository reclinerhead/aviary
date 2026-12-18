// One reference photo (#814).
//
// GET    /aviary/notes/photos/<id>             the photo (a JPEG, at most PHOTO_EDGE)
// GET    /aviary/notes/photos/<id>?size=thumb  its thumbnail
// DELETE /aviary/notes/photos/<id>             -> 204
//
// Private to this box: served for the card and the notes page and linked
// from nowhere else. A photo's bytes never change (an id is never reused),
// so the browser may keep it. Removing one is allowed whatever its note's
// state, for the photo that was a mistake.

import { noteIdFrom } from "@/lib/feederNotes";
import { notesDbPath, openNotes, status } from "../../store";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ photoId: string }> }) {
  const path = notesDbPath();
  if (!path) return status(404);
  const id = noteIdFrom((await ctx.params).photoId);
  if (id === null) return status(400);
  const thumb = new URL(req.url).searchParams.get("size") === "thumb";
  let bytes: Uint8Array | null = null;
  try {
    const db = openNotes(path);
    try {
      const row = db
        .prepare(`SELECT ${thumb ? "thumb" : "photo"} AS b FROM feeder_note_photos WHERE id = ?`)
        .get(id) as { b: Uint8Array } | undefined;
      bytes = row?.b ?? null;
    } finally {
      db.close();
    }
  } catch {
    return status(500);
  }
  if (!bytes) return status(404);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=31536000, immutable",
      "x-robots-tag": "noindex",
    },
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ photoId: string }> }) {
  const path = notesDbPath();
  if (!path) return status(404);
  const id = noteIdFrom((await ctx.params).photoId);
  if (id === null) return status(400);
  let gone = 0;
  try {
    const db = openNotes(path);
    try {
      gone = Number(db.prepare("DELETE FROM feeder_note_photos WHERE id = ?").run(id).changes);
    } finally {
      db.close();
    }
  } catch {
    return status(500);
  }
  return gone ? new Response(null, { status: 204 }) : status(404);
}
