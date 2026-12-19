"use client";

// The bird on a species page (#812): the feeder's model of this species,
// alive on a branch, beside the photo it was drawn from. It sings along
// with whatever recording the page is playing, and can be turned round by
// hand. three.js and the model arrive only once the panel is on screen,
// and the drawing stops whenever it is scrolled away or the tab is hidden.
// The bird comes in from off stage when the panel is first really seen
// (#874), with a soft flutter where the browser allows one; a viewer who
// asked for reduced motion finds it already there.

import { useEffect, useRef, useState } from "react";
import cards from "@/data/species-cards.json";
import { canSpreadWings, plumageChoices } from "@/lib/feederSpecies";
import type { BirdStage } from "./birdStage";
import { dragTurn, wheelZoom, type EntranceSide } from "@/lib/speciesBird";
import { playFlutter } from "@/lib/wingFlutter";

const cardFiles = new Map(Object.entries(cards));

type Props = {
  sci: string;
  common: string;
  /** The clip the page is playing, or null; and the element playing it. */
  playing: string | null;
  audio: () => HTMLAudioElement | null;
};

/** A keypress turns the bird this share of the stage's width. */
const KEY_TURN_PX = 0.08;

export function SpeciesBird({ sci, common, playing, audio }: Props) {
  const card = cardFiles.get(sci);
  const choices = plumageChoices(sci);
  const [plumage, setPlumage] = useState(choices?.[0]);
  const [spread, setSpread] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<BirdStage | null>(null);
  const [state, setState] = useState<"waiting" | "ready" | "failed">("waiting");

  // Build the stage once the panel first comes near the screen; run it only
  // while it is on screen and the tab is showing.
  useEffect(() => {
    const el = box.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    let dead = false;
    let seen = false;
    let shown = false;
    // Really on screen, not just near it; and whether it has come in yet.
    let inView = false;
    let arrived = false;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const debug = new URLSearchParams(window.location.search).get("debug") === "1";
    const arrive = () => {
      const s = stage.current;
      if (arrived || !inView || !s?.ready || document.hidden) return;
      arrived = true;
      if (still.matches) return s.land();
      const wings = s.arrive();
      if (wings > 0) playFlutter(wings);
    };
    const run = () => {
      const s = stage.current;
      if (!s?.ready) return;
      if (shown && !document.hidden && !still.matches) s.start();
      else s.stop();
    };
    const fit = () => stage.current?.resize(cv.clientWidth, cv.clientHeight);
    const build = async () => {
      try {
        const { BirdStage } = await import("./birdStage");
        if (dead) return;
        const s = new BirdStage(cv, sci);
        stage.current = s;
        fit();
        await s.load();
        if (dead) {
          s.dispose();
          return;
        }
        fit();
        if (!still.matches) s.hideForEntrance();
        if (debug) {
          // For filming: `__speciesBird.arrive("top")` plays it again.
          (window as unknown as Record<string, unknown>).__speciesBird = {
            stage: s,
            arrive: (side?: EntranceSide) => s.arrive(side),
          };
        }
        setPlumage(choices?.[0]);
        setSpread(false);
        setState("ready");
        run();
        arrive();
      } catch {
        if (!dead) setState("failed");
      }
    };
    const watch = new IntersectionObserver(
      ([e]) => {
        shown = e?.isIntersecting ?? false;
        if (shown && !seen) {
          seen = true;
          void build();
        }
        run();
      },
      { rootMargin: "200px 0px" },
    );
    watch.observe(el);
    const seeing = new IntersectionObserver(
      ([e]) => {
        inView = e?.isIntersecting ?? false;
        arrive();
      },
      { threshold: 0.4 },
    );
    seeing.observe(el);
    const onShow = () => {
      run();
      arrive();
    };
    // Reduced motion asked for while it was waiting or on its way: down.
    const onStill = () => {
      if (still.matches) stage.current?.land();
      run();
    };
    // The wheel zooms (a mouse on a wide screen). The listener is not
    // passive, so the page does not scroll while the pointer is on the bird.
    const onWheel = (e: WheelEvent) => {
      const s = stage.current;
      if (!s?.ready) return;
      e.preventDefault();
      if (s.entering) return;
      // A trackpad pinch arrives as a wheel with ctrl held: larger steps.
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      s.zoomTo(wheelZoom(s.zoom, e.ctrlKey ? dy * 4 : dy));
    };
    cv.addEventListener("wheel", onWheel, { passive: false });
    const sized = new ResizeObserver(fit);
    sized.observe(cv);
    document.addEventListener("visibilitychange", onShow);
    still.addEventListener("change", onStill);
    return () => {
      dead = true;
      watch.disconnect();
      seeing.disconnect();
      sized.disconnect();
      cv.removeEventListener("wheel", onWheel);
      document.removeEventListener("visibilitychange", onShow);
      still.removeEventListener("change", onStill);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [sci, choices]);

  // Sing along with the page's recording: the same beak track the feeder
  // makes from a clip, read against the player's own clock.
  useEffect(() => {
    const s = stage.current;
    const a = audio();
    if (!playing || !a || state !== "ready") {
      s?.sing(null);
      return;
    }
    let dead = false;
    const learn = async () => {
      const src = a.currentSrc || a.src;
      if (!src) return;
      try {
        const [{ bandEnvelope, beakTrack }, res] = await Promise.all([import("@/lib/feeder"), fetch(src)]);
        if (!res.ok || dead) return;
        const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await res.arrayBuffer());
        if (dead) return;
        const track = beakTrack(bandEnvelope(sound.getChannelData(0), sound.sampleRate));
        stage.current?.sing({ track, durationS: sound.duration, clock: () => a.currentTime });
      } catch {
        // No beak to follow: the bird just carries on.
      }
    };
    // The player may yet swap an enhanced clip for the raw one: wait for
    // the sound to start, and learn from whichever it is.
    if (!a.paused && a.readyState >= 2) void learn();
    else a.addEventListener("playing", learn, { once: true });
    return () => {
      dead = true;
      a.removeEventListener("playing", learn);
      stage.current?.sing(null);
    };
  }, [playing, audio, state]);

  // Turning it round by hand.
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stage.current;
    if (!s?.ready || s.entering || (e.pointerType === "mouse" && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    s.hold(true);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    const s = stage.current;
    if (!d || !s || d.id !== e.pointerId) return;
    // A finger only turns it: up and down is the page's scroll.
    const dy = e.pointerType === "touch" ? 0 : e.clientY - d.y;
    s.turnTo(dragTurn(s.turn, e.clientX - d.x, dy, e.currentTarget.clientWidth));
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    stage.current?.hold(false);
  };
  // A double click puts the zoom back.
  const onDouble = () => stage.current?.zoomTo(1);
  const onKey = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const s = stage.current;
    if (!s?.ready || s.entering) return;
    const w = e.currentTarget.clientWidth;
    const step = w * KEY_TURN_PX;
    const by: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (e.key === "+" || e.key === "=" || e.key === "-") {
      e.preventDefault();
      s.zoomTo(wheelZoom(s.zoom, e.key === "-" ? 100 : -100));
      return;
    }
    const move = by[e.key];
    if (!move) return;
    e.preventDefault();
    s.turnTo(dragTurn(s.turn, move[0], move[1], w));
  };

  return (
    // A soft pool of light behind the bird, so a crow or a junco still
    // stands out from the dark panel.
    <div
      ref={box}
      className={`relative h-full w-full rounded-sm ${choices ? "pb-12" : ""}`}
      style={{ background: "radial-gradient(ellipse 60% 55% at 50% 48%, rgba(185,211,230,0.13), transparent 72%)" }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${common}${choices ? ", " + plumage : ""}, as drawn at the feeder. Drag, or use the arrow keys, to turn it round; the wheel or plus and minus zoom.`}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        onDoubleClick={onDouble}
        className={`block h-full w-full cursor-grab touch-pan-y outline-none transition-opacity duration-300 focus-visible:ring-1 focus-visible:ring-linebright active:cursor-grabbing ${
          state === "ready" ? "opacity-100" : "opacity-0"
        }`}
      />
      {card && (
        <a
          href={`/species-cards/${card}`}
          download={card}
          aria-label={`Download card for ${common} (JPEG)`}
          className="stamp absolute top-0 left-1 inline-flex min-h-10 items-center gap-1 text-[10px] text-inkdim underline decoration-linebright underline-offset-4 hover:text-squirrel"
        >
          Download card ↓
        </a>
      )}
      {state === "ready" && canSpreadWings(sci) && (
        <button
          type="button"
          className="stamp absolute top-0 right-1 min-h-10 rounded border border-linebright bg-[#101b16]/90 px-2 text-[10px] text-ink hover:bg-panel-2"
          onClick={() => {
            stage.current?.setWings(!spread);
            setSpread(!spread);
          }}
        >
          {spread ? "Fold wings" : "Spread wings"}
        </button>
      )}
      {state === "ready" && choices && (
        <div role="group" aria-label="Plumage" className="absolute bottom-1 left-1/2 flex -translate-x-1/2 rounded border border-linebright bg-[#101b16]/95 p-0.5">
          {choices.map((choice) => (
            <button
              type="button"
              key={choice}
              aria-pressed={plumage === choice}
              className="stamp min-h-10 whitespace-nowrap rounded-sm px-2 text-[10px] sm:px-4 sm:text-xs text-inkfaint hover:text-ink aria-pressed:bg-[#30493a] aria-pressed:text-ink"
              onClick={() => {
                stage.current?.setPlumage(choice);
                setPlumage(choice);
              }}
            >
              {choice}
            </button>
          ))}
        </div>
      )}
      {state !== "ready" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="stamp text-xs text-inkfaint">
            {state === "failed" ? "the model could not be drawn here" : "fetching the bird …"}
          </span>
        </div>
      )}
    </div>
  );
}
