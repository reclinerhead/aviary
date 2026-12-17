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
import { useEffect, useRef, useState } from "react";
// The browser build, for the reason lib/mqtt.browser.d.ts records.
import mqtt from "mqtt/dist/mqtt.esm";
import { clipUrl, enhancedClipUrl } from "@/lib/aviary";
import {
  AUDIO_EVENTS_TOPIC,
  audioEventFrom,
  busUrl,
  parseAudioEvent,
  type BirdEvent,
} from "@/lib/bus";
import {
  MAX_SINGERS,
  SINGER_STAGGER_MS,
  bandEnvelope,
  beakTrack,
  birdsFromRecent,
  clipGainCurve,
  clipRetryAt,
  demoSong,
  expireBirds,
  hearBird,
  perchLayout,
  perchPan,
  type FeederBird,
  type FeederStep,
} from "@/lib/feeder";
import { dayOfYear, skyAt, skyAtHour } from "@/lib/feederSky";
import { LOOK_ENTRIES } from "@/lib/feederSpecies";
import { FeederStage, type Song } from "./feederStage";

export type FeederSceneProps = {
  title: string;
  /** Seconds a bird stays after it was last heard. */
  presentS: number;
  /** No bus and no clips: a made-up cast with made-up songs. */
  demo: boolean;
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
};

type Sound = { ctx: AudioContext; master: GainNode };

/** The sound of the yard, always there while the sound is on: a low wind
 * that swells and settles, under a thin layer of air. Generated here, so
 * there is no file to ship. Its job is continuity: a clip's own background
 * arrives into something rather than into silence. */
function startBed(sound: Sound, level: number): void {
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
  out.gain.linearRampToValueAtTime(level, ctx.currentTime + 2.5);
  out.connect(master);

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

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function voiceFrom(samples: Float32Array, sampleRate: number, best: boolean): Voice {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const track = beakTrack(bandEnvelope(samples, sampleRate));
  return {
    samples,
    sampleRate,
    track,
    curve: clipGainCurve(track),
    best,
    durationS: samples.length / sampleRate,
    // Yard clips are quiet; bring the loudest moment up to a common level.
    gain: peak > 0 ? Math.min(8, Math.max(1, 0.6 / peak)) : 1,
  };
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
  presentS,
  demo,
  castAll = false,
  retroRows,
  enhanced,
  bed,
  hour,
  debug,
}: FeederSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const soundRef = useRef<Sound | null>(null);
  const [listening, setListening] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [count, setCount] = useState(0);
  const [last, setLast] = useState<LastHeard | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [clipNote, setClipNote] = useState("");

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    if (!canvas || !labels) return;
    const view = canvas;
    let dead = false;
    let birds: FeederBird[] = [];
    /** When each bird next wants to sing, ms. Infinity: it is busy. */
    const due = new Map<string, number>();
    /** When each clip's event reached this page, ms: the retry's zero. */
    const received = new Map<string, number>();
    const voices = new Map<string, Promise<Voice | null>>();
    const playing = new Set<AudioBufferSourceNode>();
    let lastSongAt = 0;
    const encore = () => (demo ? 9000 + Math.random() * 9000 : 40000 + Math.random() * 50000);

    const stage = new FeederStage(
      canvas,
      labels,
      {
        // Landing, and the end of each song. A bird sings on landing and
        // then again now and then for as long as it stays: the bus sends
        // one event per visit, and a silent feeder is a dull one.
        onPerched: (sci) => {
          due.set(sci, Date.now() + (due.has(sci) ? encore() : 500));
        },
        onGone: (sci) => {
          if (!birds.some((b) => b.species_sci === sci)) due.delete(sci);
        },
      },
      retroRows,
    );
    const fit = () => stage.resize(canvas.clientWidth, canvas.clientHeight);
    const watcher = new ResizeObserver(fit);
    watcher.observe(canvas);
    fit();

    function apply(step: FeederStep, stagger = 0) {
      birds = step.birds;
      let n = 0;
      for (const change of step.changes) {
        if (change.kind === "arrive") {
          due.delete(change.bird.species_sci);
          stage.arrive(change.bird, stagger * n++);
        } else if (change.kind === "heard") {
          stage.heard(change.bird);
          // A new visit has a new clip: sing it as soon as the bird is free.
          due.set(change.bird.species_sci, Date.now());
        } else {
          stage.leave(change.species_sci);
        }
      }
      setCount(birds.length);
    }

    function hear(event: BirdEvent, at: number) {
      if (event.clip && !received.has(event.clip)) received.set(event.clip, at);
      setLast((prev) =>
        prev && prev.ts > event.ts ? prev : { name: event.species_common, ts: event.ts },
      );
      apply(hearBird(birds, event));
    }

    /** The clip's bytes, decoded. A live event's clip is asked for on the
     * retry schedule (Earl writes it a few seconds after publishing); a
     * clip from the record is either there or pruned, so it is asked once. */
    async function fetchVoice(rel: string): Promise<Voice | null> {
      const since = received.get(rel);
      const urls = [enhanced ? enhancedClipUrl(rel) : null, clipUrl(rel)].filter(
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
      const key = demo ? `demo:${bird.species_sci}` : bird.clip;
      if (!key) return Promise.resolve(null);
      let voice = voices.get(key);
      if (!voice) {
        voice = demo
          ? Promise.resolve(voiceFrom(demoSong(22050, seedOf(bird.species_sci)), 22050, true))
          : fetchVoice(key);
        voices.set(key, voice);
      }
      return voice;
    }

    /** Earl writes a cleaned-up copy of each clip a few minutes after the
     * visit. A bird that sang the raw clip on landing looks for that copy
     * before each encore and sings it once it exists. */
    const sung = new Set<string>();
    const looking = new Set<string>();
    function findBest(rel: string, voice: Voice) {
      const encore = sung.has(rel);
      sung.add(rel);
      if (!encore || voice.best || looking.has(rel)) return;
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

    async function sing(bird: FeederBird) {
      const sci = bird.species_sci;
      due.set(sci, Infinity);
      const voice = await voiceOf(bird);
      if (dead || !birds.some((b) => b.species_sci === sci)) return;
      if (!voice) {
        // No clip for this visit. The bird sits quietly; a later visit may have one.
        return;
      }
      if (stage.phaseOf(sci) !== "perched" || stage.singers >= MAX_SINGERS) {
        due.set(sci, Date.now() + 1500);
        return;
      }
      if (!demo && bird.clip) findBest(bird.clip, voice);
      let song: Song;
      const sound = soundRef.current;
      if (sound && sound.ctx.state === "running") {
        const buffer = sound.ctx.createBuffer(1, voice.samples.length, voice.sampleRate);
        buffer.getChannelData(0).set(voice.samples);
        const source = sound.ctx.createBufferSource();
        source.buffer = buffer;
        const gain = sound.ctx.createGain();
        const t0 = sound.ctx.currentTime + 0.05;
        // Up for the notes, down between them, faded at both ends.
        gain.gain.setValueAtTime(0, sound.ctx.currentTime);
        gain.gain.setValueCurveAtTime(
          voice.curve.map((v) => v * voice.gain),
          t0,
          voice.durationS,
        );
        // Each bird is heard from where it sits.
        const pan = sound.ctx.createStereoPanner();
        pan.pan.value = perchPan(
          perchLayout(view.clientWidth / Math.max(1, view.clientHeight)),
          bird.perch,
        );
        source.connect(gain).connect(pan).connect(sound.master);
        source.start(t0);
        playing.add(source);
        source.onended = () => playing.delete(source);
        // The audio's own clock: the beak cannot drift from the sound.
        song = { track: voice.track, durationS: voice.durationS, clock: () => sound.ctx.currentTime - t0 };
      } else {
        // Sound off: the bird still sings, silently, on the page's clock.
        const t0 = performance.now();
        song = { track: voice.track, durationS: voice.durationS, clock: () => (performance.now() - t0) / 1000 };
      }
      if (!stage.sing(sci, song)) due.set(sci, Date.now() + 1500);
    }

    // The light follows the viewer's clock: golden mornings, blue dusk.
    const light = () =>
      stage.setSky(hour === null ? skyAt(new Date()) : skyAtHour(hour, dayOfYear(new Date())));
    light();
    const lighting = setInterval(light, 30000);

    const ticker = setInterval(() => {
      const nowS = Math.floor(Date.now() / 1000);
      setNow(nowS);
      const gone = expireBirds(birds, nowS, presentS);
      if (gone.changes.length) apply(gone);
      // Two voices may overlap, the second starting a beat after the first.
      const singing = stage.singers;
      if (singing >= MAX_SINGERS) return;
      if (singing > 0 && Date.now() - lastSongAt < SINGER_STAGGER_MS) return;
      let next: FeederBird | null = null;
      for (const b of birds) {
        const at = due.get(b.species_sci);
        if (at === undefined || at > Date.now()) continue;
        if (stage.phaseOf(b.species_sci) !== "perched") continue;
        if (!next || at < (due.get(next.species_sci) ?? 0)) next = b;
      }
      if (next) {
        lastSongAt = Date.now();
        void sing(next);
      }
    }, 400);

    let client: ReturnType<typeof mqtt.connect> | null = null;
    const demoTimers: ReturnType<typeof setTimeout>[] = [];

    function runDemo() {
      // ?cast=all walks the whole looks table, to see every generated look
      // in the scene's own light (#727).
      const cast: [string, string][] =
        castAll && LOOK_ENTRIES.length
          ? LOOK_ENTRIES.map((e) => [e.species_sci, e.species_common])
          : DEMO_CAST;
      let i = 0;
      const arrive = () => {
        if (dead) return;
        const [species_sci, species_common] = cast[i++ % cast.length];
        hear(
          {
            ts: Math.floor(Date.now() / 1000),
            source: "demo",
            kind: "detection",
            species_sci,
            species_common,
            confidence: 0.9,
            clip: null,
            wind_suspect: false,
            rms: null,
          },
          Date.now(),
        );
        demoTimers.push(setTimeout(arrive, i < 3 ? 6000 : 9000 + Math.random() * 7000));
      };
      demoTimers.push(setTimeout(arrive, 800));
    }

    function runLive() {
      // The scene opens on whoever is already here: the recent record,
      // cut to the presence window, arriving as a flock.
      fetch("/aviary/recent?limit=60", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { events: [] }))
        .then((body: { events?: unknown[] }) => {
          if (dead) return;
          const rows = (Array.isArray(body.events) ? body.events : [])
            .map(audioEventFrom)
            .filter((e): e is BirdEvent => e?.kind === "detection");
          if (rows.length) {
            const newest = rows.reduce((a, b) => (b.ts > a.ts ? b : a));
            setLast((prev) =>
              prev && prev.ts > newest.ts ? prev : { name: newest.species_common, ts: newest.ts },
            );
          }
          const nowS = Math.floor(Date.now() / 1000);
          const here = birdsFromRecent(rows, nowS, presentS);
          // Live arrivals may have beaten the record: they keep their place.
          let step: FeederStep = { birds, changes: [] };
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
          apply({ birds: step.birds, changes }, 0.8);
        })
        .catch(() => {});

      client = mqtt.connect(
        busUrl(window.location.hostname, process.env.NEXT_PUBLIC_MERLE_MQTT_WS),
        { reconnectPeriod: 3000 },
      );
      client.on("connect", () => client?.subscribe(AUDIO_EVENTS_TOPIC));
      // Mandatory: an unhandled mqtt.js "error" throws and wedges reconnect.
      client.on("error", (err) => console.debug("[bus] error", err?.message ?? err));
      client.on("message", (_topic, payload) => {
        const event = parseAudioEvent(payload.toString());
        if (event?.kind === "detection") hear(event, Date.now());
      });
    }

    stage
      .load()
      .then(() => {
        if (dead) return;
        setLoaded(true);
        stage.start();
        if (demo) runDemo();
        else runLive();
      })
      .catch((err) => console.error("[feeder] model", err));

    if (debug) {
      (window as unknown as Record<string, unknown>).__feeder = { stage, hear };
    }

    return () => {
      dead = true;
      clearInterval(ticker);
      clearInterval(lighting);
      demoTimers.forEach(clearTimeout);
      watcher.disconnect();
      client?.end(true);
      for (const source of playing) source.stop();
      stage.dispose();
    };
  }, [demo, castAll, presentS, retroRows, enhanced, hour, debug]);

  function toggleListening() {
    // Browsers only let sound start from a gesture: the graph is built here.
    let sound = soundRef.current;
    if (!sound) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.connect(ctx.destination);
      sound = { ctx, master };
      soundRef.current = sound;
      if (bed > 0) startBed(sound, 0.11 * bed);
    }
    const on = !listening;
    sound.master.gain.setValueAtTime(on ? 1 : 0, sound.ctx.currentTime);
    if (on && sound.ctx.state === "suspended") void sound.ctx.resume();
    setListening(on);
  }

  useEffect(
    () => () => {
      void soundRef.current?.ctx.close();
      soundRef.current = null;
    },
    [],
  );

  const chip =
    "rounded-sm bg-[rgba(24,34,48,.62)] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-white sm:text-xs";

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#b9d3e6] select-none">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" />

      <div className="absolute top-3 left-3 flex items-center gap-2">
        <Link href="/aviary" className={chip} aria-label={`Back to ${title}`}>
          ← {title}
        </Link>
        {demo && <span className={chip}>demo</span>}
      </div>

      <button
        type="button"
        onClick={toggleListening}
        aria-pressed={listening}
        className={`${chip} absolute top-3 right-3 cursor-pointer ${listening ? "bg-[rgba(34,96,70,.8)]" : ""}`}
      >
        {listening ? "Sound on" : "Listen"}
      </button>

      {loaded && count === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[12%] flex flex-col items-center gap-2 px-6 text-center">
          <p className="font-display text-3xl text-[#22344a] sm:text-5xl">
            Quiet at the feeder
          </p>
          {last && (
            <p className="font-mono text-xs tracking-[0.1em] text-[#3a5068] uppercase sm:text-sm">
              Last heard: {last.name}, {agoText(now - last.ts)}
            </p>
          )}
        </div>
      )}

      {debug && clipNote && (
        <p className="absolute bottom-2 left-2 font-mono text-[10px] text-[#22344a]">{clipNote}</p>
      )}
    </main>
  );
}
