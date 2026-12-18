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
      className="min-h-14 flex-1 cursor-pointer rounded-lg border-2 border-[#17212c] px-4 font-mono text-xl tracking-wide disabled:cursor-default disabled:opacity-30"
    >
      ← Back
    </button>
  );
  const next = (
    <button
      type="button"
      onClick={() => (last ? onClose() : onStep(step + 1))}
      className="min-h-14 flex-[1.4] cursor-pointer rounded-lg bg-[#2f6b4f] px-4 font-mono text-xl tracking-wide text-white shadow hover:bg-[#245a41]"
    >
      {last ? "Start watching" : "Next →"}
    </button>
  );
  const frame = "absolute z-20 rounded-2xl border-4 border-[#2f6b4f] bg-[#f6f1e4] text-[#17212c] shadow-2xl";
  const wide = "[@media(min-aspect-ratio:23/20)]";

  if (s.short) {
    // The bird's step leaves room for the bird and its card: beside the
    // card on a wide screen (the card's own split, FOCUS_WIDE_ASPECT); on a
    // tall one, a strip over the top buttons, since the camera puts the
    // bird just above the card.
    return (
      <>
        <section
          role="dialog"
          aria-labelledby="feeder-tour-title-short"
          className={`${frame} inset-x-2 top-2 p-3 ${wide}:hidden`}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="feeder-tour-title-short" className="font-display text-2xl leading-tight">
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
        <section
          role="dialog"
          aria-labelledby="feeder-tour-title"
          className={`${frame} hidden p-5 ${wide}:bottom-24 ${wide}:left-3 ${wide}:block ${wide}:w-[min(34rem,calc(100%-min(26rem,42vw)-2.5rem))]`}
        >
          <Body step={step} onClose={onClose} compact />
          <div className="mt-3 flex gap-3">
            {back}
            {next}
          </div>
        </section>
      </>
    );
  }

  // Every other step sits in the middle, clear of the buttons at the top
  // and the bottom it may be pointing at.
  return (
    <section
      role="dialog"
      aria-labelledby="feeder-tour-title"
      className={`${frame} inset-x-3 top-1/2 mx-auto max-w-xl -translate-y-1/2 p-5 sm:p-7`}
    >
      <Body step={step} onClose={onClose} />
      <div className="mt-5 flex gap-3">
        {back}
        {next}
      </div>
    </section>
  );
}

function Body({ step, onClose, compact = false }: { step: number; onClose: () => void; compact?: boolean }) {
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
      <h2 id="feeder-tour-title" className={`font-display leading-tight ${compact ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}>
        {s.title}
      </h2>
      <div className={`mt-3 flex flex-col gap-3 leading-snug ${compact ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"}`}>
        {s.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {/* Where you are, as dots too: a glance says how much is left. */}
      <div className={`flex justify-center gap-2 ${compact ? "mt-3" : "mt-5"}`} aria-hidden>
        {TOUR_STEPS.map((_, i) => (
          <span key={i} className={`h-3 w-3 rounded-full ${i === step ? "bg-[#2f6b4f]" : "bg-[#17212c]/20"}`} />
        ))}
      </div>
    </>
  );
}
