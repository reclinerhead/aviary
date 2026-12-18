"use client";

// The bird on a species page (#812): the feeder's model of this species,
// alive on a branch, beside the photo it was drawn from. It sings along
// with whatever recording the page is playing, and can be turned round by
// hand. three.js and the model arrive only once the panel is on screen,
// and the drawing stops whenever it is scrolled away or the tab is hidden.

import { useEffect, useRef, useState } from "react";
import type { BirdStage } from "./birdStage";
import { dragTurn } from "@/lib/speciesBird";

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
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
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
        setState("ready");
        run();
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
    const sized = new ResizeObserver(fit);
    sized.observe(cv);
    document.addEventListener("visibilitychange", run);
    still.addEventListener("change", run);
    return () => {
      dead = true;
      watch.disconnect();
      sized.disconnect();
      document.removeEventListener("visibilitychange", run);
      still.removeEventListener("change", run);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [sci]);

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
    if (!s?.ready || (e.pointerType === "mouse" && e.button !== 0)) return;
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
  const onKey = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const s = stage.current;
    if (!s?.ready) return;
    const w = e.currentTarget.clientWidth;
    const step = w * KEY_TURN_PX;
    const by: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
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
      className="relative h-full w-full rounded-sm"
      style={{ background: "radial-gradient(ellipse 60% 55% at 50% 48%, rgba(185,211,230,0.13), transparent 72%)" }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${common}, as drawn at the feeder. Drag, or use the arrow keys, to turn it round.`}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
        className={`block h-full w-full cursor-grab touch-pan-y outline-none transition-opacity duration-700 focus-visible:ring-1 focus-visible:ring-linebright active:cursor-grabbing ${
          state === "ready" ? "opacity-100" : "opacity-0"
        }`}
      />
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
