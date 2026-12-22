"use client";

// The feeder scene (#725): a simulated live view of the feeder. Every bird
// Earl has heard in the last few minutes is in the scene: it flies in when
// its visit opens, perches, sings the clip Earl recorded with its beak
// following the sound, and flies off once it has gone unheard.
//
// This file is the scene's wiring: the bus, the recent record, the clips and
// the sound. Who is present is lib/feeder.ts (pure, tested); how it looks is
// components/feederStage.ts (three.js). A subscriber only: nothing here
// publishes, and the page works the same against yesterday's listener.

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
// The browser build, for the reason lib/mqtt.browser.d.ts records.
import mqtt from "mqtt/dist/mqtt.esm";
import {
  RARE_RETURN_MAX_VISITS,
  clipUrl,
  enhancedClipUrl,
  portraitUrl,
  type RosterEntry,
} from "@/lib/aviary";
import {
  AUDIO_EVENTS_TOPIC,
  audioEventFrom,
  audioEventKey,
  busUrl,
  parseAudioEvent,
  type BirdEvent,
} from "@/lib/bus";
import {
  ARRIVAL_FADE_MS,
  ARRIVAL_SHOW_MS,
  FILL_LEVEL,
  FOCUS_WIDE_ASPECT,
  chatNext,
  chatOpens,
  chatPauseMs,
  chatReplies,
  fillerGapMs,
  fillerPick,
  MAX_SINGERS,
  songWaitMs,
  REPLAY_PRESENT_S,
  SPECIAL_PRESENT_S,
  specialLabel,
  specialPeriod,
  specialReason,
  specialVisits,
  type SpecialVisit,
  busyPeriods,
  olderCursor,
  pageOf,
  RECORD_PAGE,
  RECORD_PAGES_MAX,
  replayCues,
  SPELLS_PER_PAGE,
  spellsPerPage,
  type BusyPeriod,
  SINGER_STAGGER_MS,
  SUET_PERCH,
  bandEnvelope,
  beakTrack,
  birdsFromRecent,
  backgroundRatio,
  clipGainCurve,
  gainFloorFor,
  clipRetryAt,
  demoSong,
  expireBirds,
  hearBird,
  PERCHES,
  perchLayout,
  perchPan,
  type FeederBird,
  type FeederStep,
  type Overhead,
} from "@/lib/feeder";
import {
  SWOOP_AGAIN_CHANCE,
  canSwoop,
  flyoverClipAt,
  flyoverDue,
  flyoverPan,
  swoopDue,
  type FlyPlan,
} from "@/lib/feederFlyover";
import { dayOfYear, skyAtHour } from "@/lib/feederSky";
import { BUILT_IN_SEASONS, FEEDER_SNOW, madeUpTempF, seasonSky, yardOn } from "@/lib/feederYard";
import { bestOrder, chooseClip, clipFault, type ClipFault } from "@/lib/feederNoise";
import { CLINK_GAP_MS, clinkLevel, rainLevel } from "@/lib/feederAmbient";
import { playClink, playDrip, playTick, Rain } from "./feederAmbient";
import {
  bedForWind,
  sampleWeather,
  windFromMph,
  readingText,
  sceneWeather,
  type WeatherSample,
} from "@/lib/feederWeather";
import { WEATHER_CURRENT_TOPIC, parseCurrent, type CurrentWeather } from "@/lib/weather";
import { LOOK_ENTRIES, flyKind, groundKind } from "@/lib/feederSpecies";
import {
  CRITTER_BUSY_GAP_S,
  CRITTER_GAP_S,
  CRITTER_IDLE_S,
  REPLAY_CRITTER_GAP_S,
  critterCast,
  critterDue,
  replayCritterAt,
  type CritterKind,
} from "@/lib/feederCritter";
import { PEEK_AFTER_EXIT_S, peekDue, type PeekEdge } from "@/lib/feederPeek";
import { SOUND_KEY, TOUR_KEY, TOUR_STEPS, TOUR_VERSION, tourBird, tourDue, type TourMark } from "@/lib/feederTour";
import { FeederCard } from "./FeederCard";
import { directScene, type Scene, type SceneBird } from "@/lib/feederDirector";
import { sceneConditions, sceneLight, scenePlayer } from "@/lib/scenePlayback";
import { ScenePanel } from "./ScenePanel";
import { FeederTour } from "./FeederTour";
import { FeederStage, YARD_MODEL_ON, YARD_WAIT_MS, type Song } from "./feederStage";

export type FeederSceneProps = {
  title: string;
  autoScene?: boolean;
  /** Seconds a bird stays after it was last heard. */
  presentS: number;
  /** No bus and no clips: a made-up cast with made-up songs. "busy" keeps
   * birds coming; "quiet" is an empty feeder with one late arrival, for
   * looking at the earlier visits and the live alert. */
  demo: "off" | "busy" | "quiet";
  /** Seconds of empty live feeder before a replay starts by itself. */
  quietS: number;
  /** The demo's cast is every species with a look, in turn (?cast=all). */
  castAll?: boolean;
  /** Draw at this many rows and scale up unsmoothed; 0 draws smooth. */
  retroRows: number;
  /** Ask for each clip's enhanced sibling first. */
  enhanced: boolean;
  /** The ambient bed's level against its default; 0 is no bed. */
  bed: number;
  /** Light the scene for this clock hour instead of the viewer's; null follows the clock. */
  hour: number | null;
  /** Show the yard, and reckon the sun, for this day of the year instead
   * of today (?day=, ?season=, #918); null follows the calendar. */
  yardDay?: number | null;
  /** Draw the modelled yard (?yard=1) or the built-in one (?yard=0) whatever
   * `YARD_MODEL_ON` says (#918). Left out, the switch decides. */
  yardModel?: boolean;
  /** Made-up weather instead of the real conditions (?wx=); null is real. */
  wx: WeatherSample | null;
  /** Show this temperature instead of the real one (?temp=), degrees F. */
  temp: number | null;
  /** Blow this wind instead of the real one (?wind=), mph (#806). */
  windMph?: number | null;
  /** Every song by two or three settled birds starts a conversation
   * (?chat=1, #788), and the demo brings just two birds, then a third. */
  chatDemo?: boolean;
  /** The demo's cast is the ground birds and a few others (?ground=1, #794). */
  groundDemo?: boolean;
  /** The demo's cast is birds that fly over and a few others (?flyover=1, #803). */
  flyoverDemo?: boolean;
  /** Every pass that can come close past the camera does (?swoop=1, #905),
   * rather than one now and then. */
  swoopDemo?: boolean;
  /** Seconds of empty live feeder before a squirrel comes (?squirrel=, #826);
   * null is the usual wait. A shorter wait also shortens the gap between two. */
  critterS?: number | null;
  /** Which animal comes (?critter=, #851): one kind, both, or null for
   * either and now and then both. */
  critterKind?: CritterKind | "both" | null;
  /** A bird looks in at the camera this often, seconds, whoever has or has
   * not just left (?peek=, #850); null: only by the rules, rarely. */
  peekS?: number | null;
  /** The edge it looks in over (?peekedge=); null: as the screen suits. */
  peekEdge?: PeekEdge | null;
  /** The guided tour (#843): "1" shows it on load, "0" never; null, once
   * per browser (the demo waits to be asked). */
  tourParam?: string | null;
  debug: boolean;
};

/** One clip, ready to sing: the samples, and the beak they drive. */
type Voice = {
  samples: Float32Array;
  sampleRate: number;
  track: Float32Array;
  /** The clip's volume over time: up for notes, down between, faded ends. */
  curve: Float32Array;
  durationS: number;
  gain: number;
  /** This is the clip's enhanced sibling (or there is none to look for). */
  best: boolean;
  /** Why this clip should not be played as it is (#735), or null. */
  fault: ClipFault;
};

/** The page's beat, seconds: songs are started and rain is scheduled on it. */
const TICK_S = 0.4;

/** How often the species' saved best clips are asked for again, ms. */
const SHOWCASE_REFRESH_MS = 30 * 60 * 1000;

type Sound = { ctx: AudioContext; master: GainNode; bed?: { gain: GainNode; level: number }; rain?: Rain };

/** The sound of the yard, always there while the sound is on: a low wind
 * that swells and settles, under a thin layer of air. Generated here, so
 * there is no file to ship. Its job is continuity: a clip's own background
 * arrives into something rather than into silence. */
function startBed(sound: Sound, level: number, blowing: number): void {
  const { ctx, master } = sound;
  const seconds = 6;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Brown-ish noise: white noise run through a leaky sum.
  let acc = 0;
  for (let i = 0; i < data.length; i++) {
    acc = acc * 0.985 + (Math.random() * 2 - 1) * 0.12;
    data[i] = acc + (Math.random() * 2 - 1) * 0.25;
  }
  // Crossfade the loop's seam so it does not tick.
  const seam = Math.floor(ctx.sampleRate * 0.25);
  for (let i = 0; i < seam; i++) {
    const k = i / seam;
    data[i] = data[i] * k + data[data.length - seam + i] * (1 - k);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopEnd = seconds - 0.25;

  const out = ctx.createGain();
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(level * bedForWind(blowing), ctx.currentTime + 2.5);
  out.connect(master);
  sound.bed = { gain: out, level };

  const wind = ctx.createBiquadFilter();
  wind.type = "bandpass";
  wind.frequency.value = 420;
  wind.Q.value = 0.6;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.5;
  source.connect(wind).connect(windGain).connect(out);

  const air = ctx.createBiquadFilter();
  air.type = "highpass";
  air.frequency.value = 2500;
  const airGain = ctx.createGain();
  airGain.gain.value = 0.035;
  source.connect(air).connect(airGain).connect(out);

  // Two slow, unrelated swells, so the wind never repeats on a beat.
  for (const [hz, depth, target] of [
    [0.07, 0.22, windGain.gain],
    [0.11, 0.12, windGain.gain],
    [0.05, 140, wind.frequency],
  ] as const) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = hz;
    const amount = ctx.createGain();
    amount.gain.value = depth;
    lfo.connect(amount).connect(target);
    lfo.start();
  }
  source.start();
}

type LastHeard = { name: string; ts: number };

const DEMO_CAST: [string, string][] = [
  ["Cyanocitta cristata", "Blue Jay"],
  ["Cardinalis cardinalis", "Northern Cardinal"],
  ["Poecile atricapillus", "Black-capped Chickadee"],
  ["Junco hyemalis", "Dark-eyed Junco"],
  ["Baeolophus bicolor", "Tufted Titmouse"],
  ["Sitta carolinensis", "White-breasted Nuthatch"],
  ["Spinus tristis", "American Goldfinch"],
  ["Melanerpes carolinus", "Red-bellied Woodpecker"],
  ["Zenaida macroura", "Mourning Dove"],
];

/** The demo's earlier visits: how many hours ago each busy spell began and
 * how many visits it had, oldest first. */
const DEMO_SPELLS: [number, number][] = [
  [22.6, 4],
  [20.8, 9],
  [19.0, 7],
  [17.4, 5],
  [15.1, 10],
  [13.5, 3],
  [12.2, 8],
  [10.6, 6],
  [9.3, 12],
  [7.9, 4],
  [6.4, 9],
  [5.2, 7],
  [3.1, 11],
  [1.4, 5],
];

/** The flyovers' demo (#803): one of each way of crossing the sky, with a
 * few birds at the feeder under them. */
const FLY_CAST: [string, string][] = [
  ["Buteo jamaicensis", "Red-tailed Hawk"],
  ["Poecile atricapillus", "Black-capped Chickadee"],
  ["Branta canadensis", "Canada Goose"],
  ["Ardea herodias", "Great Blue Heron"],
  ["Cardinalis cardinalis", "Northern Cardinal"],
  ["Tachycineta bicolor", "Tree Swallow"],
  ["Haliaeetus leucocephalus", "Bald Eagle"],
  ["Cygnus columbianus", "Tundra Swan"],
  ["Junco hyemalis", "Dark-eyed Junco"],
  ["Falco columbarius", "Merlin"],
  ["Strix varia", "Barred Owl"],
  ["Antigone canadensis", "Sandhill Crane"],
  ["Larus argentatus", "Herring Gull"],
];

/** The ground birds' demo (#794): a turkey and a pheasant among the rest. */
const GROUND_CAST: [string, string][] = [
  ["Meleagris gallopavo", "Wild Turkey"],
  ["Poecile atricapillus", "Black-capped Chickadee"],
  ["Phasianus colchicus", "Ring-necked Pheasant"],
  ["Cardinalis cardinalis", "Northern Cardinal"],
  ["Anas platyrhynchos", "Mallard"],
  ["Junco hyemalis", "Dark-eyed Junco"],
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function voiceFrom(
  samples: Float32Array,
  sampleRate: number,
  best: boolean,
  scored = true,
): Voice {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const envelope = bandEnvelope(samples, sampleRate);
  const track = beakTrack(envelope);
  return {
    samples,
    sampleRate,
    track,
    // A noisy clip's volume is held nearly steady between notes (#784).
    curve: clipGainCurve(track, undefined, { floor: gainFloorFor(backgroundRatio(envelope)) }),
    best,
    // A yard recording is listened to once, here, for what would spoil it.
    fault: scored ? clipFault(samples, sampleRate, track.some((v) => v > 0.05)) : null,
    durationS: samples.length / sampleRate,
    // Yard clips are quiet; bring the loudest moment up to a common level.
    gain: peak > 0 ? Math.min(8, Math.max(1, 0.6 / peak)) : 1,
  };
}

function clockText(ts: number): string {
  return new Date(ts * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "Today" or "Yesterday", by the viewer's own calendar. */
function dayText(ts: number, nowS: number): string {
  const day = (s: number) => new Date(s * 1000).toDateString();
  return day(ts) === day(nowS) ? "Today" : "Yesterday";
}

/** The viewer's own date and time for the live badge: "Thu, Dec 17, 11:48 AM". */
function nowText(nowS: number): string {
  const day = new Date(nowS * 1000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${clockText(nowS)}`;
}

function periodTitle(p: BusyPeriod, nowS: number): string {
  const span = p.end - p.start < 120 ? clockText(p.start) : `${clockText(p.start)} to ${clockText(p.end)}`;
  return `${dayText(p.start, nowS)}, ${span}`;
}

/** When a special visitor was heard: "Today, 3:12 AM", "Tue, Dec 15, 3:12 AM". */
function specialWhen(ts: number, nowS: number): string {
  const day = (s: number) => new Date(s * 1000).toDateString();
  if (day(ts) === day(nowS)) return `Today, ${clockText(ts)}`;
  if (day(ts) === day(nowS - 86400)) return `Yesterday, ${clockText(ts)}`;
  return nowText(ts);
}

function periodBirds(p: BusyPeriod): string {
  const names = p.species.map((s) => s.species_common);
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

function agoText(seconds: number): string {
  if (seconds < 90) return "just now";
  const min = Math.round(seconds / 60);
  if (min < 90) return `${min} min ago`;
  const hours = Math.round(min / 60);
  return hours < 36 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

export function FeederScene({
  title,
  autoScene = false,
  presentS,
  demo,
  quietS,
  castAll = false,
  retroRows,
  enhanced,
  bed,
  hour,
  yardDay = null,
  yardModel = YARD_MODEL_ON,
  wx,
  temp,
  windMph = null,
  chatDemo = false,
  groundDemo = false,
  flyoverDemo = false,
  swoopDemo = false,
  critterS = null,
  critterKind = null,
  peekS = null,
  peekEdge = null,
  tourParam = null,
  debug,
}: FeederSceneProps) {
  /** The scene's wind, 0 to 1, for the ambient bed when the sound comes on. */
  const windRef = useRef(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const soundRef = useRef<Sound | null>(null);
  /** The scene's controls, for the buttons: the effect below owns them. */
  const controlsRef = useRef<{
    goLive: () => void;
    scene: (scene: Scene | null, pool?: SceneBird[]) => void;
    replay: (p: BusyPeriod, visit?: SpecialVisit) => void;
    joinSongs: () => void;
    /** The bird at a point of the canvas, if one is perched there, or
     * passing over (#803). */
    pick: (x: number, y: number) => { sci: string; common: string; over?: Overhead } | null;
    /** Send a bird that flew over across the sky again, from its card. */
    flyAgain: (bird: Overhead) => void;
    focus: (sci: string | null) => void;
    singNow: (sci: string) => void;
    /** The species' saved best recordings from its card: press 0 plays the
     * best, press 1 the second best, and so on round. */
    singBest: (sci: string, press: number) => void;
    /** Scenery that answers a tap: is there any here, and tap it. */
    touching: (x: number, y: number) => boolean;
    poke: (x: number, y: number) => void;
    shoo: (x: number, y: number) => boolean;
    /** The bird looking in at the camera (#850): a tap on it sends it
     * off; and off it goes whatever, when something opens over the scene. */
    shooPeek: (x: number, y: number) => boolean;
    unpeek: () => void;
    /** The tour's bird (#843): it flies in to a free shelf perch, outside
     * the live and replayed casts, so it is never counted, timed out or
     * replayed. Returns the bird whose card to show: the species itself if
     * it is already here, or the bird nearest the top if the feeder is full. */
    guest: (sci: string, common: string) => { sci: string; common: string; visiting: boolean } | null;
    /** The tour's bird flies off, if it is still here. */
    dismissGuest: () => void;
    /** CSS pixels at the bottom of the canvas the buttons cover (#860). */
    floor: (px: number, top: number) => void;
  } | null>(null);
  const buttonsRef = useRef<HTMLElement>(null);
  const [sceneControls, setSceneControls] = useState<HTMLElement | null>(null);
  const badgeRef = useRef<HTMLParagraphElement>(null);
  const floorRef = useRef({ px: 0, top: 0 });
  /** The bird whose card is up (#752), and whether it is still here. */
  const [card, setCard] = useState<{ sci: string; common: string; over?: Overhead; tour?: boolean } | null>(null);
  /** Whether the page has had its first tap yet, and the sound button. */
  const tappedYet = useRef(false);
  const soundButton = useRef<HTMLButtonElement>(null);
  /** The tour's step (#843), or null when it is not showing. */
  const [tour, setTour] = useState<number | null>(null);
  const [cardHere, setCardHere] = useState(true);
  const cardRef = useRef<string | null>(null);
  /** The tour or the list of earlier visits is open: with a card, what a
   * bird looking in at the camera (#850) must not come over. */
  const busyRef = useRef(false);
  /** How many times "Best song" has been pressed on this card. */
  const bestPressRef = useRef<{ sci: string; n: number }>({ sci: "", n: 0 });
  /** The temperature outside, for the Live badge (#773), or null. */
  const [tempF, setTempF] = useState<number | null>(null);
  const [roster, setRoster] = useState<Record<string, RosterEntry>>({});
  const [listening, setListening] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [liveCount, setLiveCount] = useState(0);
  /** A squirrel is at the post (#826): the empty-feeder note stands aside. */
  const [squirrel, setSquirrel] = useState(false);
  const [last, setLast] = useState<LastHeard | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [clipNote, setClipNote] = useState("");
  // A new key takes My scenes back to its opening choices.
  const [sceneKey, setSceneKey] = useState(0);
  const [sceneBadge, setSceneBadge] = useState<{ text: string; playing: boolean } | null>(null);
  const scenes = sceneBadge !== null;
  const [replaying, setReplaying] = useState<BusyPeriod | null>(null);
  const [periods, setPeriods] = useState<BusyPeriod[]>([]);
  /** Rare visitors and new birds with a replay of their own (#759), and
   * the one on screen when the replay is one of them. */
  const [specials, setSpecials] = useState<SpecialVisit[]>([]);
  const [featured, setFeatured] = useState<SpecialVisit | null>(null);
  const [visitsToday, setVisitsToday] = useState(0);
  const [picking, setPicking] = useState(false);
  /** Which page of the busy spells the panel shows (#899), from 0, and how
   * many tiles the screen has room for on one. The page is kept while the
   * panel is closed: someone working through the morning is where they were. */
  const [spellPage, setSpellPage] = useState(0);
  const [spellsPer, setSpellsPer] = useState(SPELLS_PER_PAGE);
  const roomRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const tilesRef = useRef<HTMLDivElement>(null);
  // Nothing looks in at the camera over the tour or the list of earlier
  // visits (#850); one that is, ducks out. (A card does the same through
  // the stage's focus.)
  useEffect(() => {
    busyRef.current = picking || tour !== null;
    if (busyRef.current) controlsRef.current?.unpeek();
  }, [picking, tour]);
  /** The last bird heard passing over (#803): its chip, for five minutes. */
  const [flown, setFlown] = useState<Overhead | null>(null);
  /** A bird that arrived for real during a replay or a made-up scene. */
  const [arrival, setArrival] = useState<{ name: string; id: number } | null>(null);
  // The "just arrived" alert shows for ten seconds, then fades (#776).
  useEffect(() => {
    if (arrival === null) return;
    const gone = setTimeout(() => setArrival(null), ARRIVAL_SHOW_MS + (scenes ? 0 : ARRIVAL_FADE_MS));
    return () => clearTimeout(gone);
  }, [arrival, scenes]);
  const [night, setNight] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!canvas || !labels) return;
    const view = canvas;
    const isDemo = demo !== "off";
    let dead = false;
    /** Who is really at the feeder. Kept current even during a replay. */
    let live: FeederBird[] = [];
    /** Who a replay has brought on, and the real time each was heard. */
    let replayed: FeederBird[] = [];
    const replayedAt = new Map<string, number>();
    let mode: "live" | "replay" | "scene" = "live";
    let environment: Scene | null = null;
    let player: ReturnType<typeof scenePlayer> | null = null;
    let startedMs = 0;
    /** When each species last flew over the live feeder, epoch seconds,
     * and how many times this special visitor has crossed (#803). */
    const lastPass = new Map<string, number>();
    const replayedOver = new Map<string, Overhead>();
    let specialPasses = 0;
    /** A change of cast invalidates any sound still loading. */
    let skyGen = 0;
    let replayTimers: ReturnType<typeof setTimeout>[] = [];
    let cuesLeft = 0;
    /** When the live feeder last had a bird, or a replay last ended, ms. */
    let quietSince = Date.now();
    /** When the last squirrel ran off (#826), ms, and whether one is here. */
    let critterGoneAt = 0;
    let critterWas = false;
    /** When the replay on show gets its squirrel or chipmunk (#901), ms, or
     * null: it gets none, it has had it, or the feeder is live. */
    let replayCritterDue: number | null = null;
    /** When a bird last looked in at the camera (#850), ms, and the wait
     * between a bird going over and its head coming in. */
    let peekedAt = 0;
    let peekTimer: ReturnType<typeof setTimeout> | undefined;
    /** When a bird last came down close past the camera (#905), ms. */
    let swoopedAt = 0;
    const covered = () => cardRef.current !== null || busyRef.current;
    let dark = false;
    /** Night in the light on screen: a replay's own hour, or `dark` (#901). */
    let shownDark = false;
    /** The last day's detections, by key: what the tiles are cut from. */
    const record = new Map<string, BirdEvent>();
    let offered: BusyPeriod[] = [];
    /** The roster as last fetched: what the special visitors are cut from. */
    let rosterRows: RosterEntry[] = [];
    let demoSpecials: SpecialVisit[] = [];
    /** The special visitor being replayed, if the replay is one. */
    let special: SpecialVisit | null = null;
    /** While a replay runs, the moment it lights the scene for (#858). */
    let replayLitTs: number | null = null;
    let rosterTimer: ReturnType<typeof setTimeout> | null = null;
    /** When each bird next wants to sing, ms. Infinity: it is busy. */
    const due = new Map<string, number>();
    /** Birds holding a clip they have not sung yet: a new arrival, or a
     * bird heard again. Such a bird sings as soon as it is perched and
     * free; only a bird with nothing new waits out an encore. */
    const unsung = new Set<string>();
    /** When each clip's event reached this page, ms: the retry's zero. */
    const received = new Map<string, number>();
    const voices = new Map<string, Promise<Voice | null>>();
    /** Each species' saved best clips (#551), best first: what a bird sings
     * when its own clip has a backup alarm in it (#735). */
    const showcase = new Map<string, string[]>();
    const playing = new Set<AudioBufferSourceNode>();
    /** When the suet cage's chain last clinked, ms (#782). */
    let clinkAt = 0;
    /** The rain for the ear, 0 to 1, and when it last stopped, ms. */
    let raining = 0;
    let rainEndedAt = wx === "drips" ? Date.now() : -Infinity;
    let lastSongAt = 0;
    // A special visitor is alone on stage for its replay: it sings again soon.
    const encore = () =>
      special
        ? 9000 + Math.random() * 5000
        : isDemo
          ? 9000 + Math.random() * 9000
          : 40000 + Math.random() * 50000;
    /** The tour's bird (#843), on stage beside whoever is, if it is here. */
    let guest: FeederBird | null = null;
    const onStage = () => {
      const cast = mode === "live" ? live : replayed;
      return guest ? [...cast, guest] : cast;
    };

    const stage = new FeederStage(
      canvas,
      labels,
      {
        // Landing, and the end of each song. A bird sings on landing and
        // then again now and then for as long as it stays: the bus sends
        // one event per visit, and a silent feeder is a dull one.
        onPerched: (sci) => {
          due.set(sci, Date.now() + songWaitMs(unsung.has(sci), encore()));
        },
        onSound: (made) => {
          // The small sounds (#782), only once the sound is on.
          const sound = soundRef.current;
          if (!sound || sound.ctx.state !== "running") return;
          const layout = perchLayout(view.clientWidth / Math.max(1, view.clientHeight));
          if (made.kind === "tick") {
            playTick(sound.ctx, sound.master, made.what, perchPan(layout, made.perch));
            if (debug) console.info("[feeder] sound", made.what);
            return;
          }
          if (made.kind === "lens") {
            playTick(sound.ctx, sound.master, "lens", made.pan);
            if (debug) console.info("[feeder] sound lens");
            return;
          }
          const level = clinkLevel(made.push);
          if (level <= 0 || performance.now() - clinkAt < CLINK_GAP_MS) return;
          clinkAt = performance.now();
          playClink(sound.ctx, sound.master, level, perchPan(layout, SUET_PERCH));
          if (debug) console.info("[feeder] sound clink", level.toFixed(2));
        },
        onFlownOver: (sci) => {
          // A special visitor that flies over (#759, #803) crosses again,
          // twice: its replay is about it alone, and one pass is soon over.
          if (mode === "replay" && special?.event.species_sci === sci && specialPasses < 2) {
            specialPasses++;
            const o = replayedOver.get(sci);
            // Its second crossing is the close one (#905), if it flies one;
            // the one after keeps to the far sky.
            if (o) flyOver(o, specialPasses * 7919, specialPasses === 1 && !covered());
          }
        },
        onGone: (sci, overhead, plumage) => {
          // Gone over the viewer's head (#848): once in a long while it
          // stops beside the lens and looks in (#850).
          if (
            mode !== "scene" &&
            overhead &&
            peekS === null &&
            peekDue({
              nowMs: Date.now(),
              lastMs: peekedAt,
              species_sci: sci,
              birds: onStage().filter((b) => b.species_sci !== sci).length,
              dark,
              covered: covered(),
              peeking: stage.peeking || peekTimer !== undefined,
              roll: Math.random(),
            })
          ) {
            peekTimer = setTimeout(
              () => {
                peekTimer = undefined;
                if (dead || covered()) return;
                if (stage.peek(sci, Math.floor(Math.random() * 2 ** 31), peekEdge ?? undefined, plumage)) peekedAt = Date.now();
              },
              (PEEK_AFTER_EXIT_S.min + Math.random() * PEEK_AFTER_EXIT_S.more) * 1000,
            );
          }
          if (!onStage().some((b) => b.species_sci === sci)) {
            due.delete(sci);
            unsung.delete(sci);
            // Its card stays up until it is closed, without the song button.
            if (cardRef.current === sci) setCardHere(false);
          }
        },
      },
      retroRows,
    );
    stage.setFloor(floorRef.current.px, floorRef.current.top);
    const fit = () => stage.resize(canvas.clientWidth, canvas.clientHeight);
    const watcher = new ResizeObserver(fit);
    watcher.observe(canvas);
    fit();
    // The wheel zooms the whole scene in and out (#831), as on the species
    // page; the camera eases back to its own frame a few seconds later.
    // Not passive, so the browser does not zoom or scroll the page as well.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      // Toward the cursor (#837): the point under it stays under it.
      const box = canvas.getBoundingClientRect();
      const ux = ((e.clientX - box.left) / box.width) * 2 - 1;
      const uy = 1 - ((e.clientY - box.top) / box.height) * 2;
      // A trackpad pinch arrives as a wheel with ctrl held: larger steps.
      stage.wheel(e.ctrlKey ? dy * 4 : dy, ux, uy);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });

    /** Put a step's changes on screen. */
    function show(step: FeederStep, stagger = 0) {
      let n = 0;
      stage.makeRoom(onStage());
      for (const change of step.changes) {
        if (change.kind === "arrive") {
          const sci = change.bird.species_sci;
          // A real bird for the tour bird's perch, or of its species: the
          // tour's bird makes way (the same species simply takes it over).
          if (guest && (guest.species_sci === sci || guest.perch === change.bird.perch)) {
            if (guest.species_sci !== sci) stage.leave(guest.species_sci);
            guest = null;
          }
          due.delete(sci);
          unsung.add(sci);
          // Fetch and listen to the clip while the bird flies in.
          void songOf(change.bird);
          if (cardRef.current === sci) setCardHere(true);
          const at = mode === "replay" ? replayedAt.get(sci) : undefined;
          // A special visitor swoops in (#759); everyone else flies in.
          stage.arrive(
            change.bird,
            stagger * n++,
            at === undefined ? "" : clockText(at),
            mode === "replay" && special !== null,
            mode === "scene" ? undefined : onStage(),
            at,
          );
        } else if (change.kind === "move") {
          stage.move(change.bird);
        } else if (change.kind === "flyover") {
          flyOver(change.bird);
        } else if (change.kind === "heard") {
          stage.heard(change.bird);
          // A new visit has a new clip: sing it as soon as the bird is free.
          // A bird still flying in keeps its landing song (two microphones
          // often hear one arrival, a moment apart).
          unsung.add(change.bird.species_sci);
          due.set(change.bird.species_sci, Date.now());
          void songOf(change.bird);
        } else {
          stage.leave(change.species_sci);
        }
      }
    }

    /** A bird passing over (#803): across the sky, with its clip panned
     * along with it. Live, a species flies at most once a minute and a
     * half, and only when it was heard just now; in a replay it always
     * flies. `seed` varies a pass flown again. Now and then a bird that
     * soars, or a flock, comes down close past the camera instead (#905):
     * `close` says whether this one does, for the caller that knows;
     * otherwise it is by chance (`swoopDue`). */
    function flyOver(o: Overhead, seed?: number, close?: boolean) {
      const sci = o.species_sci;
      if (mode === "scene" && stage.flyingNow(sci)) return;
      if (mode === "live") {
        if (seed === undefined && !flyoverDue(lastPass.get(sci), o.ts, Math.floor(Date.now() / 1000))) return;
        lastPass.set(sci, o.ts);
      } else {
        replayedOver.set(sci, o);
      }
      // A bird overhead is something to watch: no replay starts under it.
      quietSince = Date.now();
      const at = mode === "replay" ? replayedAt.get(sci) : undefined;
      const kind = flyKind(sci);
      const swoop =
        kind !== null &&
        canSwoop(kind) &&
        (close ??
          (swoopDemo ||
            mode !== "scene" &&
            swoopDue({ kind, nowMs: Date.now(), lastMs: swoopedAt, covered: covered(), roll: Math.random() })));
      if (swoop) swoopedAt = Date.now();
      // With a bird's card standing at the right of a wide screen, it
      // keeps to the left of the picture.
      const wide = view.clientWidth / Math.max(1, view.clientHeight) >= FOCUS_WIDE_ASPECT;
      const plan = stage.flyover(
        o,
        at === undefined ? "" : clockText(at),
        seed,
        swoop ? { swoop: true, side: cardRef.current !== null && wide ? -1 : undefined } : {},
      );
      if (plan) void soundPass(o, plan);
    }

    /** The pass's clip, heard while the bird is overhead and panned from
     * the side it came in on to the side it leaves by. */
    async function soundPass(o: Overhead, plan: FlyPlan) {
      const gen = skyGen;
      const t0 = performance.now();
      const voice = await songOf({
        species_sci: o.species_sci,
        species_common: o.species_common,
        perch: 0,
        arrived_ts: o.ts,
        last_heard_ts: o.ts,
        clip: o.clip,
      });
      if (!voice || dead || gen !== skyGen) return;
      const atS = flyoverClipAt(plan, voice.durationS);
      const pans = Array.from({ length: 16 }, (_, k) => flyoverPan(plan, atS + (k / 15) * voice.durationS));
      const play = () => {
        if (dead || gen !== skyGen) return;
        const sound = soundRef.current;
        if (sound && sound.ctx.state === "running") {
          playVoice(sound, voice, pans[0], 0, 1, pans);
        } else {
          // Sound off: heard from where it has got to if it comes on.
          const mute = { voice, pan: pans[8], t0: performance.now() };
          muted.add(mute);
          setTimeout(() => muted.delete(mute), voice.durationS * 1000);
        }
      };
      setTimeout(play, Math.max(0, atS * 1000 - (performance.now() - t0)));
    }

    /** The live feeder moved. On screen if live is what is showing; if a
     * replay is, a real arrival is announced instead. */
    function applyLive(step: FeederStep, initial = false) {
      live = step.birds;
      setLiveCount(live.length);
      if (live.length) quietSince = Date.now();
      if (mode === "live") {
        show(step, initial ? 0.8 : 0);
        return;
      }
      if (mode === "scene") {
        // Announce new arrivals only, never the initial record read.
        const came = step.changes.find((c) => c.kind === "arrive" || c.kind === "flyover");
        if (came && !initial) setArrival({ name: came.bird.species_common, id: Date.now() });
        return;
      }
      const came = step.changes.find((c) => c.kind === "arrive");
      if (came && came.kind === "arrive") setArrival({ name: came.bird.species_common, id: Date.now() });
      if (live.length === 0) setArrival(null);
    }

    function refreshPeriods() {
      const nowS = Math.floor(Date.now() / 1000);
      for (const [key, e] of record) if (nowS - e.ts > 86400) record.delete(key);
      const all = [...record.values()];
      // What is at the feeder right now is not an "earlier visit".
      offered = busyPeriods(all.filter((e) => nowS - e.ts > presentS));
      setPeriods(offered);
      setSpecials(isDemo ? demoSpecials : specialVisits(rosterRows, all, nowS, { presentS }));
      const midnight = new Date().setHours(0, 0, 0, 0) / 1000;
      setVisitsToday(all.filter((e) => e.ts >= midnight).length);
    }

    function remember(events: BirdEvent[]) {
      for (const e of events) record.set(audioEventKey(e), e);
      refreshPeriods();
    }

    function hear(event: BirdEvent, at: number) {
      if (event.clip && !received.has(event.clip)) received.set(event.clip, at);
      setLast((prev) =>
        prev && prev.ts > event.ts ? prev : { name: event.species_common, ts: event.ts },
      );
      remember([event]);
      if (flyKind(event.species_sci)) {
        // Its chip (#803), whatever is on screen: it is there on going live.
        const o: Overhead = { species_sci: event.species_sci, species_common: event.species_common, ts: event.ts, clip: event.clip ?? null };
        setFlown((prev) => (prev && prev.ts > o.ts ? prev : o));
      }
      applyLive(hearBird(live, event));
      // A bird the roster does not know, or knows only a few visits of, may
      // have just become a special visitor: ask again once the store has it.
      const known = rosterRows.find((r) => r.species_sci === event.species_sci);
      if (!isDemo && rosterRows.length && (!known || known.visits <= RARE_RETURN_MAX_VISITS) && !rosterTimer) {
        rosterTimer = setTimeout(() => {
          rosterTimer = null;
          if (!dead) loadShowcase();
        }, 20000);
      }
    }

    function clearStage() {
      for (const b of onStage()) stage.leave(b.species_sci);
      guest = null;
      stage.clearFlyovers();
      skyGen++;
      replayedOver.clear();
      specialPasses = 0;
      due.clear();
      unsung.clear();
      muted.clear();
      for (const source of playing) source.stop();
    }

    function leaveScene() {
      if (mode !== "scene") return;
      environment = null;
      player = null;
      stage.centerPost(false);
      setSceneBadge(null);
      weather(true);
      light();
    }

    function scene(next: Scene | null, pool?: SceneBird[]) {
      // A change of light or weather leaves the gathering in progress.
      const keepPlaying = player && next && pool && environment &&
        environment.seed === next.seed && environment.season === next.season &&
        environment.birds.length === next.birds.length && environment.birds.every((sci, i) => sci === next.birds[i]);
      if (!keepPlaying) {
        replayTimers.forEach(clearTimeout);
        replayTimers = [];
        clearTimeout(peekTimer);
        peekTimer = undefined;
        stage.unpeek();
        clearStage();
        stage.clearCritter();
        replayCritterDue = null;
        replayed = [];
        replayedAt.clear();
        replayLitTs = null;
        special = null;
        setFeatured(null);
        setReplaying(null);
        if (mode !== "scene") setArrival(null);
        mode = "scene";
        player = next && pool ? scenePlayer(directScene(next, pool), next.seed) : null;
        startedMs = performance.now();
      }
      const changedSeason = environment?.season !== next?.season;
      environment = next;
      const text = !next ? "My scenes" : !pool ? "My scenes · Build my own" :
        `My scene · ${next.season[0].toUpperCase()}${next.season.slice(1)} ${next.time}`;
      stage.centerPost(!!player);
      setSceneBadge({ text, playing: !!player });
      light();
      if (shownDark) stage.clearCritter();
      weather(changedSeason);
    }

    function goLive() {
      if (mode === "live") return;
      replayTimers.forEach(clearTimeout);
      replayTimers = [];
      clearStage();
      // An animal that came to the replay (#901) goes with its birds. A
      // replay that ran out waited for it, so this is a viewer leaving early.
      stage.clearCritter();
      replayCritterDue = null;
      replayed = [];
      replayedAt.clear();
      leaveScene();
      mode = "live";
      quietSince = Date.now();
      setReplaying(null);
      setArrival(null);
      const wasLit = special !== null || replayLitTs !== null;
      replayLitTs = null;
      if (special) {
        special = null;
        setFeatured(null);
      }
      // Back to the hour it really is.
      if (wasLit) light();
      // Whoever is really here comes in together.
      show({ birds: live, changes: live.map((bird) => ({ kind: "arrive" as const, bird })) }, 0.8);
    }

    /** Replay a busy period: its visits in their real order, the waits
     * shortened. Each bird is stamped with now, so the same presence rule
     * that runs the live feeder runs the replay, on a shorter window. */
    function replay(period: BusyPeriod, visit?: SpecialVisit) {
      replayTimers.forEach(clearTimeout);
      clearStage();
      // A squirrel that is here belongs to what was on show, the live
      // feeder or another replay: it goes with it. This replay may get its
      // own (#901).
      stage.clearCritter();
      replayed = [];
      replayedAt.clear();
      leaveScene();
      mode = "replay";
      setReplaying(period);
      setArrival(null);
      // A replay is shown in the light of the hour it happened (#858): a
      // noon visit watched in the evening is still noon. A special visitor
      // in the light of the hour it was heard, so a night bird comes in
      // under the moon (#759).
      special = visit ?? null;
      replayLitTs = Math.round((period.start + period.end) / 2);
      setFeatured(special);
      light();
      const cues = replayCues(period);
      cuesLeft = cues.length;
      // About every other busy spell has a squirrel or a chipmunk wander in
      // while its birds are arriving (#901), so a station watched mostly
      // through its replays sees them too. A special visitor's replay is
      // left to its bird. `?squirrel=` puts one in every replay, that soon.
      const critterAt = visit
        ? null
        : critterS !== null
          ? critterS * 1000
          : replayCritterAt(Math.random, cues.length ? cues[cues.length - 1].atMs : 0);
      replayCritterDue = critterAt === null ? null : Date.now() + critterAt;
      replayTimers = cues.map((cue) =>
        setTimeout(() => {
          if (dead || mode !== "replay") return;
          cuesLeft--;
          const sci = cue.event.species_sci;
          replayedAt.set(sci, cue.event.ts);
          const step = hearBird(replayed, { ...cue.event, ts: Math.floor(Date.now() / 1000) });
          replayed = step.birds;
          show(step);
        }, cue.atMs),
      );
    }

    controlsRef.current = {
      goLive,
      scene,
      replay,
      joinSongs,
      floor: (px, top) => {
        stage.setFloor(px, top);
      },
      pick: (x, y) => {
        const sci = stage.pick(x, y);
        const bird = sci ? onStage().find((b) => b.species_sci === sci) : undefined;
        if (bird) return { sci: bird.species_sci, common: bird.species_common };
        const over = stage.pickFlyover(x, y);
        return over ? { sci: over.species_sci, common: over.species_common, over } : null;
      },
      // Asked for again, it comes close as often as not (#905).
      flyAgain: (o) => flyOver(o, Math.floor(Math.random() * 1e9), swoopDemo || Math.random() < SWOOP_AGAIN_CHANCE),
      focus: (sci) => stage.setFocus(sci),
      singBest: (sci, press) => void singBest(sci, press),
      touching: (x, y) => stage.touching(x, y) !== null,
      poke: (x, y) => void stage.poke(x, y),
      shoo: (x, y) => stage.shoo(x, y),
      shooPeek: (x, y) => stage.shooPeek(x, y),
      unpeek: () => stage.unpeek(),
      guest: (sci, common) => {
        const here = onStage();
        if (here.some((b) => b.species_sci === sci)) return { sci, common, visiting: false };
        const taken = new Set(here.map((b) => b.perch));
        let perch = 0;
        while (perch < PERCHES && taken.has(perch)) perch++;
        if (perch >= PERCHES) {
          const shelf = here.filter((b) => b.perch >= 0).sort((a, b) => a.perch - b.perch)[0];
          return shelf ? { sci: shelf.species_sci, common: shelf.species_common, visiting: false } : null;
        }
        const nowS = Math.floor(Date.now() / 1000);
        guest = { species_sci: sci, species_common: common, perch, arrived_ts: nowS, last_heard_ts: nowS, clip: null };
        stage.makeRoom(onStage());
        stage.arrive(guest);
        return { sci, common, visiting: true };
      },
      dismissGuest: () => {
        if (!guest) return;
        const sci = guest.species_sci;
        guest = null;
        stage.leave(sci);
      },
      // Asked for from its card: the bird sings as soon as it is free.
      singNow: (sci) => {
        if (due.get(sci) === Infinity || !onStage().some((b) => b.species_sci === sci)) return;
        due.set(sci, Date.now());
      },
    };

    /** The clip's bytes, decoded. A live event's clip is asked for on the
     * retry schedule (Earl writes it a few seconds after publishing); a
     * clip from the record is either there or pruned, so it is asked once.
     * A replay asks for the cleaned-up copy first: it has had time to exist. */
    async function fetchVoice(rel: string, preferBest: boolean): Promise<Voice | null> {
      const since = received.get(rel);
      const urls = [preferBest ? enhancedClipUrl(rel) : null, clipUrl(rel)].filter(
        (u): u is string => u !== null,
      );
      for (let attempt = 0; ; attempt++) {
        if (since === undefined) {
          if (attempt > 0) return null;
        } else {
          const at = clipRetryAt(attempt);
          if (at === null) return null;
          await sleep(Math.max(0, since + at - Date.now()));
        }
        if (dead) return null;
        for (const url of urls) {
          try {
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) continue;
            // Decoding needs no gesture on an offline context. A clip caught
            // half-written fails here and is simply asked for again.
            const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(
              await res.arrayBuffer(),
            );
            if (since !== undefined) {
              const note = `${rel}: ready ${((Date.now() - since) / 1000).toFixed(1)} s after the event, ask ${attempt + 1}`;
              console.info("[feeder] clip", note);
              setClipNote(note);
            }
            return voiceFrom(audio.getChannelData(0), audio.sampleRate, url !== clipUrl(rel));
          } catch {
            // Not there yet, or not whole yet.
          }
        }
      }
    }

    function voiceOf(bird: FeederBird): Promise<Voice | null> {
      const key = isDemo ? `demo:${bird.species_sci}` : bird.clip;
      if (!key) return Promise.resolve(null);
      let voice = voices.get(key);
      if (!voice) {
        voice = isDemo
          ? Promise.resolve(voiceFrom(demoSong(22050, seedOf(bird.species_sci)), 22050, true, false))
          : fetchVoice(key, enhanced || mode !== "live");
        voices.set(key, voice);
      }
      return voice;
    }

    /** What the bird sings (#735): its own clip, unless that has a backup
     * alarm in it or no song that can be found, and one of the species'
     * saved best clips is clean. Then the bird sings that one instead, and
     * nothing on the page says so. Null: nothing fit to play, and the bird
     * sits quietly. Called when the bird is first seen, so the listening is
     * done by the time it lands; every clip is fetched and judged once. */
    async function songOf(bird: FeederBird): Promise<Voice | null> {
      const own = await voiceOf(bird);
      if (!own || own.fault === null) return own;
      const rels = (showcase.get(bird.species_sci) ?? []).filter((rel) => rel !== bird.clip);
      const saved = await Promise.all(
        rels.map((rel) => {
          let voice = voices.get(rel);
          if (!voice) {
            voice = fetchVoice(rel, true);
            voices.set(rel, voice);
          }
          return voice;
        }),
      );
      // A saved clip that is gone is no better than a faint one.
      const pick = chooseClip(
        own.fault,
        saved.map((v) => (v ? v.fault : "faint")),
      );
      if (debug) {
        const note = `${bird.clip}: ${own.fault}, plays ${
          pick === "own" ? "anyway" : pick === "silent" ? "nothing" : rels[pick]
        }`;
        console.info("[feeder] clip", note);
        setClipNote(note);
      }
      if (pick === "own") return own;
      return pick === "silent" ? null : saved[pick];
    }

    /** The Aviary's record of every species: the saved best clips for the
     * swap above, and what a tapped bird's card shows (#752). `today` is
     * this viewer's own midnight, which the server cannot know. */
    function loadShowcase() {
      const midnight = Math.floor(new Date().setHours(0, 0, 0, 0) / 1000);
      fetch(`/aviary/roster?today=${midnight}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { species?: RosterEntry[] } | null) => {
          if (dead || !body || !Array.isArray(body.species)) return;
          const entries: Record<string, RosterEntry> = {};
          for (const row of body.species) {
            if (typeof row?.species_sci !== "string") continue;
            entries[row.species_sci] = row;
            if (!Array.isArray(row.showcase)) continue;
            showcase.set(
              row.species_sci,
              row.showcase.map((slot) => slot.clip).filter((c): c is string => typeof c === "string"),
            );
          }
          setRoster(entries);
          rosterRows = Object.values(entries);
          refreshPeriods();
        })
        .catch(() => {});
    }

    /** Earl writes a cleaned-up copy of each clip a few minutes after the
     * visit. A bird that sang the raw clip on landing looks for that copy
     * before each encore and sings it once it exists. */
    const sung = new Set<string>();
    const looking = new Set<string>();
    function findBest(rel: string, voice: Voice) {
      const again = sung.has(rel);
      sung.add(rel);
      if (!again || voice.best || looking.has(rel)) return;
      const url = enhancedClipUrl(rel);
      if (!url) return;
      looking.add(rel);
      fetch(url, { cache: "no-store" })
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((bytes) => (bytes ? new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes) : null))
        .then((audio) => {
          if (audio && !dead) {
            voices.set(rel, Promise.resolve(voiceFrom(audio.getChannelData(0), audio.sampleRate, true)));
          }
        })
        .catch(() => {})
        .finally(() => looking.delete(rel));
    }

    /** Songs being sung with the sound off, and when each began. */
    const muted = new Set<{ voice: Voice; pan: number; t0: number }>();

    /** The clip `playVoice` started last, and the one a card's button
     * started, which the next press cuts short. */
    let lastSource: AudioBufferSourceNode | null = null;
    let cardSource: AudioBufferSourceNode | null = null;
    let lastGain: GainNode | null = null;

    /** Play a clip from `fromS` seconds in, up for the notes and down
     * between them, from where its bird sits. Returns the audio clock's
     * time at which the clip's own zero falls. */
    function playVoice(sound: Sound, voice: Voice, pan: number, fromS: number, level = 1, pans?: number[]): number {
      const buffer = sound.ctx.createBuffer(1, voice.samples.length, voice.sampleRate);
      buffer.getChannelData(0).set(voice.samples);
      const source = sound.ctx.createBufferSource();
      source.buffer = buffer;
      const gain = sound.ctx.createGain();
      const start = sound.ctx.currentTime + 0.05;
      // Joined partway through, the volume curve is taken from that point,
      // with a short rise so the clip does not click in.
      const first = Math.min(voice.curve.length - 2, Math.floor((fromS / voice.durationS) * voice.curve.length));
      const curve = voice.curve.slice(Math.max(0, first)).map((v) => v * voice.gain * level);
      if (fromS > 0) for (let i = 0; i < Math.min(4, curve.length); i++) curve[i] *= i / 4;
      gain.gain.setValueAtTime(0, sound.ctx.currentTime);
      gain.gain.setValueCurveAtTime(curve, start, Math.max(0.05, voice.durationS - fromS));
      const panner = sound.ctx.createStereoPanner();
      panner.pan.value = pan;
      // A bird passing over (#803) is heard moving across.
      if (pans && pans.length > 1) panner.pan.setValueCurveAtTime(pans, start, Math.max(0.05, voice.durationS - fromS));
      source.connect(gain).connect(panner).connect(sound.master);
      source.start(start, fromS);
      lastSource = source;
      lastGain = gain;
      playing.add(source);
      source.onended = () => playing.delete(source);
      return start - fromS;
    }

    /** The sound has just come on: let every song already under way be
     * heard from where it has got to (#747). */
    function joinSongs() {
      const sound = soundRef.current;
      if (!sound || sound.ctx.state !== "running") return;
      for (const mute of muted) {
        const fromS = (performance.now() - mute.t0) / 1000 + 0.05;
        if (fromS < mute.voice.durationS - 0.5) playVoice(sound, mute.voice, mute.pan, fromS);
      }
      muted.clear();
    }

    /** A species' saved best clips, fetched and judged once each. */
    function savedVoices(rels: string[]): Promise<(Voice | null)[]> {
      return Promise.all(
        rels.map((rel) => {
          let voice = voices.get(rel);
          if (!voice) {
            voice = fetchVoice(rel, true);
            voices.set(rel, voice);
          }
          return voice;
        }),
      );
    }

    /** A song to fill a quiet spell (#775). With birds on the feeder and
     * nothing heard for six seconds or more, one of them sings one of its
     * species' saved best recordings, a little more softly than a real song. Only
     * with the sound on, one at a time, and never the same bird twice
     * running when another could. A newly heard song cuts it short. */
    let silentSince = Date.now();
    let fillGapMs = fillerGapMs(Math.random());
    let fillLast: string | null = null;
    let filling = false;
    let filler: { sci: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
    const fillTurn = new Map<string, number>();

    /** True when nobody is about to sing anyway. */
    function fillRoom(): boolean {
      if (stage.singers > 0 || playing.size > 0) return false;
      for (const b of onStage()) {
        if (stage.phaseOf(b.species_sci) === "arriving") return false;
        const at = due.get(b.species_sci);
        if (at !== undefined && at !== Infinity && at < Date.now() + 3000) return false;
      }
      return true;
    }

    /** A recording a present bird can sing of its own accord: one of its
     * species' saved best clips, taken in turn, the faulted ones left out.
     * In the demo, a bird with none sings its made-up song. Null: nothing
     * fit to play, and the species is not asked again. */
    async function savedSong(sci: string): Promise<{ voice: Voice; rel: string } | null> {
      const rels = showcase.get(sci) ?? [];
      const saved = await savedVoices(rels);
      const order = bestOrder(saved.map((v) => (v ? v.fault : "missing")));
      const turn = fillTurn.get(sci) ?? 0;
      const voice = order.length ? saved[order[turn % order.length]] : null;
      if (voice) {
        fillTurn.set(sci, turn + 1);
        return { voice, rel: rels[order[turn % order.length]] };
      }
      const bird = onStage().find((b) => b.species_sci === sci);
      if (isDemo && bird) {
        const own = await voiceOf(bird);
        return own ? { voice: own, rel: "demo" } : null;
      }
      showcase.set(sci, []);
      return null;
    }

    /** Whether a bird has anything of its own accord to sing. */
    const canSingSaved = (sci: string) => isDemo || (showcase.get(sci)?.length ?? 0) > 0;

    /** Sing a saved recording as a filler: softer than a real song, and cut
     * short by one. False if the bird could not sing it. */
    function singSaved(sci: string, voice: Voice): boolean {
      const sound = soundRef.current;
      const bird = onStage().find((b) => b.species_sci === sci);
      if (!sound || sound.ctx.state !== "running" || !bird || !stage.canSing(sci)) return false;
      const pan = perchPan(perchLayout(view.clientWidth / Math.max(1, view.clientHeight)), bird.perch);
      const t0 = playVoice(sound, voice, pan, 0, FILL_LEVEL);
      const source = lastSource;
      const gain = lastGain;
      const song = { track: voice.track, durationS: voice.durationS, clock: () => sound.ctx.currentTime - t0 };
      if (!source || !gain) return false;
      if (!stage.sing(sci, song)) {
        source.stop();
        return false;
      }
      filler = { sci, source, gain };
      source.addEventListener("ended", () => {
        if (filler?.source === source) filler = null;
      });
      return true;
    }

    async function fill() {
      const sound = soundRef.current;
      if (!sound || sound.ctx.state !== "running") return;
      const able = onStage()
        .map((b) => b.species_sci)
        .filter((sci) => stage.phaseOf(sci) === "perched" && canSingSaved(sci));
      const sci = fillerPick(able, fillLast, Math.random());
      if (sci === null) return;
      filling = true;
      try {
        const got = await savedSong(sci);
        if (dead || !got || !fillRoom() || chat) return;
        if (!singSaved(sci, got.voice)) return;
        fillLast = sci;
        if (debug) console.info("[feeder] fill", sci, got.rel);
        openChat(sci);
      } finally {
        filling = false;
      }
    }

    /** A conversation (#788): with two or three birds settled on the
     * feeder, a song now and then has the others turn to face the singer,
     * and they answer one another with saved recordings, back and forth
     * two or three times, then go back to their seed. A real song, the
     * card's button, or a bird coming or going ends it. Sound on only. */
    type Chat = {
      cast: string[];
      /** Who has sung, oldest first; the last is singing or just has. */
      sang: string[];
      left: number;
      /** When the next answer may start, ms; Infinity until the song ends. */
      next: number;
      busy: boolean;
    };
    let chat: Chat | null = null;
    let chatEnded = -Infinity;

    /** Everyone but the singer turns to it, one after another. */
    function turnTo(singer: string) {
      const c = chat;
      if (!c) return;
      c.cast
        .filter((sci) => sci !== singer)
        .forEach((sci, i) => {
          setTimeout(() => {
            if (chat === c && c.sang[c.sang.length - 1] === singer) stage.attend(sci, singer);
          }, 250 + i * 300 + Math.random() * 250);
        });
    }

    /** A song has just begun: perhaps it opens a conversation. */
    function openChat(singer: string) {
      const sound = soundRef.current;
      if (chat || !sound || sound.ctx.state !== "running") return;
      const here = onStage().map((b) => b.species_sci);
      const settled = here.filter((sci) => {
        const phase = stage.phaseOf(sci);
        return phase === "perched" || phase === "singing";
      });
      if (!chatOpens(here.length, settled.length, Date.now() - chatEnded, Math.random(), chatDemo)) return;
      // Someone has to be able to answer.
      if (!here.some((sci) => sci !== singer && canSingSaved(sci))) return;
      chat = { cast: here, sang: [singer], left: chatReplies(Math.random()), next: Infinity, busy: false };
      if (debug) console.info("[feeder] chat open", singer, `${chat.left} answers`, here.join(", "));
      turnTo(singer);
    }

    function endChat(why: string) {
      const c = chat;
      if (!c) return;
      chat = null;
      chatEnded = Date.now();
      for (const sci of c.cast) stage.attend(sci, null);
      // Back to the seed for a while before anyone sings again unasked.
      silentSince = Date.now();
      for (const sci of c.cast) {
        const at = due.get(sci);
        if (at !== undefined && at !== Infinity && !unsung.has(sci)) {
          due.set(sci, Math.max(at, Date.now() + 5000 + Math.random() * 6000));
        }
      }
      if (debug) console.info("[feeder] chat end", why);
    }

    /** Each tick: the conversation goes on, or ends. */
    function chatTick() {
      const c = chat;
      if (!c || c.busy) return;
      const sound = soundRef.current;
      if (!sound || sound.ctx.state !== "running") return endChat("sound off");
      const here = onStage();
      const settled = (sci: string) => {
        const phase = stage.phaseOf(sci);
        return phase === "perched" || phase === "singing";
      };
      if (here.length !== c.cast.length || !c.cast.every((sci) => here.some((b) => b.species_sci === sci) && settled(sci))) {
        return endChat("someone came or went");
      }
      if (stage.singers > 0 || playing.size > 0) return;
      if (c.next === Infinity) {
        c.next = Date.now() + chatPauseMs(Math.random());
        return;
      }
      if (Date.now() < c.next) return;
      if (c.left <= 0) return endChat("done");
      void answer(c);
    }

    async function answer(c: Chat) {
      const last = c.sang[c.sang.length - 1];
      const who = chatNext(
        c.cast.filter((sci) => canSingSaved(sci)),
        c.sang,
      );
      if (!who) return endChat("nobody to answer");
      c.busy = true;
      try {
        const got = await savedSong(who);
        if (chat !== c) return;
        if (!got) {
          // It has nothing to say: it only listens from now on.
          c.next = Date.now();
          return;
        }
        if (stage.singers > 0 || playing.size > 0) return;
        // The answer is sung to the bird it answers.
        stage.attend(who, last);
        if (!singSaved(who, got.voice)) return endChat("could not answer");
        c.sang.push(who);
        c.left -= 1;
        c.next = Infinity;
        silentSince = Date.now();
        if (debug) console.info("[feeder] chat answer", who, "to", last, got.rel);
        turnTo(who);
      } finally {
        c.busy = false;
      }
    }

    /** A real song is starting: the filler fades out and its bird closes
     * its beak. */
    function cutFiller() {
      if (!filler) return;
      const { sci, source, gain } = filler;
      filler = null;
      const sound = soundRef.current;
      try {
        if (sound) {
          const now = sound.ctx.currentTime;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0, now, 0.06);
          source.stop(now + 0.35);
        } else source.stop();
      } catch {
        // Already ended.
      }
      stage.hush(sci);
      if (debug) console.info("[feeder] fill cut", sci);
    }

    /** The card's "Best song" (#772): the species' saved best recordings,
     * best first, one per press and round again. Clips the noise check
     * faults are left out. The bird, if it is here and free, sings along;
     * if it has flown the recording is simply heard. A species with no
     * saved recording fit to play sings its own clip, as the card's button
     * always did. */
    async function singBest(sci: string, press: number) {
      const rels = showcase.get(sci) ?? [];
      const saved = await savedVoices(rels);
      if (dead) return;
      const order = bestOrder(saved.map((v) => (v ? v.fault : "missing")));
      const bird = onStage().find((b) => b.species_sci === sci);
      const voice = order.length ? saved[order[press % order.length]] : null;
      if (!voice) {
        if (bird && due.get(sci) !== Infinity) due.set(sci, Date.now());
        return;
      }
      if (debug) console.info("[feeder] best", rels[order[press % order.length]], `${(press % order.length) + 1} of ${order.length}`);
      // One recording at a time from the card.
      cutFiller();
      endChat("the card's button");
      try {
        cardSource?.stop();
      } catch {
        // Already ended.
      }
      cardSource = null;
      // The bird's own next song waits until this one is over.
      if (bird && due.get(sci) !== Infinity) due.set(sci, Date.now() + voice.durationS * 1000 + 1500);
      const pan = bird
        ? perchPan(perchLayout(view.clientWidth / Math.max(1, view.clientHeight)), bird.perch)
        : 0;
      const sound = soundRef.current;
      let song: Song;
      if (sound && sound.ctx.state === "running") {
        const t0 = playVoice(sound, voice, pan, 0);
        cardSource = lastSource;
        song = { track: voice.track, durationS: voice.durationS, clock: () => sound.ctx.currentTime - t0 };
      } else {
        // The sound is still coming on: it is heard as soon as it does.
        const t0 = performance.now();
        const mute = { voice, pan, t0 };
        muted.add(mute);
        setTimeout(() => muted.delete(mute), voice.durationS * 1000);
        song = { track: voice.track, durationS: voice.durationS, clock: () => (performance.now() - t0) / 1000 };
      }
      // The viewer asked: the bird leaves its seed for it.
      if (bird) stage.sing(sci, song, true);
    }

    async function sing(bird: FeederBird) {
      const sci = bird.species_sci;
      const gen = skyGen;
      due.set(sci, Infinity);
      const own = await voiceOf(bird);
      const voice = await songOf(bird);
      if (dead || gen !== skyGen || !onStage().some((b) => b.species_sci === sci)) return;
      if (!voice) {
        // No clip for this visit, or none fit to play. The bird sits
        // quietly; a later visit may have one. So may this one: the
        // cleaned-up copy of a clip with an alarm in it is sometimes clean.
        if (own && !own.best && !isDemo && bird.clip) {
          sung.add(bird.clip);
          findBest(bird.clip, own);
          due.set(sci, Date.now() + encore());
        }
        return;
      }
      // A song not yet heard takes the air from a filler, its own included.
      if (unsung.has(sci)) {
        cutFiller();
        endChat("a real song");
      }
      // Not mid-bout, and not again before it has eaten (#841).
      if (!stage.canSing(sci) || stage.singers >= MAX_SINGERS) {
        due.set(sci, Date.now() + 1500);
        return;
      }
      if (!isDemo && bird.clip && own) findBest(bird.clip, own);
      let song: Song;
      const sound = soundRef.current;
      const pan = perchPan(perchLayout(view.clientWidth / Math.max(1, view.clientHeight)), bird.perch);
      if (sound && sound.ctx.state === "running") {
        const t0 = playVoice(sound, voice, pan, 0);
        // The audio's own clock: the beak cannot drift from the sound.
        song = { track: voice.track, durationS: voice.durationS, clock: () => sound.ctx.currentTime - t0 };
      } else {
        // Sound off: the bird still sings, silently, on the page's clock.
        // If the sound comes on before it has finished, the rest is heard.
        const t0 = performance.now();
        const mute = { voice, pan, t0 };
        muted.add(mute);
        setTimeout(() => muted.delete(mute), voice.durationS * 1000);
        song = { track: voice.track, durationS: voice.durationS, clock: () => (performance.now() - t0) / 1000 };
      }
      if (!stage.sing(sci, song)) {
        due.set(sci, Date.now() + 1500);
        return;
      }
      // Sung, unless a newer visit came in while the clip was being fetched.
      if (onStage().find((b) => b.species_sci === sci)?.clip === bird.clip) unsung.delete(sci);
      openChat(sci);
    }

    // The light follows the viewer's clock: golden mornings, blue dusk.
    const hourOf = (date: Date) => date.getHours() + date.getMinutes() / 60;
    const light = () => {
      const now = new Date();
      // A review day (?day=, ?season=) is the day the sun is reckoned for
      // and the day the yard is shown on (#918).
      const sky = skyAtHour(hour ?? hourOf(now), yardDay ?? dayOfYear(now));
      // "Asleep", and no replay starting by itself, go by the real hour
      // even while a replay's or a special visitor's own hour is on screen.
      dark = sky.night;
      setNight(sky.night);
      // A review hour (?hour=) still wins over an ordinary replay's.
      const shownTs = special ? special.event.ts : hour === null ? replayLitTs : null;
      const then = shownTs !== null ? new Date(shownTs * 1000) : null;
      const setting = environment && sceneLight(environment);
      const shown = setting?.sky ?? (then ? skyAtHour(hourOf(then), yardDay ?? dayOfYear(then)) : sky);
      shownDark = shown.night;
      // The yard follows the calendar (#918): today's for the live feeder,
      // and a replay's own day, as it has its own hour. The light takes
      // that day's tint (#921), which in winter is none.
      const day = setting?.day ?? yardDay ?? dayOfYear(then ?? now);
      stage.setSky(seasonSky(shown, day));
      stage.setYardDay(day);
    };
    light();

    // The weather is the real weather (#737): the weather post's retained
    // reading, looked at again on the same beat as the light, so a reading
    // that goes stale stops being shown.
    let current: CurrentWeather | null = null;
    // The demo has no weather post: it snows in the snowy part of the year
    // and is fair in the rest, by the day the yard is shown on (#918).
    const madeUpDay = yardDay ?? dayOfYear(new Date());
    const snowySeason = yardOn(BUILT_IN_SEASONS, madeUpDay).show.has(FEEDER_SNOW);
    const demoWx: WeatherSample = snowySeason ? "snow" : "clear";
    const weather = (changedSeason = false) => {
      const nowS = Math.floor(Date.now() / 1000);
      let w = wx ? sampleWeather(wx) : isDemo ? sampleWeather(demoWx) : sceneWeather(current, nowS);
      // The samples are winter's. Out of the snowy season a made-up day
      // that is not snowing reads the season's own temperature.
      if ((wx || isDemo) && !snowySeason && w.falling !== "snow") {
        w = { ...w, tempF: madeUpTempF(madeUpDay, w.cloud > 0.5 || w.haze > 0.5) };
      }
      if (temp !== null) w = { ...w, tempF: temp };
      if (windMph !== null) w = { ...w, wind: windFromMph(windMph) };
      if (environment) w = sceneConditions(environment, w);
      stage.setWeather(w, changedSeason);
      setTempF(w.tempF);
      const rain = rainLevel(w);
      if (changedSeason) rainEndedAt = -Infinity;
      else if (raining > 0 && rain === 0) rainEndedAt = Date.now();
      raining = rain;
      windRef.current = w.wind;
      const sound = soundRef.current;
      if (sound?.bed) {
        sound.bed.gain.gain.setTargetAtTime(sound.bed.level * bedForWind(w.wind), sound.ctx.currentTime, 2);
      }
    };
    weather();
    const lighting = setInterval(() => {
      light();
      weather();
    }, 30000);
    const tiles = setInterval(refreshPeriods, 60000);

    const ticker = setInterval(() => {
      const nowS = Math.floor(Date.now() / 1000);
      setNow(nowS);
      // Rain, and the roof board's drips after it (#782). `?wx=drips`
      // keeps them at their first rate for as long as the page is open.
      const heard = soundRef.current;
      if (heard && heard.ctx.state === "running" && (heard.rain || raining > 0 || rainEndedAt > 0)) {
        heard.rain ??= new Rain(heard.ctx, heard.master);
        heard.rain.run(TICK_S, raining, wx === "drips" ? 0 : (Date.now() - rainEndedAt) / 1000);
      }
      const gone = expireBirds(live, nowS, presentS);
      if (gone.changes.length) applyLive(gone);
      // For review (?peek=): a bird looks in on the clock, one of those
      // here or, with nobody here, a chickadee.
      if (mode !== "scene" && peekS !== null && !stage.peeking && !covered() && Date.now() - peekedAt >= peekS * 1000) {
        const here = onStage();
        const who = here.length ? here[Math.floor(Math.random() * here.length)].species_sci : "Poecile atricapillus";
        if (stage.peek(who, Math.floor(Math.random() * 2 ** 31), peekEdge ?? undefined)) peekedAt = Date.now();
      }
      // The squirrel came or went since the last tick (#826). Noted before
      // anything asks whether another is due, so the gap counts from now.
      const noted = () => {
        if (critterWas === stage.critterVisiting) return;
        if (critterWas) critterGoneAt = Date.now();
        critterWas = stage.critterVisiting;
        setSquirrel(critterWas);
      };
      noted();
      if (mode === "scene") {
        if (player) {
          const step = player(performance.now() - startedMs, {
            dark: shownDark,
            visiting: stage.critterVisiting,
            groundBirds: stage.groundBirds,
            loaded: stage.critterKinds,
          });
          replayed = step.birds;
          if (step.changes.length) show(step);
          if (step.critter) {
            for (const [i, call] of step.critter.calls.entries()) {
              stage.critterVisit(step.critter.seed + i, call.kind, call.from, call.afterS);
            }
            noted();
          }
        }
      } else if (mode === "replay") {
        const left = expireBirds(replayed, nowS, special ? SPECIAL_PRESENT_S : REPLAY_PRESENT_S);
        if (left.changes.length) {
          replayed = left.birds;
          show(left);
        }
        // The last bird of the replay has gone: back to the feeder itself,
        // once a squirrel that came to it has finished too (#901).
        if (cuesLeft === 0 && replayed.length === 0 && stage.flying === 0 && !stage.critterVisiting) goLive();
      } else if (
        live.length === 0 &&
        !dark &&
        offered.length > 0 &&
        Date.now() - quietSince > quietS * 1000 &&
        // A squirrel on its way up the post is let finish first.
        !stage.critterVisiting
      ) {
        // Nobody for a good while: show the most recent busy spell.
        replay(offered[0]);
      }
      // Asked after the above, so it is asked of whichever is now on show.
      const inReplay = mode === "replay";
      if (
        mode !== "scene" && critterDue({
          nowMs: Date.now(),
          quietSinceMs: quietSince,
          lastGoneMs: critterGoneAt,
          live: !inReplay,
          birds: inReplay ? replayed.length : live.length,
          // A replay goes by the hour it shows (#858), not the viewer's.
          dark: inReplay ? shownDark : dark,
          visiting: stage.critterVisiting,
          groundBirds: stage.groundBirds,
          idleS: critterS ?? CRITTER_IDLE_S,
          gapS: critterS === null ? CRITTER_GAP_S : Math.max(30, critterS),
          // With birds there too (#838): `?squirrel=` shortens this as well.
          busyGapS: critterS === null ? CRITTER_BUSY_GAP_S : Math.max(30, critterS),
          roll: critterS === null ? Math.random() : 0,
          tickS: TICK_S,
          replayAtMs: replayCritterDue,
          replayGapS: critterS === null ? REPLAY_CRITTER_GAP_S : 0,
        })
      ) {
        // By day a squirrel tries its luck at the post (#826): in a quiet
        // spell, and now and then with birds there too (#838). Or a
        // chipmunk comes for the spilled seed, or the two together (#851).
        // A replay has its one at the moment picked for it (#901).
        let came = false;
        for (const call of critterCast(Math.random, stage.critterKinds, critterKind)) {
          if (stage.critterVisit(Math.floor(Math.random() * 2 ** 31), call.kind, call.from, call.afterS)) came = true;
        }
        // Its models still on their way: a replay asks again next tick.
        if (came) replayCritterDue = null;
        noted();
      }
      // A bird heard again while it sings a filler drops it for the new song.
      if (filler && unsung.has(filler.sci) && (due.get(filler.sci) ?? Infinity) <= Date.now()) {
        cutFiller();
        endChat("a real song");
      }
      chatTick();
      // Two voices may overlap, the second starting a beat after the first.
      const singing = stage.singers;
      if (singing > 0 || playing.size > 0) silentSince = Date.now();
      if (singing >= MAX_SINGERS) return;
      if (singing > 0 && Date.now() - lastSongAt < SINGER_STAGGER_MS) return;
      let next: FeederBird | null = null;
      for (const b of onStage()) {
        const at = due.get(b.species_sci);
        if (at === undefined || at > Date.now()) continue;
        if (stage.phaseOf(b.species_sci) !== "perched") continue;
        // In a conversation only a newly heard song breaks in.
        if (chat && !unsung.has(b.species_sci)) continue;
        if (!next || at < (due.get(next.species_sci) ?? 0)) next = b;
      }
      if (next) {
        lastSongAt = Date.now();
        void sing(next);
      } else if (!filling && !chat && Date.now() - silentSince > fillGapMs && fillRoom()) {
        // Too quiet for too long: one of the birds fills in (#775).
        silentSince = Date.now();
        fillGapMs = fillerGapMs(Math.random());
        void fill();
      }
    }, TICK_S * 1000);

    let client: ReturnType<typeof mqtt.connect> | null = null;
    const demoTimers: ReturnType<typeof setTimeout>[] = [];

    function demoEvent(i: number, ts: number, cast: [string, string][] = DEMO_CAST): BirdEvent {
      const [species_sci, species_common] = cast[i % cast.length];
      return {
        ts,
        source: "demo",
        kind: "detection",
        species_sci,
        species_common,
        confidence: 0.9,
        clip: null,
        wind_suspect: false,
        rms: null,
      };
    }

    function runDemo() {
      // ?cast=all walks the whole looks table, to see every generated look
      // in the scene's own light (#727).
      const cast: [string, string][] =
        castAll && LOOK_ENTRIES.length
          ? LOOK_ENTRIES.map((e) => [e.species_sci, e.species_common])
          : groundDemo
            ? GROUND_CAST
            : flyoverDemo
              ? FLY_CAST
              : DEMO_CAST;
      // A made-up day to replay: busy spells from yesterday up to an hour
      // ago, enough of them to turn the pages of the panel (#899).
      const nowS = Math.floor(Date.now() / 1000);
      const earlier: BirdEvent[] = [];
      DEMO_SPELLS.forEach(([hoursAgo, visits], k) => {
        const from = nowS - hoursAgo * 3600;
        for (let v = 0; v < visits; v++) earlier.push(demoEvent(k * 3 + v * 2, Math.floor(from + v * 140)));
      });
      // Two made-up special visitors (#759): an owl heard once in the small
      // hours, and a bird heard for the first time this morning.
      const threeAm = new Date().setHours(3, 12, 0, 0) / 1000;
      const owlTs = threeAm < nowS - 600 ? threeAm : threeAm - 86400;
      demoSpecials = [
        { kind: "rare" as const, sci: "Strix varia", common: "Barred Owl", ts: owlTs, visits: 3 },
        { kind: "new" as const, sci: "Dryocopus pileatus", common: "Pileated Woodpecker", ts: nowS - 2.2 * 3600, visits: 1 },
      ].map((d) => ({
        kind: d.kind,
        visits: d.visits,
        first_ts: d.kind === "new" ? d.ts : nowS - 80 * 86400,
        event: { ...demoEvent(0, Math.floor(d.ts)), species_sci: d.sci, species_common: d.common },
      }));
      remember(earlier);
      setLast({ name: earlier[earlier.length - 1].species_common, ts: earlier[earlier.length - 1].ts });
      let i = 0;
      const arrive = () => {
        if (dead) return;
        hear(demoEvent(i++, Math.floor(Date.now() / 1000), cast), Date.now());
        if (demo !== "busy") return;
        // The conversation demo: two birds, and a third a while later.
        if (chatDemo) {
          if (i < 3) demoTimers.push(setTimeout(arrive, i < 2 ? 6000 : 90000));
          return;
        }
        demoTimers.push(setTimeout(arrive, i < 3 ? 6000 : 9000 + Math.random() * 7000));
      };
      // The quiet demo has one late arrival, to show the live alert.
      demoTimers.push(setTimeout(arrive, demo === "busy" ? 800 : 45000));
    }

    let showcaseTimer: ReturnType<typeof setInterval> | null = null;

    /** The rest of the last day's record (#899). The route gives at most
     * `RECORD_PAGE` detections at a time, newest first, and a busy day has
     * more than that, which used to cost the panel its morning. The older
     * pages are read one after another behind the scene, each adding its
     * tiles as it lands, back to a day ago. */
    async function readOlder(since: number, from: number) {
      let before: number | null = from;
      for (let page = 1; page < RECORD_PAGES_MAX && before !== null; page++) {
        const res = await fetch(`/aviary/recent?since=${since}&before=${before}&limit=${RECORD_PAGE}`, {
          cache: "no-store",
        });
        if (dead || !res.ok) return;
        const body = (await res.json()) as { events?: unknown[] };
        if (dead) return;
        const sent = Array.isArray(body.events) ? body.events : [];
        const rows = sent.map(audioEventFrom).filter((e): e is BirdEvent => e?.kind === "detection");
        remember(rows);
        before = olderCursor(rows, before, sent.length);
      }
    }

    function runLive() {
      // The last day's record: its newest page opens the scene on whoever
      // is already here, and the whole of it is what the tiles are cut from.
      const since = Math.floor(Date.now() / 1000) - 86400;
      fetch(`/aviary/recent?since=${since}&limit=${RECORD_PAGE}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { events: [] }))
        .then((body: { events?: unknown[] }) => {
          if (dead) return;
          const sent = Array.isArray(body.events) ? body.events : [];
          const rows = sent.map(audioEventFrom).filter((e): e is BirdEvent => e?.kind === "detection");
          remember(rows);
          const older = olderCursor(rows, null, sent.length);
          if (older !== null) readOlder(since, older).catch(() => {});
          if (rows.length) {
            const newest = rows.reduce((a, b) => (b.ts > a.ts ? b : a));
            setLast((prev) =>
              prev && prev.ts > newest.ts ? prev : { name: newest.species_common, ts: newest.ts },
            );
          }
          const nowS = Math.floor(Date.now() / 1000);
          // The last bird to pass over in the window keeps its chip (#803).
          const over = rows
            .filter((e) => flyKind(e.species_sci) && nowS - e.ts < presentS)
            .reduce<BirdEvent | null>((a, b) => (a && a.ts > b.ts ? a : b), null);
          if (over) {
            const o: Overhead = { species_sci: over.species_sci, species_common: over.species_common, ts: over.ts, clip: over.clip ?? null };
            setFlown((prev) => (prev && prev.ts > o.ts ? prev : o));
          }
          const here = birdsFromRecent(rows, nowS, presentS);
          // Live arrivals may have beaten the record: they keep their place.
          let step: FeederStep = { birds: live, changes: [] };
          const changes: FeederStep["changes"] = [];
          for (const b of here) {
            if (step.birds.some((x) => x.species_sci === b.species_sci)) continue;
            step = hearBird(step.birds, {
              ts: b.last_heard_ts,
              source: "record",
              kind: "detection",
              species_sci: b.species_sci,
              species_common: b.species_common,
              confidence: 1,
              clip: b.clip,
              wind_suspect: false,
              rms: null,
            });
            changes.push(...step.changes);
          }
          applyLive({ birds: step.birds, changes }, true);
        })
        .catch(() => {});

      client = mqtt.connect(
        busUrl(window.location.hostname, process.env.NEXT_PUBLIC_MERLE_MQTT_WS),
        { reconnectPeriod: 3000 },
      );
      client.on("connect", () => client?.subscribe([AUDIO_EVENTS_TOPIC, WEATHER_CURRENT_TOPIC]));
      // Mandatory: an unhandled mqtt.js "error" throws and wedges reconnect.
      client.on("error", (err) => console.debug("[bus] error", err?.message ?? err));
      client.on("message", (topic, payload) => {
        if (topic === WEATHER_CURRENT_TOPIC) {
          // A stray payload changes nothing: the last good reading stands.
          current = parseCurrent(payload.toString()) ?? current;
          weather();
          return;
        }
        const event = parseAudioEvent(payload.toString());
        if (event?.kind === "detection") hear(event, Date.now());
      });
    }

    // The scene is whole without its thermometer, so it never waits on it.
    stage.loadThermometer().catch((err) => console.debug("[feeder] thermometer", err));
    // The modelled yard (#918, #920). If it does not load whole, the built-in
    // yard stands. The first frame waits for it, but not for long.
    const yard = yardModel ? stage.loadYard().catch((err) => console.debug("[feeder] yard", err)) : Promise.resolve();
    // Nor on the ground birds' models (#794): a turkey walks in when its own has come.
    stage.loadGroundBirds().catch((err) => console.debug("[feeder] ground birds", err));
    // Nor on the birds that fly over (#803).
    stage.loadFliers().catch((err) => console.debug("[feeder] fliers", err));
    // Nor on the squirrel (#826).
    stage.loadCritters().catch((err) => console.debug("[feeder] critters", err));
    stage
      .load()
      .then(() => Promise.race([yard, new Promise((done) => setTimeout(done, YARD_WAIT_MS))]))
      .then(() => {
        if (dead) return;
        setLoaded(true);
        stage.start();
        if (autoScene) scene(null);
        quietSince = Date.now();
        // Before the record, so the first birds on screen can use it. The
        // demo asks too: its birds are made up, but their cards are real.
        loadShowcase();
        showcaseTimer = setInterval(loadShowcase, SHOWCASE_REFRESH_MS);
        if (isDemo) runDemo();
        else runLive();
      })
      .catch((err) => console.error("[feeder] model", err));

    if (debug) {
      (window as unknown as Record<string, unknown>).__feeder = { stage, hear, demoEvent, sounds: { playTick, playClink, playDrip, Rain } };
    }

    return () => {
      dead = true;
      controlsRef.current = null;
      clearTimeout(peekTimer);
      clearInterval(ticker);
      clearInterval(lighting);
      clearInterval(tiles);
      if (showcaseTimer) clearInterval(showcaseTimer);
      if (rosterTimer) clearTimeout(rosterTimer);
      replayTimers.forEach(clearTimeout);
      demoTimers.forEach(clearTimeout);
      watcher.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      client?.end(true);
      for (const source of playing) source.stop();
      stage.dispose();
    };
  }, [autoScene, demo, castAll, presentS, quietS, retroRows, enhanced, hour, yardDay, yardModel, wx, temp, windMph, chatDemo, groundDemo, flyoverDemo, swoopDemo, critterS, critterKind, peekS, peekEdge, debug]);

  function toggleListening() {
    // Browsers only let sound start from a gesture: the graph is built here.
    let sound = soundRef.current;
    if (!sound) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.connect(ctx.destination);
      sound = { ctx, master };
      soundRef.current = sound;
      if (bed > 0) startBed(sound, 0.11 * bed, windRef.current);
    }
    const on = !listening;
    sound.master.gain.setValueAtTime(on ? 1 : 0, sound.ctx.currentTime);
    if (on) {
      // A bird already singing is heard from here on, not from its next song.
      const join = () => controlsRef.current?.joinSongs();
      if (sound.ctx.state === "suspended") void sound.ctx.resume().then(join);
      else join();
    }
    setListening(on);
    try {
      localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    } catch {
      // Not remembered: the first tap turns it on again next time.
    }
  }

  /** The first tap anywhere on the page turns the sound on (#843): browsers
   * only allow sound after one, and the visitor should not have to find the
   * button. Not if they turned it off here before, and not when the tap is
   * the sound button itself, which does its own turning on. A click, since
   * that is what every browser counts as permission to play. */
  function firstTap(e: MouseEvent<HTMLElement>) {
    if (tappedYet.current) return;
    tappedYet.current = true;
    if (listening || soundButton.current?.contains(e.target as Node)) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(SOUND_KEY);
    } catch {
      // No storage: on, as for a first visit.
    }
    if (stored !== "off") toggleListening();
  }

  useEffect(
    () => () => {
      void soundRef.current?.ctx.close();
      soundRef.current = null;
    },
    [],
  );

  function openCard(bird: { sci: string; common: string; over?: Overhead; tour?: boolean }) {
    if (cardRef.current !== bird.sci) bestPressRef.current = { sci: bird.sci, n: 0 };
    cardRef.current = bird.sci;
    setCard(bird);
    // A bird that flew over is not at the feeder to be asked to sing; its
    // saved best songs still play from the card.
    setCardHere(!bird.over);
    setPicking(false);
    controlsRef.current?.focus(bird.sci);
  }

  function closeCard() {
    cardRef.current = null;
    setCard(null);
    controlsRef.current?.focus(null);
  }

  /** A tap on the scene: a bird opens its card, the scenery closes it. */
  function tapScene(e: MouseEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    // The bird looking in at the camera (#850) is in front of everything:
    // a tap on it sends it off, and goes no further.
    if (controlsRef.current?.shooPeek(x, y)) return;
    const bird = controlsRef.current?.pick(x, y);
    if (bird) openCard(bird);
    // The squirrel skitters off from a tap (#839), card or no card.
    else if (controlsRef.current?.shoo(x, y)) return;
    else if (card) closeCard();
    // Not a bird, and no card to put away: the cage swings, the thermometer
    // drops its snow, seed goes over the edge (#769, #770, #771).
    else controlsRef.current?.poke(x, y);
  }

  /** The hand cursor over a bird says it can be tapped. */
  function overScene(e: PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const hot = controlsRef.current?.pick(x, y) || controlsRef.current?.touching(x, y);
    e.currentTarget.style.cursor = hot ? "pointer" : "";
  }

  function singFromCard() {
    if (!card) return;
    // The tap that asks for the song is leave enough to turn the sound on.
    if (!listening) toggleListening();
    // The best recording first; each press after it, the next best (#772).
    const press = bestPressRef.current.sci === card.sci ? bestPressRef.current.n : 0;
    bestPressRef.current = { sci: card.sci, n: press + 1 };
    controlsRef.current?.singBest(card.sci, press);
  }

  function watchLive() {
    closeCard();
    setPicking(false);
    controlsRef.current?.goLive();
  }

  function watch(period: BusyPeriod) {
    closeCard();
    setPicking(false);
    controlsRef.current?.replay(period);
  }

  function watchSpecial(visit: SpecialVisit) {
    closeCard();
    setPicking(false);
    controlsRef.current?.replay(specialPeriod(visit), visit);
  }

  // On a phone, frame the birds between the badge and the open sheet.
  // Hide the covered mode buttons from both sight and keyboard navigation.
  useLayoutEffect(() => {
    const nav = buttonsRef.current;
    const canvas = canvasRef.current;
    const badge = badgeRef.current;
    if (!loaded || !nav || !canvas || !badge) return;
    const measure = () => {
      const sheet = sceneControls?.getBoundingClientRect();
      const view = canvas.getBoundingClientRect();
      const open = sheet && sheet.height > 0 && sheet.bottom >= view.bottom - 1;
      nav.style.visibility = open ? "hidden" : "";
      nav.inert = !!open;
      const px = view.bottom - (open ? sheet.top : nav.getBoundingClientRect().top) + 10;
      // Desktop controls float over the yard without moving the camera.
      const top = sceneBadge?.playing ? badge.getBoundingClientRect().bottom - view.top + 6 : 0;
      floorRef.current = { px, top };
      controlsRef.current?.floor(px, top);
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(nav);
    watcher.observe(canvas);
    watcher.observe(badge);
    if (sceneControls) watcher.observe(sceneControls);
    measure();
    return () => watcher.disconnect();
  }, [loaded, sceneControls, sceneBadge?.playing]);

  // The guided tour (#843): once per browser, when the scene is up.
  useEffect(() => {
    if (!loaded) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(TOUR_KEY);
    } catch {
      // No storage (a locked-down browser): the tour shows each visit.
    }
    if (!tourDue(stored, autoScene || demo !== "off", tourParam)) return;
    // A moment to see the yard before the tour covers some of it.
    const start = setTimeout(() => setTour(0), 900);
    return () => clearTimeout(start);
    // Once, when the page has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const tourMark: TourMark = tour === null ? null : TOUR_STEPS[tour].mark;

  // How many busy spells make a page (#899): as many rows of tiles as the
  // panel has room for without scrolling. Measured when the panel opens and
  // when its room changes, and not on turning a page, so a page holds the
  // same tiles each time it is turned to.
  const noSpells = periods.length === 0;
  const specialTiles = specials.length;
  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!picking || !room) return;
    const fit = () => {
      const sheet = panelRef.current;
      const tiles = tilesRef.current;
      const list = tiles?.firstElementChild;
      const tile = list?.firstElementChild;
      if (!sheet || !tiles || !list || !(tile instanceof HTMLElement)) return;
      const grid = getComputedStyle(list);
      const gap = parseFloat(grid.rowGap) || 0;
      // Everything in the panel that is not a busy spell's tile.
      const rest = sheet.scrollHeight - tiles.offsetHeight;
      const rows = (room.clientHeight - rest + gap) / (tile.offsetHeight + gap);
      setSpellsPer(spellsPerPage(grid.gridTemplateColumns.split(" ").length, rows));
    };
    fit();
    // The room changes with the window, and the tiles with what is on them:
    // a longer list of birds on a spell that has just been read in.
    const watcher = new ResizeObserver(fit);
    watcher.observe(room);
    if (tilesRef.current) watcher.observe(tilesRef.current);
    return () => watcher.disconnect();
  }, [picking, noSpells, specialTiles, tourMark]);

  // The bird step: a cardinal flies in and its card opens; it flies off
  // again when the step is left, however it is left.
  useEffect(() => {
    if (tourMark !== "bird") return;
    const pick = tourBird(roster, (sci) => !groundKind(sci) && !flyKind(sci));
    const bird = controlsRef.current?.guest(pick.sci, pick.common);
    if (!bird) return;
    // Long enough to watch it land first.
    const open = setTimeout(() => openCard({ sci: bird.sci, common: bird.common, tour: bird.visiting }), 1600);
    return () => {
      clearTimeout(open);
      if (cardRef.current === bird.sci) closeCard();
      controlsRef.current?.dismissGuest();
    };
    // Only on entering and leaving the step: the roster filling in later
    // does not send the bird round again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourMark]);

  function startTour() {
    closeCard();
    setPicking(false);
    setTour(0);
  }

  /** The earlier visits open for their own step and close after it. */
  function tourStep(step: number) {
    const showing = TOUR_STEPS[step].mark === "earlier";
    if (showing || tourMark === "earlier") setPicking(showing);
    setTour(step);
  }

  function endTour() {
    if (tourMark === "earlier") setPicking(false);
    setTour(null);
    try {
      localStorage.setItem(TOUR_KEY, TOUR_VERSION);
    } catch {
      // Nowhere to remember it: it shows again next time, which is harmless.
    }
  }

  // Everything a hand touches is at least 48 px tall, in plain words.
  const panel = "rounded-md bg-[rgba(20,30,44,.82)] text-white shadow-lg";
  const button =
    "min-h-12 cursor-pointer rounded-md px-5 font-mono text-base tracking-wide text-white max-[380px]:px-2 sm:text-lg";
  const live = !scenes && replaying === null;
  function openScenes() {
    closeCard();
    setPicking(false);
    setSceneKey((key) => key + 1);
    controlsRef.current?.scene(null);
  }
  function playScene(scene: Scene, pool: SceneBird[]) {
    closeCard();
    controlsRef.current?.scene(scene, pool);
  }
  function previewScene(scene: Scene | null) {
    closeCard();
    controlsRef.current?.scene(scene);
  }
  // The special visitors' colour (#759): the notice strip's gold, with dark
  // words on it. Nothing else on this page wears it.
  const gold = "bg-[#d9a441] text-[#1c1408]";
  // What the tour's step is about glows (#843).
  const glow = (mark: TourMark) => (tourMark === mark ? "feeder-tour-glow" : "");
  // Not while the earlier visits are open: those are what the step is about.
  const pointing = (tourMark === "watch" || tourMark === "scenes") && !picking;
  // The busy spells on show, and the two buttons that turn the page (#899).
  // At either end a button stays where it is, dimmed, and does nothing.
  const spells = pageOf(periods, spellPage, spellsPer);
  const spellPages = Array.from({ length: spells.pages }, (_, i) => pageOf(periods, i, spellsPer).items);
  const turn =
    "min-h-12 flex-1 cursor-pointer rounded-md bg-white/15 px-3 font-mono text-base tracking-wide text-white hover:bg-white/25 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-white/15 sm:flex-none sm:px-5 sm:text-lg";
  function turnSpells(by: 1 | -1) {
    const to = spells.page + by;
    if (to >= 0 && to < spells.pages) setSpellPage(to);
  }
  const arrow = (
    <span
      aria-hidden
      className="feeder-tour-point pointer-events-none absolute -top-12 left-1/2 text-4xl leading-none text-[#f0c468] drop-shadow-[0_2px_3px_rgba(0,0,0,.6)]"
    >
      ▼
    </span>
  );

  return (
    // Above the site's seasonal snowfall (components/Winter.tsx, z-40): this
    // page's weather is the real weather, so its snow is its own.
    <main className="fixed inset-0 z-50 overflow-hidden bg-[#b9d3e6] select-none" onClickCapture={firstTap}>
      <canvas
        ref={canvasRef}
        onClick={tapScene}
        onPointerMove={overScene}
        className="absolute inset-0 block h-full w-full"
      />
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

      {loaded && scenes && (
        <ScenePanel
          key={sceneKey}
          controlsRef={setSceneControls}
          demo={demo !== "off"}
          autoPlay={autoScene && sceneKey === 0}
          hidden={picking || tour !== null || card !== null}
          onPlay={playScene}
          onPreview={previewScene}
        />
      )}

      <div className="absolute top-3 left-3 flex items-center gap-2">
        <Link href="/aviary" className={`${button} ${panel} flex items-center`} aria-label={`Back to ${title}`}>
          {/* A phone's top row also holds ? and the sound (#843). */}
          ← <span className="hidden sm:inline">&nbsp;{title}</span>
          <span className="sm:hidden">&nbsp;Back</span>
        </Link>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-2">
        {/* The tour again, any time (#843). */}
        <button
          type="button"
          onClick={startTour}
          aria-label="Show the guided tour"
          title="Show the guided tour"
          className={`${panel} ${glow("help")} flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-full font-display text-2xl leading-none`}
        >
          ?
        </button>
        <button
          ref={soundButton}
          type="button"
          onClick={toggleListening}
          aria-pressed={listening}
          className={`${button} ${panel} ${glow("sound")} ${listening ? "bg-[rgba(34,110,78,.92)]" : ""}`}
        >
          {listening ? "Sound is on" : "Turn sound on"}
        </button>
      </div>

      {/* Which mode is on screen, in words. */}
      {loaded && (
        <div className={`pointer-events-none absolute inset-x-0 top-[4.75rem] flex flex-col items-center gap-3 px-3 ${scenes ? "md:top-3" : featured ? "lg:top-3" : "sm:top-3"}`}>
          <p
            ref={badgeRef}
            className={`rounded-md px-3 py-2 text-center font-mono text-base tracking-normal shadow-lg sm:px-4 sm:text-lg sm:tracking-wide ${scenes ? `flex min-h-12 items-center justify-center bg-[#2b5a8a] text-white max-md:w-full md:max-lg:-translate-x-6 md:max-lg:text-base md:max-lg:tracking-normal ${!sceneBadge.playing ? "max-md:hidden" : ""}` : live ? "bg-[rgba(34,110,78,.92)] text-white" : featured ? `${gold} font-semibold` : "bg-[rgba(150,92,20,.94)] text-white"}`}
            role="status"
          >
            {sceneBadge?.text ?? (replaying === null
              ? `${demo === "off" ? "Live" : "Live (demo)"}: ${nowText(now)}${tempF === null ? "" : `, ${readingText(tempF)}`}`
              : featured
                ? `★ ${specialLabel(featured.kind)}: ${featured.event.species_common}, ${specialWhen(featured.event.ts, now)}`
                : `Replay: ${periodTitle(replaying, now)}`)}
          </p>
          {/* The last bird to pass over (#803), for five minutes: a tap opens
              its card, which can send it over again. */}
          {live && flown && now - flown.ts < presentS && !card && (
            <button
              type="button"
              onClick={() => openCard({ sci: flown.species_sci, common: flown.species_common, over: flown })}
              className={`${panel} pointer-events-auto min-h-12 cursor-pointer px-4 py-2 text-center font-mono text-base tracking-normal sm:text-lg sm:tracking-wide`}
            >
              Flew over: <span className="font-semibold">{flown.species_common}</span>, {clockText(flown.ts)}
            </button>
          )}
          {!live && arrival && (
            <div
              key={arrival.id}
              className={`${panel} pointer-events-auto flex flex-wrap items-center justify-center gap-3 px-4 py-3 ${scenes ? "z-[12] lg:ml-64" : ""}`}
              style={{ animation: `feeder-alert-out ${ARRIVAL_FADE_MS}ms ease-in ${scenes ? ARRIVAL_SHOW_MS - ARRIVAL_FADE_MS : ARRIVAL_SHOW_MS}ms forwards` }}
              role="alert"
            >
              <p className="font-display text-xl sm:text-2xl">A {arrival.name} just arrived!</p>
              <button type="button" onClick={watchLive} className={`${button} bg-[rgba(34,110,78,1)]`}>
                Watch live
              </button>
              <button
                type="button"
                onClick={() => setArrival(null)}
                aria-label="Close"
                className="min-h-12 min-w-12 cursor-pointer rounded-md bg-white/15 text-2xl leading-none text-white hover:bg-white/25"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {loaded && live && liveCount === 0 && !picking && !squirrel && tour === null && (
        <div className="pointer-events-none absolute inset-x-0 bottom-36 flex justify-center px-3 sm:bottom-24">
          <div className={`${panel} flex max-w-2xl flex-col items-center gap-2 px-6 py-4 text-center`}>
            <p className="font-display text-3xl sm:text-4xl">
              {night ? "The feeder is asleep" : "Nothing in the yard right now"}
            </p>
            <p className="font-mono text-base text-white/85 sm:text-lg">
              {night && visitsToday > 0
                ? `${visitsToday} ${visitsToday === 1 ? "visit" : "visits"} today.`
                : last
                  ? `Last heard: ${last.name}, ${agoText(now - last.ts)}.`
                  : "Waiting for the first bird."}
              {specials.length > 0
                ? ` Tap Earlier visits to watch ${specials.length === 1 ? "a special visitor" : "the special visitors"}.`
                : periods.length > 0 && " Tap Earlier visits to watch a busy spell."}
            </p>
          </div>
        </div>
      )}

      {/* The tour's step about the two buttons (#843): the rest of the page
          dims, so the buttons and the panel above them are what is lit. */}
      {pointing && <div aria-hidden className="pointer-events-none absolute inset-0 z-[15] bg-[rgba(10,16,24,.62)]" />}

      {/* The bottom row stays visible while choosing a mode. */}
      {loaded && (
        <nav
          ref={buttonsRef}
          className={`pointer-events-none [&>button]:pointer-events-auto absolute inset-x-0 bottom-4 flex justify-center gap-2 px-2 max-sm:[&>button]:px-2 max-sm:[&>button]:leading-tight max-sm:[&>button]:tracking-normal sm:gap-3 sm:px-3 ${scenes ? "lg:max-[1100px]:pl-24" : ""} ${pointing ? "z-[16]" : ""}`}
          aria-label="What to watch"
        >
          <button
            type="button"
            onClick={watchLive}
            aria-pressed={live}
            className={`${button} ${glow("watch")} relative ${live ? "bg-[rgba(34,110,78,.95)] ring-2 ring-white" : panel}`}
          >
            {tourMark === "watch" && pointing && arrow}
            Live now
          </button>
          <button
            type="button"
            onClick={() => { if (scenes) closeCard(); setPicking((p) => !p); }}
            aria-expanded={picking}
            aria-pressed={replaying !== null}
            className={`${button} ${glow("watch")} relative flex items-center gap-2 ${replaying === null ? panel : "bg-[rgba(150,92,20,.95)] ring-2 ring-white"}`}
          >
            {tourMark === "watch" && pointing && arrow}
            <span>Earlier visits</span>
            {specials.length > 0 && (
              <span className={`${gold} rounded-full px-2 py-0.5 text-base leading-none font-semibold`}>
                ★<span className="sr-only"> A special visitor is waiting</span>
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={openScenes}
            aria-pressed={scenes}
            className={`${button} ${glow("scenes")} relative ${scenes ? "bg-[#2b5a8a] ring-2 ring-white" : panel}`}
          >
            {tourMark === "scenes" && arrow}
            My scenes
          </button>
        </nav>
      )}

      {picking && (
        // The room the panel may take, from under the top buttons down to
        // the two big ones. The panel sits at the bottom of it and grows
        // upward; a tap beside or above the panel still reaches the scene.
        <div
          ref={roomRef}
          className={`pointer-events-none absolute inset-x-3 bottom-20 flex flex-col justify-end ${tourMark === "earlier" ? "top-[17rem] sm:top-[14rem]" : "top-20"}`}
        >
        <section
          ref={panelRef}
          className={`${panel} pointer-events-auto mx-auto max-h-full w-full max-w-3xl overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.35)_transparent]`}
          aria-label="Earlier visits"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl sm:text-3xl">Earlier visits</h2>
            <button type="button" onClick={() => setPicking(false)} className={`${button} bg-white/15`}>
              Close
            </button>
          </div>
          {specials.length > 0 && (
            <div className="mb-5">
              <h3 className="mb-1 font-display text-xl text-[#f0c468] sm:text-2xl">★ Special visitors</h3>
              <p className="mb-3 font-mono text-base text-white/80">Rare and new birds. Pick one to watch it fly in.</p>
              <ul className="grid auto-rows-fr gap-3 sm:grid-cols-2">
                {specials.map((v) => {
                  const sci = v.event.species_sci;
                  return (
                    <li key={`${v.kind}:${sci}`} className="flex">
                      <button
                        type="button"
                        onClick={() => watchSpecial(v)}
                        className="flex min-h-28 w-full cursor-pointer items-stretch overflow-hidden rounded-md border-2 border-[#d9a441] bg-[rgba(217,164,65,.16)] text-left hover:bg-[rgba(217,164,65,.28)]"
                      >
                        {roster[sci]?.image_file && (
                          // eslint-disable-next-line @next/next/no-img-element -- the portrait route owns thumbs and caching (#495)
                          <img
                            src={portraitUrl(sci, { thumb: true, v: roster[sci].image_v })}
                            alt=""
                            className="w-24 shrink-0 object-cover object-top sm:w-28"
                          />
                        )}
                        <span className="flex min-w-0 flex-col items-start gap-1 p-3">
                          <span className={`${gold} rounded-sm px-2 py-0.5 font-mono text-sm font-semibold tracking-wide uppercase`}>
                            ★ {specialLabel(v.kind)}
                          </span>
                          <span className="font-display text-xl sm:text-2xl">{v.event.species_common}</span>
                          <span className="font-mono text-base">{specialWhen(v.event.ts, now)}</span>
                          <span className="font-mono text-sm text-white/80">{specialReason(v)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {periods.length === 0 ? (
            <p className="font-mono text-base sm:text-lg">{specials.length > 0 ? "No busy spells in the last day yet." : "No visits in the last day yet."}</p>
          ) : (
            <>
              {/* The last day's busy spells, a page at a time (#899): the
                  newest first, and "Earlier" turns back through the day. */}
              <div className="relative mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:min-h-12">
                <h3 className="font-display text-xl sm:text-2xl">Busy spells</h3>
                {spells.pages > 1 && (
                  <nav aria-label="More busy spells" className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
                    <button
                      type="button"
                      onClick={() => turnSpells(-1)}
                      aria-disabled={spells.page === 0}
                      className={turn}
                    >
                      <span aria-hidden>← </span>Later
                    </button>
                    {/* On a phone the count sits on the heading's line, so
                        the two buttons share the whole row between them. */}
                    <p
                      className="shrink-0 font-mono text-base max-sm:absolute max-sm:top-0.5 max-sm:right-0 sm:px-1"
                      aria-live="polite"
                    >
                      Page {spells.page + 1} of {spells.pages}
                    </p>
                    <button
                      type="button"
                      onClick={() => turnSpells(1)}
                      aria-disabled={spells.page === spells.pages - 1}
                      className={turn}
                    >
                      Earlier<span aria-hidden> →</span>
                    </button>
                  </nav>
                )}
              </div>
              <p className="mb-3 font-mono text-base text-white/80">Pick a busy spell to watch it again.</p>
              {/* Every page is laid out, one over another, and only the one
                  turned to is seen: the panel is as tall as its tallest page
                  and every tile as tall as the tallest tile of the day, so
                  the buttons above stay where they are from page to page.
                  A short last page keeps its empty places for the same
                  reason. */}
              <div ref={tilesRef} className="grid">
                {spellPages.map((items, i) => (
                  <ul
                    key={i}
                    className={`col-start-1 row-start-1 grid auto-rows-fr gap-3 sm:grid-cols-2 ${i === spells.page ? "" : "invisible"}`}
                    aria-hidden={i !== spells.page}
                  >
                    {items.map((p) => (
                      <li key={p.start} className="@container flex">
                        <button
                          type="button"
                          onClick={() => watch(p)}
                          className="flex min-h-24 w-full cursor-pointer flex-col items-start gap-1 rounded-md bg-white/12 p-4 text-left hover:bg-white/20"
                        >
                          {/* Sized to the tile, so the longest title there is,
                              "Yesterday, 11:36 AM to 12:15 PM", stays on one
                              line: every tile is as tall as the tallest of the
                              day, and one wrapped title costs every row. */}
                          <span className="font-display text-xl sm:text-[length:clamp(1.25rem,calc((100cqi_-_2rem)*0.065),1.5rem)] sm:leading-8">
                            {periodTitle(p, now)}
                          </span>
                          <span className="font-mono text-base">
                            {p.events.length} {p.events.length === 1 ? "visit" : "visits"}, {p.species.length}{" "}
                            {p.species.length === 1 ? "kind of bird" : "kinds of bird"}
                          </span>
                          <span className="font-mono text-sm text-white/80">{periodBirds(p)}</span>
                        </button>
                      </li>
                    ))}
                    {spells.pages > 1 &&
                      Array.from({ length: spellsPer - items.length }, (_, k) => <li key={`empty-${k}`} aria-hidden />)}
                  </ul>
                ))}
              </div>
            </>
          )}
        </section>
        </div>
      )}

      {debug && clipNote && (
        <p className="absolute bottom-20 left-2 font-mono text-[10px] text-[#22344a]">{clipNote}</p>
      )}

      {card && (
        <FeederCard
          species_sci={card.sci}
          species_common={card.common}
          entry={roster[card.sci] ?? null}
          here={cardHere}
          lastHeard={
            card.over
              ? `Flew over ${agoText(Math.max(0, now - card.over.ts))}`
              : cardHere && !card.tour
              ? "Here now"
              : roster[card.sci]?.last_ts
                ? agoText(Math.max(0, now - (roster[card.sci].last_ts ?? now)))
                : null
          }
          onSong={singFromCard}
          onFlyAgain={card.over ? () => controlsRef.current?.flyAgain(card.over!) : undefined}
          onClose={closeCard}
        />
      )}

      {tour !== null && <FeederTour step={tour} onStep={tourStep} onClose={endTour} />}
    </main>
  );
}
