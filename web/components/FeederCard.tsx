"use client";

// A bird's card (#752): what comes up beside a bird the visitor tapped.
// Laid out like a trading card or a broadcast's stats graphic: a band in
// the bird's own colours, its portrait with a nameplate, three big
// numbers, a line or two about it, and one large button to hear it.
//
// Everything on it is what the Aviary already serves: the roster entry and
// the portrait route. The portrait's credit stays under the portrait. The
// audience includes older visitors, so the type is large and everything a
// hand touches is at least 48 px tall. At the bottom, a note box for what
// is not quite right about the bird (#810).

import Link from "next/link";
import { useEffect } from "react";
import { portraitUrl, type RosterEntry } from "@/lib/aviary";
import { cardBlurb } from "@/lib/feeder";
import { cardColors, speciesLook } from "@/lib/feederSpecies";
import { FeederNoteBox } from "./FeederNoteBox";

export type FeederCardProps = {
  species_sci: string;
  species_common: string;
  /** The Aviary's record of the species, when it has one. */
  entry: RosterEntry | null;
  /** The bird is still at the feeder (so it can be asked to sing). */
  here: boolean;
  /** "12 min ago", in the scene's own words, or null. */
  lastHeard: string | null;
  onSong: () => void;
  /** A bird that flew over (#803): send it across the sky again. */
  onFlyAgain?: () => void;
  onClose: () => void;
};

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="flex flex-1 flex-col items-center rounded-md bg-[#17212c] px-2 py-2 text-white">
      <span className="font-display text-4xl leading-none tabular-nums">{value === null ? "–" : value.toLocaleString()}</span>
      <span className="mt-1 font-mono text-[13px] tracking-[0.14em] text-white/80 uppercase">{label}</span>
    </div>
  );
}

export function FeederCard({ species_sci, species_common, entry, here, lastHeard, onSong, onFlyAgain, onClose }: FeederCardProps) {
  const colors = cardColors(speciesLook(species_sci));
  const blurb = cardBlurb(entry?.description);
  const first = entry?.first_ts
    ? new Date(entry.first_ts * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
    : null;
  // Escape closes it, as it would any dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A note being written takes its own Escape (FeederNoteBox).
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside
      role="dialog"
      aria-label={`About the ${species_common}`}
      // Beside the bird on a wide screen, rising from the bottom on a tall
      // one: the same split the camera makes (FOCUS_WIDE_ASPECT).
      className="absolute inset-x-2 bottom-2 z-10 flex max-h-[62%] flex-col overflow-hidden rounded-xl border-4 bg-[#f6f1e4] text-[#17212c] shadow-2xl [@media(min-aspect-ratio:23/20)]:inset-x-auto [@media(min-aspect-ratio:23/20)]:top-[4.75rem] [@media(min-aspect-ratio:23/20)]:right-3 [@media(min-aspect-ratio:23/20)]:bottom-auto [@media(min-aspect-ratio:23/20)]:max-h-[calc(100%-5.5rem)] [@media(min-aspect-ratio:23/20)]:w-[min(26rem,42vw)]"
      style={{ borderColor: colors.band }}
    >
      {/* The band: whose card this is, and the way out. */}
      <header className="flex items-stretch justify-between gap-2" style={{ background: colors.band, color: colors.ink }}>
        <div className="min-w-0 py-2 pl-4">
          <p className="font-mono text-[13px] tracking-[0.2em] uppercase opacity-80">Feeder card</p>
          <h2 className="font-display text-3xl leading-tight sm:text-4xl">{species_common}</h2>
          <p className="truncate text-base italic opacity-85">{species_sci}</p>
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="m-2 min-h-12 shrink-0 cursor-pointer self-start rounded-md bg-white px-4 font-mono text-lg tracking-wide text-[#17212c] shadow"
        >
          Close ✕
        </button>
      </header>
      {/* The trim: a card's racing stripe. */}
      <div
        className="h-2 shrink-0"
        style={{
          background: `repeating-linear-gradient(115deg, ${colors.trim} 0 18px, ${colors.band} 18px 22px)`,
        }}
      />

      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3 [scrollbar-width:thin] [scrollbar-color:rgba(23,33,44,.35)_transparent]">
        {entry?.image_file && (
          <figure className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- the portrait route sizes and caches its own bytes */}
            <img
              src={portraitUrl(species_sci, { cover: true, v: entry.image_v })}
              alt={`A ${species_common}`}
              className="h-[17vh] w-full rounded-md border-2 object-cover object-[center_30%] [@media(min-aspect-ratio:23/20)]:h-[26vh]"
              style={{ borderColor: colors.trim }}
            />
            {entry.image_attribution && (
              <figcaption className="mt-1 font-mono text-[11px] leading-snug text-[#17212c]/65">{entry.image_attribution}</figcaption>
            )}
          </figure>
        )}

        {/* The numbers, the way a broadcast shows a player's. */}
        <div>
          <p className="mb-1 font-mono text-[13px] tracking-[0.14em] uppercase">Visits to this feeder</p>
          <div className="flex gap-2">
            <Stat label="Today" value={entry ? entry.today : null} />
            <Stat label="This week" value={entry ? entry.week : null} />
            <Stat label="All time" value={entry ? entry.visits : null} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {onFlyAgain && (
            <button
              type="button"
              onClick={onFlyAgain}
              className="min-h-14 flex-1 cursor-pointer rounded-md px-3 font-mono text-lg tracking-wide whitespace-nowrap shadow"
              style={{ background: colors.band, color: colors.ink }}
            >
              ↻ Watch it again
            </button>
          )}
          {here || (entry?.showcase?.length ?? 0) > 0 ? (
            <button
              type="button"
              onClick={onSong}
              className="min-h-14 flex-1 cursor-pointer rounded-md px-3 font-mono text-lg tracking-wide whitespace-nowrap shadow"
              style={{ background: colors.band, color: colors.ink }}
            >
              ▶ Best song
            </button>
          ) : (
            <p className="flex min-h-14 flex-1 items-center rounded-md bg-[#17212c]/10 px-4 text-lg">
              {onFlyAgain ? "It flew over the yard." : "It has flown off for now."}
            </p>
          )}
          {entry && (
            <Link
              href={`/aviary/${encodeURIComponent(species_sci)}`}
              className="flex min-h-14 flex-1 items-center justify-center rounded-md border-2 border-[#17212c] px-3 font-mono text-lg tracking-wide whitespace-nowrap"
            >
              More about it
            </Link>
          )}
        </div>

        {(first || lastHeard) && (
          <dl className="grid grid-cols-2 gap-x-3 border-y-2 py-2 text-lg" style={{ borderColor: colors.trim }}>
            {lastHeard && (
              <div>
                <dt className="font-mono text-[13px] tracking-[0.14em] uppercase opacity-75">Last heard</dt>
                <dd className="font-display text-xl">{lastHeard}</dd>
              </div>
            )}
            {first && (
              <div>
                <dt className="font-mono text-[13px] tracking-[0.14em] uppercase opacity-75">First heard here</dt>
                <dd className="font-display text-xl">{first}</dd>
              </div>
            )}
          </dl>
        )}

        {blurb && <p className="text-lg leading-snug">{blurb}</p>}

        {/* What's not quite right (#810): a note for the next touch-up. */}
        <FeederNoteBox
          key={species_sci}
          species_sci={species_sci}
          species_common={species_common}
          band={colors.band}
          ink={colors.ink}
        />

      </div>
    </aside>
  );
}
