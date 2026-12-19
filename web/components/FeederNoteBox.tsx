"use client";

// "Something not quite right?" (#810): the bottom of a bird's card, where a
// visitor leaves a note on how the bird is drawn (Looks) or how it moves
// (Moves) for the next touch-up pass; the species page shows the same box
// under its bird. The note is credited to this box's
// station, never to a person, so there is nothing to sign.
//
// Hidden on a box without a notes store (the route answers 404). The count
// of notes already waiting is shown first, so people don't repeat each other.
// Up to NOTE_PHOTO_MAX reference photos ride with a note (#814): chosen
// here, shrunk in the browser, shown as thumbnails under the text box (tap
// for full size, Remove for a mistake) and sent after the note is saved.

import { useEffect, useRef, useState } from "react";
import { NOTE_PHOTO_MAX, NOTE_TEXT_MAX, kindWord, waitingText, type FeederNote, type NoteKind, type NotePhoto } from "@/lib/feederNotes";
import {
  PhotoViewer,
  ThumbRow,
  dropPreview,
  localThumb,
  sendPhoto,
  shrinkPhoto,
  storedThumb,
  type ShrunkPhoto,
  type ThumbItem,
} from "./notePhotos";

type Props = {
  species_sci: string;
  species_common: string;
  /** The card's own colours, so the box belongs to it. */
  band: string;
  ink: string;
  /** Told when the box opens for writing and when it closes (the species
   * page makes room for it). */
  onWriting?: (writing: boolean) => void;
  /** "card": the feeder card's cream and ink. "page": the species page's own
   * dark panel, outlined stamp buttons like its "detection" (#824). */
  theme?: NoteTheme;
};

export type NoteTheme = "card" | "page";

/** Every surface the box draws, in each look. */
const THEMES = {
  card: {
    root: "border-t-2 border-[#17212c]/15 pt-3",
    big: "min-h-14 cursor-pointer rounded-md px-4 font-mono text-lg tracking-wide",
    plain: "border-2 border-[#17212c] bg-white",
    dashed: "border-2 border-dashed border-[#17212c] bg-white",
    thanks: "rounded-md bg-[#2e7d4f]/15 px-3 py-2 text-lg leading-snug",
    warn: "text-base text-[#9b2c2c]",
    summary: "min-h-12 cursor-pointer content-center font-mono tracking-wide",
    item: "rounded bg-[#17212c]/8 px-2 py-1 leading-snug",
    heading: "font-display text-xl leading-tight",
    field: "w-full rounded-md border-2 border-[#17212c] bg-white px-3 py-2 text-lg leading-snug select-text",
    off: "border-2 border-[#17212c] bg-white text-[#17212c]",
    on: "border-2",
    save: "shadow",
  },
  page: {
    root: "",
    big: "stamp min-h-12 cursor-pointer rounded-sm px-3 text-xs transition-colors",
    plain: "border border-line text-inkdim hover:border-linebright hover:text-ink",
    dashed: "border border-dashed border-line text-inkdim hover:border-linebright hover:text-ink",
    thanks: "rounded-sm border border-line px-3 py-2 text-center text-sm leading-snug text-ink",
    warn: "text-sm text-notice",
    summary: "stamp min-h-10 cursor-pointer content-center text-center text-balance text-[10px] text-inkdim hover:text-ink",
    item: "rounded-sm border border-line px-2 py-1 text-sm leading-snug text-ink",
    heading: "font-display text-lg leading-tight text-ink",
    field:
      "w-full rounded-sm border border-line bg-panel2 px-3 py-2 text-sm leading-snug text-ink outline-none select-text placeholder:text-inkfaint focus:border-linebright",
    off: "border border-line text-inkdim hover:border-linebright hover:text-ink",
    on: "border border-linebright bg-panel2 text-ink",
    save: "border border-linebright text-ink hover:bg-panel2",
  },
} as const;

type Phase = "closed" | "writing" | "saving" | "saved" | "failed";

const PROMPTS: Record<NoteKind, string> = {
  looks: "Colours, markings, size, shape… e.g. “the tail fan needs more detail”",
  moves: "A move to fix or a new one… e.g. “fan the tail fully and flap its wings”",
};

export function FeederNoteBox({ species_sci, species_common, band, ink, onWriting, theme = "card" }: Props) {
  const t = THEMES[theme];
  const card = theme === "card";
  // null until the store answers; "off" when this box keeps no notes.
  const [open, setOpen] = useState<FeederNote[] | "off" | null>(null);
  const [phase, setPhase] = useState<Phase>("closed");
  const [kind, setKind] = useState<NoteKind>("looks");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<ShrunkPhoto[]>([]);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(false);
  const [viewing, setViewing] = useState<ThumbItem | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The previews are freed when the card goes.
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => photosRef.current.forEach(dropPreview), []);

  useEffect(() => {
    let dead = false;
    fetch(`/aviary/notes?species=${encodeURIComponent(species_sci)}`, { cache: "no-store" })
      .then(async (r) => {
        if (dead) return;
        if (r.status === 404) return setOpen("off");
        if (!r.ok) return setOpen([]);
        const body = (await r.json()) as { notes: FeederNote[] };
        if (!dead) setOpen(body.notes);
      })
      .catch(() => {
        if (!dead) setOpen([]);
      });
    return () => {
      dead = true;
    };
  }, [species_sci]);

  const writing = phase === "writing" || phase === "saving" || phase === "failed";
  useEffect(() => {
    onWriting?.(writing);
  }, [writing, onWriting]);

  // Opening the box scrolls it into view: on a phone the card is short.
  useEffect(() => {
    if (phase !== "writing") return;
    boxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    textRef.current?.focus({ preventScroll: true });
  }, [phase]);

  if (open === "off") return null;
  const count = open === null ? 0 : open.length;
  const waiting = waitingText(count);
  const tooLong = [...text].length > NOTE_TEXT_MAX;

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    const room = NOTE_PHOTO_MAX - photos.length;
    const picked = [...files].slice(0, Math.max(0, room));
    setShrinking(true);
    setPhotoNote(files.length > room ? `Only ${NOTE_PHOTO_MAX} photos can go with a note.` : null);
    const done: ShrunkPhoto[] = [];
    for (const f of picked) {
      try {
        done.push(await shrinkPhoto(f));
      } catch {
        setPhotoNote("One picture couldn’t be read. Try a JPEG or PNG.");
      }
    }
    setPhotos((prev) => [...prev, ...done].slice(0, NOTE_PHOTO_MAX));
    setShrinking(false);
  }

  function removePhoto(item: ThumbItem) {
    setPhotos((prev) => {
      const gone = prev.find((p) => p.key === item.key);
      if (gone) dropPreview(gone);
      return prev.filter((p) => p.key !== item.key);
    });
    setPhotoNote(null);
  }

  // Leaving the box drops what was chosen for it; the text stays.
  function cancel() {
    photos.forEach(dropPreview);
    setPhotos([]);
    setPhotoNote(null);
    setPhase("closed");
  }

  async function save() {
    const t = text.trim();
    if (!t || tooLong || shrinking) return;
    setPhase("saving");
    try {
      const r = await fetch("/aviary/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ species_sci, species_common, kind, text: t }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { note: FeederNote };
      // The note is in; now its photos, one at a time.
      const sent: NotePhoto[] = [];
      for (const p of photos) {
        const stored = await sendPhoto(body.note.id, p);
        if (stored) sent.push(stored);
      }
      const missed = photos.length - sent.length;
      photos.forEach(dropPreview);
      setPhotos([]);
      setPhotoNote(
        missed
          ? `${missed} photo${missed === 1 ? "" : "s"} didn’t upload. You can add ${missed === 1 ? "it" : "them"} on the notes page.`
          : null,
      );
      setOpen((prev) => [...(Array.isArray(prev) ? prev : []), { ...body.note, photos: sent }]);
      setText("");
      setPhase("saved");
    } catch {
      setPhase("failed");
    }
  }

  const big = t.big;

  return (
    <div ref={boxRef} className={`flex flex-col gap-2 ${t.root}`}>
      {phase === "closed" || phase === "saved" ? (
        <>
          {phase === "saved" && (
            <p role="status" className={t.thanks}>
              Thank you! Your note is saved for the next touch-up.
            </p>
          )}
          {phase === "saved" && photoNote && <p className={t.warn}>{photoNote}</p>}
          <button
            type="button"
            onClick={() => {
              setPhotoNote(null);
              setPhase("writing");
            }}
            className={`${big} ${t.plain} ${card ? "text-left" : "mx-auto w-full max-w-75 text-center max-sm:text-[10px]"}`}
          >
            {phase === "saved" ? "Add another note" : "Something not quite right?"}
          </button>
          {waiting && (
            <details className={card ? "text-base" : "text-sm"}>
              <summary className={t.summary}>
                {waiting} for the {species_common}
              </summary>
              <ul className="mt-1 flex flex-col gap-1">
                {Array.isArray(open) &&
                  open.map((n) => (
                    <li key={n.id} className={t.item}>
                      <span className="font-mono text-[13px] tracking-[0.1em] uppercase opacity-75">
                        {kindWord(n.kind)} · {n.station.toUpperCase()}
                      </span>{" "}
                      {n.text}
                      {n.photos.length > 0 && (
                        <div className="mt-1">
                          <ThumbRow items={n.photos.map(storedThumb)} onOpen={setViewing} theme={theme} />
                        </div>
                      )}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="flex flex-col gap-2"
        >
          <p className={t.heading}>What’s not quite right?</p>
          <div role="radiogroup" aria-label="What the note is about" className="flex gap-2">
            {(["looks", "moves"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`${big} flex-1 whitespace-nowrap ${kind === k ? t.on : t.off}`}
                style={card && kind === k ? { background: band, color: ink, borderColor: band } : undefined}
              >
                {kind === k ? "● " : "○ "}
                {kindWord(k)}
              </button>
            ))}
          </div>
          <label className="sr-only" htmlFor={`note-${species_sci}`}>
            Your note about the {species_common}
          </label>
          <textarea
            id={`note-${species_sci}`}
            ref={textRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Escape leaves the note, not the whole card.
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              }
            }}
            rows={3}
            placeholder={PROMPTS[kind]}
            className={t.field}
          />
          <ThumbRow
            items={photos.map(localThumb)}
            onOpen={setViewing}
            onRemove={removePhoto}
            busy={phase === "saving"}
            theme={theme}
          />
          {photos.length < NOTE_PHOTO_MAX && (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void addPhotos(e.target.files);
                  e.target.value = ""; // the same file can be chosen again after a Remove
                }}
              />
              <button
                type="button"
                disabled={shrinking || phase === "saving"}
                onClick={() => fileRef.current?.click()}
                className={`${big} ${t.dashed} text-left disabled:opacity-50`}
              >
                {shrinking
                  ? "Getting the photo ready…"
                  : photos.length
                    ? `Add another photo (${photos.length} of ${NOTE_PHOTO_MAX})`
                    : "Add a reference photo (optional)"}
              </button>
            </>
          )}
          {photoNote && <p className={t.warn}>{photoNote}</p>}
          {tooLong && (
            <p className={t.warn}>
              That’s a little long. Please keep it under {NOTE_TEXT_MAX} letters.
            </p>
          )}
          {phase === "failed" && (
            <p role="alert" className={t.warn}>
              Sorry, the note didn’t save. Please try again.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!text.trim() || tooLong || shrinking || phase === "saving"}
              className={`${big} flex-1 ${t.save} disabled:cursor-default disabled:opacity-50`}
              style={card ? { background: band, color: ink } : undefined}
            >
              {phase === "saving" ? "Saving…" : "Save note"}
            </button>
            <button
              type="button"
              onClick={cancel}
              className={`${big} ${t.plain}`}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {viewing && <PhotoViewer item={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
