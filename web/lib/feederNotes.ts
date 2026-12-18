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
  "CREATE INDEX IF NOT EXISTS feeder_notes_species ON feeder_notes (species_sci, status);";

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
  };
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
export function passList(notes: readonly FeederNote[], today: string): string {
  const open = notes.filter((n) => n.status === "open");
  const groups = groupBySpecies(open);
  const lines = [
    `Feeder touch-up notes, ${today}: ${open.length} open note${open.length === 1 ? "" : "s"} on ${groups.length} species.`,
    "Work only on these species. Mark each note fixed with the PR once it merges.",
  ];
  for (const g of groups) {
    lines.push("", `## ${g.species_common} (${g.species_sci})`);
    for (const kind of NOTE_KINDS) {
      const these = g.notes.filter((n) => n.kind === kind);
      if (!these.length) continue;
      lines.push(`${kindWord(kind)}:`);
      for (const n of these)
        lines.push(`- [#${n.id}] ${n.station.toUpperCase()}: ${n.text.replace(/\s*\n\s*/g, " ")}`);
    }
  }
  return lines.join("\n");
}

/** "3 notes waiting" / "1 note waiting" / null for none. */
export function waitingText(count: number): string | null {
  if (count <= 0) return null;
  return `${count} note${count === 1 ? "" : "s"} waiting`;
}
