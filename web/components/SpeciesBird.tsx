"use client";

// The bird on a species page (#812): the feeder's model of this species,
// alive on a branch, beside the photo it was drawn from. It sings along
// with whatever recording the page is playing, and can be turned round by
// hand. three.js and the model arrive only once the panel is on screen,
// and the drawing stops whenever it is scrolled away or the tab is hidden.
// The bird comes in from off stage when the panel is first really seen
// (#874), with a soft flutter where the browser allows one; a viewer who
// asked for reduced motion finds it already there.
// Enlarge (#917) lifts the same stage, canvas and all, into a big panel
// over the page: its box becomes `position: fixed` and an empty slot of
// the old size keeps its place in the rail, so nothing behind moves.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { birdShow, plumageChoices } from "@/lib/feederSpecies";
import type { BirdStage } from "./birdStage";
import {
  HELP_FOLD_H,
  canEnlarge,
  dragTurn,
  enlargedSize,
  pinchZoom,
  tiltLimits,
  wheelZoom,
  type EntranceSide,
} from "@/lib/speciesBird";
import { playFlutter } from "@/lib/wingFlutter";

type Props = {
  sci: string;
  common: string;
  /** The clip the page is playing, or null; and the element playing it. */
  playing: string | null;
  audio: () => HTMLAudioElement | null;
  singing: boolean;
  onSing?: () => void;
};

/** A keypress turns the bird this share of the stage's width. */
const KEY_TURN_PX = 0.08;

/** In the rail a finger's drag must go this far sideways before its up and
 * down tips the bird: by then the browser has not taken it for a scroll. */
const TOUCH_SIDEWAYS_PX = 12;
/** One press of the big panel's plus or minus: two notches of a wheel. */
const BUTTON_ZOOM_PX = 200;
/** The big panel grows from the rail, and shrinks back, in this long. */
const GROW_MS = 280;
const GROW_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** A click outside the panel this soon after it opened is the second half
 * of a double click on Enlarge, not a wish to close it. */
const OPEN_GUARD_MS = 500;
const SCROLL_KEYS = ["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

// 48 px targets (#917): the page's visitors include older ones. Three of
// them share a narrow rail (a tablet on its side) by giving up a little
// width each, and wrap before they would crowd their words.
// Their lettering is a little larger in the big panel, where there is room.
const ACTION_BASE = "stamp pointer-events-auto min-h-12 grow whitespace-nowrap rounded border border-linebright bg-[#101b16]/90 px-1 text-ink enabled:hover:bg-panel-2";
const ACTION_RAIL = `${ACTION_BASE} max-w-28 basis-24 text-[10px]`;
const ACTION_BIG = `${ACTION_BASE} max-w-36 basis-32 text-xs`;
const TOOL = "stamp min-h-12 min-w-12 whitespace-nowrap rounded border border-linebright bg-[#101b16]/90 px-3 text-xs text-ink enabled:hover:bg-panel-2";
const ZOOM = "min-h-12 min-w-12 rounded border border-linebright bg-[#101b16]/90 text-2xl leading-none text-ink enabled:hover:bg-panel-2";

/** Grow the stage's box out of the rail, or shrink it back (#917). The
 * canvas is already laid out, and drawn, at its big size (one resize of
 * the drawing buffer each way); the whole box is then scaled evenly, so
 * the bird is never stretched, by the amount that draws the bird as large
 * as the rail does, and clipped to the rail's rectangle. Both ends meet
 * the bird as the rail draws it, and only the compositor works in between.
 * Nothing, and no animations, for a viewer who asked for reduced motion. */
function grow(
  stage: BirdStage | null,
  el: HTMLElement | null,
  cv: HTMLElement | null,
  place: HTMLElement | null,
  veil: HTMLElement | null,
  toggleH: number,
  back: boolean,
): Animation[] {
  if (!stage || !el || !cv || !place || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return [];
  const from = place.getBoundingClientRect();
  const to = el.getBoundingClientRect();
  const pic = cv.getBoundingClientRect();
  const railH = from.height - toggleH;
  if (from.width <= 0 || railH <= 0 || pic.width <= 0 || pic.height <= 0) return [];
  const k = stage.scaleFor(from.width, railH) / stage.scaleFor(pic.width, pic.height);
  // The middle of the big picture lands on the middle of the rail's.
  const x = from.left + from.width / 2 - to.left - k * (pic.left + pic.width / 2 - to.left);
  const y = from.top + railH / 2 - to.top - k * (pic.top + pic.height / 2 - to.top);
  // Shrunk, only the picture shows, and only as much of it as the rail
  // has room for: the foot's writing is too small to read at that size.
  const edge = 1;
  const left = Math.max((from.left - to.left - x) / k, pic.left - to.left + edge);
  const top = Math.max((from.top - to.top - y) / k, pic.top - to.top + edge);
  const right = to.width - Math.min((from.right - to.left - x) / k, pic.right - to.left - edge);
  const bottom = to.height - Math.min((from.bottom - to.top - y) / k, pic.bottom - to.top - edge);
  const small = {
    transform: `translate(${x}px, ${y}px) scale(${k})`,
    clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px)`,
  };
  const full = { transform: "translate(0px, 0px) scale(1)", clipPath: "inset(0px 0px 0px 0px)" };
  // Shrunk, it stays so until React has put the box back in the rail.
  const timing: KeyframeAnimationOptions = { duration: GROW_MS, easing: GROW_EASE, fill: back ? "forwards" : "none" };
  const moves = [el.animate(back ? [full, small] : [small, full], timing)];
  if (veil) moves.push(veil.animate(back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], timing));
  // The buttons and the plumage choice would be shrunk past reading with
  // the picture: they come in once it is nearly its full size, and are
  // gone before it has shrunk far.
  const fade = back
    ? [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }]
    : [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }];
  for (const part of el.querySelectorAll("[data-grow-fade]")) moves.push(part.animate(fade, timing));
  return moves;
}

export function SpeciesBird({ sci, common, playing, audio, singing, onSing }: Props) {
  const choices = plumageChoices(sci);
  const [plumage, setPlumage] = useState(choices?.[0]);
  const [spread, setSpread] = useState(false);
  const kind = birdShow(sci).kind;
  const limits = tiltLimits(kind);
  // The slot keeps the stage's place in the rail; the box is the stage
  // itself, in the slot or lifted out of it over the page.
  const slot = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const enlargeButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [landed, setLanded] = useState(false);
  const [help, setHelp] = useState(false);
  // Whether enlarging is worth offering here, and the big panel's size.
  const [view, setView] = useState<{ offer: boolean; w: number; h: number } | null>(null);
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

  // Enlarge is offered only where the bird would be drawn clearly bigger:
  // not on a phone. A window that stops qualifying closes the panel.
  useEffect(() => {
    const el = slot.current;
    if (!el) return;
    const measure = () => {
      const offer = canEnlarge({ w: el.clientWidth, h: el.clientHeight }, window.innerWidth, window.innerHeight);
      setView({ offer, ...enlargedSize(window.innerWidth, window.innerHeight) });
      if (!offer) setOpen(false);
    };
    const sized = new ResizeObserver(measure);
    sized.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      sized.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Like dragging, enlarging waits for the bird to be down.
  useEffect(() => {
    if (state !== "ready" || landed) return;
    const timer = setInterval(() => {
      if (stage.current?.ready && !stage.current.entering) setLanded(true);
    }, 200);
    return () => clearInterval(timer);
  }, [state, landed]);

  const growing = useRef<Animation[]>([]);
  const shrinking = useRef<Animation[]>([]);
  const openedAt = useRef(0);
  const toggleH = choices ? 48 : 0;
  const close = () => {
    if (shrinking.current.length) return;
    setHelp(false);
    // Closed while still growing: the same animations run back from where
    // they have got to, and hold their first frame until the box is home.
    const coming = growing.current.filter((a) => a.playState === "running");
    growing.current = [];
    for (const a of coming) {
      a.effect?.updateTiming({ fill: "both" });
      a.reverse();
    }
    const moves = coming.length
      ? coming
      : grow(stage.current, box.current, canvas.current, slot.current, veil.current, toggleH, true);
    if (!moves.length) return setOpen(false);
    shrinking.current = moves;
    moves[0].finished.then(() => setOpen(false), () => undefined);
  };
  // The latest `close`, for the listeners on the document.
  const shut = useRef(close);
  useEffect(() => {
    shut.current = close;
  });

  // Focus goes into the panel as it opens and back to Enlarge as it shuts.
  // While it is open the view stays where the hand leaves it; once shut it
  // waits its usual moment in the rail and eases back to the bird's pose.
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    const s = stage.current;
    if (s) s.keepTurn = open;
    if (open) {
      wasOpen.current = true;
      openedAt.current = performance.now();
      growing.current = grow(s, box.current, canvas.current, slot.current, veil.current, toggleH, false);
      closeButton.current?.focus({ preventScroll: true });
    } else if (wasOpen.current) {
      wasOpen.current = false;
      for (const a of [...growing.current, ...shrinking.current]) a.cancel();
      growing.current = [];
      shrinking.current = [];
      s?.hold(false);
      (enlargeButton.current ?? canvas.current)?.focus({ preventScroll: true });
    }
  }, [open, toggleH]);

  // Escape closes it, and the page behind neither scrolls nor moves: there
  // is nothing to scroll inside the panel, so every wheel and finger move
  // is swallowed (the canvas has already taken its own for the zoom), and
  // so are the keys that scroll.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        shut.current();
        return;
      }
      // The keys that scroll a page do nothing, wherever the focus is (a
      // click on the foot's words leaves it on the page itself); the
      // canvas has already taken its arrows by now.
      if (SCROLL_KEYS.includes(e.key) || (e.key === " " && !(e.target instanceof HTMLButtonElement))) e.preventDefault();
      // Tab from outside the panel comes back into it.
      if (e.key === "Tab" && !box.current?.contains(document.activeElement)) {
        e.preventDefault();
        closeButton.current?.focus({ preventScroll: true });
      }
    };
    // A wheel with ctrl held is the browser's own zoom: left alone.
    const hold = (e: Event) => {
      if (!(e instanceof WheelEvent && e.ctrlKey)) e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("wheel", hold, { passive: false });
    document.addEventListener("touchmove", hold, { passive: false });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("wheel", hold);
      document.removeEventListener("touchmove", hold);
    };
  }, [open]);

  // Keep the wings free of idle stretches even while the beak track is
  // loading, or between recordings in a round of Sing to Me.
  useEffect(() => {
    if (state === "ready" && stage.current) stage.current.playback = singing || playing !== null;
  }, [state, singing, playing]);

  // Reuse just the small beak tracks for the profile's repeated calls.
  // Raw and enhanced recordings have different URLs and different envelopes.
  const tracks = useRef(new Map<string, { track: Float32Array; durationS: number }>());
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
      const cached = tracks.current.get(src);
      if (cached) {
        stage.current?.sing({ ...cached, clock: () => a.currentTime });
        return;
      }
      try {
        const [{ bandEnvelope, beakTrack }, res] = await Promise.all([import("@/lib/feeder"), fetch(src)]);
        if (!res.ok || dead) return;
        const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await res.arrayBuffer());
        if (dead) return;
        const track = beakTrack(bandEnvelope(sound.getChannelData(0), sound.sampleRate));
        tracks.current.set(src, { track, durationS: sound.duration });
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
  const pointers = useRef(new Map<number, { x: number; y: number; side: number }>());
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stage.current;
    if (!s?.ready || s.entering || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (pointers.current.size >= 2) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY, side: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
    s.hold(true);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = pointers.current.get(e.pointerId);
    const s = stage.current;
    if (!d || !s) return;
    if (pointers.current.size === 2) {
      const [a, b] = pointers.current.values();
      const other = d === a ? b : a;
      const before = Math.hypot(d.x - other.x, d.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      s.zoomTo(pinchZoom(s.zoom, before, after));
    } else {
      // Up and down tips the view, for a finger too (#917). In the rail the
      // page still scrolls under a finger that sets off up or down
      // (`touch-action: pan-y`: the browser takes that touch away, a few
      // moves in), so there a finger tips the bird only once its drag has
      // gone sideways: a scroll past the bird does not nod it.
      d.side += Math.abs(e.clientX - d.x);
      const tips = open || e.pointerType !== "touch" || d.side >= TOUCH_SIDEWAYS_PX;
      s.turnTo(dragTurn(s.turn, e.clientX - d.x, tips ? e.clientY - d.y : 0, e.currentTarget.clientWidth, limits));
    }
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointers.current.delete(e.pointerId) && !pointers.current.size) stage.current?.hold(false);
  };
  // "Reset view": the zoom back at once, the turn eased back.
  const reset = () => {
    stage.current?.zoomTo(1);
    stage.current?.home();
  };
  const zoomBy = (px: number) => {
    const s = stage.current;
    if (s?.ready && !s.entering) s.zoomTo(wheelZoom(s.zoom, px));
  };
  // A double click puts the zoom back; the turn too in the big panel,
  // where nothing else would (in the rail it eases back by itself).
  const onDouble = () => (open ? reset() : stage.current?.zoomTo(1));
  // The big panel is a modal dialog: Tab stays inside it.
  const onPanelKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open || e.key !== "Tab") return;
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>("canvas, button:not(:disabled)")];
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (stops.length && document.activeElement === edge) {
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    }
  };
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
    s.turnTo(dragTurn(s.turn, move[0], move[1], w, limits));
  };

  const ACTION = open ? ACTION_BIG : ACTION_RAIL;
  const fold = open && !!view && view.h < HELP_FOLD_H;
  const howTo = (
    <>
      <p className="pointer-coarse:hidden">
        Drag the bird to turn it. Drag up or down to see it from above or below. Roll the mouse wheel to zoom in and
        out. Double-click to put it back.
      </p>
      <p className="hidden pointer-coarse:block">
        Drag the bird with one finger to turn it and tip it. Pinch with two fingers to zoom in and out.
      </p>
      <p>Try the buttons at the top: the bird will sing or spread its wings.</p>
      <p>
        Press Close, or <span className="pointer-coarse:hidden">click</span>
        <span className="hidden pointer-coarse:inline">tap</span> outside the picture, to go back to the page.
      </p>
    </>
  );

  return (
    <div ref={slot} className="relative h-full w-full">
      {open && (
        <div
          ref={veil}
          aria-hidden="true"
          className="fixed inset-0 z-50 bg-bg/70"
          onClick={(e) => {
            if (e.detail > 1 || performance.now() - openedAt.current < OPEN_GUARD_MS) return;
            close();
          }}
        />
      )}
      <div
        ref={box}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? `${common}, enlarged` : undefined}
        onKeyDown={onPanelKey}
        className={
          open
            ? "fixed inset-0 z-50 m-auto flex origin-top-left flex-col overflow-hidden rounded-sm border border-linebright bg-panel shadow-2xl"
            : "h-full w-full"
        }
        style={open && view ? { width: view.w, height: view.h } : undefined}
      >
        {/* A soft pool of light behind the bird, so a crow or a junco still
            stands out from the dark panel. */}
        <div
          className={`relative w-full rounded-sm ${open ? "min-h-0 flex-1" : "h-full"} ${choices ? "pb-12" : ""}`}
          style={{ background: "radial-gradient(ellipse 60% 55% at 50% 48%, rgba(185,211,230,0.13), transparent 72%)" }}
        >
          <canvas
            ref={canvas}
            role="img"
            aria-label={`${common}${choices ? ", " + plumage : ""}, as drawn at the feeder. Drag, or use the arrow keys, to turn it round and to see it from above or below; pinch, scroll, or use plus and minus to zoom.`}
            tabIndex={0}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onLostPointerCapture={onUp}
            onKeyDown={onKey}
            onDoubleClick={onDouble}
            className={`block h-full w-full cursor-grab outline-none transition-opacity duration-300 focus-visible:ring-1 focus-visible:ring-linebright active:cursor-grabbing ${
              open ? "touch-none" : "touch-pan-y"
            } ${state === "ready" ? "opacity-100" : "opacity-0"}`}
          />
          {state === "ready" && (
            <div
              data-grow-fade
              className={`pointer-events-none absolute flex flex-wrap justify-end gap-2 ${open ? "inset-x-2 top-2" : "inset-x-1 top-0"}`}
            >
              <button
                type="button"
                className={`${ACTION} disabled:opacity-50 data-[singing=true]:border-led data-[singing=true]:text-led`}
                data-singing={singing}
                disabled={!onSing}
                title={!onSing ? "No recordings available" : undefined}
                onClick={onSing}
              >
                {singing ? "Stop singing" : "Sing to Me"}
              </button>
              <button
                type="button"
                className={ACTION}
                onClick={() => {
                  stage.current?.setWings(!spread);
                  setSpread(!spread);
                }}
              >
                {!spread ? "Spread wings" : kind === "flier" ? "Resume flight" : "Fold wings"}
              </button>
              {open ? (
                <button key="close" ref={closeButton} type="button" className={ACTION} onClick={close}>
                  Close
                </button>
              ) : (
                view?.offer && (
                  <button
                    key="enlarge"
                    ref={enlargeButton}
                    type="button"
                    className={`${ACTION} disabled:opacity-50`}
                    disabled={!landed}
                    onClick={() => setOpen(true)}
                  >
                    Enlarge
                  </button>
                )
              )}
            </div>
          )}
          {state === "ready" && choices && (
            <div role="group" aria-label="Plumage" data-grow-fade className="absolute inset-x-2 bottom-1 mx-auto flex max-w-75 rounded border border-linebright bg-[#101b16]/95 p-0.5">
              {choices.map((choice) => (
                <button
                  type="button"
                  key={choice}
                  aria-pressed={plumage === choice}
                  className={`min-h-10 grow rounded-sm text-inkfaint hover:text-ink aria-pressed:bg-[#30493a] aria-pressed:text-ink ${
                    choices.length > 2 ? "px-1 text-xs tracking-wider uppercase" : "stamp whitespace-nowrap px-2 text-[10px] sm:text-xs"
                  }`}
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
          {/* On a short window the instructions wait behind "How to use",
              and open over the bird only while they are asked for. */}
          {fold && help && (
            <div id="species-bird-help" className={`absolute inset-x-2 ${choices ? "bottom-14" : "bottom-2"} space-y-1 rounded border border-linebright bg-panel p-3 text-base leading-snug text-ink`}>
              {howTo}
            </div>
          )}
        </div>
        {/* The big panel's foot (#917): how to play with it, in plain
            words and always showing, and buttons for the same things. */}
        {open && (
          <div data-grow-fade className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 border-t border-line px-4 py-3">
            {!fold && <div className="min-w-0 flex-1 basis-96 space-y-1 text-base leading-snug text-ink">{howTo}</div>}
            <div className="flex gap-2">
              {fold && (
                <button
                  type="button"
                  className={TOOL}
                  aria-expanded={help}
                  aria-controls="species-bird-help"
                  onClick={() => setHelp(!help)}
                >
                  How to use
                </button>
              )}
              <button type="button" className={ZOOM} aria-label="Zoom out" onClick={() => zoomBy(BUTTON_ZOOM_PX)}>
                −
              </button>
              <button type="button" className={ZOOM} aria-label="Zoom in" onClick={() => zoomBy(-BUTTON_ZOOM_PX)}>
                +
              </button>
              <button type="button" className={TOOL} onClick={reset}>
                Reset view
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
