// Is this clip fit to play at the feeder (#735)? A yard recording sometimes
// carries the neighbourhood with it, and one sound in particular spoils a
// feeder full of birdsong: a vehicle's backup alarm. This file hears it.
//
// A BACKUP ALARM IS A STEADY TONE, PULSED LIKE A CLOCK. Measured on orchid's
// clips: a pure tone near 1,050 Hz or 1,450 Hz (the two alarms that work
// behind the house), on for about half a second, about once a second, its
// pitch not moving at all. Birds whistle, but not like that: a whistled
// note slides in pitch, or its notes come at uneven intervals, or it sits
// well above 2 kHz. So the test is all three at once -- narrow in pitch,
// between 800 and 2,000 Hz, and at least three pulses at an even beat.
//
// Pure, and run once per clip when it is decoded, on a copy brought down to
// 8 kHz: a few milliseconds, so nothing waits on it.

import { biquad } from "./feeder";

/** The rate the search runs at. The alarm sits under 2 kHz. */
const RATE_HZ = 8000;
const FFT = 512;
const HOP = 128;
/** Where a backup alarm's tone lies. */
export const BEEP_LOW_HZ = 800;
export const BEEP_HIGH_HZ = 2000;
/** A frame holds the tone when its bin stands this far above the bins a
 * little to each side (a pure tone, not a noise burst)... */
const TONAL_RATIO = 8;
/** ...and this far above that bin's own quiet level in the clip. */
const OVER_FLOOR = 6;
/** One pulse lasts between these, seconds. */
const PULSE_MIN_S = 0.12;
const PULSE_MAX_S = 1.2;
/** Pulses come this far apart, start to start, seconds... */
const BEAT_MIN_S = 0.4;
const BEAT_MAX_S = 2.0;
/** ...and that evenly: the spread of the gaps over their mean. */
const BEAT_SPREAD = 0.2;
export const BEEP_MIN_PULSES = 3;

export type Beeper = {
  /** How many pulses were found, 0 when there is no alarm. */
  pulses: number;
  /** The tone's pitch, Hz. */
  hz: number;
};

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** The clip brought down to about 8 kHz, low-passed first so that song
 * above the search band cannot fold down into it. */
function downsample(samples: Float32Array, sampleRate: number): { x: Float32Array; rate: number } {
  const step = Math.max(1, Math.round(sampleRate / RATE_HZ));
  if (step === 1) return { x: samples, rate: sampleRate };
  const cut = (sampleRate / step) * 0.4;
  const low = biquad(biquad(biquad(samples, sampleRate, "lowpass", cut), sampleRate, "lowpass", cut), sampleRate, "lowpass", cut);
  const x = new Float32Array(Math.floor(low.length / step));
  for (let i = 0; i < x.length; i++) x[i] = low[i * step];
  return { x, rate: sampleRate / step };
}

/** The tone's level when the alarm is off: the lower quartile, since an
 * alarm may be sounding for half the clip or more. */
function quietLevel(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  return sorted.length ? sorted[Math.floor(sorted.length / 4)] : 0;
}

/** Look for a backup alarm in a clip. `pulses` is 0 when there is none. */
export function findBeeper(samples: Float32Array, sampleRate: number): Beeper {
  const none: Beeper = { pulses: 0, hz: 0 };
  const { x, rate } = downsample(samples, sampleRate);
  const frames = Math.floor((x.length - FFT) / HOP) + 1;
  if (frames < 8) return none;
  const binHz = rate / FFT;
  const lo = Math.max(9, Math.ceil(BEEP_LOW_HZ / binHz));
  const hi = Math.min(FFT / 2 - 9, Math.floor(BEEP_HIGH_HZ / binHz));
  if (hi <= lo) return none;
  // Power for the bins the search reads: lo-9 .. hi+9, frame by frame.
  const first = lo - 9;
  const width = hi + 9 - first + 1;
  const power = new Float64Array(frames * width);
  const window = new Float64Array(FFT);
  for (let i = 0; i < FFT; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FFT; i++) {
      re[i] = x[f * HOP + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < width; k++) {
      const b = first + k;
      power[f * width + k] = re[b] * re[b] + im[b] * im[b] + 1e-18;
    }
  }
  const at = (f: number, bin: number) => power[f * width + (bin - first)];
  const frameS = HOP / rate;
  let best = none;
  const level = new Float64Array(frames);
  for (let bin = lo; bin <= hi; bin++) {
    for (let f = 0; f < frames; f++) level[f] = at(f, bin - 1) + at(f, bin) + at(f, bin + 1);
    const floor = quietLevel(level);
    // Runs of frames that hold the tone.
    const starts: number[] = [];
    let run = -1;
    for (let f = 0; f <= frames; f++) {
      let on = false;
      if (f < frames) {
        let side = 0;
        for (let d = 4; d <= 8; d++) side += at(f, bin - d) + at(f, bin + d);
        on = level[f] > (side / 10) * 3 * TONAL_RATIO && level[f] > floor * OVER_FLOOR;
      }
      if (on && run < 0) run = f;
      if (!on && run >= 0) {
        const lengthS = (f - run) * frameS;
        if (lengthS >= PULSE_MIN_S && lengthS <= PULSE_MAX_S) starts.push(run * frameS);
        run = -1;
      }
    }
    if (starts.length < BEEP_MIN_PULSES || starts.length <= best.pulses) continue;
    const gaps = starts.slice(1).map((s, i) => s - starts[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const spread = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) / mean;
    const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    if (middle < BEAT_MIN_S || middle > BEAT_MAX_S || spread >= BEAT_SPREAD) continue;
    best = { pulses: starts.length, hz: bin * binHz };
  }
  return best;
}

/** Why a clip should not be played as it is, or null when it is fine.
 * "beeper": a backup alarm is in it. "faint": no song could be found in it
 * to follow (the bird is buried, or was never close), which is what `sings`
 * says: the beak track's own finding. */
export type ClipFault = "beeper" | "faint" | null;

export function clipFault(samples: Float32Array, sampleRate: number, sings: boolean): ClipFault {
  if (findBeeper(samples, sampleRate).pulses >= BEEP_MIN_PULSES) return "beeper";
  return sings ? null : "faint";
}

/** Which clip a bird sings (#735). The visit's own when it is fine. When it
 * is not, the first of the species' best clips that is fine. With none of
 * those: a faint clip is still the bird that is here, so it plays; a clip
 * with an alarm in it does not, and the bird sits quietly instead. Returns
 * the index into `best`, "own", or "silent". */
export function chooseClip(own: ClipFault, best: ClipFault[]): number | "own" | "silent" {
  if (own === null) return "own";
  const i = best.findIndex((fault) => fault === null);
  if (i >= 0) return i;
  return own === "beeper" ? "silent" : "own";
}

/** The order a species' saved best clips play in from its card (#772):
 * their own order, first to third, leaving out any with a backup alarm in
 * it and any that could not be fetched ("missing"). A faint one is played
 * only when none of them is clean. Returns indexes into `best`. */
export function bestOrder(best: (ClipFault | "missing")[]): number[] {
  const of = (want: ClipFault) => best.map((f, i) => (f === want ? i : -1)).filter((i) => i >= 0);
  const clean = of(null);
  return clean.length ? clean : of("faint");
}
