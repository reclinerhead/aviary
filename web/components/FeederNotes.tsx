"use client";

// The notes page (#810): the improvement notes left on feeder birds' cards,
// grouped by species, each species beside its portrait and a link to its
// look on the looks sheet. Open notes can be reworded, switched between
// Looks and Moves, deleted, or marked fixed (with the PR that fixed them).
// Fixed notes stay, one tap away, as the history of what changed.
//
// "Copy for a touch-up pass" puts every open note on the clipboard as a
// plain list (passList): paste it into a session and that pass works on
// those species only. Reference photos (#814) show as thumbnails under
// each note: tap for full size, Remove for a mistake, and an open note can
// take more, up to NOTE_PHOTO_MAX.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { portraitUrl } from "@/lib/aviary";
import { flyKind, groundKind } from "@/lib/feederSpecies";
import {
  NOTE_PHOTO_MAX,
  NOTE_KINDS,
  NOTE_TEXT_MAX,
  groupBySpecies,
  kindWord,
  passList,
  type FeederNote,
  type NoteChange,
} from "@/lib/feederNotes";
import { PhotoViewer, ThumbRow, dropPreview, sendPhoto, shrinkPhoto, storedThumb, type ThumbItem } from "./notePhotos";

/** A bird drawn with a model of its own, not the songbird: its looks are code work. */
function ownModel(sci: string): string | null {
  const ground = groundKind(sci);
  if (ground) return `${ground} (tools/blender/gamebird.py)`;
  const fly = flyKind(sci);
  if (fly) return `${fly.shape} (tools/blender/flier.py)`;
  return null;
}

type Load = { state: "loading" } | { state: "off" } | { state: "failed" } | { state: "ok"; notes: FeederNote[] };
type View = "open" | "fixed";

const btn =
  "min-h-12 cursor-pointer rounded-md border-2 px-4 text-base font-medium disabled:cursor-default disabled:opacity-50";
const plainBtn = `${btn} border-neutral-800 bg-white text-neutral-900`;
const darkBtn = `${btn} border-neutral-900 bg-neutral-900 text-white`;

function dateOf(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function Portrait({ sci, common }: { sci: string; common: string }) {
  const [gone, setGone] = useState(false);
  if (gone)
    return <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-md bg-neutral-200 text-xs text-neutral-500">no portrait</div>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the portrait route sizes and caches its own bytes
    <img
      src={portraitUrl(sci, { thumb: true })}
      alt={`A ${common}`}
      onError={() => setGone(true)}
      className="h-24 w-24 shrink-0 rounded-md object-cover"
    />
  );
}

function NoteRow({
  note,
  onChange,
  onDelete,
  onPhotos,
}: {
  note: FeederNote;
  onChange: (change: NoteChange) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  /** Re-read the notes after a photo is added or removed. */
  onPhotos: () => Promise<void>;
}) {
  const [viewing, setViewing] = useState<ThumbItem | null>(null);
  const [removing, setRemoving] = useState<ThumbItem | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"view" | "edit" | "fix" | "delete">("view");
  const [text, setText] = useState(note.text);
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async (go: () => Promise<boolean>) => {
    setBusy(true);
    setFailed(false);
    const ok = await go();
    setBusy(false);
    if (ok) setMode("view");
    else setFailed(true);
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const picked = [...files].slice(0, NOTE_PHOTO_MAX - note.photos.length);
    setBusy(true);
    setFailed(false);
    let ok = true;
    for (const f of picked) {
      try {
        const p = await shrinkPhoto(f);
        const stored = await sendPhoto(note.id, p);
        dropPreview(p);
        if (!stored) ok = false;
      } catch {
        ok = false;
      }
    }
    await onPhotos();
    setBusy(false);
    setFailed(!ok);
  };
  const removePhoto = async (item: ThumbItem) => {
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch(`/aviary/notes/photos/${item.key.slice(1)}`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) throw new Error(String(r.status));
      setRemoving(null);
      await onPhotos();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  const fixed = note.status === "fixed";
  return (
    <li className="rounded-md border border-black/10 bg-neutral-50 p-3">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm text-neutral-600">
        <span
          className={`rounded px-2 py-0.5 text-xs font-semibold tracking-wide uppercase ${
            note.kind === "looks" ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900"
          }`}
        >
          {kindWord(note.kind)}
        </span>
        <span className="font-mono tracking-wide">{note.station.toUpperCase()}</span>
        <span>· {dateOf(note.ts)}</span>
        <span className="text-neutral-400">#{note.id}</span>
        {fixed && (
          <span className="text-emerald-800">
            · fixed {note.fixed_ts ? dateOf(note.fixed_ts) : ""}
            {note.fixed_ref &&
              (/^https:\/\//.test(note.fixed_ref) ? (
                <>
                  {" "}
                  by{" "}
                  <a href={note.fixed_ref} className="underline" rel="noreferrer" target="_blank">
                    {note.fixed_ref.replace(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\//, "PR ")}
                  </a>
                </>
              ) : (
                ` by ${note.fixed_ref}`
              ))}
          </span>
        )}
      </p>

      {mode === "edit" ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            className="w-full rounded-md border-2 border-neutral-800 bg-white px-3 py-2 text-lg"
            aria-label="The note"
          />
          <div className="flex flex-wrap gap-2">
            {NOTE_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                disabled={busy || k === note.kind}
                onClick={() => run(() => onChange({ kind: k }))}
                className={plainBtn}
              >
                {k === note.kind ? `It's a ${kindWord(k)} note` : `Make it ${kindWord(k)}`}
              </button>
            ))}
            <button
              type="button"
              disabled={busy || !text.trim() || [...text].length > NOTE_TEXT_MAX}
              onClick={() => run(() => onChange({ text }))}
              className={darkBtn}
            >
              Save wording
            </button>
            <button type="button" onClick={() => (setText(note.text), setMode("view"))} className={plainBtn}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="text-lg leading-snug whitespace-pre-line">{note.text}</p>
      )}

      {note.photos.length > 0 && (
        <div className="mt-2">
          <ThumbRow
            items={note.photos.map(storedThumb)}
            onOpen={setViewing}
            onRemove={(it) => setRemoving(it)}
            busy={busy}
          />
        </div>
      )}
      {removing && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-base">Remove {removing.label.toLowerCase()}?</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => removePhoto(removing)}
            className={`${btn} border-red-800 bg-red-700 text-white`}
          >
            Yes, remove it
          </button>
          <button type="button" onClick={() => setRemoving(null)} className={plainBtn}>
            Keep it
          </button>
        </div>
      )}
      {viewing && <PhotoViewer item={viewing} onClose={() => setViewing(null)} />}

      {mode === "fix" && (
        <div className="mt-2 flex flex-col gap-2">
          <label className="text-sm text-neutral-700">
            What fixed it? A PR link or number (optional)
            <input
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="https://github.com/reclinerhead/aviary/pull/812"
              className="mt-1 block min-h-12 w-full rounded-md border-2 border-neutral-800 bg-white px-3 text-base"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => onChange({ status: "fixed", fixed_ref: ref.trim() || null }))}
              className={darkBtn}
            >
              Mark fixed
            </button>
            <button type="button" onClick={() => setMode("view")} className={plainBtn}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {mode === "delete" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-base">
            Delete this note{note.photos.length ? ` and its ${note.photos.length === 1 ? "photo" : "photos"}` : ""} for good?
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(onDelete)}
            className={`${btn} border-red-800 bg-red-700 text-white`}
          >
            Yes, delete it
          </button>
          <button type="button" onClick={() => setMode("view")} className={plainBtn}>
            Keep it
          </button>
        </div>
      )}

      {mode === "view" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {fixed ? (
            <button type="button" disabled={busy} onClick={() => run(() => onChange({ status: "open" }))} className={plainBtn}>
              Reopen
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setMode("fix")} className={darkBtn}>
                Mark fixed…
              </button>
              <button type="button" onClick={() => setMode("edit")} className={plainBtn}>
                Edit
              </button>
              {note.photos.length < NOTE_PHOTO_MAX && (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void addPhotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={plainBtn}>
                    {busy ? "Working…" : "Add photo"}
                  </button>
                </>
              )}
            </>
          )}
          <button type="button" onClick={() => setMode("delete")} className={plainBtn}>
            Delete
          </button>
        </div>
      )}
      {failed && <p className="mt-1 text-sm text-red-700">That didn&apos;t save. Please try again.</p>}
    </li>
  );
}

export function FeederNotes() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [view, setView] = useState<View>("open");
  const [copied, setCopied] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/aviary/notes", { cache: "no-store" });
      if (r.status === 404) return setLoad({ state: "off" });
      if (!r.ok) return setLoad({ state: "failed" });
      const body = (await r.json()) as { notes: FeederNote[] };
      setLoad({ state: "ok", notes: body.notes });
    } catch {
      setLoad({ state: "failed" });
    }
  }, []);

  useEffect(() => {
    // The first read; later ones follow each change.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading state comes from the fetch
    void refresh();
  }, [refresh]);

  const notes = useMemo(() => (load.state === "ok" ? load.notes : []), [load]);
  const openCount = notes.filter((n) => n.status === "open").length;
  const fixedCount = notes.length - openCount;
  const groups = useMemo(() => groupBySpecies(notes.filter((n) => n.status === view)), [notes, view]);

  const change = (id: number) => async (c: NoteChange) => {
    try {
      const r = await fetch(`/aviary/notes/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(c),
      });
      if (!r.ok) return false;
      await refresh();
      return true;
    } catch {
      return false;
    }
  };
  const remove = (id: number) => async () => {
    try {
      const r = await fetch(`/aviary/notes/${id}`, { method: "DELETE" });
      if (!r.ok && r.status !== 404) return false;
      await refresh();
      return true;
    } catch {
      return false;
    }
  };

  const copy = async () => {
    const today = new Date().toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
    try {
      await navigator.clipboard.writeText(passList(notes, today, ownModel));
      setCopied(`Copied ${openCount} open note${openCount === 1 ? "" : "s"}.`);
    } catch {
      setCopied("The browser would not copy. Select the notes and copy them by hand.");
    }
  };

  return (
    <main className="min-h-screen bg-neutral-100 px-4 py-6 text-neutral-900">
      <header className="mx-auto mb-4 flex max-w-4xl flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-semibold">Feeder notes</h1>
          <Link href="/aviary/feeder" className="text-base underline">
            ← Back to the feeder
          </Link>
        </div>
        <p className="text-base text-neutral-700">
          What people at each station thought wasn&apos;t quite right about a bird, left on its card. A touch-up pass
          works on these species only. Mark a note fixed once its PR merges.
        </p>
        {load.state === "ok" && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Which notes" className="flex gap-2">
              <button
                type="button"
                role="tab"
                aria-selected={view === "open"}
                onClick={() => setView("open")}
                className={view === "open" ? darkBtn : plainBtn}
              >
                Open ({openCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === "fixed"}
                onClick={() => setView("fixed")}
                className={view === "fixed" ? darkBtn : plainBtn}
              >
                Fixed ({fixedCount})
              </button>
            </div>
            <button type="button" disabled={!openCount} onClick={copy} className={`${plainBtn} sm:ml-auto`}>
              Copy for a touch-up pass
            </button>
          </div>
        )}
        {copied && (
          <p role="status" className="text-sm text-neutral-700">
            {copied}
          </p>
        )}
      </header>

      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        {load.state === "loading" && <p className="text-lg text-neutral-600">Loading the notes…</p>}
        {load.state === "off" && (
          <p className="text-lg">This box keeps no notes: it has no store for them (MERLE_QUIZ_DB is not set).</p>
        )}
        {load.state === "failed" && <p className="text-lg text-red-700">The notes could not be read. Try a reload.</p>}
        {load.state === "ok" && groups.length === 0 && (
          <p className="text-lg text-neutral-600">
            {view === "open"
              ? "No open notes. Tap a bird at the feeder and choose “Something not quite right?” to leave one."
              : "Nothing has been marked fixed yet."}
          </p>
        )}
        {groups.map((g) => (
          <section key={g.species_sci} className="rounded-lg border border-black/10 bg-white p-4 shadow-sm">
            <div className="mb-3 flex gap-3">
              <Portrait sci={g.species_sci} common={g.species_common} />
              <div className="min-w-0">
                <h2 className="text-xl font-semibold leading-tight">{g.species_common}</h2>
                <p className="text-sm text-neutral-500 italic">{g.species_sci}</p>
                <p className="mt-1 text-sm text-neutral-700">
                  {g.notes.length} note{g.notes.length === 1 ? "" : "s"}
                  {NOTE_KINDS.map((k) => {
                    const n = g.notes.filter((x) => x.kind === k).length;
                    return n ? ` · ${n} ${k === "looks" ? "look" : "move"}${n === 1 ? "" : "s"}` : "";
                  }).join("")}
                </p>
                <Link
                  href={`/aviary/feeder/looks?q=${encodeURIComponent(g.species_common)}`}
                  className="mt-1 inline-flex min-h-12 items-center text-base underline"
                >
                  See how it&apos;s drawn
                </Link>
              </div>
            </div>
            <ul className="flex flex-col gap-2">
              {g.notes.map((n) => (
                <NoteRow
                  key={`${n.id}:${n.status}:${n.kind}:${n.text}`}
                  note={n}
                  onChange={change(n.id)}
                  onDelete={remove(n.id)}
                  onPhotos={refresh}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
