"use client";

// "Something not quite right?" (#810): the bottom of a bird's card, where a
// visitor leaves a note on how the bird is drawn (Looks) or how it moves
// (Moves) for the next touch-up pass. The note is credited to this box's
// station, never to a person, so there is nothing to sign.
//
// Hidden on a box without a notes store (the route answers 404). The count
// of notes already waiting is shown first, so people don't repeat each other.

import { useEffect, useRef, useState } from "react";
import { NOTE_TEXT_MAX, kindWord, waitingText, type FeederNote, type NoteKind } from "@/lib/feederNotes";

type Props = {
  species_sci: string;
  species_common: string;
  /** The card's own colours, so the box belongs to it. */
  band: string;
  ink: string;
};

type Phase = "closed" | "writing" | "saving" | "saved" | "failed";

const PROMPTS: Record<NoteKind, string> = {
  looks: "Colours, markings, size, shape… e.g. “the tail fan needs more detail”",
  moves: "A move to fix or a new one… e.g. “fan the tail fully and flap its wings”",
};

export function FeederNoteBox({ species_sci, species_common, band, ink }: Props) {
  // null until the store answers; "off" when this box keeps no notes.
  const [open, setOpen] = useState<FeederNote[] | "off" | null>(null);
  const [phase, setPhase] = useState<Phase>("closed");
  const [kind, setKind] = useState<NoteKind>("looks");
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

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

  async function save() {
    const t = text.trim();
    if (!t || tooLong) return;
    setPhase("saving");
    try {
      const r = await fetch("/aviary/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ species_sci, species_common, kind, text: t }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { note: FeederNote };
      setOpen((prev) => [...(Array.isArray(prev) ? prev : []), body.note]);
      setText("");
      setPhase("saved");
    } catch {
      setPhase("failed");
    }
  }

  const big = "min-h-14 cursor-pointer rounded-md px-4 font-mono text-lg tracking-wide";

  return (
    <div ref={boxRef} className="flex flex-col gap-2 border-t-2 border-[#17212c]/15 pt-3">
      {phase === "closed" || phase === "saved" ? (
        <>
          {phase === "saved" && (
            <p role="status" className="rounded-md bg-[#2e7d4f]/15 px-3 py-2 text-lg leading-snug">
              Thank you! Your note is saved for the next touch-up.
            </p>
          )}
          <button
            type="button"
            onClick={() => setPhase("writing")}
            className={`${big} border-2 border-[#17212c] bg-white text-left`}
          >
            {phase === "saved" ? "Add another note" : "Something not quite right?"}
          </button>
          {waiting && (
            <details className="text-base">
              <summary className="min-h-12 cursor-pointer content-center font-mono tracking-wide">
                {waiting} for the {species_common}
              </summary>
              <ul className="mt-1 flex flex-col gap-1">
                {Array.isArray(open) &&
                  open.map((n) => (
                    <li key={n.id} className="rounded bg-[#17212c]/8 px-2 py-1 leading-snug">
                      <span className="font-mono text-[13px] tracking-[0.1em] uppercase opacity-75">
                        {kindWord(n.kind)} · {n.station.toUpperCase()}
                      </span>{" "}
                      {n.text}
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
          <p className="font-display text-xl leading-tight">What’s not quite right?</p>
          <div role="radiogroup" aria-label="What the note is about" className="flex gap-2">
            {(["looks", "moves"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`${big} flex-1 border-2 whitespace-nowrap`}
                style={
                  kind === k
                    ? { background: band, color: ink, borderColor: band }
                    : { background: "white", color: "#17212c", borderColor: "#17212c" }
                }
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
                setPhase("closed");
              }
            }}
            rows={3}
            placeholder={PROMPTS[kind]}
            className="w-full rounded-md border-2 border-[#17212c] bg-white px-3 py-2 text-lg leading-snug select-text"
          />
          {tooLong && (
            <p className="text-base text-[#9b2c2c]">
              That’s a little long. Please keep it under {NOTE_TEXT_MAX} letters.
            </p>
          )}
          {phase === "failed" && (
            <p role="alert" className="text-base text-[#9b2c2c]">
              Sorry, the note didn’t save. Please try again.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!text.trim() || tooLong || phase === "saving"}
              className={`${big} flex-1 shadow disabled:cursor-default disabled:opacity-50`}
              style={{ background: band, color: ink }}
            >
              {phase === "saving" ? "Saving…" : "Save note"}
            </button>
            <button
              type="button"
              onClick={() => setPhase("closed")}
              className={`${big} border-2 border-[#17212c] bg-white`}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
