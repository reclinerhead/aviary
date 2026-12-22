"use client";

// The Aviary (epic #182 Phase 1, issue #183): the Earl Birdwatch GUI.
// Everything here READS -- the page renders earl.db (via /aviary/* routes)
// and the live bus; the listener is never touched. The pages share this
// file: `Aviary` is the /aviary page (species grid + live ticker + today's
// visitors), `SpeciesProfile` the /aviary/[species] page -- the frame
// Phases 2-4 fill in with real portraits, prose, and the visits chart --
// then `AviaryEvents` (#211), `AviaryMask` (#593) and `AviaryWeather`
// (#652), one per masthead tab.
//
// Live mechanics are the Field Journal's: hydrate over HTTP, then merge
// live audio/events on top over mqtt.js (the BROWSER build -- the hard-won
// default-entry gotcha), prepend with stable content-derived keys so the
// hydration/live overlap is a no-op, never a duplicate row. The no-layout-
// shift rule runs throughout: every event row reserves its player slot,
// empty states reserve their panels' footprint, and the grid re-sorts ONLY
// on a sort click -- live counts land in place, lifers append at the end.

import mqtt from "mqtt/dist/mqtt.esm";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { WeatherStationView, useWeatherFeed } from "@/components/WeatherStationView";
import {
  AUDIO_EVENTS_TOPIC,
  AUDIO_SOURCES_TOPIC,
  AUDIO_STATUS_TOPIC,
  AudioEvent,
  AudioSource,
  BirdEvent,
  audioEventFrom,
  audioEventKey,
  busUrl,
  parseAudioEvent,
  parseAudioSources,
  sourceListenLabel,
  sourcesListening,
} from "@/lib/bus";
import {
  ARRIVALS_24H_S,
  ARRIVALS_WEEK_S,
  AnalysisStats,
  RosterEntry,
  SortDir,
  SortKey,
  TodayTile,
  GAIN_STEPS,
  archiveStats,
  clipUrl,
  coerceGain,
  enhancedClipUrl,
  cropPosition,
  dayAnchor,
  dayGroups,
  dayStart,
  liferNumber,
  newArrivals,
  nextBefore,
  parseSpeciesFilter,
  portraitAspect,
  portraitUrl,
  reconcileOrder,
  reconcileRail,
  rhythmCaption,
  rhythmCellExplain,
  rhythmStrip,
  AviaryNotice,
  aviaryTitle,
  dismissNotice,
  isNoticeDismissed,
  MASK_QUERY_KEY,
  type MaskEntry,
  type MaskFilter,
  type MaskPayload,
  effectiveMask,
  maskShown,
  maskStats,
  readSessionQuery,
  writeSessionQuery,
  mastheadSub,
  pickVisibleNotice,
  NOTICE_CHAIN_CAP,
  noticeChain,
  FACT_DISMISS_COOKIE,
  FACT_DISMISS_MAX_AGE_S,
  factIdOf,
  isAmbientKind,
  NOTICE_KIND_INK,
  type NoticeInk,
  championPaths,
  slotPaths,
  demoNoticesFor,
  mergeNewBestNotices,
  newBestChanges,
  newBestNotice,
  rareReturnNotice,
  rareReturns,
  readLifeListQuery,
  removalUrl,
  rivalLine,
  rosterOrder,
  archivePills,
  ARCHIVE_PILL_TOP,
  undismissNotice,
  ruleStamp,
  RULE_THRESHOLD_STEPS,
  type SpeciesRule,
  coerceRuleThreshold,
  speciesMatches,
  shareOfYard,
  writeLifeListQuery,
  standingFor,
  todayVisitors,
  voiceProse,
  weatherChips,
  weatherChipExplain,
  yardRecords,
  refreshUrl,
  refreshStep,
  refreshLabel,
  REFRESH_HOLD_S,
  type RefreshEvent,
  type RefreshUi,
  fieldNote,
  type FieldNote,
  journalStamp,
  earlierLabel,
  type JournalEntry,
} from "@/lib/aviary";
import {
  QUIZ_DISMISS_COOKIE,
  QUIZ_DISMISS_MAX_AGE_S,
  quizIdOf,
  revealHeadline,
  tallyLines,
  yardRevealLine,
  type QuizAnswerResult,
} from "@/lib/quiz";
import { FeederNoteBox } from "@/components/FeederNoteBox";
import { SpeciesBird } from "@/components/SpeciesBird";
import { nextCall, songPauseMs } from "@/lib/speciesBird";
import cards from "@/data/species-cards.json";
import { plumageChoices } from "@/lib/feederSpecies";
import { VisitsChart } from "@/components/VisitsChart";
import { WinterScene } from "@/components/Winter";

// Ticker sizing: hydrate the newest 50, let live arrivals grow it to 80
// before the oldest fall off -- the JOURNAL_LIMIT idea, one namespace over.
const HYDRATE_LIMIT = 50;
const TICKER_CAP = 80;
// The archive's page size (#211): one fetch per scroll-reach, deduped by
// key against the cursor's deliberate one-row overlap.
const ARCHIVE_PAGE = 100;

// `live`: arrived over the bus. Hydrated rows arrive already-read: they get
// no filed-flash on mount (the broadcast view's openedWith lesson); only live
// arrivals flare. Carried on the row, not in a ref -- render can't read refs
// without the React Compiler skipping the dashboard (#679).
type TickerEvent = AudioEvent & { key: string; live: boolean };
// `live`: arrived over the bus, not loaded from an archive page -- only these
// glow. The default is "from the store, no glow", so a refetch re-reads a
// live row as ordinary history and it can't glow a second time.
type ArchiveRow = BirdEvent & { key: string; live: boolean };

// --- Formatting (locale-side -- the audio namespace is epoch end to end) ----

const timeOf = (ts: number) =>
  new Date(ts * 1000).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
const dayOf = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
const dateOf = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString([], {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
/** The hero's "listening since" value (#260): dayOf plus the year, because
 * this date is the one place the band speaks about years, not days. */
const sinceOf = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
/** Time alone for today's moments, day + time for older ones. `midnight`
 * comes from state (computed once on mount), never Date.now() in render --
 * the SSR/hydration rule; rows only exist client-side anyway. */
const stampOf = (ts: number, midnight: number | null) =>
  midnight !== null && ts >= midnight
    ? timeOf(ts)
    : `${dayOf(ts)} · ${timeOf(ts)}`;
/** dayOf with the year only when it isn't this one (dayLabelOf's rule):
 * the strip's day vocabulary, shared by its moment line and the rare
 * visitor's first-heard day (#603) -- a yard listening since last year has
 * rare birds first heard last year, and "Sep 2" alone would lie by a year.
 * Render-time `new Date()` is safe here: the strip selects its notice
 * post-mount and never takes part in hydration. */
const dayWithYearOf = (ts: number) => {
  const d = new Date(ts * 1000);
  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: "numeric" as const }),
  });
};
/** The announcement strip's moment line (#602): date AND time, always --
 * a notice can sit under the tab bar past midnight, so stampOf's time-alone
 * shortcut for today would mislead. */
const whenOf = (ts: number) => `${dayWithYearOf(ts)} · ${timeOf(ts)}`;
/** The archive's day headers (#211): weekday + date, the year only when it
 * isn't this one. Render-time locale calls are fine here for the same reason
 * stampOf's are -- archive rows only exist client-side. */
const dayLabelOf = (day: number) => {
  const d = new Date(day * 1000);
  return d.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(d.getFullYear() === new Date().getFullYear()
      ? {}
      : { year: "numeric" }),
  });
};
/** Seconds-into-day -> "5:41 am", the records panel's clock voice (#220). */
const clockOf = (secs: number) => {
  const h24 = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return `${h24 % 12 || 12}:${String(m).padStart(2, "0")} ${h24 < 12 ? "am" : "pm"}`;
};
/** A local epoch -> the date input's "yyyy-mm-dd" (dayAnchor's inverse leg:
 * both sides speak the VIEWER's calendar, never UTC's). */
const dateInputOf = (ts: number) => {
  const d = new Date(ts * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
};

// --- The placeholder portrait (Phase 2 replaces it with Wikipedia's) --------

/** The launchpad's Earl bird (launchpad/index.html icon-bird), copied not
 * abstracted -- the Homestead precedent -- so the module wears one glyph on
 * every surface. Structure strokes in currentColor; the tile's ink scale
 * carries it. */
function BirdGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 20h16" />
      <path d="M11.5 20v-2.2" />
      <path d="M11.5 17.8c-2.8-.4-4.4-2.5-4.4-5.2 0-3 2.2-5.1 4.9-5.1 1.9 0 3.3.9 4.1 2.3l2.9 1-2.4 1.5c-.2 3.3-2 5.2-5.1 5.5Z" />
      <circle cx="13.4" cy="9.9" r="0.5" />
    </svg>
  );
}

/** The portrait slot (#184): the enrichment pass's Wikipedia photo when the
 * roster says one exists, the reserved placeholder block otherwise -- one
 * geometry, so enrichment landing can never shift a tile. A photo that
 * 404s (shelf pruned by hand, pass half-run) falls back to the placeholder,
 * never a broken image. Lazy: only portraits in view fetch. */
function Portrait({
  sci,
  has,
  alt,
  glyphClass,
  className,
  w,
  h,
  boxAspect,
  style,
  thumb,
  v,
}: {
  sci: string;
  has: boolean;
  alt: string;
  glyphClass: string;
  className: string;
  // The portrait's real shape (#185), NULL on rows awaiting the pass's
  // backfill -- unknown means "keep the old centered crop", never a guess.
  w?: number | null;
  h?: number | null;
  /** The fixed box's own ratio (4/3 for tiles, 1 for thumbs). */
  boxAspect: number;
  /** Geometry the caller reserves (the profile's true-aspect figure). It
   * rides BOTH branches, so the placeholder holds exactly the shape the
   * photo will take -- enrichment landing can't shift the page. */
  style?: React.CSSProperties;
  /** Tile-sized sibling ask (#495) -- the small surfaces. Default full,
   * so a caller that says nothing keeps the profile-grade file. The
   * route falls back to the full file for an un-backfilled species, so
   * the swap can never change geometry (same source, same aspect). */
  thumb?: boolean;
  /** The roster's shelf version (#495): present, the URL is
   * immutable-cacheable; absent, the older 86400 policy applies. */
  v?: string | null;
}) {
  const [lost, setLost] = useState(false);
  if (has && !lost)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- the portrait route owns thumbs and versioned caching (#495)
      <img
        src={portraitUrl(sci, { thumb, v })}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setLost(true)}
        // Crop from the TOP for portrait-orientation sources: a bird's head
        // sits high in the frame, and a centered crop of a tall photo cuts
        // exactly the part that identifies it (#185).
        style={{ ...style, objectPosition: cropPosition(w, h, boxAspect) }}
        className={`${className} object-cover`}
      />
    );
  return (
    <span
      style={style}
      className={`${className} flex flex-col items-center justify-center gap-1 text-inkfaint`}
    >
      <BirdGlyph className={glyphClass} />
      <span className="stamp text-[9px]">portrait pending</span>
    </span>
  );
}

/** The ticker's identity thumb (#192): the music player's search-result
 * idiom, one stack over -- a small square portrait leading the row so the
 * eye finds the bird before the words. Species without a portrait yet
 * (un-enriched, a fresh lifer, a failed load) wear the glyph in the same
 * reserved square -- one geometry, never a broken image. Decorative
 * alt="": the species name sits right beside it. */
function TickerThumb({
  sci,
  has,
  w,
  h,
  v,
  // The archive (#211) wears the same thumb at h-16; the ticker keeps its
  // h-9. Two real callers, one geometry rule -- the size is the only knob.
  box = "h-9 w-9",
  glyph = "h-5 w-5",
}: {
  sci: string;
  has: boolean;
  w?: number | null;
  h?: number | null;
  /** The roster's shelf version (#495), from the same lookup that already
   * answers `has` -- these squares are the most thumb-shaped surface on
   * the board, so the ask is unconditional here. */
  v?: string | null;
  box?: string;
  glyph?: string;
}) {
  const [lost, setLost] = useState(false);
  return (
    <span
      className={`flex ${box} shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-panel text-inkfaint`}
    >
      {has && !lost ? (
        // eslint-disable-next-line @next/next/no-img-element -- the portrait route owns thumbs and versioned caching (#495)
        <img
          src={portraitUrl(sci, { thumb: true, v })}
          alt=""
          loading="lazy"
          onError={() => setLost(true)}
          // Square box: same top-crop rule, so a tall photo keeps its head
          // even at 36px, where a decapitated bird is unidentifiable (#185).
          style={{ objectPosition: cropPosition(w, h, 1) }}
          className="h-full w-full object-cover"
        />
      ) : (
        <BirdGlyph className={glyph} />
      )}
    </span>
  );
}

// --- Clip playback -----------------------------------------------------------

type ClipPlayer = {
  playing: string | null;
  faded: ReadonlySet<string>;
  // Clips proven to have no `-enh` sibling (#331), learned the only way the
  // pass allows: by asking for one and being 404'd. See `rawOnly` in the hook.
  rawOnly: ReadonlySet<string>;
  enhanced: boolean;
  setEnhanced: (on: boolean) => void;
  // Makeup gain (#189): one of GAIN_STEPS, applied to whatever plays next
  // AND to whatever is playing now -- loudness is a listening-session knob,
  // not a per-clip property, so it acts immediately where the raw/enh switch
  // deliberately waits for the next clip.
  gain: number;
  setGain: (v: number) => void;
  toggle: (clip: string, skipEnhanced?: boolean) => void;
  // The element doing the playing, or null before the first clip: the
  // species page's bird (#812) sings along with it.
  element: () => HTMLAudioElement | null;
};

// Where the gain step sleeps between sessions (#189). One key for the whole
// Aviary on purpose: the three views each own a player instance, but "my
// speakers, my room, my ears" is one fact -- a boost chosen on the dashboard
// should greet you on the archive.
const GAIN_KEY = "aviary.clip-gain";

/** One shared <audio> per view: clicking a second clip stops the first
 * (two yards' worth of birdsong at once is noise, not data). A clip that
 * fails to load is marked faded -- pruned past the retention window is the
 * normal end of a clip's life, the Field Journal's pruned-thumbnail rule.
 *
 * ENHANCED PLAYBACK (issue #190). In enhanced mode the player asks for the
 * pass's `-enh` sibling first and, if the route 404s, retries the raw clip
 * and says nothing. That silent retry IS the existence check: the pass keeps
 * no state about which clips it has processed -- file existence is the
 * source of truth, deliberately -- so the only honest way to ask "is there
 * an enhanced version?" is to ask for it. A clip only earns the faded mark
 * once the RAW file is gone too, which is the one thing that actually means
 * the recording is pruned.
 *
 * Every key here -- `playing`, `faded`, `pending` -- is the RAW clip path,
 * never the sibling. Rows are identified by the recording, not by which
 * rendering of it happened to play, so flipping the mode mid-session can't
 * strand a lit button or double-mark a faded one.
 *
 * MAKEUP GAIN (issue #189). The element's own volume only attenuates, and
 * the complaint is the opposite one: a finch at rms 0.019 under a passing
 * plane needs boosting ABOVE unity. So the element's output is routed
 * through a WebAudio graph -- MediaElementSource -> GainNode -> a
 * compressor leaned on as a limiter -> destination. The element itself
 * stays: it keeps streaming, seeking, and the whole error/fallback path
 * above untouched; only where its sound goes changes. The graph is built
 * exactly once, around the element, at the same moment the element is born
 * -- inside `toggle`, a click handler -- because an AudioContext created
 * outside a user gesture starts suspended and stays there (autoplay
 * policy), and because `createMediaElementSource` is a one-way, once-only
 * claim on the element: the src-swapping retry in `start` must flow through
 * the SAME graph, never occasion a new one. The limiter is the price of
 * offering 8x at all -- a loud clip under full boost would otherwise hard-
 * clip, and insurance here is a few lines. The setting persists to
 * localStorage because someone who needs 4x needs it every session. */
function useClipPlayer(): ClipPlayer {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playingRef = useRef<string | null>(null);
  // Aborted when an attempt ends, which is what makes each attempt's failure
  // signals identifiable -- see the note in `start`.
  const attemptRef = useRef<AbortController | null>(null);
  const enhancedRef = useRef(true);
  // The gain rides refs alongside its state for the same reason `enhanced`
  // does: `toggle` and the graph must read the current value without
  // subscribing the callbacks to it.
  const ctxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const gainRef = useRef(1);
  const [playing, setPlaying] = useState<string | null>(null);
  const [faded, setFaded] = useState<ReadonlySet<string>>(new Set());
  // Issue #331: the fallback below already discovers that a clip has no
  // enhanced sibling -- it just used to throw that away, so the control kept
  // saying ENH while raw audio played. For weeks that made a completely idle
  // enhancement pipeline look like a working feature (pearl had siblings for
  // 3.3% of its clips and nobody could tell by listening). Remembering the
  // answer is the whole fix; a control that reports a state the system is not
  // in is worse than one that admits it doesn't have the goods.
  const [rawOnly, setRawOnly] = useState<ReadonlySet<string>>(new Set());
  // Default ON: a faint bird under a plane is the case that motivated the
  // pass, and the raw clip is one click away for the A/B.
  const [enhanced, setEnhancedState] = useState(true);
  const [gain, setGainState] = useState(1);

  // The persisted gain lands post-mount, not in the initializer: this is a
  // client component but Next still renders it once on the server, where
  // there is no localStorage and the initializer would bake in a different
  // answer than the browser's -- a hydration mismatch. Unity first paint,
  // then the stored step lands in the control's fixed geometry (content
  // change, not layout -- the counts-land-in-place rule).
  useEffect(() => {
    const stored = coerceGain(localStorage.getItem(GAIN_KEY));
    gainRef.current = stored;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setGainState(stored);
  }, []);

  const stop = useCallback((clip: string | null) => {
    playingRef.current = clip;
    setPlaying(clip);
  }, []);

  /** Point the element at one rendering of `clip` and play it.
   *
   * A missing file reports itself TWICE -- the element's `error` event and
   * the `play()` promise's rejection, in an order that varies by engine --
   * and the fallback made that a real bug: the error event would kick off
   * the raw retry, and then the stale rejection from the *enhanced* attempt
   * would land, read the now-current state, and mark a clip faded that was
   * at that moment playing perfectly. (Measured: a clip with no sibling fell
   * back to raw, fetched 200, and still wore the faded stamp.)
   *
   * So each attempt owns an AbortController. Whichever signal arrives first
   * aborts it and acts; the second sees an aborted controller and returns.
   * Listeners are registered against the signal, so a superseded attempt
   * detaches itself rather than lingering to misjudge its successor.
   *
   * The raw retry re-enters through the local `attempt`, never `start`
   * itself: a callback that names itself inside its own initializer makes
   * the React Compiler skip the whole hook (#679). */
  const start = useCallback(
    (a: HTMLAudioElement, clip: string, useEnhanced: boolean) => {
      function attempt(useEnhanced: boolean) {
        attemptRef.current?.abort();
        const ctl = new AbortController();
        attemptRef.current = ctl;
        const enh = useEnhanced ? enhancedClipUrl(clip) : null;

        const failed = () => {
          if (ctl.signal.aborted) return; // this attempt was already resolved
          ctl.abort();
          if (enh !== null) {
            // No sibling for this one. Fall back quietly -- an un-enhanced
            // clip is not an error, it's a clip the pass hasn't reached yet.
            // This silent retry IS the existence check (see the hook's
            // note), and #331 is simply that we now REMEMBER the answer
            // instead of discarding it: the audio stays uninterrupted, the
            // label stops lying. Since #325 enhances on a 5-15 minute tick, a
            // clip lands here mostly in the window before its first pass -- a
            // normal, recurring state, which is exactly why it deserves
            // honest chrome rather than an error.
            setRawOnly((prev) => new Set(prev).add(clip));
            attempt(false);
            return;
          }
          setFaded((prev) => new Set(prev).add(clip));
          stop(null);
        };

        a.addEventListener("error", failed, { signal: ctl.signal });
        a.src = enh ?? clipUrl(clip);
        a.play().catch(failed);
        stop(clip);
      }
      attempt(useEnhanced);
    },
    [stop],
  );

  const toggle = useCallback(
    (clip: string, skipEnhanced = false) => {
      let a = audioRef.current;
      if (!a) {
        a = new Audio();
        a.addEventListener("ended", () => stop(null));
        audioRef.current = a;
        // First gesture, only chance (#189): build the graph here or never.
        // Element -> gain -> limiter -> speakers. The limiter's numbers are
        // ordinary brick-wall-ish values -- start squashing at -6 dB, hard
        // ratio, fast attack -- inaudible at unity and the thing standing
        // between an 8x crow and digital clipping.
        try {
          const ctx = new AudioContext();
          const gainNode = ctx.createGain();
          gainNode.gain.value = gainRef.current;
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -6;
          limiter.knee.value = 6;
          limiter.ratio.value = 12;
          limiter.attack.value = 0.003;
          limiter.release.value = 0.25;
          ctx
            .createMediaElementSource(a)
            .connect(gainNode)
            .connect(limiter)
            .connect(ctx.destination);
          ctxRef.current = ctx;
          gainNodeRef.current = gainNode;
        } catch {
          // No WebAudio (or a claimed element) leaves the bare element
          // wired straight to the speakers -- playback at unity, exactly
          // the pre-#189 behavior. The knob goes dead; the birds don't.
        }
      }
      // A tab backgrounded mid-session can suspend the context; waking it
      // is idempotent and cheap, so ask every time rather than tracking.
      if (ctxRef.current?.state === "suspended") void ctxRef.current.resume();
      if (playingRef.current === clip) {
        attemptRef.current?.abort();
        a.pause();
        stop(null);
        return;
      }
      start(a, clip, enhancedRef.current && !skipEnhanced);
    },
    [start, stop],
  );

  const setGain = useCallback((v: number) => {
    const snapped = coerceGain(v);
    gainRef.current = snapped;
    setGainState(snapped);
    try {
      localStorage.setItem(GAIN_KEY, String(snapped));
    } catch {
      // Storage full or blocked: the session keeps its gain, the next one
      // starts at whatever last persisted. Not worth surfacing.
    }
    const ctx = ctxRef.current;
    const gainNode = gainNodeRef.current;
    // A short ramp, not a jump -- an instant coefficient change mid-
    // waveform is an audible click. 20 ms is below "fade" and above "pop".
    if (ctx && gainNode)
      gainNode.gain.setTargetAtTime(snapped, ctx.currentTime, 0.02);
  }, []);

  const setEnhanced = useCallback((on: boolean) => {
    enhancedRef.current = on;
    setEnhancedState(on);
    // Whatever is playing was rendered the other way; let it finish rather
    // than restarting it under the listener (house rule #1's spirit -- the
    // control changes what plays NEXT, it doesn't yank the current clip).
  }, []);

  useEffect(
    () => () => {
      attemptRef.current?.abort();
      audioRef.current?.pause();
      audioRef.current = null;
      // The context holds an OS audio handle; closing it releases the
      // element it claimed too. Best-effort -- an already-closed context
      // rejects, and unmount has nobody to tell.
      void ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      gainNodeRef.current = null;
    },
    [],
  );

  const element = useCallback(() => audioRef.current, []);

  return {
    playing,
    faded,
    rawOnly,
    enhanced,
    setEnhanced,
    gain,
    setGain,
    toggle,
    element,
  };
}

/** Sing to Me uses the profile's one player. The last call stays in the
 * round through the quiet gap, when the player itself has no lit slot. */
function useSpeciesPlayer(entry: RosterEntry | null) {
  const player = useClipPlayer();
  const { playing, faded, rawOnly, toggle } = player;
  const calls = useMemo(
    () => entry ? [...new Set(slotPaths(entry))].filter((clip) => clip && !faded.has(clip)) : [],
    [entry, faded],
  );
  const [round, setRound] = useState<string[]>([]);
  const singing = round.length > 0 && calls.length > 0;

  // Only schedule after the clip ends (or both renderings fail). Changing
  // the gain, turning the bird or swapping plumage leaves the timer alone.
  useEffect(() => {
    if (!singing || playing) return;
    const timer = window.setTimeout(() => {
      const next = nextCall(calls, round, Math.random());
      setRound(next);
      // Avoid a fresh 404 on every repeat. A manual play still checks again.
      toggle(next[0], rawOnly.has(next[0]));
    }, songPauseMs(Math.random()));
    return () => window.clearTimeout(timer);
  }, [singing, playing, calls, round, rawOnly, toggle]);

  return {
    ...player,
    singing,
    canSing: calls.length > 0,
    toggleSinging() {
      if (singing) {
        setRound([]);
        if (playing) toggle(playing);
      } else if (calls.length) {
        // Start in the click itself so mobile browsers allow the first play.
        setRound([calls[0]]);
        if (playing !== calls[0]) toggle(calls[0]);
      }
    },
    toggle(clip: string) {
      // A manual choice takes over even during a pause.
      setRound([]);
      toggle(clip);
    },
  };
}

/** The raw/enhanced switch, in a panel's label row. Two states, both always
 * rendered at a fixed width -- it reads as one instrument nameplate rather
 * than a control that resizes as you use it (house rule #1). */
function EnhanceToggle({ player }: { player: ClipPlayer }) {
  // ENH is selected but what's actually sounding is the raw file (#331).
  const fellBack =
    player.enhanced &&
    player.playing !== null &&
    player.rawOnly.has(player.playing);
  return (
    <span className="flex items-center gap-1">
      <span className="stamp text-[9px] text-inkfaint">audio</span>
      <span className="flex overflow-hidden rounded-sm border border-line">
        {([
          ["raw", false],
          ["enh", true],
        ] as const).map(([label, on]) => (
          <button
            key={label}
            type="button"
            onClick={() => player.setEnhanced(on)}
            aria-pressed={player.enhanced === on}
            title={
              on
                ? fellBack
                  ? "enhanced selected — but this recording has no enhanced version yet, so you are hearing it raw"
                  : "play the enhanced clip — band-limited, denoised, normalized"
                : "play the clip exactly as Earl recorded it"
            }
            className={`stamp w-8 py-0.5 text-[9px] transition-colors ${
              player.enhanced === on
                ? // Selected-but-not-delivered wears the faint ink instead of
                  // the squirrel accent (#331): the nameplate stops asserting
                  // a treatment the audio isn't getting. Same box, same
                  // weight -- only the colour tells the truth.
                  on && fellBack
                  ? "bg-panel2 text-inkfaint"
                  : "bg-panel2 text-squirrel"
                : "text-inkfaint hover:text-inkdim"
            }`}
          >
            {label}
          </button>
        ))}
      </span>
    </span>
  );
}

/** The makeup-gain switch (#189): EnhanceToggle's nameplate one knob over,
 * four steps from unity to the 8x rescue setting. Steps rather than a
 * slider because the panel's vocabulary is discrete states at fixed widths
 * -- and because "a bit louder / much louder / as loud as it goes" is the
 * entire decision anyone makes here. Persistent chrome: it renders whether
 * or not a clip is loaded, identical geometry in every state (house rule
 * #1) -- the setting is FOR the next clip as much as the current one. */
function GainControl({ player }: { player: ClipPlayer }) {
  return (
    <span className="flex items-center gap-1">
      <span className="stamp text-[9px] text-inkfaint">gain</span>
      <span className="flex overflow-hidden rounded-sm border border-line">
        {GAIN_STEPS.map((step) => (
          <button
            key={step}
            type="button"
            onClick={() => player.setGain(step)}
            aria-pressed={player.gain === step}
            title={
              step === 1
                ? "play at the recorded level"
                : step === 8
                  ? "boost ×8 — rescue the faintest recordings (a limiter keeps loud clips from clipping)"
                  : `boost quiet recordings ×${step}`
            }
            className={`stamp w-7 py-0.5 text-[9px] transition-colors ${
              player.gain === step
                ? "bg-panel2 text-squirrel"
                : "text-inkfaint hover:text-inkdim"
            }`}
          >
            {step}×
          </button>
        ))}
      </span>
    </span>
  );
}

/** The label row's audio cluster: the raw/enh switch with the gain knob
 * beside it, one span mounted identically by all three panels that own a
 * player. flex-wrap is the width story: "Latest Events" + both nameplates
 * outgrow the 340px rail, so there the gain steps take a second right-
 * aligned line -- decided by the viewport at layout, never re-decided while
 * you watch (house rule #1 governs shifts, not breakpoints). */
function AudioControls({ player, centered = false }: { player: ClipPlayer; centered?: boolean }) {
  return (
    <span className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${centered ? "justify-center" : "justify-end"}`}>
      <EnhanceToggle player={player} />
      <GainControl player={player} />
    </span>
  );
}

/** New Arrivals' window switch (#224): the EnhanceToggle nameplate, one
 * knob over -- two states, both always rendered at a fixed width. */
function ArrivalsToggle({
  windowS,
  onChange,
}: {
  windowS: number;
  onChange: (s: number) => void;
}) {
  return (
    <span className="flex items-center gap-1">
      <span className="stamp text-[9px] text-inkfaint">window</span>
      <span className="flex overflow-hidden rounded-sm border border-line">
        {(
          [
            ["24h", ARRIVALS_24H_S],
            ["7d", ARRIVALS_WEEK_S],
          ] as const
        ).map(([label, s]) => (
          <button
            key={label}
            type="button"
            onClick={() => onChange(s)}
            aria-pressed={windowS === s}
            title={
              s === ARRIVALS_24H_S
                ? "species first heard in the last 24 hours"
                : "species first heard in the last week"
            }
            className={`stamp w-8 py-0.5 text-[9px] transition-colors ${
              windowS === s
                ? "bg-panel2 text-squirrel"
                : "text-inkfaint hover:text-inkdim"
            }`}
          >
            {label}
          </button>
        ))}
      </span>
    </span>
  );
}

/** New Arrivals (#224): the yard's newest species, featured -- a lifer is
 * the most exciting thing Earl ever reports, and it deserves more than a
 * ticker row. Each arrival is a card: the portrait at full rail width (the
 * 4:3 top-crop tile idiom -- the head stays in frame; a lifer the
 * enrichment loop hasn't dressed yet wears the pending glyph in the same
 * reserved frame), names, the first-heard moment, its lifer number, and a
 * play slot for the first-contact recording. Derives from the roster the
 * grid already maintains -- zero new fetches -- so a live lifer surfaces
 * here the moment the bus announces it (the ticker-prepend precedent:
 * appearing IS this panel's purpose; existing cards never reorder). The
 * empty state holds the panel's footprint, which is most days -- the quiet
 * frame is what makes a card landing feel like an event. */
function NewArrivals({
  roster,
  now,
  midnight,
  player,
}: {
  roster: Record<string, RosterEntry>;
  now: number | null;
  midnight: number | null;
  player: ClipPlayer;
}) {
  const [windowS, setWindowS] = useState<number>(ARRIVALS_24H_S);
  const entries = Object.values(roster);
  const arrivals = now === null ? [] : newArrivals(entries, now - windowS);
  return (
    <section
      id="new-arrivals"
      className="panel scroll-mt-4 rounded-sm border border-line bg-panel"
    >
      <PanelLabel
        title="New Arrivals"
        right={<ArrivalsToggle windowS={windowS} onChange={setWindowS} />}
      />
      <div className="px-4 pb-4">
        {arrivals.length === 0 ? (
          <div className="flex min-h-[88px] items-center justify-center rounded-sm border border-line bg-panel2">
            <span className="stamp px-4 text-center text-xs text-inkfaint">
              no new species in the last{" "}
              {windowS === ARRIVALS_24H_S ? "24 hours" : "week"}
            </span>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {arrivals.map((e) => {
              const lifer = liferNumber(entries, e.species_sci);
              return (
                <li
                  key={e.species_sci}
                  className="overflow-hidden rounded-sm border border-line bg-panel2"
                >
                  <Link
                    href={`/aviary/${encodeURIComponent(e.species_sci)}`}
                    className="block"
                  >
                    <Portrait
                      sci={e.species_sci}
                      has={Boolean(e.image_file)}
                      alt={e.species_common}
                      glyphClass="h-12 w-12"
                      w={e.image_w}
                      h={e.image_h}
                      v={e.image_v}
                      thumb
                      boxAspect={4 / 3}
                      style={{ aspectRatio: "4 / 3" }}
                      className="w-full border-b border-line bg-panel"
                    />
                  </Link>
                  <div className="flex items-center gap-2.5 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/aviary/${encodeURIComponent(e.species_sci)}`}
                        className="block truncate text-base text-ink transition-colors hover:text-squirrel"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {e.species_common}
                      </Link>
                      <p className="truncate text-[11px] italic text-inkdim">
                        {e.species_sci}
                      </p>
                      <div className="stamp mt-0.5 flex flex-wrap gap-x-2 text-[9px] text-inkfaint">
                        <span>first heard {stampOf(e.first_ts, midnight)}</span>
                        <span>via {e.first_source}</span>
                        {lifer && <span>lifer No. {lifer.n}</span>}
                      </div>
                    </div>
                    {/* The first-contact recording, right where the
                        excitement is (#220's affordance, promoted). */}
                    <PlaySlot clip={e.first_clip} player={player} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The reserved player slot every event row carries (fixed w-12 x h-8, the
 * no-layout-shift rule): a play/stop control when the event has a clip, the
 * quiet "faded" stamp once its file is known pruned, and a dim placeholder
 * dot when the clip write failed -- never a missing element, never a broken
 * player. Playing wears --led: green means live. */
/** One entry of the species hero's recordings row (#551 Phase 2): a play
 * slot beside a stamp label and the take's confidence + date in the display
 * face. Three callers (best recording, second call, third call) share it so
 * the three can never drift apart. Only the best recording renders before
 * its take exists (the loading dash); a call the bird hasn't shown yet is
 * not rendered at all (#675). */
function RecordingEntry({
  label,
  clip,
  confidence,
  ts,
  player,
}: {
  label: string;
  clip: string | null;
  confidence: number | null;
  ts: number | null;
  player: ClipPlayer;
}) {
  return (
    <div className="flex items-center gap-3">
      <PlaySlot clip={clip} player={player} />
      <div className="min-w-0">
        <dt className="stamp text-[9px] text-inkfaint">{label}</dt>
        <dd
          className="text-sm leading-tight text-ink"
          style={{ fontFamily: "var(--font-display)" }}
          title="BirdNET's confidence in this identification (0–1)"
        >
          {/* The dt says which recording; the number still needs to say
              what KIND of number it is (#189). */}
          {confidence != null ? (
            <>
              <span className="stamp text-[9px] text-inkfaint">conf </span>
              {confidence.toFixed(2)}
            </>
          ) : (
            "—"
          )}
          {ts != null && (
            <span className="text-inkfaint"> · {dateOf(ts)}</span>
          )}
        </dd>
      </div>
    </div>
  );
}

function PlaySlot({
  clip,
  player,
}: {
  clip: string | null;
  player: ClipPlayer;
}) {
  // One size everywhere (#341). The best-recording slot wore a larger `big`
  // variant from #333, when it led a block of its own; since #339 put it at
  // the head of the metadata row, POSITION carries the prominence and the
  // extra size only read as an inconsistency next to first contact.
  const box = "flex h-8 w-12 shrink-0 items-center justify-center rounded-sm border";
  const glyph = "h-3 w-3";
  if (!clip)
    return (
      <span className={`${box} border-line text-inkfaint`} title="no clip">
        <span className="text-[9px]">·</span>
      </span>
    );
  if (player.faded.has(clip))
    return (
      <span
        className={`${box} border-line`}
        title="clip faded — pruned past the retention window"
      >
        <span className="stamp text-[9px] text-inkfaint">faded</span>
      </span>
    );
  const on = player.playing === clip;
  // Issue #331: this recording is known to have no enhanced sibling while the
  // panel says ENH -- so the slot says so too. A hairline notch in the corner,
  // not a badge: it must read at a glance without competing with the play
  // control, and it occupies geometry the box already reserved, so nothing
  // moves when the answer arrives mid-session (house rule #1).
  const raw = player.enhanced && player.rawOnly.has(clip);
  return (
    <button
      type="button"
      onClick={() => player.toggle(clip)}
      aria-label={on ? "Stop the clip" : "Play the clip"}
      title={
        raw
          ? "play the recording — raw: the enhancement pass hasn't reached this clip yet"
          : on
            ? "stop"
            : "play the recording"
      }
      className={`${box} relative transition-colors ${
        on
          ? "border-led text-led"
          : "border-linebright text-inkdim hover:border-squirrel hover:text-squirrel"
      }`}
    >
      {on ? (
        <svg viewBox="0 0 16 16" className={`lamp ${glyph}`} aria-hidden="true">
          <rect x="3.5" y="3.5" width="9" height="9" fill="currentColor" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" className={glyph} aria-hidden="true">
          <path d="M4.5 2.8v10.4L13 8Z" fill="currentColor" />
        </svg>
      )}
      {raw && (
        <span
          aria-hidden="true"
          className="stamp absolute right-0.5 top-0 text-[7px] leading-none text-inkfaint"
        >
          r
        </span>
      )}
    </button>
  );
}

// --- Shared chrome -----------------------------------------------------------

function PanelLabel({
  title,
  right,
}: {
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-3">
      <h2
        className="text-lg text-ink"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {title}
      </h2>
      {right}
    </div>
  );
}

/** Tone for one source status word on the masthead line. capturing is the
 * warm accent (something just landed); online is the live green; offline
 * fades out; silent/starting stay readable without claiming either extreme. */
function sourceStatusClass(label: string): string {
  if (label === "capturing") return "text-turkey";
  if (label === "online") return "text-led";
  if (label === "offline") return "text-inkfaint";
  if (label === "silent" || label === "starting") return "text-inkdim";
  return "text-inkdim";
}

/** Earl's presence, off the retained audio/status ("online"/"offline" with
 * Last Will -- the weather/status contract): the masthead lamp that lets the
 * ticker's empty state mean what it says. Any other retained string renders
 * verbatim -- a future Earl can be "on coffee break" too. Beneath the lamp,
 * a single line of per-source health from retained audio/sources (name +
 * [status], comma-separated) so the yard's ears are visible without a
 * second panel. */
function EarlLamp({
  busUp,
  status,
  sources,
  now,
}: {
  busUp: boolean;
  status: string | null;
  sources: AudioSource[] | null;
  now: number | null;
}) {
  let lamp: ReactNode;
  if (!busUp)
    lamp = <span className="stamp text-xs text-inkfaint">bus quiet</span>;
  else if (status === "online")
    lamp = (
      <span className="flex items-center gap-1.5">
        <span className="lamp h-2 w-2 rounded-full bg-led" />
        <span className="stamp text-xs text-led">earl, on the air</span>
      </span>
    );
  else if (status === "offline")
    lamp = (
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full bg-inkfaint opacity-60" />
        <span className="stamp text-xs text-inkfaint">earl, off the air</span>
      </span>
    );
  else if (status)
    lamp = (
      <span className="flex items-center gap-1.5">
        <span className="breathe h-2 w-2 rounded-full bg-turkey" />
        <span className="stamp text-xs text-inkdim">earl · {status}</span>
      </span>
    );
  else
    lamp = (
      <span className="stamp text-xs text-inkfaint">no word from earl</span>
    );

  // Sources only matter while the bus is up and Earl has published a
  // roster -- an empty list is a legitimate "no workers configured" and
  // stays quiet rather than inventing a line. Capturing needs a clock: the
  // dashboard's minute-ticked `now`, passed in, never Date.now() in render.
  // The React Compiler cached that read with the line (keyed on the sources
  // alone), and Earl republishes sources only on a state change -- so a
  // source read "capturing" for as long as it stayed online (#679).
  const sourceLine =
    busUp && now !== null && sources && sources.length > 0 ? (
      <div className="hidden max-w-[min(100vw-2rem,28rem)] text-right stamp text-[10px] leading-snug sm:block">
        {sources.map((s, i) => {
          const label = sourceListenLabel(s, now);
          return (
            <span key={s.name}>
              {i > 0 && <span className="text-inkfaint">, </span>}
              <span className="text-inkdim">{s.name}</span>{" "}
              <span className={sourceStatusClass(label)}>[{label}]</span>
            </span>
          );
        })}
      </div>
    ) : null;

  // Below sm the per-source line is three wrapped lines of small type
  // above the fold (#738), so a phone gets the lamp alone -- and one plain
  // sentence in its place only while a microphone is not feeding, which is
  // the one thing the line was there to show. A CSS breakpoint, not a
  // matchMedia read: both forms are in the markup and the first paint picks.
  const heard = sourceLine && sources ? sourcesListening(sources) : null;
  const phoneLine =
    heard && heard.listening < heard.total ? (
      <div className="text-right text-xs text-turkey sm:hidden">
        {heard.listening} of {heard.total} microphones listening
      </div>
    ) : null;

  return (
    <div className="ml-auto flex flex-col items-end gap-0.5">
      {lamp}
      {sourceLine}
      {phoneLine}
    </div>
  );
}

/** The tab bar's roster (#357). Tabs are earned by real pages, not
 * placeholder chrome -- the event archive earned its spot; future listening
 * modules do the same by existing first. One label string per tab so a
 * rename is a one-line change (#359 was exactly that). The labels are the
 * *reader's* words, deliberately not the pages' own titles: the panels still
 * read "The Life List" and "The Full Record", while the bar says what each
 * tab gets you. Weather is the fourth (#652): the station view used to be
 * the porch's other tile, and the porch is retiring. The feeder (#728) is
 * the one tab that leaves the masthead behind: its page is the full-screen
 * scene, with its own way back.
 *
 * `glow` lights a tab that is new, so it stands out in the bar on every
 * page: warm ink and a soft halo that breathes (`.tab-glow` in
 * globals.css). The feeder wears it while it is new; delete the field to
 * retire the glow. */
const MASTHEAD_TABS: readonly {
  key: "aviary" | "feeder" | "record" | "mask" | "weather";
  label: string;
  short: string;
  href: string;
  glow?: boolean;
}[] = [
  { key: "aviary", label: "dashboard", short: "Dashboard", href: "/aviary" },
  { key: "feeder", label: "feeder", short: "Feeder", href: "/aviary/feeder", glow: true },
  { key: "record", label: "all detections", short: "Detections", href: "/aviary/events" },
  { key: "mask", label: "species mask", short: "Species", href: "/aviary/mask" },
  { key: "weather", label: "weather", short: "Weather", href: "/aviary/weather" },
];

/** The phone tab bar's pictures (#738), one per tab key: 24px line drawings
 * in the home link's stroke, so the bar reads as the same hand. */
function TabIcon({ tab }: { tab: (typeof MASTHEAD_TABS)[number]["key"] }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {tab === "aviary" ? (
        <>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1" />
        </>
      ) : tab === "feeder" ? (
        <>
          <path d="M12 2.5v2" />
          <path d="M5 9.5 12 4.5l7 5" />
          <path d="M7.5 9.5v7h9v-7" />
          <path d="M4.5 16.5h15" />
          <path d="M12 16.5v5" />
        </>
      ) : tab === "record" ? (
        <>
          <path d="M8.5 6h11.5M8.5 12h11.5M8.5 18h11.5" />
          <path d="M4 6h.5M4 12h.5M4 18h.5" />
        </>
      ) : tab === "mask" ? (
        <>
          <path d="M4 20h16" />
          <path d="M11.5 20v-2.2" />
          <path d="M11.5 17.8c-2.8-.4-4.4-2.5-4.4-5.2 0-3 2.2-5.1 4.9-5.1 1.9 0 3.3.9 4.1 2.3l2.9 1-2.4 1.5c-.2 3.3-2 5.2-5.1 5.5Z" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="3" />
          <path d="M8 2.2v1M2.2 8h1M3.9 3.9l.7.7M12.1 3.9l-.7.7" />
          <path d="M8.5 19.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.5 1.3 3 3 0 0 0 .1 5.7Z" />
        </>
      )}
    </svg>
  );
}

/**
 * Announcement strip under the tab bar (epic #447 Phase 1). Null notice →
 * zero footprint. One visible notice at a time; parent owns the queue and
 * dismiss persistence (pure helpers in lib/aviary.ts).
 *
 * Events wear the notice ink (--notice, gold) on a warm wash: the one lit
 * card on a cold-green page, so a moment reads as a moment and not as
 * another panel -- the owner's ask after the first two consumers shipped on
 * the house green and vanished into it. Still one border, one wash, one
 * stamp: lit, not loud. The ink is per kind CLASS (#422, NOTICE_KIND_INK):
 * the fun fact wears heather (--fact), so gold only ever means an event.
 * Geometry never varies by kind.
 *
 * A notice that carries a `clip` gets the page's play slot (the same
 * PlaySlot every recording row uses, the same shared player, so one clip
 * at a time across the page still holds) -- the owner's amendment to the
 * epic's "no play slot in the strip" line: no AUTOplay stays the rule. The
 * slot sits outside the link so a tap to listen never navigates.
 */
const NOTICE_INK_CLASSES: Record<
  NoticeInk,
  { card: string; stamp: string; edge: string; button: string }
> = {
  notice: {
    card: "border-notice bg-noticewash",
    stamp: "text-notice",
    edge: "border-notice/40",
    button: "border-notice/40 hover:border-notice",
  },
  fact: {
    card: "border-fact bg-factwash",
    stamp: "text-fact",
    edge: "border-fact/40",
    button: "border-fact/40 hover:border-fact",
  },
  quiz: {
    card: "border-quiz bg-quizwash",
    stamp: "text-quiz",
    edge: "border-quiz/40",
    button: "border-quiz/40 hover:border-quiz",
  },
};

/** notice-out's duration in globals.css (#648): the ✕ fades the card out,
 * then hands the dismiss to the hook. A timer rather than animationend, so a
 * dismiss never hangs on an animation that didn't run. */
const NOTICE_OUT_MS = 140;

/** The longest fact a reveal can hold (#721), as filler that breaks
 * anywhere. Prose wastes the end of each line and this wastes none, so it
 * is longer than any fact: 184 characters is the least that takes as many
 * lines as the worst fact in the pool at every width from 24 to 220
 * characters a line (a greedy wrap of all 601 facts with "From
 * Wikipedia.", scaled to the pool's 140-character cap). The body face is
 * monospaced, which is what makes a character count a width. */
const QUIZ_REVEAL_SIZER = "m".repeat(184);

function AviaryNoticeStrip({
  notice,
  held = false,
  onDismiss,
  player,
  roster,
}: {
  /** The dashboard's roster, for the answer tiles' versioned thumbs (#721). */
  roster?: Record<string, RosterEntry>;
  notice: AviaryNotice | null;
  /** The queue hasn't settled (#668): the card keeps its box but stays
   * unseen, so a seeded fact about to lose to an event never flashes. */
  held?: boolean;
  onDismiss: (id: string) => void;
  player?: ClipPlayer;
}) {
  // The notice whose card is fading out (#648). An id, not a flag, so a
  // notice the queue swaps in mid-fade is never born faded.
  const [leavingId, setLeavingId] = useState<string | null>(null);
  // The question of the week (#719). The result is kept here, by notice id,
  // not in the card: an event that takes the strip mid-reveal hands it back
  // with the reveal still showing.
  const [quizResult, setQuizResult] = useState<{
    id: string;
    result: QuizAnswerResult;
  } | null>(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizFailed, setQuizFailed] = useState(false);
  // The notice whose answer tiles lost a portrait (#721): all four go.
  const [tilesLost, setTilesLost] = useState<string | null>(null);
  if (!notice) return null;
  const leaving = leavingId === notice.id;
  const dismiss = () => {
    if (leaving) return;
    const id = notice.id;
    setLeavingId(id);
    window.setTimeout(() => {
      // Cleared as well as dismissed: a dismiss that couldn't persist
      // re-picks the same notice, which must come back, not sit invisible.
      setLeavingId((cur) => (cur === id ? null : cur));
      onDismiss(id);
    }, NOTICE_OUT_MS);
  };
  const ink = NOTICE_INK_CLASSES[NOTICE_KIND_INK[notice.kind] ?? "notice"];
  const kindLabel =
    notice.kind === "rare_return"
      ? "rare visitor"
      : notice.kind === "new_best"
        ? "new best recording"
        : notice.kind === "fun_fact"
          ? "did you know?"
          : notice.kind === "quiz"
            ? "question of the week"
            : "notice";
  const isQuiz = notice.kind === "quiz";
  const revealed =
    isQuiz && quizResult !== null && quizResult.id === notice.id
      ? quizResult.result
      : null;
  const answer = (choice: string) => {
    if (quizBusy) return;
    const id = notice.id;
    setQuizBusy(true);
    setQuizFailed(false);
    // A promise chain, not try/finally: the React Compiler skips a function
    // that holds one (#680).
    fetch("/aviary/quiz/answer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ choice }),
    })
      .then((r) =>
        r.ok
          ? (r.json() as Promise<QuizAnswerResult>)
          : Promise.reject(new Error(String(r.status))),
      )
      .then((result) => setQuizResult({ id, result }))
      .catch(() => setQuizFailed(true))
      .then(() => setQuizBusy(false));
  };
  // Before the answer the tile is a question mark (a portrait would give
  // the bird away); the reveal puts the answer's portrait in the same box.
  const portraitSci = revealed ? revealed.answer.species_sci : notice.species_sci;
  // The answer tiles wear portraits only when the server found all four on
  // the shelf (#721): three photos and a blank would mark the blank as a
  // wrong answer. A photo that then fails takes all four down with it, the
  // boxes kept, for the same reason.
  const tilePortraits =
    notice.option_portraits === true && tilesLost !== notice.id;
  const options = notice.options ?? [];
  const longestName = options.reduce(
    (m, o) => (o.species_common.length > m.length ? o.species_common : m),
    "",
  );
  // One block, drawn twice (#721): once as the reveal, and once unseen from
  // the first paint with the longest text a reveal can hold, so the tile
  // row is already as tall as its reveal and never grows at the answer.
  const revealBlock = (r: {
    mark: string;
    headline: string;
    text: string;
    wikipedia: boolean;
    /** The unseen sizer's text breaks anywhere; a real fact never does. */
    filler?: boolean;
    lines: string[];
    more: string;
    href: string | null;
  }) => (
    <>
      <span className="block text-sm text-ink" style={{ fontFamily: "var(--font-display)" }}>
        <span className={`mr-1.5 ${ink.stamp}`} aria-hidden>
          {r.mark}
        </span>
        {r.headline}
      </span>
      <span className={`mt-1 block text-sm text-inkdim ${r.filler ? "break-all" : ""}`}>
        {r.text}
        {r.wikipedia ? (
          <span className="text-inkfaint"> From Wikipedia.</span>
        ) : null}
      </span>
      <span className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs">
        {r.lines.map((line) => (
          <span key={line} className="text-ink">
            {line}
          </span>
        ))}
        {r.href ? (
          <Link
            href={r.href}
            className={`underline decoration-quiz/50 underline-offset-2 transition-colors hover:text-squirrel ${ink.stamp}`}
          >
            {r.more}
          </Link>
        ) : (
          <span className="underline">{r.more}</span>
        )}
      </span>
    </>
  );
  // The quiz is the one kind whose body holds controls (#719, the amended
  // strip contract): the question as the headline and four answer tiles
  // under it (#721), each a real button at least 48px each way. Two by two
  // up to lg, where the tiles span the card's full width on a phone (under
  // the question mark and the ✕ too, #738, so two columns have room for a
  // whole name), and four across from lg. A tile is its bird's portrait and its name: the
  // portrait above the name on a phone, beside it from sm. The reveal takes
  // the tiles' own grid cell, with the tiles kept in it unseen, so the
  // card's box is the same before and after the answer and nothing under
  // the strip moves.
  // The way out of a card, 48px each way (#738). On the quiz it is a cell
  // of the heading row, not a column of the card: as a column it kept its
  // width all the way down, and the answer tiles stopped short of the
  // card's right edge by exactly that much.
  const dismissButton = (
    <button
      type="button"
      onClick={dismiss}
      className={`stamp inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center ${isQuiz ? "self-start" : "self-center"} rounded-sm border ${ink.button} text-xs text-inkdim transition-colors hover:text-ink`}
      aria-label="Dismiss notice"
    >
      ✕
    </button>
  );
  const quizBody = isQuiz ? (
    <div className="grid min-w-0 flex-1 grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-x-3">
      {portraitSci ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={portraitUrl(portraitSci, { thumb: true })}
          alt=""
          className={`notice-in h-12 w-12 shrink-0 rounded-sm border ${ink.edge} object-cover object-top bg-panel2`}
        />
      ) : (
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border ${ink.edge} bg-panel2 text-2xl ${ink.stamp}`}
          style={{ fontFamily: "var(--font-display)" }}
          aria-hidden
        >
          ?
        </span>
      )}
      <div className="min-w-0">
        <span className="stamp block truncate text-xs">
          <span className={ink.stamp}>{kindLabel}</span>
          {quizFailed && !revealed ? (
            <span className="ml-2 text-inkdim">
              that didn&apos;t save, try again
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-base leading-snug text-ink" style={{ fontFamily: "var(--font-display)" }}>
          {notice.title}
        </span>
      </div>
      {dismissButton}
      <div className="col-span-3 mt-2.5 grid min-w-0 sm:col-span-2 sm:col-start-2">
        <div
          className={`col-start-1 row-start-1 grid auto-rows-fr grid-cols-2 gap-2 lg:grid-cols-4 ${revealed ? "invisible" : ""}`}
        >
          {options.map((o) => (
            <button
              key={o.species_sci}
              type="button"
              disabled={quizBusy || revealed !== null}
              onClick={() => answer(o.species_sci)}
              className={`flex min-h-12 min-w-0 rounded-sm border ${ink.button} bg-panel2/60 text-left text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quiz disabled:opacity-60 ${notice.option_portraits ? "flex-col items-start gap-1.5 p-2 sm:flex-row sm:items-center sm:gap-2.5" : "items-center px-3 py-2"}`}
            >
              {notice.option_portraits ? (
                // The box is reserved in the first paint; the photo arrives
                // once the hold lifts, when the roster (and so the versioned
                // URL the grid already fetched, #495) is in hand.
                <span
                  className={`block h-12 w-12 shrink-0 overflow-hidden rounded-sm border ${ink.edge} bg-panel2`}
                >
                  {tilePortraits && !held ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the portrait route owns thumbs and versioned caching (#495)
                    <img
                      src={portraitUrl(o.species_sci, { thumb: true, v: roster?.[o.species_sci]?.image_v })}
                      alt=""
                      onError={() => setTilesLost(notice.id)}
                      className="h-full w-full object-cover object-top"
                    />
                  ) : null}
                </span>
              ) : null}
              <span className="min-w-0 break-words text-sm leading-snug sm:text-base" style={{ fontFamily: "var(--font-display)" }}>
                {o.species_common}
              </span>
            </button>
          ))}
        </div>
        <div className="invisible col-start-1 row-start-1 min-w-0" aria-hidden>
          {revealBlock({
            mark: "◇",
            headline: revealHeadline(false, longestName),
            text: QUIZ_REVEAL_SIZER,
            wikipedia: false,
            filler: true,
            lines: ["You're 88 of 88 this month.", "This yard: 888 of 888."],
            more: `Read more about the ${longestName}`,
            href: null,
          })}
        </div>
        {revealed ? (
          <div className="notice-in col-start-1 row-start-1 min-w-0">
            {revealBlock({
              mark: revealed.correct ? "✓" : "◇",
              headline: revealHeadline(
                revealed.correct,
                revealed.answer.species_common,
              ),
              text:
                revealed.reveal.kind === "fact"
                  ? revealed.reveal.text
                  : yardRevealLine(
                      revealed.reveal,
                      revealed.answer.species_common,
                      dayWithYearOf,
                    ),
              wikipedia:
                revealed.reveal.kind === "fact" && !!revealed.reveal.text,
              lines: tallyLines(revealed),
              more: `Read more about the ${revealed.answer.species_common}`,
              href: `/aviary/${encodeURIComponent(revealed.answer.species_sci)}`,
            })}
          </div>
        ) : null}
      </div>
    </div>
  ) : null;
  const body = (
    <>
      {portraitSci ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          // Thumb ask, no version: the notice payload carries no roster
          // entry, so this 48px square takes the small bytes on the 86400
          // policy rather than plumbing a lookup for a dismissible strip.
          src={portraitUrl(portraitSci, { thumb: true })}
          alt=""
          className={`h-12 w-12 shrink-0 rounded-sm border ${ink.edge} object-cover object-top bg-panel2`}
        />
      ) : (
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border ${ink.edge} bg-panel2 text-sm text-inkdim`}
          aria-hidden
        >
          ·
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`stamp block text-xs ${ink.stamp}`}>{kindLabel}</span>
        {/* The name line (#603): the title in the display face, then -- on
            the rare visitor, whose title IS the bird -- the scientific name
            in parentheses in the page's sci-name voice (the New Arrivals
            card's italic dim mono), a field guide's "Rock Pigeon (Columba
            livia)". The new best's title is a sentence, and a binomial
            after its exclamation mark read as a stray (the owner's call on
            the PR), so the gate is the kind, not species_sci. It wraps
            on a phone rather than truncating (the sci name is the part a
            cut would take), and the binomial drops to the next line WHOLE
            rather than splitting mid-name: nowrap on a ~25-char 11px span
            is always narrower than the card's text column. The
            parenthetical is render-side so `title` stays the common name
            alone (dismiss ids, the link's name). */}
        <span className="mt-0.5 block text-sm text-ink">
          <span style={{ fontFamily: "var(--font-display)" }}>{notice.title}</span>
          {notice.kind === "rare_return" && notice.species_sci ? (
            <span className="ml-1.5 whitespace-nowrap text-[11px] italic text-inkdim">
              ({notice.species_sci})
            </span>
          ) : null}
        </span>
        {notice.body ? (
          <span className="mt-0.5 block text-xs text-inkdim">{notice.body}</span>
        ) : null}
        {/* The moment (#602), in the rows' faint stamp voice. The line is
            reserved when a notice carries none, so a card never shifts. */}
        <span className="stamp mt-0.5 block text-[9px] text-inkfaint">
          {notice.ts != null ? whenOf(notice.ts) : " "}
        </span>
      </span>
    </>
  );
  return (
    <div className="mt-3" role="status" aria-live="polite">
      {/* Keyed per notice (#648) so every notice that appears rises in, one
          the queue swaps in on its own included. The live region stays
          mounted around it, so a screen reader still hears the change. A
          held card (#668) is `invisible`: its box is there, nothing in it
          can be seen, focused or announced, and it rises in when the hold
          lifts. */}
      <div
        key={notice.id}
        className={`flex items-stretch gap-3 rounded-sm border ${ink.card} px-3 py-2.5 ${held ? "invisible" : leaving ? "notice-out" : "notice-in"}`}
      >
        {quizBody ? (
          quizBody
        ) : notice.href ? (
          <Link
            href={notice.href}
            className="flex min-w-0 flex-1 items-center gap-3 transition-colors hover:text-squirrel"
          >
            {body}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>
        )}
        {notice.clip && player ? (
          <span className="flex shrink-0 items-center">
            <PlaySlot clip={notice.clip} player={player} />
          </span>
        ) : null}
        {quizBody ? null : dismissButton}
      </div>
    </div>
  );
}

/** A cookie the dashboard's server reads (#422's fact-dismiss cookie). Path
 * `/` so every page sends it; Lax and not Secure, because a station's LAN
 * address serves plain http. Blocked cookies just mean nothing is
 * remembered: the fact shows again, never an error. */
function writeCookie(name: string, value: string, maxAgeS: number) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeS}; samesite=lax`;
  } catch {
    // cookies unavailable
  }
}

/**
 * Post-mount notice selection so localStorage / URL demo never hydration-
 * mismatch (the server-picked fun fact, below, is the seeded exception). `queued` is the product queue; `?notice=demo|rare_return|
 * new_best|all` adds desk-check samples (demoNoticesFor) dressed on
 * `samples`, the roster the page holds, without shipping permanent chrome.
 * `settled` is false while the page's queue is still arriving (the
 * dashboard's first roster read); the strip is held until it turns true.
 */
function useAviaryNoticeStrip(
  queued: AviaryNotice[] = [],
  samples: RosterEntry[] = [],
  seeds: AviaryNotice[] = [],
  settled = true,
) {
  // The one exception to post-mount selection: the server's fun fact
  // (#422) is the first paint, seeded here so the strip is in the server
  // HTML and hydrates identically. It needs no localStorage read -- its
  // dismissal is a cookie the server has already honoured -- and it
  // carries no `ts`, so the strip makes no locale call for it.
  // The question of the week (#719) is seeded the same way, ahead of the
  // fact: the caller lists the seeds highest rank first.
  const [visible, setVisible] = useState<AviaryNotice | null>(
    seeds[0] ?? null,
  );
  // Held until the queue settles (#668): the seeded fact keeps its box in
  // the first paint, unseen, so a fact about to lose to a rare visitor
  // never flashes. State, not `!settled`, because the hold must lift in the
  // same render as the settled pick -- lifting it on `settled` alone would
  // paint the fact for a frame before the effect below swaps in the event.
  const [held, setHeld] = useState(!settled);
  // Set once the fact was dismissed: it never comes back this load. An
  // event on screen does NOT retire it (#668) -- it waits behind them.
  // The same holds for the quiz. Ids, since there are two seeds.
  const seedsRetired = useRef<Set<string>>(new Set());
  const queuedKey = queued.map((n) => n.id).join("|");
  // The current candidates, kept for dismiss to re-pick from (#549): closing
  // the visible notice reveals the next one the queue holds, in rank order,
  // rather than leaving the strip empty until the queue key changes. At
  // most NOTICE_CHAIN_CAP of them (#668).
  const candidates = useRef<AviaryNotice[]>([]);
  // Ids the cap cut this load (#668): they stay out, so clicking through
  // the chain never pulls a fourth up behind it. Not a dismissal -- nothing
  // is stored, and a later load offers them again while they're live.
  const cut = useRef<Set<string>>(new Set());
  // Sample ids whose dismissal this page load has already forgotten: the
  // flag means "show me", once per load -- not once per poll tick.
  const undismissed = useRef<Set<string>>(new Set());

  useEffect(() => {
    const all = [...queued];
    // The try holds only the URL read and the sample build: React Compiler
    // 1.0 can't compile a loop, conditional or `?.` inside a try, and skips
    // the whole hook if one is there (#680). The storage helpers catch their
    // own errors.
    let demos: AviaryNotice[] = [];
    try {
      demos = demoNoticesFor(
        new URLSearchParams(window.location.search).get("notice"),
        samples,
        Math.floor(Date.now() / 1000),
        dayWithYearOf,
      );
    } catch {
      // ignore
    }
    for (const d of demos) {
      if (!undismissed.current.has(d.id)) {
        undismissNotice(localStorage, d.id);
        undismissed.current.add(d.id);
      }
      all.push(d);
    }
    for (const s of seeds) if (!seedsRetired.current.has(s.id)) all.push(s);
    const { chain, cut: over } = noticeChain(
      all,
      (id) => cut.current.has(id) || isNoticeDismissed(localStorage, id),
      NOTICE_CHAIN_CAP,
    );
    for (const n of over) cut.current.add(n.id);
    candidates.current = chain;
    const next = chain[0] ?? null;
    // Same notice, same words: keep the state object so a caller handing
    // in a fresh array each render can't spin this effect through setState.
    setVisible((cur) =>
      cur !== null &&
      next !== null &&
      cur.id === next.id &&
      cur.title === next.title &&
      cur.body === next.body
        ? cur
        : next,
    );
    // Batched with the pick above, so the first unheld paint is already
    // the settled winner.
    if (settled) setHeld(false);
  }, [queued, queuedKey, samples, seeds, settled]);

  const onDismiss = useCallback((id: string) => {
    const dismissed = candidates.current.find((n) => n.id === id);
    if (dismissed && isAmbientKind(dismissed.kind)) {
      // A fact's dismissal ends facts for the day: the cookie holds its id,
      // and tomorrow's fact is a different id by construction. Never
      // localStorage -- the server makes the pick and can't read it.
      // The quiz has the same idiom and its own cookie (#719): dismissed
      // before answering, this week's question is skipped on this device.
      seedsRetired.current.add(id);
      if (dismissed.kind === "quiz")
        writeCookie(QUIZ_DISMISS_COOKIE, quizIdOf(id), QUIZ_DISMISS_MAX_AGE_S);
      else
        writeCookie(FACT_DISMISS_COOKIE, factIdOf(id), FACT_DISMISS_MAX_AGE_S);
      candidates.current = candidates.current.filter((n) => n.id !== id);
    } else {
      dismissNotice(localStorage, id);
    }
    setVisible(
      pickVisibleNotice(candidates.current, (nid) =>
        isNoticeDismissed(localStorage, nid),
      ),
    );
    // setVisible is stable, so this stays a once-per-mount callback; it's
    // listed because the React Compiler infers it as a dependency and skips
    // the hook when the manual list disagrees (#680).
  }, [setVisible]);

  return { notice: visible, held, onDismiss };
}

/** Page masthead + the tab bar. The lamp is optional because only the
 * dashboard runs a bus client; the profile page showing "bus quiet" would
 * be a lie about a bus it never asked. */
function AviaryMasthead({
  lamp,
  jumps,
  stationName,
  title,
  tab = "aviary",
  notice = null,
  noticeHeld = false,
  onDismissNotice,
  player,
  noticeRoster,
}: {
  /** The roster in hand, for the quiz tiles' versioned thumbs (#721). */
  noticeRoster?: Record<string, RosterEntry>;
  lamp?: {
    busUp: boolean;
    status: string | null;
    sources: AudioSource[] | null;
    now: number | null;
  };
  /** Small-viewport anchor chips in the tab bar (#265) -- only the main
   * page has the stacked-columns problem (and the sections) they jump to,
   * so only it passes them; the lamp precedent. Plain hash anchors on
   * purpose: instant, pre-hydration, shareable. */
  jumps?: { href: string; label: string }[];
  /** The station's display name (#304, epic #212) -- a remote station's
   * masthead says whose yard it is. Server pages read it from env and pass
   * it down (client components can't read runtime env without a hydration
   * mismatch); absent means home, and the sub line is exactly what it has
   * always been. */
  stationName?: string;
  /** H1 text (MERLE_AVIARY_TITLE on stations). Default "The Aviary". */
  title?: string;
  /** Which tab is underlined (#357, resemanticed by #359): the current
   * *section*, not the current page -- every tab is a live link, the
   * underlined one included (the GitHub-tabs model), so a drill-down keeps
   * both destinations one click away instead of an inert span squatting in
   * the one place the eye looks for a way back. The species profile counts
   * as the dashboard's section -- it's a drill-down of the life list, not
   * its own module -- so only the events page overrides the default. */
  tab?: (typeof MASTHEAD_TABS)[number]["key"];
  /** Announcement strip under the tabs (#447). Null = zero footprint. */
  notice?: AviaryNotice | null;
  /** The strip's queue hasn't settled (#668); see AviaryNoticeStrip. */
  noticeHeld?: boolean;
  onDismissNotice?: (id: string) => void;
  /** The page's clip player, for notices that carry a clip (#447). */
  player?: ClipPlayer;
}) {
  const heading = aviaryTitle(title);
  return (
    <>
    <header className="relative isolate mb-4">
      {/* The winter tree line (#723), below lg: the masthead's top-right
          corner, above the lamp. `isolate` is for both sizes: their -z-10
          then means "behind the masthead's own text" and no further. */}
      <WinterScene size="small" />
      {/* Title + station sub are one left stack; the lamp is a pure right
          column. Previously the sub sat *below* the whole flex row, and
          items-baseline + a two-line lamp made that row taller on the
          dashboard than on the species/events pages (no lamp) -- so
          "Karen's Yard" and the tab bar jumped when drilling in and back
          (house rule #1). Nested under the h1, the sub's offset is always
          mt-1 from the title whether or not Earl is showing. */}
      {/* Home (#697; on every box since #713): the way back to the porch,
          the launcher at `/` that Caddy serves on a station (#696) and at
          the house (#700). A plain <a>, not <Link>: the porch is not a
          route of this app, and `/` is Caddy's, so a <Link> would land on
          this app's own `/`, which redirects back here. Its own row above
          the title, so it reads as a way out and the title row is the same
          on every page; 44px tall for a thumb. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a
        href="/"
        className="stamp -mt-2 inline-flex min-h-11 items-center gap-1.5 text-xs text-inkdim transition-colors hover:text-squirrel"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 11.5 12 4l9 7.5" />
          <path d="M5.5 10v9.5h13V10" />
          <path d="M10 19.5v-5h4v5" />
        </svg>
        home
      </a>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h1
            className="text-3xl text-ink"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {/* The title is the way home (#357) -- same rest look as the old
                plain text, only the hover admits it's a link. */}
            <Link
              href="/aviary"
              className="transition-colors hover:text-squirrel"
            >
              {heading}
            </Link>
          </h1>
          <p className="stamp mt-1 text-xs text-inkfaint">
            {mastheadSub(stationName)}
          </p>
        </div>
        {/* No way back to the MCC dashboard from here, on purpose (#361):
            the launchpad opens each module in its own window, so a corner
            link out was a misclick that closed the yard rather than a
            route anyone wanted. The Aviary's masthead now offers only the
            lamp and the tab bar -- moves inside the module. */}
        {lamp && (
          <EarlLamp
            busUp={lamp.busUp}
            status={lamp.status}
            sources={lamp.sources}
            now={lamp.now}
          />
        )}
      </div>
      <nav className="relative mt-3 flex flex-wrap items-baseline">
        {/* From lg up the firs stand on the tab rule, in the row's empty
            right side: absolute, so the rule and the tabs keep their box. */}
        <WinterScene size="wide" />
        {/* The tabs own a full-width row, and the rule rides with them
            (#359): chips pushing the rule to a second row would strand the
            active tab's underline floating above it, which is the one
            adjacency this idiom is made of. From sm up only. Five labels
            do not fit a phone (#652 did the arithmetic for four and said
            so), so below sm the tabs are the bar at the foot of the screen,
            after this header (#738). */}
        <span className="hidden w-full items-baseline gap-8 border-b border-line sm:flex">
          {MASTHEAD_TABS.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              className={`stamp pb-1.5 text-xs transition-colors hover:text-squirrel ${
                t.key === tab
                  ? "-mb-px border-b-2 border-ink text-ink"
                  : t.glow
                    ? "tab-glow text-notice"
                    : "text-inkdim"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </span>
        {/* The jump chips (#265). On a phone they have the row to
            themselves, so they are two full buttons, 48px tall (#738);
            from sm to lg they are the quiet pair under the tab rule. */}
        {jumps && (
          <span className="flex w-full gap-2 sm:mt-1.5 sm:ml-auto sm:w-auto sm:gap-4 lg:hidden">
            {jumps.map((j) => (
              <a
                key={j.href}
                href={j.href}
                className="stamp inline-flex min-h-12 flex-1 items-center justify-center rounded-sm border border-line bg-panel text-xs text-inkdim transition-colors hover:text-squirrel sm:flex-none sm:border-0 sm:bg-transparent"
              >
                {j.label}
              </a>
            ))}
          </span>
        )}
      </nav>
      <AviaryNoticeStrip
        notice={notice}
        held={noticeHeld}
        onDismiss={onDismissNotice ?? (() => {})}
        player={player}
        roster={noticeRoster}
      />
    </header>
    {/* The phone tab bar (#738): the same five links, pinned to the foot of
        the screen below sm, a picture over one plain word each and every
        one at least 56px tall. Outside the header on purpose: the header
        is its own stacking context, and a bar inside it would sit under
        every panel that follows. `phone-tabs` is what globals.css keys the
        page's bottom padding on, so the bar never covers the last row; the
        feeder scene has no masthead and so no bar. Shown by breakpoint,
        never by a script, so the first paint is the settled one. */}
    <nav
      aria-label="Sections"
      className="phone-tabs fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-linebright bg-panel pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      {MASTHEAD_TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === tab ? "page" : undefined}
          className={`-mt-px flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 border-t-2 px-0.5 pt-1 pb-1.5 transition-colors ${
            t.key === tab
              ? "border-ink text-ink"
              : t.glow
                ? "tab-glow border-transparent text-notice"
                : "border-transparent text-inkdim"
          }`}
        >
          <TabIcon tab={t.key} />
          <span className="whitespace-nowrap text-[11px] leading-none">
            {t.short}
          </span>
        </Link>
      ))}
    </nav>
    </>
  );
}

// --- The /aviary page --------------------------------------------------------

/** Whole-number pace for the archive readout -- rates are means over
 * days-on-air, so a half-visit is noise. Thousands separators keep
 * four-digit paces scannable. */
function paceOf(n: number | null, loaded: boolean, dash: string): string {
  if (!loaded || n === null) return dash;
  return Math.round(n).toLocaleString("en-US");
}

/** Whole-record count: same separators as paceOf, no rounding. */
function countOf(n: number, loaded: boolean, dash: string): string {
  if (!loaded) return dash;
  return n.toLocaleString("en-US");
}

/** One labeled cluster inside the archive readout strip (#418).
 * Labels match the figure size (desk: stamp labels were too small to read
 * next to the numbers). */
function ReadoutGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className="stamp text-[15px] leading-none text-inkfaint sm:text-base">
        {label}
      </span>
      {children}
    </span>
  );
}

/** Modest display figure -- denser than the old tile heroes, still a step
 * above body so the strip reads as an instrument, not a paragraph. */
function ReadoutVal({ children }: { children: ReactNode }) {
  return (
    <span
      className="tabular-nums text-[15px] leading-none text-ink sm:text-base"
      style={{ fontFamily: "var(--font-display)" }}
    >
      {children}
    </span>
  );
}

/** Unit words (species / detections / visits / week / month). One step up
 * from the old 11px stamp (too small), not full figure size (too loud). */
function ReadoutUnit({ children }: { children: ReactNode }) {
  return (
    <span className="text-[13px] leading-none text-inkdim sm:text-sm">
      {children}
    </span>
  );
}

function ReadoutDot() {
  return (
    <span className="text-[13px] text-inkfaint sm:text-sm" aria-hidden>
      ·
    </span>
  );
}

/** The archive hero (#260; readout strip in #418): the whole record's
 * numbers in one compact band above both columns. Everything derives from
 * the roster the page already maintains -- zero fetches of its own, so
 * live detections and lifers tick the figures in place. Two dense lines
 * (near-term + record, then pace + listening-since) replace the four-tile
 * KPI scoreboard: same facts, stamp labels, modest type, no reserved empty
 * sub/foot rows. Three states share one min-height footprint: dashes while
 * the roster is in flight, the fresh-aviary sentence once loaded-and-empty,
 * the strip otherwise -- so the first bird landing never shifts the page
 * below (house rule #1). */
function ArchiveHero({
  roster,
  loaded,
  now,
}: {
  roster: Record<string, RosterEntry>;
  loaded: boolean;
  now: number | null;
}) {
  const stats = archiveStats(Object.values(roster), now);
  const fresh = loaded && stats.species === 0;
  const dash = "—";
  const todaySpp = loaded ? String(stats.today) : dash;
  const todayDet = loaded
    ? stats.detectionsToday.toLocaleString("en-US")
    : dash;
  const weekSpp = loaded ? String(stats.week) : dash;
  const weekDet = loaded
    ? stats.detectionsWeek.toLocaleString("en-US")
    : dash;
  const recordSpp = loaded ? String(stats.species) : dash;
  const visits = countOf(stats.visits, loaded, dash);
  const perWeek = paceOf(stats.visitsPerWeek, loaded, dash);
  const perMonth = paceOf(stats.visitsPerMonth, loaded, dash);
  const sinceLine =
    loaded && stats.since !== null && stats.days !== null
      ? stats.days === 1
        ? `listening since ${sinceOf(stats.since)} · 1 day`
        : `listening since ${sinceOf(stats.since)} · ${stats.days.toLocaleString("en-US")} days`
      : dash;

  return (
    <section className="mb-4">
      <div className="panel rounded-sm border border-line bg-panel px-3 py-2.5 sm:px-4">
        {/* Shared min-height: strip and fresh message swap content only. */}
        <div className="flex min-h-[3rem] flex-col justify-center sm:min-h-[3.25rem]">
          {fresh ? (
            <div className="flex flex-col items-center justify-center gap-0.5 text-center">
              <span className="stamp text-[9px] text-inkfaint">
                a brand new aviary
              </span>
              <span
                className="text-base leading-tight text-ink sm:text-lg"
                style={{ fontFamily: "var(--font-display)" }}
              >
                waiting for the first visitor
              </span>
              <span className="stamp text-[9px] text-inkdim">
                the record starts with the next bird
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {/* Line 1: near-term glance, then archive depth. */}
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <ReadoutGroup label="today">
                  <ReadoutVal>{todaySpp}</ReadoutVal>
                  <ReadoutUnit>species</ReadoutUnit>
                  <ReadoutDot />
                  <ReadoutVal>{todayDet}</ReadoutVal>
                  <ReadoutUnit>detections</ReadoutUnit>
                </ReadoutGroup>
                <ReadoutGroup label="week">
                  <ReadoutVal>{weekSpp}</ReadoutVal>
                  <ReadoutUnit>species</ReadoutUnit>
                  <ReadoutDot />
                  <ReadoutVal>{weekDet}</ReadoutVal>
                  <ReadoutUnit>detections</ReadoutUnit>
                </ReadoutGroup>
                <ReadoutGroup label="record">
                  <ReadoutVal>{recordSpp}</ReadoutVal>
                  <ReadoutUnit>species</ReadoutUnit>
                  <ReadoutDot />
                  <ReadoutVal>{visits}</ReadoutVal>
                  <ReadoutUnit>visits</ReadoutUnit>
                </ReadoutGroup>
              </div>
              {/* Line 2: yard pace + listening since (quiet). */}
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <ReadoutGroup label="pace">
                  <ReadoutVal>{perWeek}</ReadoutVal>
                  <ReadoutUnit>per week</ReadoutUnit>
                  <ReadoutDot />
                  <ReadoutVal>{perMonth}</ReadoutVal>
                  <ReadoutUnit>per month</ReadoutUnit>
                </ReadoutGroup>
                <span className="stamp text-[9px] text-inkfaint">
                  {sinceLine}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function Aviary({
  stationName,
  title,
  funFact = null,
  quiz = null,
}: {
  stationName?: string;
  title?: string;
  /** Today's fun fact, picked by the page's server (#422), or null. */
  funFact?: AviaryNotice | null;
  /** Today's question (#719), picked by the page's server, or null. It
   * carries the question and its four birds, never the answer. */
  quiz?: AviaryNotice | null;
} = {}) {
  // The roster by species key; the grid's ORDER is separate state on
  // purpose -- it changes only on a sort click (and appends lifers), so
  // live count updates land in place and nothing reshuffles on its own.
  const [roster, setRoster] = useState<Record<string, RosterEntry>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("week");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [rail, setRail] = useState<TodayTile[]>([]);
  // The search box (#352): a filter over `order`, never a re-sort of it.
  // Starts empty for SSR/hydration parity (#189 gain lesson); session restore
  // lands post-mount (#410).
  const [query, setQuery] = useState("");
  const [events, setEvents] = useState<TickerEvent[]>([]);
  const [busUp, setBusUp] = useState(false);
  const [earlStatus, setEarlStatus] = useState<string | null>(null);
  // Retained audio/sources -- null until the first good payload (or forever
  // if Earl pre-dates the topic); empty array is a real "no sources".
  const [earlSources, setEarlSources] = useState<AudioSource[] | null>(null);
  const [midnight, setMidnight] = useState<number | null>(null);
  // New Arrivals' clock (#224): set at mount, advanced only by the
  // reconciliation poll (#352) -- so a card ages out of its window at a
  // once-a-minute tick on a long-open tab (the kiosk case #352 exists for;
  // a "24h" nameplate over week-old cards is the #331 class of lie), while
  // never vanishing mid-read on a render.
  const [nowTs, setNowTs] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const midnightRef = useRef<number | null>(null);
  const player = useClipPlayer();

  // New best recording (#447 Phase 2): the champion clip path per species
  // as of the last roster snapshot. Seeded by the hydrate (openedWith: the
  // store's historical champions never announce on first paint) and
  // advanced by every reconciliation poll, which is where champions move:
  // a live audio/events row carries no vocal_fill, so the client never
  // re-ranks on it (notices observe bestClips, they don't invent a second
  // ranking) and the store's truth lands within the minute. Null until
  // seeded. Detected notices accumulate for the session; dismiss is the
  // existing per-id localStorage key.
  const championRef = useRef<Record<string, string[]> | null>(null);
  const [newBestQueue, setNewBestQueue] = useState<AviaryNotice[]>([]);

  // Announcement strip (#447): the dashboard's product queue is the rare
  // visitors (#549) -- pure roster math off the roster the grid already
  // holds and the poll-advanced clock, so a live rare visit enqueues the
  // moment the bus says so and a notice ages out when its window truly
  // passes (the New Arrivals clock rule), never mid-read. First paint may
  // show one: the day-keyed id plus localStorage dismiss is the whole
  // nag policy, and "come back and see it" is the point. New-best notices
  // ride behind them; noticeChain ranks the kinds and caps the stack at
  // NOTICE_CHAIN_CAP (#668). The server's fun fact (#422) is the hook's
  // seed, not part of this queue: its box is in the first paint, held
  // unseen until the roster read settles (`loaded`, success or failure),
  // and it waits behind any of these. Memoized on the
  // same inputs so the strip hook sees a stable queue between events.
  // Desk-check with /aviary?notice=all (or one kind: demo, rare_return,
  // new_best) -- samples dressed on a real roster species.
  const rosterEntries = useMemo(() => Object.values(roster), [roster]);
  const noticeQueue = useMemo(() => {
    const rare =
      nowTs === null
        ? []
        : rareReturns(
            rosterEntries,
            nowTs,
            archiveStats(rosterEntries, nowTs).since,
          ).map((e) => rareReturnNotice(e, dayWithYearOf));
    return [...rare, ...newBestQueue];
  }, [rosterEntries, nowTs, newBestQueue]);
  // The server's seeds, highest rank first: the question, then the fact.
  const noticeSeeds = useMemo(
    () => [quiz, funFact].filter((n) => n !== null),
    [quiz, funFact],
  );
  const {
    notice,
    held: noticeHeld,
    onDismiss,
  } = useAviaryNoticeStrip(noticeQueue, rosterEntries, noticeSeeds, loaded);

  // Session-persist the life-list query (#410): same post-mount pattern as
  // clip gain -- sessionStorage is not available on the server render, so
  // an initializer read would hydration-mismatch. Empty first paint, then
  // the stored fragment re-filters the grid in place (content only).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setQuery(readLifeListQuery(sessionStorage));
  }, []);

  const setLifeListQuery = useCallback((next: string) => {
    setQuery(next);
    writeLifeListQuery(sessionStorage, next);
  }, []);

  useEffect(() => {
    // Local midnight, computed client-side: the server can't know the
    // viewer's timezone, so the client says where its day began. Set here at
    // mount and advanced by the reconciliation poll (#352) -- the old "keeps
    // yesterday's boundary until reload -- accepted" posture dated from
    // glance-length sessions, and the always-open kiosk tab is the opposite.
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const mid = Math.floor(d.getTime() / 1000);
    midnightRef.current = mid;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setMidnight(mid);
    setNowTs(Math.floor(Date.now() / 1000));

    fetch(`/aviary/roster?today=${mid}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { species: [] }))
      .then((body: { species?: RosterEntry[] }) => {
        const entries = Array.isArray(body.species) ? body.species : [];
        setRoster(Object.fromEntries(entries.map((e) => [e.species_sci, e])));
        // Initial order matches the sort control's initial state (most
        // visits in the last 7 days first, #643) -- the literals here and in
        // useState must agree.
        setOrder(rosterOrder(entries, "week", "desc"));
        setRail(todayVisitors(entries));
        // The new-best baseline: everything on record is old news.
        championRef.current = championPaths(entries);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));

    fetch(`/aviary/recent?limit=${HYDRATE_LIMIT}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((body: { events?: unknown[] }) => {
        const rows = Array.isArray(body.events) ? body.events : [];
        const hydrated = rows
          .map(audioEventFrom)
          .filter((e): e is AudioEvent => e !== null)
          .map((e) => ({ ...e, key: audioEventKey(e), live: false }));
        // Live arrivals may already be in state (the bus connects fast);
        // keys make the merge a dedupe, newest live rows staying on top.
        setEvents((prev) => {
          const seen = new Set(prev.map((e) => e.key));
          return [
            ...prev,
            ...hydrated.filter((e) => !seen.has(e.key)),
          ].slice(0, TICKER_CAP);
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    // Straight to the broker over WebSockets -- the /daemon proxy can't
    // carry them (the Field Journal's client, one namespace over).
    const url = busUrl(
      window.location.hostname,
      process.env.NEXT_PUBLIC_MERLE_MQTT_WS,
    );
    const client = mqtt.connect(url, { reconnectPeriod: 3000 });
    client.on("connect", () => {
      setBusUp(true);
      client.subscribe([
        AUDIO_EVENTS_TOPIC,
        AUDIO_STATUS_TOPIC,
        AUDIO_SOURCES_TOPIC,
      ]);
    });
    client.on("close", () => setBusUp(false));
    // Mandatory: an unhandled mqtt.js "error" throws and wedges reconnect.
    client.on("error", (err) =>
      console.debug("[bus] error", err?.message ?? err),
    );
    client.on("message", (topic, payload) => {
      if (topic === AUDIO_STATUS_TOPIC) {
        setEarlStatus(payload.toString());
        return;
      }
      if (topic === AUDIO_SOURCES_TOPIC) {
        const next = parseAudioSources(payload.toString());
        if (next) setEarlSources(next);
        return;
      }
      const event = parseAudioEvent(payload.toString());
      if (!event) return;
      const key = audioEventKey(event);
      setEvents((prev) =>
        prev.some((e) => e.key === key)
          ? prev
          : [{ ...event, key, live: true }, ...prev].slice(0, TICKER_CAP),
      );
      if (event.kind !== "detection") return;
      // A live detection IS a visit opening (#175: the listener publishes
      // only the opening window), so counting per event is the same rule
      // the roster's query-time grouping applies. The razor-thin race --
      // hydration tallying a row whose bus event then also arrives -- is a
      // ±1 a reload corrects; not worth a dedupe against the store.
      const sci = event.species_sci;
      const isToday =
        midnightRef.current !== null && event.ts >= midnightRef.current;
      setRoster((prev) => {
        const cur = prev[sci];
        if (cur)
          return {
            ...prev,
            [sci]: {
              ...cur,
              visits: cur.visits + 1,
              today: cur.today + (isToday ? 1 : 0),
              // A live arrival is inside the trailing week by definition.
              week: cur.week + 1,
              // ...and is the latest opening by the tally's own rule (#549);
              // max() so a replayed older event can't walk it backwards.
              last_ts: Math.max(cur.last_ts ?? 0, event.ts),
            },
          };
        // A lifer with the page open: the store's INSERT OR IGNORE is
        // minting the same first-heard moment right now.
        return {
          ...prev,
          [sci]: {
            species_sci: sci,
            species_common: event.species_common,
            first_ts: event.ts,
            first_source: event.source,
            first_clip: event.clip,
            visits: 1,
            today: isToday ? 1 : 0,
            week: 1,
            last_ts: event.ts,
          },
        };
      });
      // Lifers append at the END whatever the sort says -- re-sorting on
      // arrival is exactly the self-reshuffle house rule #1 bans.
      setOrder((prev) => (prev.includes(sci) ? prev : [...prev, sci]));
      if (isToday)
        setRail((prev) => {
          const i = prev.findIndex((t) => t.species_sci === sci);
          if (i < 0)
            return [
              ...prev,
              {
                species_sci: sci,
                species_common: event.species_common,
                count: 1,
              },
            ];
          const next = [...prev];
          next[i] = { ...next[i], count: next[i].count + 1 };
          return next;
        });
    });
    return () => {
      client.end(true);
    };
  }, []);

  useEffect(() => {
    // The reconciliation poll (#352): every minute -- and the moment a
    // hidden tab comes back, which is exactly when it is most stale -- the
    // page re-grounds itself in the store. The live bus ticks counts in
    // place but replays nothing after a websocket gap (audio/events is an
    // event topic), and the midnight boundary above must roll over on a tab
    // that never reloads. One indexed read of a small store per open tab
    // per minute, LAN-local, on a box we own -- the dashboard polls /state
    // twice a second. Everything lands IN PLACE (house rule #1): the merge
    // helpers preserve grid and rail order exactly, appending only, and the
    // boundary + the counts computed against it move together -- a failed
    // poll changes nothing at all, so the page is stale-but-consistent
    // until the next tick heals it. Wholesale entry replacement also picks
    // up enrichment landing (a portrait dresses its tile within a minute)
    // and converges the documented ±1 live-tick race.
    const tick = () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      const mid = Math.floor(d.getTime() / 1000);
      fetch(`/aviary/roster?today=${mid}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { species?: RosterEntry[] } | null) => {
          const entries = body?.species;
          if (!Array.isArray(entries)) return;
          // New best (#447 Phase 2): diff champion paths against the last
          // snapshot before the roster swap; a tick that beat the hydrate
          // (visibility fired early) just seeds instead.
          const seeded = championRef.current;
          if (seeded !== null) {
            const changed = newBestChanges(seeded, entries);
            if (changed.length > 0)
              setNewBestQueue((prev) =>
                mergeNewBestNotices(prev, changed.map(newBestNotice)),
              );
          }
          championRef.current = championPaths(entries);
          midnightRef.current = mid;
          setMidnight(mid);
          setNowTs(Math.floor(Date.now() / 1000));
          setRoster((prev) => {
            const next = { ...prev };
            for (const e of entries) next[e.species_sci] = e;
            return next;
          });
          setOrder((prev) => reconcileOrder(prev, entries));
          setRail((prev) => reconcileRail(prev, entries));
        })
        .catch(() => {});
    };
    const id = setInterval(tick, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const resort = (key: SortKey, dir: SortDir) => {
    setSortKey(key);
    setSortDir(dir);
    setOrder(rosterOrder(Object.values(roster), key, dir));
  };

  // The grid the viewer actually sees: `order` filtered by the search box
  // (#352), never re-sorted by it -- the active sort survives the filter,
  // the archive pills' rule (a control that reshuffles as you use it is
  // house rule #1 broken in a control).
  const shown =
    query.trim() === ""
      ? order
      : order.filter((sci) => speciesMatches(roster[sci], query));
  // A search is on (#937). The query is session-persisted (#410), so a
  // visitor can come back to a grid of five sparrows with nothing saying
  // why: from `md` up the box lights and a plain sentence with a way out
  // sits over the grid.
  const filtering = query.trim() !== "";

  const sortButton = (key: SortKey, label: string) => (
    <button
      type="button"
      // Switching keys lands on that key's natural direction (names read
      // A-first, visit counts read busiest-first); the arrow flips it.
      onClick={() =>
        resort(key, key === sortKey ? sortDir : key === "name" ? "asc" : "desc")
      }
      aria-pressed={sortKey === key}
      className={`stamp rounded-sm border px-2 py-1 text-[10px] transition-colors ${
        sortKey === key
          ? "border-linebright text-ink"
          : "border-line text-inkfaint hover:border-linebright hover:text-inkdim"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6">
      <AviaryMasthead
        lamp={{ busUp, status: earlStatus, sources: earlSources, now: nowTs }}
        stationName={stationName}
        title={title}
        jumps={[
          { href: "#latest-events", label: "events ↓" },
          { href: "#new-arrivals", label: "arrivals ↓" },
        ]}
        notice={notice}
        noticeHeld={noticeHeld}
        onDismissNotice={onDismiss}
        player={player}
        noticeRoster={roster}
      />
      {/* The whole record's numbers, above both columns (#260). */}
      <ArchiveHero roster={roster} loaded={loaded} now={nowTs} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Hero: the aviary grid */}
        <section className="panel self-start rounded-sm border border-line bg-panel">
          <PanelLabel
            title="The Life List"
            right={
              <span className="flex flex-wrap items-center justify-end gap-1.5">
                {/* The search box (#352), left of the sort pills: their
                    chrome (stamp lettering, hairline border, panel2 ground)
                    on an input, with the magnifier inline like BirdGlyph --
                    no icon library. type="text", not "search": WebKit's
                    native clear button would fight the ✕ this control
                    already reserves space for. */}
                <span className="relative flex items-center">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    className="pointer-events-none absolute left-2 h-3 w-3 text-inkfaint"
                    aria-hidden="true"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-4.4-4.4" />
                  </svg>
                  <input
                    type="text"
                    value={query}
                    onChange={(ev) => setLifeListQuery(ev.target.value)}
                    placeholder="find a bird"
                    aria-label="Search the life list"
                    // w-40, not w-32: at 128px the stamp lettering ran the
                    // "find a bird" placeholder out of the box mid-word, and
                    // the gutters are wide (pl-7 for the magnifier, pr-6 for
                    // the ✕'s reserved seat) so only ~76px of it was text.
                    // 160px leaves the placeholder room to sit whole and
                    // gives a real search term somewhere to go.
                    // `search-on` (#937, globals.css): the lit border and
                    // glow while a query is filtering the grid, `md` up.
                    className={`stamp w-40 rounded-sm border border-line bg-panel2 py-1 pl-7 pr-6 text-[10px] text-ink transition-colors placeholder:text-inkfaint focus:border-linebright focus:outline-none ${
                      filtering ? "search-on" : ""
                    }`}
                  />
                  {/* Always rendered, merely invisible while the box is
                      empty (the now-control idiom): the input's pr-6 is
                      this button's reserved seat, so it never shifts the
                      text as it appears. */}
                  <button
                    type="button"
                    onClick={() => setLifeListQuery("")}
                    aria-label="Clear search"
                    tabIndex={query === "" ? -1 : 0}
                    className={`absolute right-1.5 text-[10px] transition-colors ${
                      query === ""
                        ? "invisible"
                        : "text-inkfaint hover:text-ink"
                    }`}
                  >
                    ✕
                  </button>
                </span>
                {sortButton("name", "name")}
                {sortButton("week", "7 days")}
                {sortButton("visits", "all time")}
                <button
                  type="button"
                  onClick={() =>
                    resort(sortKey, sortDir === "asc" ? "desc" : "asc")
                  }
                  aria-label={`Sort ${sortDir === "asc" ? "descending" : "ascending"}`}
                  title={sortDir === "asc" ? "ascending" : "descending"}
                  className="stamp rounded-sm border border-line px-2 py-1 text-[10px] text-inkdim transition-colors hover:border-linebright hover:text-ink"
                >
                  {sortDir === "asc" ? "↑" : "↓"}
                </button>
              </span>
            }
          />
          <div className="px-4 pb-4">
            {/* The search-is-on bar (#937): what the grid is showing and one
                large button that undoes it, for the visitor who comes back
                to a filtered list and does not connect it to the small box
                above. `md` up only: on a phone the box sits right over the
                grid. It appears with the visitor's own typing (or with the
                session restore that re-filters the grid in the same paint),
                so the row it takes is never a shift nobody asked for. */}
            {filtering && order.length > 0 && (
              <div
                role="status"
                className="search-bar mb-3 hidden items-center justify-between gap-4 rounded-sm border px-4 py-2.5 md:flex"
              >
                {/* The sentence truncates before the count does, so a long
                    query never pushes the number or the button out. */}
                <span
                  className="flex min-w-0 items-baseline gap-2 text-base text-ink"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  <span className="min-w-0 truncate">
                    Showing only birds matching “{query.trim()}”
                  </span>
                  <span className="shrink-0 text-sm text-inkdim">
                    {shown.length} of {order.length} birds
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setLifeListQuery("")}
                  className="search-bar-button stamp min-h-11 shrink-0 rounded-sm px-4 text-xs transition-colors"
                >
                  ✕ Show all birds
                </button>
              </div>
            )}
            {order.length === 0 ? (
              <div className="flex min-h-[280px] items-center justify-center rounded-sm border border-line bg-panel2">
                <span className="stamp text-xs text-inkfaint">
                  {loaded
                    ? "no birds on record yet — earl is listening"
                    : "opening the record …"}
                </span>
              </div>
            ) : shown.length === 0 ? (
              // The no-match state (#352): the empty grid's reserved
              // footprint with an honest sentence naming the query, so
              // entering and leaving a fruitless search shifts nothing.
              <div className="flex min-h-[280px] items-center justify-center rounded-sm border border-line bg-panel2">
                <span className="stamp px-4 text-center text-xs text-inkfaint">
                  no birds match “{query.trim()}” — the list answers to common
                  and scientific names
                </span>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {shown.map((sci) => {
                  const e = roster[sci];
                  if (!e) return null;
                  return (
                    <li key={sci}>
                      <Link
                        href={`/aviary/${encodeURIComponent(sci)}`}
                        className="group flex h-full flex-col gap-2 rounded-sm border border-line bg-panel2 p-3 transition-colors hover:border-linebright"
                      >
                        <Portrait
                          sci={sci}
                          has={Boolean(e.image_file)}
                          alt={e.species_common}
                          glyphClass="h-12 w-12"
                          w={e.image_w}
                          h={e.image_h}
                          v={e.image_v}
                          thumb
                          boxAspect={4 / 3}
                          className="aspect-[4/3] w-full rounded-sm border border-line bg-panel transition-colors group-hover:text-inkdim"
                        />
                        <span className="min-w-0">
                          <span
                            className="block truncate text-ink"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {e.species_common}
                          </span>
                          {/* The scientific name, the New Arrivals card's
                              vocabulary (#226) -- the tile-sized truncated
                              lead earned nothing. Always present, so the
                              slot is uniformly one line and enrichment
                              landing changes nothing in the grid at all
                              (it only dresses the portrait). The lead still
                              rides the roster for the profile and the
                              archive's solo band. */}
                          <span className="block truncate text-[11px] italic text-inkdim">
                            {sci}
                          </span>
                          {/* The count follows the active sort (#643), so the
                              order reads: a 7-day grid led by a tile saying
                              "1,234 visits" looks unsorted. Only the text
                              swaps, only on a click -- and "in 7d" (New
                              Arrivals' 24h/7d vocabulary), not "in 7 days":
                              the longer form wrapped busy tiles to two lines
                              at widths where "2,730 visits" sits on one. */}
                          <span className="block text-xs text-inkdim">
                            {sortKey === "week"
                              ? e.week === 0
                                ? "none in 7d"
                                : `${e.week.toLocaleString("en-US")} in 7d`
                              : e.visits === 1
                                ? "1 visit"
                                : `${e.visits.toLocaleString("en-US")} visits`}
                            {e.today > 0 && (
                              <span className="text-led"> · {e.today} today</span>
                            )}
                          </span>
                          <span className="stamp block text-[9px] text-inkfaint">
                            first heard {dayOf(e.first_ts)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right rail */}
        <div className="flex flex-col gap-4">
          <section
            id="latest-events"
            className="panel scroll-mt-4 rounded-sm border border-line bg-panel"
          >
            <PanelLabel
              title="Latest Events"
              right={<AudioControls player={player} />}
            />
            <div className="px-4 pb-4">
              {events.length === 0 ? (
                <div className="flex min-h-[160px] items-center justify-center rounded-sm border border-line bg-panel2">
                  <span className="stamp px-4 text-center text-xs text-inkfaint">
                    {busUp
                      ? "listening — no arrivals yet"
                      : "bus quiet — live arrivals paused"}
                  </span>
                </div>
              ) : (
                // -m-3/p-3: paint headroom for the #259 glow (#263). The
                // overflow-y clip cuts everything outside the padding box,
                // and box-shadow paints outside the row -- so the box grows
                // 12px past the rows on every side while the rows keep
                // their exact position and width. max-h rises by the same
                // 24px (border-box), so the populated panel's height is
                // unchanged.
                <ul className="scrollpane -m-3 flex max-h-[564px] flex-col gap-1.5 overflow-y-auto p-3">
                  {events.map((e) => (
                    <li key={e.key} className={e.live ? "event-new" : ""}>
                      {e.kind === "detection" ? (
                        <div className="flex items-center gap-2.5 rounded-sm border border-line bg-panel2 px-2.5 py-2">
                          <TickerThumb
                            sci={e.species_sci}
                            has={Boolean(roster[e.species_sci]?.image_file)}
                            w={roster[e.species_sci]?.image_w}
                            h={roster[e.species_sci]?.image_h}
                            v={roster[e.species_sci]?.image_v}
                          />
                          <div className="min-w-0 flex-1">
                            {/* The name owns its whole line now (#207): the
                                stamp used to share it and squeezed half the
                                common names into an ellipsis. The time drops
                                into the meta row's front instead — where it
                                reads next to the source it belongs with. */}
                            <Link
                              href={`/aviary/${encodeURIComponent(e.species_sci)}`}
                              className="block truncate text-sm text-ink transition-colors hover:text-squirrel"
                              style={{ fontFamily: "var(--font-display)" }}
                            >
                              {e.species_common}
                            </Link>
                            <div className="stamp flex gap-2 text-[9px] text-inkfaint">
                              <span>{stampOf(e.ts, midnight)}</span>
                              <span>{e.source}</span>
                              {/* Labeled so it reads as a model score, not
                                  a mystery decimal (#189). */}
                              <span title="BirdNET's confidence in this identification (0–1)">
                                conf {e.confidence.toFixed(2)}
                              </span>
                              {e.wind_suspect && <span>wind?</span>}
                            </div>
                          </div>
                          {/* Play control trails the row (#209): the flex-1
                              text block above pushes it to the right edge, so
                              the eye reads the bird first and the affordance
                              sits in one predictable spot. */}
                          <PlaySlot clip={e.clip} player={player} />
                        </div>
                      ) : (
                        // A notable sound (#174): quieter, species-less, and
                        // bus-only -- it vanishes on reload by design (#182).
                        <div className="flex items-center gap-2.5 rounded-sm border border-line/60 px-2.5 py-1.5 opacity-70">
                          <div className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                            <span className="stamp truncate text-[10px] lowercase text-inkfaint">
                              {e.class}
                            </span>
                            <span className="shrink-0 text-[10px] text-inkfaint">
                              {stampOf(e.ts, midnight)}
                            </span>
                          </div>
                          {/* Play control trails the row too (#209), so the
                              panel reads consistently across both row types. */}
                          <PlaySlot clip={e.clip} player={player} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {/* The archive's front door (#211): always rendered -- present
                  in the empty state too, so it can never pop in and shift
                  the panel below. The ticker shows the last 80; the record
                  goes back to the first bird. */}
              <div className="pt-2.5 text-right">
                <Link
                  href="/aviary/events"
                  className="stamp text-[10px] text-inkdim transition-colors hover:text-squirrel"
                >
                  browse the full record →
                </Link>
              </div>
            </div>
          </section>

          {/* The newest species, featured (#224) -- between the ticker that
              mentions them once and the visitors rail that treats them like
              regulars. */}
          <NewArrivals
            roster={roster}
            now={nowTs}
            midnight={midnight}
            player={player}
          />

          <section className="panel rounded-sm border border-line bg-panel">
            <PanelLabel title="Today's Visitors" />
            <div className="px-4 pb-4">
              {rail.length === 0 ? (
                <div className="flex min-h-[56px] items-center justify-center rounded-sm border border-line bg-panel2">
                  <span className="stamp text-xs text-inkfaint">
                    no visitors since midnight
                  </span>
                </div>
              ) : (
                <ul className="flex min-h-[56px] flex-wrap content-start gap-2">
                  {rail.map((t) => (
                    <li key={t.species_sci}>
                      <Link
                        href={`/aviary/${encodeURIComponent(t.species_sci)}`}
                        className="flex items-baseline gap-2 rounded-sm border border-line bg-panel2 px-2 py-1.5 transition-colors hover:border-linebright"
                      >
                        {/* text-[11px] (down from text-xs) + tighter px so the
                            longer names stop forcing a one-tile row (#207) —
                            most rows now hold two across the 340px rail. */}
                        <span className="text-[11px] text-ink">
                          {t.species_common}
                        </span>
                        <span className="text-[11px] text-inkdim">{t.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

// --- The /aviary/[species] page ---------------------------------------------

/** The field-naturalist note (#186), set as ONE page of a journal (#626;
 * #220 set it as two facing pages, #614 made those the newest entry and a
 * standing sketch, and read side by side the two said the same things):
 * the prose on the left, the margin figures -- the hour strip and the
 * weather pills -- in a column on the right. Prose written by the analysis
 * pass on orchid and merely read here -- nothing generates at render time,
 * ever. One skeleton in every state (no note yet, a pre-#626 block carried
 * forward, the note), reserved figure heights, so nothing on the page moves
 * when the payload lands.
 *
 * Earlier entries sit in a closed disclosure below the page. Under that,
 * on a box that can run it (`refreshable`, #613), one line offers "write a
 * fresh entry": it asks the server to run the pass's own --refresh for
 * this bird -- still the pass writing, never this page -- and swaps the new
 * note in when it lands. The line is the page's last element, so its
 * arrival with the payload moves nothing above it, and only its words
 * change between states. */
function FieldNotes({
  analysis,
  sci,
  onNotes,
}: {
  analysis: Analysis | null;
  sci: string;
  onNotes: (a: Analysis) => void;
}) {
  const note = fieldNote(analysis);
  const entries = analysis?.entries ?? [];
  return (
    // overflow-x-clip is the page-never-scrolls-sideways guard for the
    // figures' hover tooltips: an absolutely-positioned bubble centred on a
    // pill or an hour column in the right-hand margin would otherwise extend
    // past the viewport and add a horizontal scroll. Clipping x here contains
    // it; the tooltip's upward (y) reveal sits deep inside the section, so it
    // is never clipped by this.
    <section className="mt-4 overflow-x-clip">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2
          className="text-lg text-ink"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Field Notes
        </h2>
      </div>
      <NotePage note={note} stats={analysis?.stats ?? null} />
      {!note?.legacy && <EarlierEntries entries={entries.slice(1)} />}
      {analysis?.refreshable && <RefreshLine sci={sci} onNotes={onNotes} />}
    </section>
  );
}

/** The one page (#626): a heading over a ruled line (the entry's title,
 * made in Python from its lede, and a stamp saying why it was written),
 * then two columns on md+ -- the prose at two thirds, with the drop cap,
 * and the margin at one third behind a hairline rule, holding the hour
 * strip and the weather pills under stamped labels -- and a dateline
 * footer signed by the house voice. Below md the prose comes first and the
 * figures follow: on a phone the reading is the point and the figures are
 * a glance. The footer spans both columns so the page closes on one rule
 * whichever column ran longer. */
function NotePage({
  note,
  stats,
}: {
  note: FieldNote | null;
  stats: AnalysisStats | null;
}) {
  const dateline =
    note?.ts != null
      ? `${dayOf(note.ts)}${note.author ? ` · ${note.author}` : ""}`
      : (note?.author ?? null);
  const visits =
    stats?.total_visits != null
      ? `${stats.total_visits.toLocaleString("en-US")} visits`
      : null;
  return (
    <article className="panel grid min-w-0 gap-x-6 rounded-sm border border-line bg-panel px-5 pb-3 pt-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <header className="flex items-baseline justify-between gap-3 border-b border-line pb-2 md:col-span-2">
        <h3
          className="min-w-0 truncate text-base text-ink"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {note?.title ?? "the latest entry"}
        </h3>
        {note && (
          <span className="stamp shrink-0 text-[9px] text-inkfaint">
            {note.stamp}
          </span>
        )}
      </header>
      {note ? (
        <div className="mt-3 min-w-0 space-y-3 text-[15px] leading-relaxed text-inkdim">
          {note.text.split(/\n+/).map((para, i) => (
            <p
              key={i}
              className={
                i === 0
                  ? "first-letter:float-left first-letter:mr-1.5 first-letter:text-[38px] first-letter:leading-[0.8] first-letter:text-ink first-letter:[font-family:var(--font-display)]"
                  : undefined
              }
            >
              {para}
            </p>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex min-h-[120px] items-center justify-center rounded-sm border border-line bg-panel2">
          <span className="stamp px-6 text-center text-xs text-inkfaint">
            no field notes yet — they arrive with the analysis pass
          </span>
        </div>
      )}
      <aside className="mt-4 min-w-0 md:mt-3 md:border-l md:border-line md:pl-6">
        <MarginFigure label="by the hour" aside={rhythmCaption(stats)}>
          <RhythmStrip stats={stats} />
        </MarginFigure>
        <MarginFigure label="in the weather" aside={visits} className="mt-4">
          <WeatherChipsRow stats={stats} />
        </MarginFigure>
      </aside>
      <footer className="mt-4 flex items-baseline justify-between gap-3 border-t border-line pt-2 md:col-span-2">
        <span className="stamp text-[9px] text-inkfaint">
          {dateline ?? "—"}
        </span>
        <span
          className="text-xs italic text-inkfaint"
          style={{ fontFamily: "var(--font-display)" }}
        >
          — Earl
        </span>
      </footer>
    </article>
  );
}

/** One margin figure: a stamped label on the left, a caption on the right
 * (the busiest hours; the visit total), the figure beneath. The caption
 * slot is reserved even when empty so the figures' tops line up. */
function MarginFigure({
  label,
  aside,
  className,
  children,
}: {
  label: string;
  aside: string | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <figure className={className}>
      <figcaption className="stamp flex h-4 items-baseline justify-between gap-3 text-[9px] text-inkfaint">
        <span>{label}</span>
        <span className="truncate text-inkdim">{aside ?? ""}</span>
      </figcaption>
      <div className="mt-1.5">{children}</div>
    </figure>
  );
}

/** Who set an entry down: the model, or "plain record" when the validator
 * stored the facts without a model's prose (#612). */
function entryAuthor(e: JournalEntry): string | null {
  return e.fallback ? "plain record" : e.model;
}

/** The journal's back pages (#614): every entry before the newest, behind
 * one quiet control. Closed, it is a single line; open, the entries follow
 * as dated pages in the spread's own vocabulary, two to a row where there
 * is room. Nothing above it ever moves -- it is below the spread. */
function EarlierEntries({ entries }: { entries: JournalEntry[] }) {
  const [open, setOpen] = useState(false);
  const label = earlierLabel(entries.length, open);
  if (!label) return null;
  return (
    <div className="mt-3">
      <div className="flex h-8 items-center">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="stamp rounded-sm border border-line px-2 py-1 text-[10px] text-inkfaint transition-colors hover:border-linebright hover:text-ink"
        >
          {label}
        </button>
      </div>
      {open && (
        <div className="mt-2 grid items-stretch gap-5 md:grid-cols-2">
          {entries.map((e) => (
            <JournalPage
              key={e.id}
              numeral={dayOf(e.entry_ts)}
              title={e.title}
              text={e.text}
              stamp={journalStamp(e.trigger)}
              figure={null}
              dateline={entryAuthor(e)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** The "write a fresh entry" line (#613). One right-aligned stamp button in
 * the page's operator chrome (the `remove species` vocabulary: faint ink, a
 * hairline border that brightens on hover); its height is fixed and only
 * its words change, so no state moves anything. The state machine is
 * `refreshStep` in lib/aviary.ts; this component only wires it to the
 * route: POST to start, poll the job every 3 s while writing, refetch the
 * notes on "done", tick for the deadline and the failure hold. Who writes
 * is the unit's MERLE_LLM_CHAIN (#617); the page never names a writer
 * (#632's second, cloud-only control was retired once the chain made this
 * one do its job -- a model change is a config change). */
function RefreshLine({
  sci,
  onNotes,
}: {
  sci: string;
  onNotes: (a: Analysis) => void;
}) {
  const [ui, setUi] = useState<RefreshUi>({ kind: "idle" });
  const step = useCallback(
    (e: RefreshEvent) =>
      setUi((s) => refreshStep(s, e, Math.floor(Date.now() / 1000))),
    [],
  );

  const start = () => {
    step({ type: "click" });
    fetch(refreshUrl(sci), { method: "POST" })
      .then((r) => {
        if (r.status !== 202) step({ type: "refused", busy: r.status === 409 });
      })
      .catch(() => step({ type: "refused", busy: false }));
  };

  // While writing: poll the job; on "done" fetch the new notes FIRST and
  // only then leave the writing state, so the label never says "write a
  // fresh entry" over the old prose.
  const writing = ui.kind === "writing";
  useEffect(() => {
    if (!writing) return;
    let alive = true;
    const timer = setInterval(() => {
      step({ type: "tick" });
      fetch(refreshUrl(sci), { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then(async (job: { state?: string } | null) => {
          if (!alive || !job?.state) return;
          if (job.state === "done") {
            const a = await fetch(
              `/aviary/analysis/${encodeURIComponent(sci)}`,
              { cache: "no-store" },
            ).then((r) => (r.ok ? (r.json() as Promise<Analysis>) : null));
            if (!alive) return;
            if (a) onNotes(a);
            step({ type: "status", state: "done" });
          } else if (job.state === "failed") {
            step({ type: "status", state: "failed" });
          }
        })
        .catch(() => {});
    }, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [writing, sci, onNotes, step]);

  // A failure's words stay for the hold, then the control comes back.
  const failedAt = ui.kind === "failed" ? ui.at : null;
  useEffect(() => {
    if (failedAt === null) return;
    const timer = setTimeout(
      () => step({ type: "tick" }),
      REFRESH_HOLD_S * 1000,
    );
    return () => clearTimeout(timer);
  }, [failedAt, step]);

  return (
    <div className="mt-2 flex h-8 items-center justify-end">
      <button
        type="button"
        disabled={ui.kind !== "idle"}
        onClick={start}
        aria-live="polite"
        className="stamp rounded-sm border border-line px-2 py-1 text-[10px] text-inkfaint transition-colors hover:border-linebright hover:text-ink disabled:cursor-default disabled:hover:border-line disabled:hover:text-inkfaint"
      >
        {refreshLabel(ui)}
      </button>
    </div>
  );
}

/** One page of the journal: entry heading over a ruled line, the margin
 * figure, the prose (drop cap on the opening letter -- the naturalist's
 * flourish), and a dateline footer signed by the house voice. Fixed
 * skeleton in every state; only the words change. */
function JournalPage({
  numeral,
  title,
  text,
  stamp,
  figure,
  dateline,
}: {
  numeral: string;
  title: string;
  text: string | null;
  stamp: string | null;
  figure: ReactNode;
  dateline: string | null;
}) {
  return (
    <article className="panel flex min-w-0 flex-col rounded-sm border border-line bg-panel px-5 pb-3 pt-4">
      <header className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
        <h3
          className="text-base text-ink"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Entry {numeral} — {title}
        </h3>
        {stamp && (
          <span className="stamp shrink-0 text-[9px] text-inkfaint">
            {stamp}
          </span>
        )}
      </header>
      <div className="mt-3">{figure}</div>
      {text ? (
        <div className="mt-3 flex-1 space-y-2.5 text-sm leading-relaxed text-inkdim">
          {text.split(/\n+/).map((para, i) => (
            <p
              key={i}
              className={
                i === 0
                  ? "first-letter:float-left first-letter:mr-1.5 first-letter:text-[34px] first-letter:leading-[0.8] first-letter:text-ink first-letter:[font-family:var(--font-display)]"
                  : undefined
              }
            >
              {para}
            </p>
          ))}
        </div>
      ) : (
        <p className="stamp mt-3 flex-1 text-[9px] text-inkfaint">
          not written yet
        </p>
      )}
      <footer className="mt-4 flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <span className="stamp text-[9px] text-inkfaint">
          {dateline ?? "—"}
        </span>
        <span
          className="text-xs italic text-inkfaint"
          style={{ fontFamily: "var(--font-display)" }}
        >
          — Earl
        </span>
      </footer>
    </article>
  );
}

/** The hour figure (#220, a real figure since #626): the stored 24-hour
 * histogram as bars in three shades of --wing (#558) -- the peak window
 * lit, the second-busiest hours outside it at a middle opacity, the rest
 * dim; one hue throughout, since hue carries identity on this page and a
 * second hue would read as a second bird. STATS_JSON VERBATIM -- the same
 * numbers the prose beside it was written from, server-local hours and all
 * (the deliberate split: the chart above speaks viewer-local, the figures
 * speak the prose's clock). The bars stand on a baseline with a dashed
 * half-height rule behind them, so an hour reads against its neighbours
 * and against "half the busiest hour" without a y-axis the margin has no
 * room for; the busiest hour is named in the figure's caption, every hour
 * on hover. Each hour is a full-height column so the hover target is the
 * column, not the bar; the bubble is the weather pills' (desktop-only, out
 * of flow -- see WeatherChipsRow for why). Reserved height in every state. */
const RHYTHM_TIER_OPACITY = { peak: 1, second: 0.6, rest: 0.3 } as const;

function RhythmStrip({ stats }: { stats: AnalysisStats | null }) {
  const cells = rhythmStrip(stats);
  return (
    <div className="h-[148px]">
      {cells ? (
        <>
          <div className="relative flex h-[128px] items-end gap-px border-b border-line">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line opacity-60"
            />
            {cells.map((c, h) => (
              <div
                key={h}
                className="group relative flex h-full min-w-0 flex-1 items-end"
              >
                <div
                  className="w-full rounded-t-[1px] transition-opacity duration-150 group-hover:opacity-100"
                  style={{
                    height: `${Math.max(2, Math.round(c.frac * 100))}%`,
                    background: "var(--wing)",
                    opacity: RHYTHM_TIER_OPACITY[c.tier],
                  }}
                />
                <span
                  role="tooltip"
                  className="stamp pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden w-max -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-sm border border-line bg-panel2 px-2 py-1 text-[10px] text-inkdim opacity-0 shadow-lg transition duration-150 group-hover:translate-y-0 group-hover:opacity-100 md:block"
                >
                  {rhythmCellExplain(h, c)}
                </span>
              </div>
            ))}
          </div>
          <div className="stamp mt-1 flex justify-between text-[8px] text-inkfaint">
            <span>12a</span>
            <span>6a</span>
            <span>noon</span>
            <span>6p</span>
            <span>12a</span>
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center rounded-sm border border-line bg-panel2">
          <span className="stamp text-[9px] text-inkfaint">
            no figures stored yet
          </span>
        </div>
      )}
    </div>
  );
}

/** The weather figure: the pass's exposure-normalised effects as pills,
 * strongest first, in a two-column grid (#626 -- #276's single row faced
 * the hour strip across a two-page spread and had to match its height to
 * the pixel; in the margin the pills stack two to a row, and the box
 * reserves two rows so a bird with one pill and a bird with four take the
 * same room). A thin finding keeps its hedge in pixels -- dashed and
 * dimmed -- and moves its "· thin" words into the tooltip
 * (weatherChipExplain), which decodes each effect on hover; the prose
 * beside carries the interpretation the tooltip deliberately doesn't. Each
 * pill is nowrap so a label never wraps. Only rendered at all when the pass
 * judged the sample sufficient; a confident row over hedged prose would be
 * the figure contradicting the writing. */
function WeatherChipsRow({ stats }: { stats: AnalysisStats | null }) {
  const chips = weatherChips(stats);
  return (
    <div className="min-h-[66px]">
      {chips.length > 0 ? (
        <div className="grid grid-cols-2 gap-1.5">
          {chips.map((c) => (
            <span
              key={c.label}
              className={`stamp group relative flex min-w-0 items-baseline gap-1.5 whitespace-nowrap rounded-sm border px-2 py-1 text-sm ${
                c.thin
                  ? "border-dashed border-line text-inkdim"
                  : "border-line text-ink"
              }`}
            >
              <span
                className={`shrink-0 tabular-nums ${
                  c.thin ? undefined : "text-wing"
                }`}
              >
                {c.pct > 0 ? `+${c.pct}%` : `−${Math.abs(c.pct)}%`}
              </span>
              <span className="truncate">{c.label}</span>
              {/* Desktop-only: touch devices have no hover, and rendering the
                  absolutely-positioned bubble on mobile adds its width to the
                  page's scrollWidth (a horizontal scroll) for a tip that can
                  never open there. hidden md:block removes it from layout. */}
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden w-max max-w-[15rem] -translate-x-1/2 translate-y-1 whitespace-normal rounded-sm border border-line bg-panel2 px-2.5 py-1.5 text-[11px] normal-case leading-snug tracking-normal text-inkdim opacity-0 shadow-lg transition duration-150 group-hover:translate-y-0 group-hover:opacity-100 md:block"
              >
                {weatherChipExplain(c)}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <div className="flex h-[66px] w-full items-center justify-center rounded-sm border border-line bg-panel2">
          <span className="stamp px-4 text-center text-xs text-inkfaint">
            no confident weather figures yet
          </span>
        </div>
      )}
    </div>
  );
}

/** The standings band (#220): where this bird sits in the yard, computed at
 * load from payloads the page already holds and NEVER reshuffled by live
 * events (house rule #1 -- a scoreboard jumping under the reader is the
 * worst version of a reshuffle). Week and all-time ranks from the roster;
 * records from the full visit record; every tile reserves its geometry
 * while data is in flight. */
function StandingsBand({
  roster,
  sci,
  openings,
  now,
}: {
  roster: RosterEntry[] | null;
  sci: string;
  openings: number[] | null;
  now: number | null;
}) {
  const week = roster ? standingFor(roster, sci, (e) => e.week) : null;
  const allTime = roster ? standingFor(roster, sci, (e) => e.visits) : null;
  const yardTotal = roster?.reduce((sum, e) => sum + e.visits, 0) ?? 0;
  const share = allTime ? shareOfYard(yardTotal, allTime.count) : null;
  const lifer = roster ? liferNumber(roster, sci) : null;
  const records =
    openings !== null && now !== null ? yardRecords(openings, now) : null;
  const dash = "—";
  return (
    <section className="mt-4 grid gap-4 md:grid-cols-3">
      <StandingTile
        label="standings · this week"
        value={week && week.count > 0 ? `No. ${week.rank}` : dash}
        sub={week ? rivalLine(week, "no visits this week") : dash}
      />
      <StandingTile
        label="all time"
        value={allTime && allTime.count > 0 ? `No. ${allTime.rank}` : dash}
        sub={allTime ? (share ?? rivalLine(allTime, "no visits yet")) : dash}
      />
      <div className="panel rounded-sm border border-line bg-panel p-4">
        <div className="stamp text-[10px] text-inkfaint">yard records</div>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <RecordRow
            label="busiest day"
            value={
              records?.busiestDay
                ? `${records.busiestDay.count} ${records.busiestDay.count === 1 ? "visit" : "visits"} · ${dayOf(records.busiestDay.day)}`
                : dash
            }
          />
          <RecordRow
            label="streak"
            value={
              records
                ? records.streak > 0
                  ? `${records.streak} ${records.streak === 1 ? "day" : "days"}`
                  : "over"
                : dash
            }
          />
          <RecordRow
            label="longest silence"
            value={
              records
                ? records.longestSilenceDays > 0
                  ? `${records.longestSilenceDays} ${records.longestSilenceDays === 1 ? "day" : "days"}`
                  : "under a day"
                : dash
            }
          />
          <RecordRow
            label="earliest heard"
            value={records?.earliest != null ? clockOf(records.earliest) : dash}
          />
          <RecordRow
            label="latest heard"
            value={records?.latest != null ? clockOf(records.latest) : dash}
          />
          <RecordRow
            label="lifer"
            value={lifer ? `No. ${lifer.n} of ${lifer.of}` : dash}
          />
        </dl>
      </div>
    </section>
  );
}

function StandingTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="panel rounded-sm border border-line bg-panel p-4">
      <div className="stamp text-[10px] text-inkfaint">{label}</div>
      <div
        className="mt-1 text-3xl text-ink"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {value}
      </div>
      <div className="mt-0.5 min-h-[1rem] text-xs text-inkdim">{sub}</div>
    </div>
  );
}

function RecordRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="stamp text-[9px] text-inkfaint">{label}</dt>
      <dd className="truncate text-inkdim">{value}</dd>
    </div>
  );
}

type Analysis = {
  rhythm: string | null;
  weather: string | null;
  stats: AnalysisStats | null;
  model: string | null;
  generated_ts: number | null;
  /** #612: true when the pass stored the plain record because the model
   * broke the rules twice -- the dateline says so instead of the model. */
  fallback: boolean;
  /** #613: this box can run the on-demand refresh (the route says why). */
  refreshable: boolean;
  /** #614: 4+ means `rhythm` is the standing sketch (`weather` null). */
  prompt_version: number | null;
  /** #614: the field journal's dated entries, newest first. */
  entries: JournalEntry[];
};

// The species page's bird panel has a floor of its own (#881), so a short
// description cannot squash it: about 520 px of stage, 680 px of panel,
// less on a short screen (never under the old 480 px), and a plumage
// toggle's 48 px on top. The stage's floor is the same room, kept while a
// note is being written. Whole class names, for Tailwind to find.
const RAIL_FLOOR = {
  plain: "lg:min-h-[max(480px,min(680px,calc(100dvh-2rem)))]",
  forms: "lg:min-h-[max(528px,min(728px,calc(100dvh-2rem)))]",
};
const STAGE_FLOOR = {
  plain: "lg:min-h-[max(320px,min(520px,calc(100dvh-12rem)))]",
  forms: "lg:min-h-[max(368px,min(568px,calc(100dvh-12rem)))]",
};

const cardFiles = new Map(Object.entries(cards));

export function SpeciesProfile({
  sci,
  stationName,
  title,
}: {
  sci: string;
  stationName?: string;
  title?: string;
}) {
  // Announcement strip (#447 Phase 1) -- same shell as the dashboard.
  const { notice, onDismiss } = useAviaryNoticeStrip([]);
  const [entry, setEntry] = useState<RosterEntry | null>(null);
  // The whole roster rides along (#220): the standings band ranks this bird
  // against every other, and the payload is already on the wire for `entry`.
  const [roster, setRoster] = useState<RosterEntry[] | null>(null);
  // Every visit opening on record, for the yard-records panel -- fetched
  // once entry lands (the range needs first_ts), computed client-local.
  const [openings, setOpenings] = useState<number[] | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  // The description is clamped at rest (#196). Only long leads earn the
  // toggle -- a two-sentence stub with a "read more" under it would be a
  // control that does nothing visible.
  const [bioOpen, setBioOpen] = useState(false);
  // Which body the hero is showing (#346): the Wikipedia lead, or the
  // vocalization prose that used to live in a full-width panel of its own
  // below the hero. It sat alone in a mostly-empty band there, and this is
  // where it belongs anyway -- the recording you play while reading it is in
  // the metadata row directly above.
  const [bodyTab, setBodyTab] = useState<"description" | "sounds">(
    "description",
  );
  // Species removal (#216): the confirm overlay's lifecycle. `removing`
  // freezes the dialog while the DELETE is in flight (no second click, no
  // Escape-mid-delete); a failure reports in the dialog's reserved line and
  // leaves everything standing.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  // #506: the remove dialog's one checkbox -- DEFAULT OFF, preserving the
  // #216 contract (heard again = brand-new lifer); reset on every open so a
  // veto is always this removal's explicit choice, never a leftover.
  const [excludeFuture, setExcludeFuture] = useState(false);
  // The detection overlay (#506): the operator's per-species rules, drafted
  // here and written to species_rules by /aviary/rules. Draft state is
  // seeded from the entry's stored rule each time the dialog opens.
  const [ruleOpen, setRuleOpen] = useState(false);
  const [ruleSaving, setRuleSaving] = useState(false);
  const [ruleFailed, setRuleFailed] = useState(false);
  const [draftThreshold, setDraftThreshold] = useState<number | null>(null);
  const [draftIgnore, setDraftIgnore] = useState(false);
  const [draftMapOverride, setDraftMapOverride] = useState(false);
  const router = useRouter();
  const player = useSpeciesPlayer(entry);
  // A note being written under the bird (#810): the rail stops matching
  // the hero's height and grows, so the bird keeps its size.
  const [noting, setNoting] = useState(false);
  // A species with a plumage toggle gets the toggle's height on top (#881).
  const forms = !!plumageChoices(sci);
  const card = cardFiles.get(sci);

  // Escape cancels the confirm -- the overlays' idiom -- but never an
  // in-flight delete, which has no honest way to be called back.
  useEffect(() => {
    if (!confirmOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !removing) setConfirmOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen, removing]);

  // Same idiom for the detection overlay: Escape cancels, never a save
  // already in flight.
  useEffect(() => {
    if (!ruleOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !ruleSaving) setRuleOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ruleOpen, ruleSaving]);

  const removeSpecies = () => {
    setRemoving(true);
    setRemoveFailed(false);
    fetch(removalUrl(sci, excludeFuture), { method: "DELETE" })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        // The roster, archive, and ticker hydration all read the tables the
        // DELETE just emptied -- landing on /aviary refetches them and the
        // species is simply gone. Ticker rows already in other tabs' memory
        // linger until their reload (accepted, #216).
        router.push("/aviary");
      })
      .catch(() => {
        setRemoving(false);
        setRemoveFailed(true);
      });
  };

  const openRuleDialog = () => {
    const rule = entry?.rule;
    // coerceRuleThreshold seats a stored value on the overlay's steps (a
    // hand-edited store may hold anything; the control renders steps).
    setDraftThreshold(coerceRuleThreshold(rule?.threshold));
    setDraftIgnore(Boolean(rule?.exclude));
    setDraftMapOverride(Boolean(rule?.always_include));
    setRuleFailed(false);
    setRuleOpen(true);
  };

  const saveRule = () => {
    setRuleSaving(true);
    setRuleFailed(false);
    const body: SpeciesRule = {
      exclude: draftIgnore,
      threshold: draftThreshold,
      always_include: draftMapOverride,
    };
    fetch(`/aviary/rules/${encodeURIComponent(sci)}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((b: { rule?: SpeciesRule | null }) => {
        // The hero stamp reads the STORE's answer, not the draft's -- an
        // all-defaults save comes back as rule: null (row deleted) and the
        // stamp returns to "default".
        setEntry((e) => (e ? { ...e, rule: b.rule ?? null } : e));
        setRuleSaving(false);
        setRuleOpen(false);
      })
      .catch(() => {
        setRuleSaving(false);
        setRuleFailed(true);
      });
  };

  useEffect(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const mid = Math.floor(d.getTime() / 1000);
    const nowTs = Math.floor(Date.now() / 1000);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setNow(nowTs);
    // The roster carries this species' totals, first-heard, and today count
    // (the same grouped counts the grid shows -- one counting rule
    // everywhere).
    fetch(`/aviary/roster?today=${mid}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { species: [] }))
      .then((body: { species?: RosterEntry[] }) => {
        const list = Array.isArray(body.species) ? body.species : [];
        setRoster(list);
        const found = list.find((e) => e.species_sci === sci);
        setEntry(found ?? null);
        // The full visit record for the yard-records panel (#220): the
        // chart's own route, asked once from first-heard to now. The route
        // clamps spans past 400 days at the `to` end -- when the record
        // outgrows that, these become records of the recent era and the
        // clamp constant is the thing to revisit, not this call.
        if (found) {
          fetch(
            `/aviary/visits/${encodeURIComponent(sci)}?from=${found.first_ts - 1}&to=${nowTs + 3600}`,
            { cache: "no-store" },
          )
            .then((r) => (r.ok ? r.json() : { visits: [] }))
            .then((b: { visits?: number[] }) =>
              setOpenings(Array.isArray(b.visits) ? b.visits : []),
            )
            .catch(() => setOpenings([]));
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
    // The field notes (#186): read-only, already written by the pass.
    fetch(`/aviary/analysis/${encodeURIComponent(sci)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((a: Analysis | null) => setAnalysis(a))
      .catch(() => {});
    setBioOpen(false); // a different bird opens closed
    setBodyTab("description"); // ...and opens on its description (#346)
    setOpenings(null); // a different bird's records are not this bird's
  }, [sci]);

  // How much prose to show at rest is set by the PHOTO, not by a constant
  // (#196 follow-up): the clamp fills ~75% of the portrait's height, so a
  // tall bird earns more text and a wide one less, and neither leaves the
  // gutter beside the photo conspicuously empty. Computed from the stored
  // dimensions rather than measured -- the figure is `md:w-[300px]`, and
  // text-sm/leading-relaxed is 22.75px a line -- so it is known before
  // first paint and nothing reflows. Bounded at both ends: a panoramic
  // photo still shows a readable few lines, and a very tall one does not
  // dump the whole encyclopedia. Unknown dimensions keep the original six.
  const clampLines = (() => {
    const w = entry?.image_w, h = entry?.image_h;
    if (!w || !h) return 6;
    return Math.max(5, Math.min(18, Math.round((300 * (h / w) * 0.75) / 22.75)));
  })();
  // Whether the toggle is needed at all, measured before paint (a control
  // appearing a frame late is the layout-shift rule broken in miniature).
  // Only measured while CLOSED: open, scrollHeight equals clientHeight, and
  // re-measuring there would delete the "read less" control mid-read.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [longBio, setLongBio] = useState(false);
  // Since #318 the clamp is a MEDIA QUERY, so whether there is anything left
  // to expand depends on the viewport as well as on the text -- and the
  // measurement below runs on mount, which would leave a window dragged
  // narrower than md showing visibly cut-off prose with no control to open
  // it. Crossing the breakpoint re-runs it.
  //
  // Deliberately NOT an input to the first render: CSS alone decides the
  // clamp at first paint (a matchMedia read there would render clamped and
  // unclamp a frame later, and would differ between SSR and hydration), and
  // this only decides whether to OFFER the toggle afterwards. The query
  // string is the one in globals.css's .bodyclamp rule -- keep them equal.
  //
  // VERIFY THIS IN A REAL BROWSER. The in-app preview pane composites no
  // frames, and both `matchMedia` change events and ResizeObserver callbacks
  // are delivered on the rendering lifecycle -- so in that pane neither ever
  // fires, whatever the viewport does (measured: matches flips true->false
  // with zero change events). Reloading at each width verifies first paint
  // there; the live crossing needs a displayed window.
  const [breakpointMoved, setBreakpointMoved] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia("(width < 48rem)");
    const bump = () => setBreakpointMoved((n) => n + 1);
    mq.addEventListener("change", bump);
    return () => mq.removeEventListener("change", bump);
  }, []);
  // Both tabs share the ref, the clamp, and this measurement -- only one is
  // mounted at a time, so `bodyTab` in the deps is what re-measures after a
  // switch. One clamp rule for both bodies retired #315's separate
  // VOICE_CLAMP_LINES: two clamp constants governing one block was a seam
  // waiting to drift.
  //
  // The sounds tab's prose and its credit are ONE decision (#318): Wikipedia
  // and Animal Diversity Web are under incompatible licences, so the text and
  // the stamp that credits it must be picked together or they will eventually
  // drift into crediting the wrong source.
  const prose = voiceProse(entry);
  const bodyText = bodyTab === "sounds" ? prose?.text : entry?.description;
  useLayoutEffect(() => {
    if (bioOpen) return;
    const el = bodyRef.current;
    if (el) setLongBio(el.scrollHeight > el.clientHeight + 1);
  }, [bodyText, clampLines, bioOpen, breakpointMoved]);

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6">
      <AviaryMasthead
        stationName={stationName}
        title={title}
        notice={notice}
        onDismissNotice={onDismiss}
      />
      {loaded && !entry ? (
        <section className="panel flex min-h-[200px] items-center justify-center rounded-sm border border-line bg-panel">
          <span className="stamp text-xs text-inkfaint">
            no bird by that name in the record
          </span>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* Stretch, not items-start: the hero and the rail must share a
              bottom edge. The hero sets the row's height (see the rail's
              wrapper below) and the rail then matches it exactly. */}
          <section className="panel relative overflow-hidden rounded-sm border border-line bg-panel p-4">
            {/* The bird wears its own portrait (#196), the music player's
                album-hero idiom on this palette. #157's finding carries
                over and is not re-litigated here: a heavy blur read as a
                colour smear, so this is a lightly softened band of the
                actual photo -- the bird stays recognizable. scale-105 keeps
                blur-softened edges off-frame. Faded harder than the album
                hero's 75%: bird photos are high-frequency (feathers, twigs,
                foliage) where cover art is flat, and this hero carries real
                body prose rather than a title and a stamp row.
                Un-enriched species get no backdrop at all -- exactly the
                flat panel they render today, and no layout difference. */}
            {entry?.image_file && (
              <div className="pointer-events-none absolute inset-0" aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element -- the portrait route owns thumbs and versioned caching (#495) */}
                <img
                  // Full size + the roster's version (#495): the backdrop
                  // and the figure share one URL, so the hero costs no
                  // second fetch and both ride the immutable cache.
                  src={portraitUrl(sci, { v: entry?.image_v })}
                  alt=""
                  className="h-full w-full scale-105 object-cover object-top opacity-[0.78] blur-md saturate-[1.2]"
                />
                {/* Two scrims share the legibility job (the AlbumView
                    trick): the house bottom-up fade, plus a right-anchored
                    one under the text column specifically -- darkest
                    exactly where the prose runs, lightest where the art is
                    the point.
                    **Crank the art, then scrim the text** -- the first pass
                    got this backwards, dimming the photo to 40% AND using a
                    light scrim, which spent the contrast budget everywhere
                    and showed the bird nowhere. These numbers come from a
                    parameter sweep over every portrait actually on the life
                    list, compositing this exact layer stack in a canvas and
                    keeping the most visible setting whose WORST body-text
                    contrast still clears AA: 2.7x the backdrop luminance of
                    the first pass at 4.64:1 worst case. Re-tune by sweeping,
                    not by eye -- a value that looks fine on the jay fails on
                    the robin, whose photo is much brighter.
                    Layout drives the asymmetry: the floated portrait covers
                    the LEFT, so a left-open scrim shows image where nothing
                    can be seen anyway, while the top band is where the
                    header sits (2xl display type, which tolerates a busier
                    ground than body prose does). */}
                <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/75 to-panel/5" />
                <div className="absolute inset-0 bg-gradient-to-l from-panel/95 via-panel/[0.78] to-transparent" />
              </div>
            )}
            <div className="relative">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="min-w-0">
                {/* Breadcrumb home (#412-shaped, desk request): the masthead
                    "dashboard" tab is real navigation but small and easy to
                    miss for less web-fluent readers. Lead the hero name with
                    a quieter "all species" link back to /aviary, then an
                    arrow and the bird -- same hierarchy as a field notebook
                    path (collection → specimen), not a second masthead. */}
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <Link
                    href="/aviary"
                    className="shrink-0 text-2xl text-inkdim transition-colors hover:text-squirrel"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    all species
                  </Link>
                  <span
                    className="shrink-0 text-2xl text-inkfaint"
                    style={{ fontFamily: "var(--font-display)" }}
                    aria-hidden
                  >
                    →
                  </span>
                  <h2
                    className="min-w-0 text-2xl text-ink"
                    style={{ fontFamily: "var(--font-display)" }}
                  >
                    {entry?.species_common ?? "…"}
                  </h2>
                </div>
                <p className="text-sm italic text-inkdim">{sci}</p>
              </div>
              {/* The hero's two quiet verdict controls, both always
                  rendered and merely disabled until the entry lands (the
                  now-button idiom): a control that appeared with the fetch
                  would nudge the header.
                  One box for both (#675): detection's (#506) text-xs floor
                  -- it opens the per-species rules overlay, an everyday
                  setting the operator has to be able to read and hit -- and
                  remove (#216) wears the same box rather than its old legacy
                  10px, which beside detection only read as a mismatch.
                  Remove stays the quieter of the two by INK (inkfaint vs
                  inkdim), never by size; its destructive weight is carried
                  by the confirm step rather than by color (the palette's
                  only red means "chipmunk", never "danger").
                  Below sm the pair stacks under the name (#675): side by
                  side, the shrink-0 pair left a phone's title column ~30px
                  and the "all species" crumb ran under detection. */}
              <div className="flex shrink-0 items-center gap-2 sm:mt-1">
                <button
                  type="button"
                  disabled={!entry}
                  onClick={openRuleDialog}
                  className="stamp rounded-sm border border-line px-2.5 py-1.5 text-xs text-inkdim transition-colors hover:border-linebright hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:border-line disabled:hover:text-inkdim"
                >
                  detection
                </button>
                <button
                  type="button"
                  disabled={!entry}
                  onClick={() => {
                    setRemoveFailed(false);
                    setExcludeFuture(false);
                    setConfirmOpen(true);
                  }}
                  className="stamp rounded-sm border border-line px-2.5 py-1.5 text-xs text-inkfaint transition-colors hover:border-linebright hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:border-line disabled:hover:text-inkfaint"
                >
                  remove species
                </button>
              </div>
            </div>
            {/* The recordings row (#551 Phase 2, reshaping #339/#333): the
                bird's repertoire, up to three play slots of one geometry.
                The best recording LEADS (bestClips, #333/#442) and always
                renders; slot 1 comes from best_clip, not from the table, so
                the #447 new-best announcement keeps observing exactly what
                it observed before (since #855 shapeRoster fills best_clip
                from the table's slot 1 when there is one, so a pruned
                champion can no longer play as "faded"). The showcase's second and third calls --
                the listener pass's fullest clips that sound DIFFERENT from
                every earlier slot (species_showcase;
                listener/clip_showcase.py owns the rule) -- render only once
                the bird HAS them (#675): a reserved empty play box read as a
                broken control, on most of the roster. House rule #1 still
                holds by construction: this page reads the roster once on
                mount, so a call slot can only ever be ADDED, once, when the
                fetch lands (the #69 shape), and never removed mid-view.
                That is the moment the best recording's dash already widens
                into its take, which reflowed a wrapping row before #675 too
                (three loaded takes never fit one line of a ~590px hero), so
                the slot count adds no new moment of movement. If this page
                ever polls the roster, a call appearing mid-view is the
                shift to revisit.
                First contact's play button is gone (#551): first heard IS a
                date, kept on the facts row below, and its clip was a
                mediocre take by construction for 43 of 73 species. */}
            <dl className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <RecordingEntry
                label="best recording"
                clip={entry?.best_clip ?? null}
                confidence={entry?.best_confidence ?? null}
                ts={entry?.best_ts ?? null}
                player={player}
              />
              {([2, 3] as const).map((n) => {
                const s = entry?.showcase?.find((x) => x.slot === n);
                return s ? (
                  <RecordingEntry
                    key={n}
                    label={n === 2 ? "second call" : "third call"}
                    clip={s.clip}
                    confidence={s.confidence}
                    ts={s.ts}
                    player={player}
                  />
                ) : null;
              })}
            </dl>
            {/* The facts row: what the recordings row used to carry beside
                the takes, on a line of its own so the recordings read as
                one group. Same stamps, same reserved dashes. */}
            <dl className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <div>
                <dt className="stamp text-[9px] text-inkfaint">first heard</dt>
                <dd className="text-inkdim">
                  {entry ? (
                    <>
                      {dateOf(entry.first_ts)}
                      <span className="text-inkfaint">
                        {" "}
                        · via {entry.first_source}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="stamp text-[9px] text-inkfaint">visits</dt>
                {/* Thousands separators (#551): a species past 1,000 visits
                    is the common case on the house list, and "3003" reads
                    as a year. */}
                <dd className="text-inkdim">
                  {entry ? entry.visits.toLocaleString("en-US") : "—"}
                </dd>
              </div>
              <div>
                <dt className="stamp text-[9px] text-inkfaint">today</dt>
                <dd className="text-inkdim">{entry ? entry.today : "—"}</dd>
              </div>
              {/* The active detection rule (#506), RESERVED: the entry
                  renders in every state -- "default" when no rule stands
                  -- so a rule landing (or clearing) can never pop in and
                  shift the row (house rule #1). */}
              <div>
                <dt className="stamp text-[9px] text-inkfaint">detection</dt>
                <dd className="text-inkdim">
                  {entry ? ruleStamp(entry.rule) : "—"}
                </dd>
              </div>
            </dl>
            {/* The magazine body (#192): the portrait + its CC-BY credit
                float left in the description's text flow -- the Field
                Journal's magazine-wrap precedent, and flow-root so a short
                description still holds the photo's full height. The float
                drops on small screens, where wrapped text would be a
                two-words-per-line ribbon. Phase 4's visit analysis lands
                under this. */}
            <div className="mt-4 flow-root">
              <div className="mb-3 w-full md:float-left md:mb-2 md:mr-5 md:w-[300px]">
                {/* The profile crops NOTHING (#185): with real dimensions
                    the figure takes the photo's own shape, so the whole
                    bird is always in frame. The ratio is reserved before
                    the bytes land, so the photo arriving shifts nothing;
                    an un-backfilled row falls back to the old 4:3. */}
                {/* Full size deliberately (#495): the magazine figure is
                    the one surface that renders the portrait at its
                    documented width -- the thumb would be soft here. */}
                <Portrait
                  sci={sci}
                  has={Boolean(entry?.image_file)}
                  alt={entry?.species_common ?? sci}
                  glyphClass="h-16 w-16"
                  w={entry?.image_w}
                  h={entry?.image_h}
                  v={entry?.image_v}
                  boxAspect={4 / 3}
                  style={{
                    aspectRatio: portraitAspect(entry?.image_w, entry?.image_h),
                  }}
                  className="w-full rounded-sm border border-line bg-panel2"
                />
                {entry?.image_attribution && (
                  <p className="stamp mt-1.5 text-[9px] leading-relaxed text-inkfaint">
                    {entry.image_attribution}
                  </p>
                )}
              </div>
              {/* The body's tab bar (#346), in the masthead's own tab
                  vocabulary -- an underlined active tab over a hairline
                  rule, no new control language invented for two words.
                  BOTH TABS ALWAYS RENDER, `sounds` merely disabled when the
                  species has no vocalization prose (31 of 76 on the real
                  life list) or while the entry is still in flight: the
                  remove-species button and the chart's `now` control set
                  that precedent, and it keeps this row one geometry on
                  every species in every load state, so nothing moves when
                  the fetch lands. It also tells the truth out loud -- a
                  disabled tab says THIS BIRD HAS NO SOUND DESCRIPTION,
                  where hiding it silently drops the question. That is the
                  tab-bar form of #315's honest-blank posture, not a
                  departure from it: the thing #315 refused was reserving a
                  whole panel's footprint for prose that is never coming. */}
              <nav className="mb-3 flex items-baseline gap-4 border-b border-line">
                {(
                  [
                    ["description", true],
                    ["sounds", Boolean(prose)],
                  ] as const
                ).map(([tab, enabled]) => (
                  <button
                    key={tab}
                    type="button"
                    disabled={!enabled}
                    onClick={() => {
                      setBodyTab(tab);
                      // Each tab opens clamped rather than inheriting the
                      // other's expansion.
                      setBioOpen(false);
                    }}
                    aria-pressed={bodyTab === tab}
                    title={
                      enabled
                        ? undefined
                        : entry
                          ? "no sound description for this species — the article says nothing about its voice"
                          : "opening the record …"
                    }
                    className={`stamp -mb-px border-b-2 pb-1.5 text-xs transition-colors ${
                      bodyTab === tab
                        ? "border-ink text-ink"
                        : "border-transparent text-inkdim hover:text-squirrel"
                    } disabled:cursor-default disabled:text-inkfaint disabled:opacity-50 disabled:hover:text-inkfaint`}
                  >
                    {tab}
                  </button>
                ))}
                {/* Every licence here wants the credit, and since #317 the
                    stamp also says WHICH reader found the text so gathered
                    lines are never mistaken for the article's own considered
                    paragraph. Since #318 it may name Animal Diversity Web
                    and its CC BY-NC-SA licence instead: the credit comes
                    from voiceProse alongside the very text being shown, so
                    the panel cannot stamp one source's prose with another
                    source's licence. It rides the tab row, which has a fixed
                    height -- so it appearing with the tab moves nothing. */}
                {bodyTab === "sounds" && prose && (
                  <span className="stamp ml-auto shrink-0 pb-1.5 text-[9px] text-inkfaint">
                    {prose.credit}
                  </span>
                )}
              </nav>
              {bodyText ? (
                <>
                  {/* Clamped BELOW md (#196, breakpointed by #318): on a
                      phone Wikipedia's lead runs four or five paragraphs,
                      which buried the chart and the field notes below the
                      fold and is more encyclopedia than anyone asked for.
                      It is also what makes the backdrop legible there -- a
                      short block of prose over softened art reads where five
                      paragraphs would not. The vocalization prose earns the
                      same clamp for the same reason: unclamped, the Carolina
                      Wren's section alone runs 965px. On a laptop none of
                      that bites and the whole article fits, so the clamp
                      lifts entirely rather than spending the room on a
                      control. The float keeps the photo beside the prose at
                      every width, so expanding grows the hero and shifts
                      nothing above it. */}
                  <div
                    ref={bodyRef}
                    className={`space-y-2.5 text-sm leading-relaxed text-inkdim${
                      bioOpen ? "" : " bodyclamp"
                    }`}
                    // The count is per-species, and Tailwind can only emit
                    // classes it can see in the source -- so it rides in as a
                    // custom property that .bodyclamp reads. The clamp itself
                    // lives in globals.css because since #318 it applies
                    // BELOW md only, and a media query cannot be expressed in
                    // an inline style (which would outrank a `md:` class
                    // anyway). Handing the number over even when open costs
                    // nothing and keeps one source of truth for it.
                    style={
                      { "--clamp-lines": clampLines } as CSSProperties
                    }
                  >
                    {bodyText.split(/\n+/).map((para, i) => (
                      <p key={i}>{para}</p>
                    ))}
                  </div>
                  {/* At md and up the block is never clamped, so `longBio`
                      already measures false and this does not render at all.
                      `md:hidden` is the belt to those braces: a control that
                      expands nothing must not be able to appear on a wide
                      viewport, whatever a stale measurement thinks. */}
                  {longBio && (
                    <button
                      type="button"
                      onClick={() => setBioOpen((o) => !o)}
                      className="mt-1.5 text-sm text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-linebright md:hidden"
                    >
                      {bioOpen ? "read less" : "read more"}
                    </button>
                  )}
                </>
              ) : (
                <p className="stamp text-[9px] text-inkfaint">
                  field notes arrive with the enrichment pass
                </p>
              )}
            </div>
            </div>
          </section>

          {/* The right rail (#192) is the feeder's bird (#812), beside the
              photo, so a look can be checked against the real thing. It
              took the place of Recent Visits, which the species-filtered
              All detections page now does better (#792): the link to it
              stays, at the panel's foot.
              The wrapper contributes NO height of its own on lg -- its only
              child is absolutely positioned -- so the grid row is sized by
              the hero alone and the bird then fills it exactly, bottom
              edges flush. The minimum keeps a short hero from squashing
              the bird (#881): it is the room a long description gives,
              about 520 px of stage, so a two-line description draws the
              bird as large as a long one, and the hero stretches to match.
              A short screen caps it, down to the old 480 px, so the whole
              panel can be seen at once. A plumage toggle adds its own
              48 px rather than taking them from the bird. Below lg the
              panels stack and the stage has a fixed height of its own. */}
          <div className={`relative flex flex-col ${forms ? RAIL_FLOOR.forms : RAIL_FLOOR.plain}`}>
          <section
            className={`panel flex flex-1 flex-col rounded-sm border border-line bg-panel ${noting ? "" : "lg:absolute lg:inset-0"}`}
          >
            <PanelLabel
              title="At the Feeder"
              right={
                <span className="stamp text-right text-[9px] text-inkfaint">
                  drag to turn<span className="hidden lg:pointer-fine:inline"> · scroll to zoom</span>
                  <span className="hidden pointer-coarse:block">pinch to zoom</span>
                </span>
              }
            />
            <div
              className={`min-h-0 px-2 lg:h-auto lg:flex-1 ${forms ? "h-[388px] sm:h-[448px]" : "h-[340px] sm:h-[400px]"} ${
                noting ? (forms ? STAGE_FLOOR.forms : STAGE_FLOOR.plain) : ""
              }`}
            >
              <SpeciesBird
                key={sci}
                sci={sci}
                common={entry?.species_common ?? sci}
                playing={player.playing}
                audio={player.element}
                singing={player.singing}
                onSing={player.canSing ? player.toggleSinging : undefined}
              />
            </div>
            {/* "Something not quite right?" (#818; #810, #814), the feeder card's
                own box, so a note needs no wait for the bird to visit. In
                the page's own look (#824): outlined stamp buttons, like
                "detection" above. */}
            <div className="px-4 pt-2 empty:hidden">
              <FeederNoteBox
                species_sci={sci}
                species_common={entry?.species_common ?? sci}
                band="#17212c"
                ink="#ffffff"
                onWriting={setNoting}
                theme="page"
              />
            </div>
            {/* The player's raw/enhanced and gain controls, for the
                recordings in the hero; and the full record, this species
                pre-filtered (#276): the archive opens with this bird's
                filter pill already lit. */}
            <div className="flex flex-col items-center gap-3 px-2 pb-2 pt-3">
              <AudioControls player={player} centered />
              <div className="stamp flex flex-col items-center gap-1 text-center text-[10px] text-inkdim">
                <Link
                  href={`/aviary/events?species=${encodeURIComponent(sci)}`}
                  className="transition-colors hover:text-squirrel"
                >
                  browse the full record →
                </Link>
                {card && (
                  <a
                    href={`/species-cards/${card}`}
                    download={card}
                    aria-label={`Download card for ${entry?.species_common ?? sci} (JPEG)`}
                    className="inline-flex min-h-8 items-center transition-colors hover:text-squirrel"
                  >
                    Download card ↓
                  </a>
                )}
              </div>
            </div>
          </section>
          </div>
        </div>
      )}
      {/* Full-width under both columns, the floor #192's layout cleared.
          Order per #222: the standings band leads (the at-a-glance card),
          then the chart it summarizes, then the journal spread. Only for a
          bird actually in the record -- an unknown species has no rhythm to
          draw and nothing to say. */}
      {entry && (
        <>
          <StandingsBand roster={roster} sci={sci} openings={openings} now={now} />
          <VisitsChart sci={sci} />
          {/* keyed by bird: a refresh in flight belongs to the species it
              was asked for, never to the next page's (#613) */}
          <FieldNotes
            key={sci}
            analysis={analysis}
            sci={sci}
            onNotes={setAnalysis}
          />
        </>
      )}
      {/* The confirm (#216): an overlay, never in-place expansion (house
          rule #1 -- nothing on the page may move to make room for a
          question). Mounted OUTSIDE every `.panel` deliberately: the panel
          reveal animates a transform, and a transformed ancestor becomes a
          fixed element's containing block -- inside the hero this dialog
          would center on the panel, not the viewport. Backdrop click and
          Escape cancel; nothing is deleted until the explicit confirm. */}
      {confirmOpen && entry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Remove the ${entry.species_common} from the record`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-4"
          onClick={() => !removing && setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm border border-linebright bg-panel p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="stamp text-[9px] text-inkfaint">
              striking from the record
            </p>
            <h3
              className="mt-1 text-xl text-ink"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Remove the {entry.species_common}?
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-inkdim">
              This deletes the whole record for{" "}
              <span className="italic">{sci}</span> — all{" "}
              {entry.visits === 1
                ? "1 recorded visit"
                : `${entry.visits.toLocaleString("en-US")} recorded visits`}
              , every clip including first contact, and the portrait. On the
              books since {dateOf(entry.first_ts)}. If Earl ever hears it
              again, it starts over as a brand-new lifer.
            </p>
            {/* The standing veto (#506), DEFAULT OFF -- unchecked keeps the
                #216 contract above word for word. This is the only place to
                exclude a bird you are also erasing: after the remove there
                is no species page left to set it from. */}
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-inkdim">
              <input
                type="checkbox"
                checked={excludeFuture}
                disabled={removing}
                onChange={(e) => setExcludeFuture(e.target.checked)}
                className="mt-1 size-4 shrink-0 accent-squirrel"
              />
              <span>
                <span className="text-ink">don’t let it come back</span> —
                future detections of this species are dropped before they
                reach the record, so it can never re-mint itself as a lifer.
              </span>
            </label>
            {/* The failure line reserves its height empty -- an error
                appearing must not bump the buttons (house rule #1). */}
            <p className="stamp mt-3 min-h-[14px] text-[10px] text-inkdim">
              {removeFailed
                ? "the record refused the delete — nothing was removed"
                : ""}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={removing}
                onClick={() => setConfirmOpen(false)}
                className="stamp rounded-sm border border-line px-3 py-1.5 text-[10px] text-inkdim transition-colors hover:border-linebright hover:text-ink disabled:opacity-40"
              >
                keep it
              </button>
              {/* min-w so "removing …" wears the same footprint as
                  "remove it" -- the label change resizes nothing. */}
              <button
                type="button"
                disabled={removing}
                onClick={removeSpecies}
                className="stamp min-w-[96px] rounded-sm border border-linebright bg-panel2 px-3 py-1.5 text-center text-[10px] text-ink transition-colors hover:bg-panel disabled:opacity-40"
              >
                {removing ? "removing …" : "remove it"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* The detection overlay (#506): the remove confirm's pattern (#216)
          -- fixed on the viewport, mounted OUTSIDE every .panel (the panel
          reveal animates a transform, and a transformed ancestor becomes a
          fixed element's containing block), backdrop click and Escape
          cancel, reserved error line. Everything the operator must read
          sits at the text-xs floor in inkdim, and the controls are
          touch-sized -- deliberately not the legacy remove stamp's
          py-0.5/text-[10px] chrome. */}
      {ruleOpen && entry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detection rules for the ${entry.species_common}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg/70 p-4"
          onClick={() => !ruleSaving && setRuleOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-sm border border-linebright bg-panel p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="stamp text-[9px] text-inkfaint">
              how earl hears this bird
            </p>
            <h3
              className="mt-1 text-xl text-ink"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {entry.species_common}: detection
            </h3>
            {/* Confidence: steps, not a slider (the clip-gain idiom).
                Default is the absence of a step -- no rule row, the yard's
                global bar governs alone. The steps go quiet while ignore
                is checked: an ignored bird's floor is moot, and the gate
                treats it exactly that way. */}
            <div className="mt-4">
              <p className="stamp text-xs text-inkdim">confidence floor</p>
              <div className="mt-1.5 flex gap-2">
                {([null, ...RULE_THRESHOLD_STEPS] as (number | null)[]).map(
                  (step) => (
                    <button
                      key={step ?? "default"}
                      type="button"
                      disabled={ruleSaving || draftIgnore}
                      onClick={() => setDraftThreshold(step)}
                      aria-pressed={draftThreshold === step}
                      className={`stamp min-w-[72px] rounded-sm border px-3 py-2 text-xs transition-colors ${
                        draftThreshold === step
                          ? "border-linebright bg-panel2 text-ink"
                          : "border-line text-inkdim hover:border-linebright hover:text-ink"
                      } disabled:cursor-default disabled:opacity-40 disabled:hover:border-line disabled:hover:text-inkdim`}
                    >
                      {step === null ? "default" : step.toFixed(2)}
                    </button>
                  ),
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-inkdim">
                an extra confidence floor for this species alone — the
                yard’s own bar still applies, and wind can only raise
                whichever is higher
              </p>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-inkdim">
              <input
                type="checkbox"
                checked={draftIgnore}
                disabled={ruleSaving}
                onChange={(e) => setDraftIgnore(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-squirrel"
              />
              <span>
                <span className="text-ink">ignore from now on</span> —
                future detections of this species never publish: no events,
                no new visits. It does <span className="text-ink">not</span>{" "}
                delete history; erasing the record is remove species.
              </span>
            </label>
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-inkdim">
              <input
                type="checkbox"
                checked={draftMapOverride}
                disabled={ruleSaving}
                onChange={(e) => setDraftMapOverride(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-squirrel"
              />
              <span>
                <span className="text-ink">allow even if the map says no</span>{" "}
                — for a real local the region model is shy about. It still
                has to clear the confidence bar and a confirming window.
              </span>
            </label>
            {/* The failure line reserves its height empty -- an error
                appearing must not bump the buttons (house rule #1). */}
            <p className="stamp mt-3 min-h-[14px] text-[10px] text-inkdim">
              {ruleFailed
                ? "the record refused the save — nothing changed"
                : ""}
            </p>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                disabled={ruleSaving}
                onClick={() => setRuleOpen(false)}
                className="stamp rounded-sm border border-line px-3 py-2 text-xs text-inkdim transition-colors hover:border-linebright hover:text-ink disabled:opacity-40"
              >
                cancel
              </button>
              {/* min-w so "saving …" wears "save"'s footprint -- the label
                  change resizes nothing. */}
              <button
                type="button"
                disabled={ruleSaving}
                onClick={saveRule}
                className="stamp min-w-[96px] rounded-sm border border-linebright bg-panel2 px-3 py-2 text-center text-xs text-ink transition-colors hover:bg-panel disabled:opacity-40"
              >
                {ruleSaving ? "saving …" : "save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- The /aviary/events page (issue #211) ------------------------------------

/** The Full Record: the archive the ticker isn't. The ticker shows the last
 * 80 moments and forgets; this page walks the whole store -- newest first
 * under sticky local-day headers, filtered by species pills (combinable;
 * the busiest few, a search box and an opener for the rest, #792),
 * repositioned by a jump-to-date, paged backward by an IntersectionObserver
 * as the viewer scrolls. Filters live in the query string (replaceState, read
 * once on mount), so a filtered view is a shareable URL -- the /weather page
 * reasoning for being a page at all.
 *
 * Deliberately NO bus client here (v1): this is an archive browser, not a
 * second ticker; new arrivals appear on reload. And only detections ever
 * appear -- sound events are bus-only by design (#182), so the archive can't
 * hold what the store never kept.
 *
 * Pagination is the hydration/live merge trick turned sideways: the cursor
 * is INCLUSIVE (`ts <= before`, the client's own oldest row re-requested)
 * and audioEventKey dedupes the overlap, so a same-second sighting straddling
 * a page boundary is a no-op instead of a dropped bird. A short page is the
 * record's true end for the active filter -- the WHERE runs before the
 * LIMIT -- so `exhausted` needs no second opinion. */
export function AviaryEvents({
  stationName,
  title,
}: {
  stationName?: string;
  title?: string;
} = {}) {
  const [roster, setRoster] = useState<Record<string, RosterEntry>>({});
  // Pill order: most-visited first, computed once at load (rosterOrder --
  // the grid's sort logic, reused). Static thereafter: a filter bar that
  // reshuffles as you use it is house rule #1 broken in a control.
  const [pillOrder, setPillOrder] = useState<string[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // The pill bar's own search box and open/closed state (#792). Neither is
  // a filter on the record -- they only decide which pills are on show --
  // so neither rides the query string.
  const [pillQuery, setPillQuery] = useState("");
  const [pillsOpen, setPillsOpen] = useState(false);
  // The date input's own value ("" = live); dayAnchor turns it into a cursor.
  const [anchorDay, setAnchorDay] = useState("");
  const [rows, setRows] = useState<ArchiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exhausted, setExhausted] = useState(false);
  const [midnight, setMidnight] = useState<number | null>(null);
  // Gate: the first page waits for the URL parse, so a shared link fetches
  // its filtered view once rather than the unfiltered view and then again.
  const [ready, setReady] = useState(false);
  const player = useClipPlayer();
  // Generation guards every async landing: a filter click mid-fetch makes
  // the in-flight page stale, and stale pages must not splice into the new
  // list. Refs beside it mirror state the observer callback needs without
  // re-subscribing per render.
  const genRef = useRef(0);
  const beforeRef = useRef<number | null>(null);
  const queryRef = useRef("");
  const busyRef = useRef(false);
  const exhaustedRef = useRef(false);
  const keysRef = useRef<Set<string>>(new Set());
  // The live bus handler is subscribed once, so it reads the current filter
  // through refs rather than closing over stale state (the loadPage idiom).
  const selectedRef = useRef<ReadonlySet<string>>(selected);
  const anchorDayRef = useRef(anchorDay);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  useEffect(() => {
    anchorDayRef.current = anchorDay;
  }, [anchorDay]);

  useEffect(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    const mid = Math.floor(d.getTime() / 1000);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setMidnight(mid);

    fetch(`/aviary/roster?today=${mid}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { species: [] }))
      .then((body: { species?: RosterEntry[] }) => {
        const entries = Array.isArray(body.species) ? body.species : [];
        setRoster(Object.fromEntries(entries.map((e) => [e.species_sci, e])));
        setPillOrder(rosterOrder(entries, "visits", "desc"));
      })
      .catch(() => {});

    // The shared-link leg: filters arrive in the query string exactly as
    // the writeback below leaves them.
    const qs = new URLSearchParams(window.location.search);
    const sel = parseSpeciesFilter(qs.get("species"));
    if (sel.length > 0) setSelected(new Set(sel));
    const day = qs.get("day") ?? "";
    if (day !== "" && dayAnchor(day) !== null) setAnchorDay(day);
    setReady(true);
  }, []);

  /** One page from the archive. Stable on purpose (everything varying rides
   * refs), so the observer effect subscribes once. */
  const loadPage = useCallback(async (gen: number, append: boolean) => {
    busyRef.current = true;
    setLoading(true);
    const before = beforeRef.current;
    const url =
      `/aviary/recent?${queryRef.current}` +
      (before !== null ? `&before=${before}` : "");
    // No try: React Compiler 1.0 can't compile a try/finally, nor a
    // conditional inside a try/catch, and skips the whole page for either
    // (#680). A failed fetch or body read resolves to null instead.
    const body: { events?: unknown[] } | null = await fetch(url, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .catch(() => null);
    if (gen !== genRef.current) return; // superseded by a filter change
    if (body === null) {
      // A failed page ends the scroll politely rather than hammering a dead
      // route from the observer; a reload starts fresh.
      exhaustedRef.current = true;
      setExhausted(true);
    } else {
      const raw = (Array.isArray(body.events) ? body.events : [])
        .map(audioEventFrom)
        .filter((e): e is BirdEvent => e?.kind === "detection");
      const fresh: ArchiveRow[] = [];
      for (const e of raw) {
        const key = audioEventKey(e);
        if (keysRef.current.has(key)) continue; // the cursor's overlap row
        keysRef.current.add(key);
        fresh.push({ ...e, key, live: false });
      }
      if (raw.length < ARCHIVE_PAGE) {
        exhaustedRef.current = true;
        setExhausted(true);
      } else {
        beforeRef.current = nextBefore(raw[raw.length - 1].ts, before);
      }
      setRows((prev) => (append ? [...prev, ...fresh] : fresh));
    }
    busyRef.current = false;
    setLoading(false);
  }, []);

  // Filter changes (and the gated first load): reset and fetch page one.
  useEffect(() => {
    if (!ready) return;
    const gen = ++genRef.current;
    keysRef.current = new Set();
    exhaustedRef.current = false;
    beforeRef.current = anchorDay === "" ? null : dayAnchor(anchorDay);
    const qp = new URLSearchParams();
    qp.set("limit", String(ARCHIVE_PAGE));
    if (selected.size > 0) qp.set("species", [...selected].join(","));
    queryRef.current = qp.toString();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the page-one reset rides the fetch it starts; genRef drops stale pages (#679)
    setExhausted(false);
    setRows([]);
    void loadPage(gen, false);

    // Writeback: the URL always says what the view shows.
    const share = new URLSearchParams();
    if (selected.size > 0) share.set("species", [...selected].join(","));
    if (anchorDay !== "") share.set("day", anchorDay);
    const search = share.toString();
    window.history.replaceState(
      null,
      "",
      search ? `?${search}` : window.location.pathname,
    );
  }, [ready, selected, anchorDay, loadPage]);

  // Live arrivals (issue #259): the archive was fetch-only, so a new event
  // never showed until reload. Subscribe like the ticker and prepend -- but
  // ONLY on the live view (no pinned day) and only if the event passes the
  // active species filter, both read through refs so this subscribes once. A
  // past-day or filtered-out event must never splice in. The prepended row is
  // marked live so it (and only it) glows; dayGroups re-buckets it to the top
  // of today. The same ±1 race the ticker accepts applies here (a bus event
  // landing during a filter reset), corrected by a reload.
  useEffect(() => {
    const url = busUrl(
      window.location.hostname,
      process.env.NEXT_PUBLIC_MERLE_MQTT_WS,
    );
    const client = mqtt.connect(url, { reconnectPeriod: 3000 });
    client.on("connect", () => client.subscribe(AUDIO_EVENTS_TOPIC));
    client.on("error", (err) =>
      console.debug("[bus] error", err?.message ?? err),
    );
    client.on("message", (_topic, payload) => {
      const event = parseAudioEvent(payload.toString());
      if (!event || event.kind !== "detection") return;
      if (anchorDayRef.current !== "") return; // a pinned past day stays put
      const sel = selectedRef.current;
      if (sel.size > 0 && !sel.has(event.species_sci)) return;
      const key = audioEventKey(event);
      if (keysRef.current.has(key)) return;
      keysRef.current.add(key);
      setRows((prev) => [{ ...event, key, live: true }, ...prev]);
    });
    return () => {
      client.end(true);
    };
  }, []);

  // The scroll's engine: reaching within 600px of the sentinel asks for the
  // next page. Refs carry the guards; the boolean dep re-subscribes when the
  // sentinel itself mounts or unmounts (it only exists alongside rows).
  const hasRows = rows.length > 0;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        if (busyRef.current || exhaustedRef.current) return;
        if (genRef.current === 0) return; // first page not kicked off yet
        void loadPage(genRef.current, true);
      },
      { rootMargin: "600px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [loadPage, hasRows]);

  const togglePill = (sci: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(sci)) next.delete(sci);
      else next.add(sci);
      return next;
    });

  const pillClass = (on: boolean) =>
    `stamp flex items-baseline gap-1.5 whitespace-nowrap rounded-sm border px-2 py-1 text-[10px] transition-colors ${
      on
        ? "border-linebright bg-panel2 text-squirrel"
        : "border-line text-inkdim hover:border-linebright hover:text-ink"
    }`;

  const pills = archivePills(pillOrder, roster, selected, pillQuery, pillsOpen);
  const pillTotal = pillOrder.filter((sci) => roster[sci]).length;
  const soloSci = selected.size === 1 ? [...selected][0] : null;
  const solo = soloSci !== null ? roster[soloSci] : undefined;
  const groups = dayGroups(rows);

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6">
      <AviaryMasthead stationName={stationName} title={title} tab="record" />
      <section className="panel rounded-sm border border-line bg-panel">
        <PanelLabel
          title="The Full Record"
          right={<AudioControls player={player} />}
        />

        {/* The controls (#792): a search box, "all birds" and the open/close
            toggle on one line with the date leg, then the species pills
            (combinable) on their own. The pills used to be the whole life
            list -- some 180 of them, nineteen rows, the record below the
            fold. archivePills picks the few worth showing; the box they
            sit in is capped and scrolls, so even the opened list leaves
            the record in view. Wrapping flex -- below `sm` the search group
            takes the whole line and the date group drops to its own. */}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 pb-2">
          <div className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-1.5 sm:basis-0">
            {/* The life list's search box (#352), same chrome. */}
            <span className="relative flex items-center">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                className="pointer-events-none absolute left-2 h-3 w-3 text-inkfaint"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4.4-4.4" />
              </svg>
              <input
                type="text"
                value={pillQuery}
                onChange={(ev) => setPillQuery(ev.target.value)}
                onKeyDown={(ev) => {
                  // Enter on a single match picks it: type "veery", Enter.
                  if (ev.key !== "Enter") return;
                  const hits = pillOrder.filter((sci) =>
                    speciesMatches(roster[sci], pillQuery),
                  );
                  if (pillQuery.trim() !== "" && hits.length === 1) {
                    if (!selected.has(hits[0])) togglePill(hits[0]);
                    setPillQuery("");
                  }
                }}
                placeholder="find a bird"
                aria-label="Search the species filter"
                className="stamp w-40 rounded-sm border border-line bg-panel2 py-1 pl-7 pr-6 text-[10px] text-ink transition-colors placeholder:text-inkfaint focus:border-linebright focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPillQuery("")}
                aria-label="Clear search"
                tabIndex={pillQuery === "" ? -1 : 0}
                className={`absolute right-1.5 text-[10px] transition-colors ${
                  pillQuery === "" ? "invisible" : "text-inkfaint hover:text-ink"
                }`}
              >
                ✕
              </button>
            </span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              aria-pressed={selected.size === 0}
              className={pillClass(selected.size === 0)}
            >
              all birds
            </button>
            {/* Always rendered, merely disabled while a search is doing its
                job (the now-control idiom), so it never pops in or out. */}
            <button
              type="button"
              onClick={() => setPillsOpen((v) => !v)}
              disabled={pillQuery.trim() !== "" || pillTotal <= ARCHIVE_PILL_TOP}
              aria-expanded={pillsOpen}
              className="stamp whitespace-nowrap rounded-sm border border-line px-2 py-1 text-[10px] text-inkdim transition-colors enabled:hover:border-linebright enabled:hover:text-ink disabled:opacity-40"
            >
              {pillsOpen ? "show fewer ↑" : `show all ${pillTotal} ↓`}
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <label className="flex items-center gap-1.5">
              <span className="stamp text-[9px] text-inkfaint">jump to</span>
              <input
                type="date"
                value={anchorDay}
                max={midnight === null ? undefined : dateInputOf(midnight)}
                onChange={(ev) => setAnchorDay(ev.target.value)}
                className="stamp rounded-sm border border-line bg-panel2 px-2 py-1 text-[10px] text-inkdim [color-scheme:dark] focus:border-linebright focus:outline-none"
              />
            </label>
            {/* Always rendered, merely disabled while live -- the chart's
                now-control idiom; a button popping in on jump would shove
                the date input sideways (house rule #1). */}
            <button
              type="button"
              onClick={() => setAnchorDay("")}
              disabled={anchorDay === ""}
              title={
                anchorDay === ""
                  ? "already showing the latest"
                  : "back to the latest"
              }
              className="stamp rounded-sm border border-line px-2 py-1 text-[10px] text-inkdim transition-colors enabled:hover:border-squirrel enabled:hover:text-squirrel disabled:opacity-40"
            >
              now
            </button>
          </div>
        </div>

        {/* The pills themselves: capped at about five rows (eight on a
            phone, where the resting ten already take that many) and
            scrolling past that, whether opened, searched or heavily
            selected. */}
        <div className="scrollpane mx-4 mb-3 flex max-h-64 flex-wrap gap-1.5 overflow-y-auto sm:max-h-40">
          {pills.shown.map((sci) => {
            const e = roster[sci];
            if (!e) return null;
            return (
              <button
                key={sci}
                type="button"
                onClick={() => togglePill(sci)}
                aria-pressed={selected.has(sci)}
                className={pillClass(selected.has(sci))}
              >
                <span>{e.species_common}</span>
                <span className="text-inkfaint">
                  {e.visits.toLocaleString("en-US")}
                </span>
              </button>
            );
          })}
          {pillQuery.trim() !== "" && pills.matches === 0 && (
            <span className="stamp py-1 text-[10px] text-inkfaint">
              no bird on the list matches “{pillQuery.trim()}”
            </span>
          )}
        </div>

        {/* The solo band (#211): one selected bird earns its context --
            totals, first-heard, and the enrichment lead -- because the
            filtered page IS that bird's story and there is room to say so.
            Reserved while the roster is still landing, so a shared
            single-species link can't pop the band in under the reader. */}
        {soloSci !== null && (
          <div className="mx-4 mb-3 rounded-sm border border-line bg-panel2 p-3">
            {solo ? (
              <div className="flex gap-3">
                <Portrait
                  sci={soloSci}
                  has={Boolean(solo.image_file)}
                  alt={solo.species_common}
                  glyphClass="h-8 w-8"
                  w={solo.image_w}
                  h={solo.image_h}
                  v={solo.image_v}
                  thumb
                  boxAspect={4 / 3}
                  style={{
                    aspectRatio: portraitAspect(solo.image_w, solo.image_h),
                  }}
                  className="w-24 shrink-0 self-start rounded-sm border border-line bg-panel"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span
                      className="text-lg text-ink"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {solo.species_common}
                    </span>
                    <span className="text-xs italic text-inkdim">
                      {soloSci}
                    </span>
                    <Link
                      href={`/aviary/${encodeURIComponent(soloSci)}`}
                      className="stamp text-[10px] text-inkdim transition-colors hover:text-squirrel"
                    >
                      full profile →
                    </Link>
                  </div>
                  <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    <div>
                      <dt className="stamp text-[9px] text-inkfaint">visits</dt>
                      <dd className="text-inkdim">
                        {solo.visits.toLocaleString("en-US")}
                      </dd>
                    </div>
                    <div>
                      <dt className="stamp text-[9px] text-inkfaint">today</dt>
                      <dd className="text-inkdim">{solo.today}</dd>
                    </div>
                    <div>
                      <dt className="stamp text-[9px] text-inkfaint">
                        first heard
                      </dt>
                      <dd className="text-inkdim">{dayOf(solo.first_ts)}</dd>
                    </div>
                  </dl>
                  {solo.description && (
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-[1.4] text-inkdim">
                      {solo.description}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex min-h-[96px] items-center justify-center">
                <span className="stamp text-xs text-inkfaint">
                  opening the record …
                </span>
              </div>
            )}
          </div>
        )}

        <div className="px-4 pb-4">
          {rows.length === 0 ? (
            <div className="flex min-h-[200px] items-center justify-center rounded-sm border border-line bg-panel2">
              <span className="stamp px-4 text-center text-xs text-inkfaint">
                {loading
                  ? "opening the record …"
                  : selected.size > 0
                    ? "no events on record for this selection"
                    : "no events on record yet — earl is listening"}
              </span>
            </div>
          ) : (
            <>
              {groups.map((g) => (
                <section key={g.day}>
                  {/* Sticky day headers are what fix "which day am I in":
                      the date is structural, not a per-row stamp. Opaque
                      panel ground so rows slide under, never through. */}
                  <div className="sticky top-0 z-10 flex items-baseline gap-2 bg-panel py-1.5">
                    <span className="stamp text-[10px] text-inkdim">
                      {dayLabelOf(g.day)}
                    </span>
                    {midnight !== null && g.day === midnight && (
                      <span className="stamp text-[9px] text-led">today</span>
                    )}
                    {midnight !== null &&
                      g.day === dayStart(midnight - 3600) && (
                        <span className="stamp text-[9px] text-inkfaint">
                          yesterday
                        </span>
                      )}
                    <span className="stamp ml-auto text-[9px] text-inkfaint">
                      {g.rows.length === 1
                        ? "1 event"
                        : `${g.rows.length} events`}
                    </span>
                  </div>
                  <ul className="grid gap-2 pb-3 lg:grid-cols-2 2xl:grid-cols-3">
                    {g.rows.map((e) => (
                      <li
                        key={e.key}
                        className={`flex items-center gap-3 rounded-sm border border-line bg-panel2 px-3 py-2.5${
                          e.live ? " event-new" : ""
                        }`}
                      >
                        <TickerThumb
                          sci={e.species_sci}
                          has={Boolean(roster[e.species_sci]?.image_file)}
                          w={roster[e.species_sci]?.image_w}
                          h={roster[e.species_sci]?.image_h}
                          v={roster[e.species_sci]?.image_v}
                          box="h-16 w-16"
                          glyph="h-7 w-7"
                        />
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/aviary/${encodeURIComponent(e.species_sci)}`}
                            className="block truncate text-base text-ink transition-colors hover:text-squirrel"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {e.species_common}
                          </Link>
                          <div className="text-xs text-inkdim">
                            {timeOf(e.ts)}
                          </div>
                          <div className="stamp flex gap-2 text-[9px] text-inkfaint">
                            <span>{e.source}</span>
                            {/* Labeled so it reads as a model score, not a
                                mystery decimal (#189). */}
                            <span title="BirdNET's confidence in this identification (0–1)">
                              conf {e.confidence.toFixed(2)}
                            </span>
                            {e.wind_suspect && <span>wind?</span>}
                          </div>
                        </div>
                        <PlaySlot clip={e.clip} player={player} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              <div ref={sentinelRef} className="h-px" />
              {/* Fixed-height tail: the endcap and the fetching stamp share
                  one reserved row, so neither arriving can shift the list. */}
              <div className="flex h-9 items-center justify-center">
                <span className="stamp text-[10px] text-inkfaint">
                  {exhausted
                    ? "the record begins here"
                    : loading
                      ? "opening older days …"
                      : ""}
                </span>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

// --- The /aviary/mask page (issue #593) --------------------------------------

/** Readout stamp for the mask's refresh moment: the viewer's clock, the
 * ticker's date + time vocabulary. */
const maskRefreshOf = (ts: number) =>
  `${dateOf(ts)}, ${timeOf(ts)}`;

/** One species in the mask. Lit (heard) is the life-list tile's link; dimmed
 * (not yet heard) is the same geometry with no link and the quieter inks --
 * never opacity, so the names of the birds the page exists to surface stay
 * readable at the text-xs floor. One geometry in both states (house rule
 * #1), so the all/unheard pill reflows nothing but the count. */
function MaskTile({ e }: { e: MaskEntry }) {
  const geo =
    e.geo === null ? "by rule" : `geo ${e.geo.toFixed(2)}`;
  const body = (
    <>
      <span
        className={`block truncate ${e.heard ? "text-ink" : "text-inkdim"}`}
        style={{ fontFamily: "var(--font-display)" }}
      >
        {e.species_common}
      </span>
      <span
        className={`block truncate text-[11px] italic ${
          e.heard ? "text-inkdim" : "text-inkfaint"
        }`}
      >
        {e.species_sci}
      </span>
      <span className="stamp mt-1 block text-[9px] text-inkfaint">
        {e.heard
          ? `${e.visits === 1 ? "1 visit" : `${e.visits.toLocaleString("en-US")} visits`} · ${geo}`
          : `not yet heard · ${geo}`}
      </span>
    </>
  );
  if (!e.heard) {
    return (
      <div
        className="flex h-full flex-col rounded-sm border border-line bg-panel p-3"
        aria-label={`${e.species_common}, not yet heard`}
      >
        {body}
      </div>
    );
  }
  return (
    <Link
      href={`/aviary/${encodeURIComponent(e.species_sci)}`}
      // The lit tile: the grid tile's ground and hover, plus a hairline of
      // the rhythm strip's hue down the left edge -- the one accent the
      // page spends, so a heard bird reads as a lit window from across the
      // room without a second colour story.
      className="flex h-full flex-col rounded-sm border border-linebright border-l-2 border-l-wing bg-panel2 p-3 transition-colors hover:border-squirrel hover:border-l-squirrel"
    >
      {body}
    </Link>
  );
}

export function AviaryMask({
  stationName,
  title,
}: {
  stationName?: string;
  title?: string;
} = {}) {
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  // Null until the mask fetch lands (the reserved in-flight frame); the
  // route's `mask: null` is then the honest "no mask recorded yet".
  const [payload, setPayload] = useState<MaskPayload | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MaskFilter>("all");

  // Session-persist the box under its own key (#410's pattern, the
  // life-list lesson: post-mount, never an initializer read).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration-safe post-mount read (#679)
    setQuery(readSessionQuery(sessionStorage, MASK_QUERY_KEY));
  }, []);
  const setMaskQuery = useCallback((next: string) => {
    setQuery(next);
    writeSessionQuery(sessionStorage, MASK_QUERY_KEY, next);
  }, []);

  // Both fetches land in place: the roster so a lifer lights its tile
  // within the minute, the mask so a week tick re-lists the page. The
  // dashboard's reconciliation cadence (#352): every 60 s and on the tab
  // becoming visible. A failed fetch changes nothing.
  useEffect(() => {
    const load = () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      const mid = Math.floor(d.getTime() / 1000);
      fetch(`/aviary/roster?today=${mid}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { species: [] }))
        .then((body: { species?: RosterEntry[] }) => {
          if (Array.isArray(body.species)) setRoster(body.species);
        })
        .catch(() => {});
      fetch("/aviary/region-mask", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { mask: null, species: [] }))
        .then((body: MaskPayload) => {
          setPayload({
            mask: body?.mask ?? null,
            species: Array.isArray(body?.species) ? body.species : [],
          });
        })
        .catch(() => setPayload((p) => p ?? { mask: null, species: [] }));
    };
    load();
    const id = setInterval(load, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const entries = useMemo(
    () => effectiveMask(payload?.species ?? [], roster),
    [payload, roster],
  );
  const shown = useMemo(
    () => maskShown(entries, query, filter),
    [entries, query, filter],
  );
  const stats = maskStats(entries);
  const mask = payload?.mask ?? null;

  // The readout: one line, the #418 strip's density. Three honest states
  // share the line's footprint -- in flight, no mask recorded, unmasked --
  // and the fourth is the figure the page exists to show.
  const readout =
    payload === null ? (
      <span className="text-inkfaint">— of — species in this week’s mask heard</span>
    ) : mask === null ? (
      <span className="text-inkfaint">
        no mask recorded yet — the listener publishes it on its next start
      </span>
    ) : mask.status === "unmasked" ? (
      <span className="text-inkfaint">
        running unmasked since {maskRefreshOf(mask.ts)}
        {mask.error ? `: ${mask.error}` : ""}
      </span>
    ) : (
      <>
        <span className="text-ink">{stats.heard.toLocaleString("en-US")}</span>
        <span className="text-inkdim"> of </span>
        <span className="text-ink">{stats.total.toLocaleString("en-US")}</span>
        <span className="text-inkdim"> species in this week’s mask heard</span>
        <span className="text-inkfaint"> · week {mask.week}</span>
        <span className="text-inkfaint"> · refreshed {maskRefreshOf(mask.ts)}</span>
      </>
    );

  const pill = (key: MaskFilter, label: string) => (
    <button
      type="button"
      onClick={() => setFilter(key)}
      aria-pressed={filter === key}
      className={`stamp rounded-sm border px-2 py-1 text-[10px] transition-colors ${
        filter === key
          ? "border-linebright text-ink"
          : "border-line text-inkfaint hover:border-linebright hover:text-inkdim"
      }`}
    >
      {label}
    </button>
  );

  // The empty frame's sentence, by state; null means the grid renders.
  const empty =
    payload === null
      ? "reading the mask …"
      : mask === null
        ? "no mask recorded yet — the listener publishes it on its next start"
        : mask.status === "unmasked"
          ? "earl is running unmasked — every species is allowed until the geo model loads"
          : entries.length === 0
            ? "the mask is empty this week"
            : shown.length === 0
              ? query.trim() === ""
                ? "every species in this week's mask has been heard"
                : `no species match “${query.trim()}” — the list answers to common and scientific names`
              : null;

  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6">
      <AviaryMasthead stationName={stationName} title={title} tab="mask" />
      <section className="panel rounded-sm border border-line bg-panel">
        <PanelLabel
          title="The Species Mask"
          right={
            <span className="flex flex-wrap items-center justify-end gap-1.5">
              <span className="relative flex items-center">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  className="pointer-events-none absolute left-2 h-3 w-3 text-inkfaint"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4.4-4.4" />
                </svg>
                <input
                  type="text"
                  value={query}
                  onChange={(ev) => setMaskQuery(ev.target.value)}
                  placeholder="find a bird"
                  aria-label="Search the species mask"
                  className="stamp w-40 rounded-sm border border-line bg-panel2 py-1 pl-7 pr-6 text-[10px] text-ink transition-colors placeholder:text-inkfaint focus:border-linebright focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setMaskQuery("")}
                  aria-label="Clear search"
                  tabIndex={query === "" ? -1 : 0}
                  className={`absolute right-1.5 text-[10px] transition-colors ${
                    query === "" ? "invisible" : "text-inkfaint hover:text-ink"
                  }`}
                >
                  ✕
                </button>
              </span>
              {pill("all", "all")}
              {pill("unheard", "unheard")}
            </span>
          }
        />
        <div className="px-4 pb-4">
          {/* What the mask is, for whoever lands here from the tab bar: the
              one paragraph of context the page needs, static so it never
              moves. Prose width capped so a wide monitor doesn't run the
              sentences into one long line. */}
          <p className="mb-3 max-w-3xl text-sm leading-relaxed text-inkdim">
            Earl listens with BirdNET, a model from the Cornell Lab of
            Ornithology that recognizes more than six thousand bird species by
            sound. Most of them will never come near this yard, so before a
            detection counts, Earl checks it against a species mask: the list
            of birds BirdNET’s range model expects at this station’s
            coordinates in this week of the year. The list is rebuilt as each
            BirdNET week turns over, swelling in migration season and thinning
            in winter, and a sound that matches a species outside it is set
            aside. Lit tiles are species in this week’s mask the yard has
            already heard; dimmed tiles are plausible here and still waiting
            for a first visit. The geo score is the range model’s confidence
            that a species occurs here right now.
          </p>
          {/* The readout line: what the yard has heard of what it could.
              Fixed height so the figure landing shifts the grid by nothing. */}
          <p className="stamp mb-3 min-h-[20px] text-xs leading-5">{readout}</p>
          {empty !== null ? (
            <div className="flex min-h-[280px] items-center justify-center rounded-sm border border-line bg-panel2">
              <span className="stamp px-4 text-center text-xs text-inkfaint">
                {empty}
              </span>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {shown.map((e) => (
                <li key={e.species_sci}>
                  <MaskTile e={e} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * The weather tab (#652): the Weather Post station view under the Aviary
 * masthead, the fourth tab. The view was the MCC dashboard's full-screen
 * overlay until #628 lifted it into its own file; this page is its home
 * now. Its own heading row stays (Willard's billing lives there) while the
 * overlay contract -- Escape, the body scroll lock, the close control -- is
 * gone. useWeatherFeed runs its own bus client, the self-contained idiom
 * the panels set, and every weather topic is retained, so a fresh tab
 * paints straight off the broker with no HTTP and no spinner-then-jump (the
 * view's em-dash placeholders reserve the footprint, house rule #1). No
 * lamp and no jump chips: the lamp is Earl's, and the sections the chips
 * jump to are the main page's (the mask page's precedent).
 */
export function AviaryWeather({
  stationName,
  title,
  weatherJournal = false,
}: {
  stationName?: string;
  title?: string;
  /** The page's server read (#655): does this box's journal carry weather? */
  weatherJournal?: boolean;
} = {}) {
  const {
    current,
    history,
    forecast,
    report,
    now,
    offline,
    reporting,
    onAir,
    baroTrend,
  } = useWeatherFeed();
  return (
    <div className="mx-auto w-full max-w-[1500px] px-4 py-6">
      <AviaryMasthead stationName={stationName} title={title} tab="weather" />
      <WeatherStationView
        current={current}
        history={history}
        forecast={forecast}
        report={report}
        now={now}
        reporting={reporting}
        offline={offline}
        onAir={onAir}
        baroTrend={baroTrend}
        weatherJournal={weatherJournal}
      />
    </div>
  );
}
