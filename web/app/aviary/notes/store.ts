// The notes store (#810): a table in the web app's own store, quiz.db
// (MERLE_QUIZ_DB), opened per request like every other store here. Server
// only: the routes beside this file are its only callers.

import { hostname } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { NOTE_BODY_MAX_BYTES, NOTES_DDL, stationLabel } from "@/lib/feederNotes";

/** Every column of a note, in the order noteFromRow reads them. */
export const NOTE_COLUMNS =
  "id, species_sci, species_common, kind, text, station, ts, status, fixed_ts, fixed_ref";

/** The store's path, or "" on a box without one (no notes there). */
export function notesDbPath(): string {
  // Bracket access: the variable arrives on a box after the bundle was built.
  return (process.env["MERLE_QUIZ_DB"] ?? "").trim();
}

/** This box's station name, lowercase. */
export function thisStation(): string {
  return stationLabel(process.env["MERLE_STATION_ID"], hostname());
}

/** Open the store (created if absent) with its table in place. Throws. */
export function openNotes(path: string): DatabaseSync {
  const db = new DatabaseSync(path, { timeout: 2000 });
  try {
    db.exec(NOTES_DDL);
  } catch (e) {
    db.close();
    throw e;
  }
  return db;
}

/** A small JSON body, or undefined when it is too big or not JSON. */
export async function readBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > NOTE_BODY_MAX_BYTES) return undefined;
  let text: string;
  try {
    text = await req.text();
  } catch {
    return undefined;
  }
  if (Buffer.byteLength(text) > NOTE_BODY_MAX_BYTES) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const status = (code: number) =>
  new Response(null, { status: code, headers: { "cache-control": "no-store" } });

export const json = (body: unknown, code = 200) =>
  Response.json(body, { status: code, headers: { "cache-control": "no-store" } });
