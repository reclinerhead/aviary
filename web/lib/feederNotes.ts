// Improvement notes on the feeder's birds (#810): "what's not quite right?"
// left on a bird's card while watching, so the next touch-up pass has every
// species' notes in front of it at once.
//
// The pure half: the store's shape, the checks on what a browser sends, the
// station label, and the list a touch-up pass reads. The routes
// (app/aviary/notes/) and the card and notes page call these.
//
// A note is credited to the STATION it was written at (KESTREL, BIRDHOUSE,
// ORCHID), never to a person. Each box runs its own web app and its own
// store, so the station is simply the box that served the card.

/** What a note asks for: how the bird is drawn, or how it moves. */
export type NoteKind = "looks" | "moves";
export const NOTE_KINDS: readonly NoteKind[] = ["looks", "moves"];

export type NoteStatus = "open" | "fixed";

/** The longest note, in characters. A sentence or three, not an essay. */
export const NOTE_TEXT_MAX = 500;
/** The longest body any notes route reads. */
export const NOTE_BODY_MAX_BYTES = 2048;
/** Past this many open notes the store takes no more until some are tidied. */
export const NOTE_OPEN_CAP = 500;
/** The longest "fixed by" reference (a PR link or number). */
export const NOTE_REF_MAX = 200;

/** Reference photos a note may carry (#814): a close look at a head, say. */
export const NOTE_PHOTO_MAX = 3;
/** Past this many photos on the box the store takes no more. */
export const NOTE_PHOTO_CAP = 300;
/** The browser shrinks a photo to fit this square before it is sent. */
export const PHOTO_EDGE = 1600;
export const THUMB_EDGE = 320;
/** The most a shrunk photo and its thumbnail may weigh. */
export const PHOTO_MAX_BYTES = 1_500_000;
export const THUMB_MAX_BYTES = 120_000;

/** Lives in the web app's own store, quiz.db, beside the quiz's two tables. */
export const NOTES_DDL =
  "CREATE TABLE IF NOT EXISTS feeder_notes (" +
  " id INTEGER PRIMARY KEY AUTOINCREMENT," +
  " species_sci TEXT NOT NULL," +
  " species_common TEXT NOT NULL," +
  " kind TEXT NOT NULL," +
  " text TEXT NOT NULL," +
  " station TEXT NOT NULL," +
  " ts INTEGER NOT NULL," +
  " status TEXT NOT NULL DEFAULT 'open'," +
  " fixed_ts INTEGER," +
  " fixed_ref TEXT" +
  ");" +
  "CREATE INDEX IF NOT EXISTS feeder_notes_species ON feeder_notes (species_sci, status);" +
  // Reference photos (#814): the JPEG bytes themselves, so they are backed
  // up with the notes and never served from a folder. Kept after a note is
  // fixed; gone with the note when it is deleted.
  "CREATE TABLE IF NOT EXISTS feeder_note_photos (" +
  " id INTEGER PRIMARY KEY AUTOINCREMENT," +
  " note_id INTEGER NOT NULL," +
  " ts INTEGER NOT NULL," +
  " width INTEGER NOT NULL," +
  " height INTEGER NOT NULL," +
  " photo BLOB NOT NULL," +
  " thumb BLOB NOT NULL" +
  ");" +
  "CREATE INDEX IF NOT EXISTS feeder_note_photos_note ON feeder_note_photos (note_id);";

/** A photo as the browser sees it: its id and its shape, never its bytes. */
export type NotePhoto = { id: number; width: number; height: number };

export type FeederNote = {
  id: number;
  species_sci: string;
  species_common: string;
  kind: NoteKind;
  text: string;
  /** The station it was written at, lowercase as stored: "orchid". */
  station: string;
  ts: number;
  status: NoteStatus;
  fixed_ts: number | null;
  fixed_ref: string | null;
  /** Its reference photos, oldest first. */
  photos: NotePhoto[];
};

export type NewNote = Pick<FeederNote, "species_sci" | "species_common" | "kind" | "text">;
export type NoteChange = {
  kind?: NoteKind;
  text?: string;
  status?: NoteStatus;
  fixed_ref?: string | null;
};

/** One line, trimmed, inner runs of spaces kept but newlines allowed. */
function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  // Control characters other than newline and tab are dropped.
  const t = raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (!t || [...t].length > max) return null;
  return t;
}

function isKind(v: unknown): v is NoteKind {
  return v === "looks" || v === "moves";
}

// A scientific name as the Aviary stores it: "Meleagris gallopavo".
const SCI = /^[A-Z][a-z]+(?: [a-z][a-z-]*){1,2}$/;

/** A new note from a browser, or null if anything about it is off. */
export function parseNewNote(body: unknown): NewNote | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const species_sci = cleanText(b.species_sci, 80);
  const species_common = cleanText(b.species_common, 80);
  const text = cleanText(b.text, NOTE_TEXT_MAX);
  if (!species_sci || !SCI.test(species_sci) || !species_common || !text) return null;
  if (species_common.includes("\n")) return null;
  if (!isKind(b.kind)) return null;
  return { species_sci, species_common, kind: b.kind, text };
}

/** A change to a note from the notes page, or null if anything is off or nothing changes. */
export function parseNoteChange(body: unknown): NoteChange | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const out: NoteChange = {};
  if ("kind" in b) {
    if (!isKind(b.kind)) return null;
    out.kind = b.kind;
  }
  if ("text" in b) {
    const t = cleanText(b.text, NOTE_TEXT_MAX);
    if (!t) return null;
    out.text = t;
  }
  if ("status" in b) {
    if (b.status !== "open" && b.status !== "fixed") return null;
    out.status = b.status;
  }
  if ("fixed_ref" in b) {
    if (b.fixed_ref === null || b.fixed_ref === "") out.fixed_ref = null;
    else {
      const r = cleanText(b.fixed_ref, NOTE_REF_MAX);
      if (!r || r.includes("\n")) return null;
      out.fixed_ref = r;
    }
  }
  return Object.keys(out).length ? out : null;
}

/** A row id from a route segment, or null. */
export function noteIdFrom(raw: string): number | null {
  if (!/^[1-9][0-9]{0,9}$/.test(raw)) return null;
  return Number(raw);
}

/**
 * This box's station name, lowercase: MERLE_STATION_ID where a station sets
 * it, else the host's own name (a station's id is its hostname by
 * convention, and the house is orchid). Never empty.
 */
export function stationLabel(stationId: string | undefined, hostname: string): string {
  const pick = (stationId ?? "").trim() || hostname.trim().split(".")[0] || "aviary";
  return pick.toLowerCase().replace(/[^a-z0-9-]/g, "") || "aviary";
}

/** A row as SQLite hands it back, checked into a note. */
export function noteFromRow(row: Record<string, unknown>): FeederNote | null {
  if (typeof row.id !== "number" && typeof row.id !== "bigint") return null;
  if (!isKind(row.kind)) return null;
  const status: NoteStatus = row.status === "fixed" ? "fixed" : "open";
  return {
    id: Number(row.id),
    species_sci: String(row.species_sci ?? ""),
    species_common: String(row.species_common ?? ""),
    kind: row.kind,
    text: String(row.text ?? ""),
    station: String(row.station ?? ""),
    ts: Number(row.ts ?? 0),
    status,
    fixed_ts: row.fixed_ts == null ? null : Number(row.fixed_ts),
    fixed_ref: row.fixed_ref == null ? null : String(row.fixed_ref),
    photos: [],
  };
}

/** Each note with its photos, from the photo rows (id, note_id, width, height). */
export function withPhotos(notes: FeederNote[], rows: readonly Record<string, unknown>[]): FeederNote[] {
  const by = new Map<number, NotePhoto[]>();
  for (const r of rows) {
    const id = Number(r.note_id);
    const list = by.get(id) ?? [];
    list.push({ id: Number(r.id), width: Number(r.width), height: Number(r.height) });
    by.set(id, list);
  }
  for (const list of by.values()) list.sort((a, b) => a.id - b.id);
  return notes.map((n) => ({ ...n, photos: by.get(n.id) ?? [] }));
}

/** A JPEG starts FF D8 FF. Nothing else is stored. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** A photo's pixel size from a form field, or null. */
export function edgeFrom(raw: unknown, max = PHOTO_EDGE): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
}

/** The size a picture is drawn at to fit inside an `edge` square, never larger than it was. */
export function fitWithin(width: number, height: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Where a photo is served: the browser shows the thumb, the viewer the photo. */
export function photoUrl(id: number, thumb = false): string {
  return `/aviary/notes/photos/${id}${thumb ? "?size=thumb" : ""}`;
}

/** The SQL SET clause and values for a change. fixed_ts follows status. */
export function changeSql(change: NoteChange, nowS: number): { set: string; values: (string | number | null)[] } {
  const parts: string[] = [];
  const values: (string | number | null)[] = [];
  if (change.kind !== undefined) {
    parts.push("kind = ?");
    values.push(change.kind);
  }
  if (change.text !== undefined) {
    parts.push("text = ?");
    values.push(change.text);
  }
  if (change.status !== undefined) {
    parts.push("status = ?", "fixed_ts = ?");
    values.push(change.status, change.status === "fixed" ? nowS : null);
    // Reopening a note forgets what fixed it, unless a new reference came too.
    if (change.status === "open" && change.fixed_ref === undefined) parts.push("fixed_ref = NULL");
  }
  if (change.fixed_ref !== undefined) {
    parts.push("fixed_ref = ?");
    values.push(change.fixed_ref);
  }
  return { set: parts.join(", "), values };
}

export type SpeciesNotes = {
  species_sci: string;
  species_common: string;
  notes: FeederNote[];
};

/**
 * Notes grouped by species: the species with the most notes first, then by
 * name; inside a species, oldest first, the order they were written.
 */
export function groupBySpecies(notes: readonly FeederNote[]): SpeciesNotes[] {
  const by = new Map<string, SpeciesNotes>();
  for (const n of notes) {
    let g = by.get(n.species_sci);
    if (!g) {
      g = { species_sci: n.species_sci, species_common: n.species_common, notes: [] };
      by.set(n.species_sci, g);
    }
    g.notes.push(n);
  }
  const groups = [...by.values()];
  for (const g of groups) g.notes.sort((a, b) => a.ts - b.ts || a.id - b.id);
  return groups.sort(
    (a, b) => b.notes.length - a.notes.length || a.species_common.localeCompare(b.species_common),
  );
}

/** "Looks" or "Moves", as the card and the page say it. */
export function kindWord(kind: NoteKind): string {
  return kind === "looks" ? "Looks" : "Moves";
}

/**
 * The open notes as plain text for a touch-up pass: one heading per species,
 * looks and moves apart, each line credited to its station. A pass works on
 * these species and no others.
 */
export function passList(
  notes: readonly FeederNote[],
  today: string,
  ownModel: (species_sci: string) => string | null = () => null,
): string {
  const open = notes.filter((n) => n.status === "open");
  const groups = groupBySpecies(open);
  const photos = open.reduce((sum, n) => sum + n.photos.length, 0);
  const lines = [
    `Feeder touch-up notes, ${today}: ${open.length} open note${open.length === 1 ? "" : "s"} on ${groups.length} species` +
      (photos ? `, with ${photos} reference photo${photos === 1 ? "" : "s"}.` : "."),
    "Work only on these species, never the whole flock. Mark each note fixed with the PR once it merges.",
  ];
  // The songbirds' looks are the looks tool's, run on orchid with the
  // model Todd chose for passes; it reads these notes and photos itself.
  const songbirds = groups.filter(
    (g) => !ownModel(g.species_sci) && g.notes.some((n) => n.kind === "looks"),
  );
  if (songbirds.length)
    lines.push(
      "",
      "Songbird looks, on orchid with aviary-web's environment (the tool reads these notes and their photos from quiz.db):",
      `python -m tools.feeder_looks --notes --model ${PASS_MODEL} --out ~/feeder-looks.json ` +
        songbirds.map((g) => `--refresh "${g.species_sci}"`).join(" "),
    );
  if (photos)
    lines.push(
      "",
      "The photos, for code work: python -m tools.feeder_looks --note-photos ~/note-photos (on orchid).",
    );
  for (const g of groups) {
    const own = ownModel(g.species_sci);
    lines.push("", `## ${g.species_common} (${g.species_sci})${own ? ` -- its own model: ${own}` : ""}`);
    for (const kind of NOTE_KINDS) {
      const these = g.notes.filter((n) => n.kind === kind);
      if (!these.length) continue;
      lines.push(`${kindWord(kind)}:`);
      for (const n of these)
        lines.push(
          `- [#${n.id}] ${n.station.toUpperCase()}: ${n.text.replace(/\s*\n\s*/g, " ")}` +
            (n.photos.length ? ` (${n.photos.length} photo${n.photos.length === 1 ? "" : "s"})` : ""),
        );
    }
  }
  return lines.join("\n");
}

/** The model a touch-up pass runs on (Todd, 2026-12-18: it caught the most). */
export const PASS_MODEL = "google/gemini-4-carbon";

/** "3 notes waiting" / "1 note waiting" / null for none. */
export function waitingText(count: number): string | null {
  if (count <= 0) return null;
  return `${count} note${count === 1 ? "" : "s"} waiting`;
}
