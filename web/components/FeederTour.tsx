"use client";

// The feeder's guided tour (#843): one big, plain panel, a step at a time,
// with Back and Next large enough for anyone's thumb. The steps' words are
// lib/feederTour.ts; the scene lights what each step is about.

import { TOUR_STEPS } from "@/lib/feederTour";

export function FeederTour({
  step,
  onStep,
  onClose,
}: {
  step: number;
  onStep: (step: number) => void;
  /** Skip, or the last step's button: the tour is over either way. */
  onClose: () => void;
}) {
  const s = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;
  const back = (
    <button
      type="button"
      onClick={() => onStep(step - 1)}
      disabled={step === 0}
      className="min-h-14 flex-1 cursor-pointer rounded-lg border-2 whitespace-nowrap border-[#17212c] px-4 font-mono text-xl tracking-wide disabled:cursor-default disabled:opacity-30"
    >
      ← Back
    </button>
  );
  const next = (
    <button
      type="button"
      onClick={() => (last ? onClose() : onStep(step + 1))}
      className="min-h-14 flex-[1.4] cursor-pointer rounded-lg whitespace-nowrap bg-[#2f6b4f] px-4 font-mono text-xl tracking-wide text-white shadow hover:bg-[#245a41]"
    >
      {last ? "Start watching" : "Next →"}
    </button>
  );
  const frame = "absolute z-20 rounded-2xl border-4 border-[#2f6b4f] bg-[#f6f1e4] text-[#17212c] shadow-2xl";
  // Media variants are written out in full below: Tailwind finds classes
  // by reading the source, so a variant pieced together at run time is
  // never generated.

  if (s.short) {
    // The bird's step leaves the bird and its card in view: a small panel
    // in the bottom left corner on a wide screen, beside the card (the
    // card's own split, FOCUS_WIDE_ASPECT) and clear of the two buttons in
    // the middle; on a tall one, a strip over the top buttons, since the
    // camera puts the bird just above the card. Media variants are written
    // out in full: Tailwind finds classes by reading the source.
    return (
      <section
        role="dialog"
        aria-labelledby="feeder-tour-title"
        className={`${frame} inset-x-2 top-2 p-3 ${
          s.mark === "earlier"
            ? // Over the earlier visits, which open below it.
              "mx-auto max-w-3xl sm:p-4"
            : "[@media(min-aspect-ratio:23/20)]:top-auto [@media(min-aspect-ratio:23/20)]:right-auto [@media(min-aspect-ratio:23/20)]:bottom-3 [@media(min-aspect-ratio:23/20)]:left-3 [@media(min-aspect-ratio:23/20)]:w-[min(27rem,calc(50%-13rem))] [@media(min-aspect-ratio:23/20)]:p-4"
        }`}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="feeder-tour-title" className="font-display text-2xl leading-tight">
            {s.title}
          </h2>
          <p className="shrink-0 font-mono text-base text-[#2f6b4f]">
            {step + 1} of {TOUR_STEPS.length}
          </p>
        </div>
        <p className="mt-1 text-lg leading-snug">{s.short}</p>
        <div className="mt-2 flex gap-3">
          {back}
          {next}
        </div>
      </section>
    );
  }

  // The step about the two buttons at the bottom sits just above them,
  // over a dimmed page, with arrows pointing down at them (#843). Every
  // other step sits in the middle, clear of the buttons at the top.
  const place = s.rows || s.mark === "scenes"
    ? "inset-x-3 bottom-[7.75rem] mx-auto max-h-[calc(100%-8.5rem)] max-w-xl overflow-y-auto p-5 [scrollbar-width:thin] sm:p-6"
    : "inset-x-3 top-1/2 mx-auto max-w-xl -translate-y-1/2 p-5 sm:p-7";
  return (
    <section role="dialog" aria-labelledby="feeder-tour-title" className={`${frame} ${place}`}>
      <Body step={step} onClose={onClose} />
      <div className="mt-5 flex gap-3">
        {back}
        {next}
      </div>
    </section>
  );
}

function Body({ step, onClose }: { step: number; onClose: () => void }) {
  const s = TOUR_STEPS[step];
  const last = step === TOUR_STEPS.length - 1;
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="font-mono text-base tracking-wide text-[#2f6b4f]">
          Step {step + 1} of {TOUR_STEPS.length}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 cursor-pointer rounded-md px-3 font-mono text-base tracking-wide text-[#17212c]/75 underline underline-offset-4 hover:text-[#17212c]"
        >
          {last ? "Close" : "Skip tour"}
        </button>
      </div>
      <h2 id="feeder-tour-title" className="font-display text-3xl leading-tight sm:text-4xl">
        {s.title}
      </h2>
      {/* With the buttons drawn below, a phone has no room for the lead-in. */}
      <div className={`mt-3 flex-col gap-3 text-xl leading-snug sm:flex sm:text-2xl ${s.rows ? "hidden" : "flex"}`}>
        {s.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {s.rows && (
        <ul className="mt-4 flex flex-col gap-3">
          {s.rows.map((r) => (
            <li key={r.button} className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
              {/* The button as it looks on the page; not a button here. */}
              <span
                aria-hidden
                className={`flex min-h-9 shrink-0 items-center justify-center rounded-md px-3 font-mono text-base sm:min-h-11 sm:w-44 tracking-wide text-white shadow sm:text-lg ${r.button === "live" ? "bg-[rgba(34,110,78,.95)]" : "bg-[rgba(20,30,44,.9)]"}`}
              >
                {r.button === "live" ? "Live now" : "Earlier visits"}
              </span>
              <span className="text-lg leading-snug sm:text-xl">{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {/* Where you are, as dots too: a glance says how much is left. */}
      <div className="mt-5 flex justify-center gap-2" aria-hidden>
        {TOUR_STEPS.map((_, i) => (
          <span key={i} className={`h-3 w-3 rounded-full ${i === step ? "bg-[#2f6b4f]" : "bg-[#17212c]/20"}`} />
        ))}
      </div>
    </>
  );
}
