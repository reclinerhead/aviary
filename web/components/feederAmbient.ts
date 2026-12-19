// The feeder's small sounds (#782): rain and its drips, the suet cage's
// chain, and the tick of a beak or a falling seed. All made here from
// noise and sine waves, like the wind, so there is no file to ship. How
// loud and how often is lib/feederAmbient.ts's business; this file only
// makes the sound. Everything is quiet by design: under the birds.
import { countIn, dripsPerS, patterPerS } from "@/lib/feederAmbient";

export type TickKind = "seed" | "peck" | "suet" | "lens";

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Three seconds of white noise, made once per audio context. */
function noise(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noises.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, buffer);
  }
  return buffer;
}

function panned(ctx: BaseAudioContext, out: AudioNode, pan: number): AudioNode {
  const panner = ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  panner.connect(out);
  return panner;
}

/** A short burst of noise through a narrow filter: the body of every tick
 * and raindrop. */
function burst(
  ctx: BaseAudioContext,
  out: AudioNode,
  at: number,
  hz: number,
  q: number,
  peak: number,
  lastS: number,
  pan: number,
): void {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = hz;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + lastS);
  source.connect(filter).connect(gain).connect(panned(ctx, out, pan));
  source.start(at, Math.random() * 2.5, lastS + 0.02);
}

/** A beak on a seed, a beak in the suet, a seed knocked off the shelf, or
 * a beak on the camera's glass (#850): right at the ear, so a little
 * louder and with a knock under the tick. */
export function playTick(
  ctx: BaseAudioContext,
  out: AudioNode,
  kind: TickKind,
  pan: number,
  at = ctx.currentTime + 0.01,
): void {
  const vary = 0.85 + Math.random() * 0.3;
  if (kind === "suet") burst(ctx, out, at, 850 * vary, 3, 0.5, 0.05, pan);
  else if (kind === "peck") burst(ctx, out, at, 2300 * vary, 5, 0.4, 0.028, pan);
  else if (kind === "lens") {
    burst(ctx, out, at, 2700 * vary, 6, 0.7, 0.03, pan);
    burst(ctx, out, at, 520 * vary, 2.5, 0.55, 0.06, pan);
  }
  else {
    // A seed skitters: two ticks, the second fainter.
    burst(ctx, out, at, 3300 * vary, 4, 0.45, 0.03, pan);
    burst(ctx, out, at + 0.07 + Math.random() * 0.05, 3900 * vary, 4, 0.22, 0.025, pan);
  }
}

/** One link of chain touching another: a few high partials that do not
 * line up, dying away quickly. */
function chime(ctx: BaseAudioContext, out: AudioNode, at: number, base: number, peak: number): void {
  const partials = [
    { ratio: 1, level: 1, lastS: 0.22 },
    { ratio: 1.52, level: 0.6, lastS: 0.16 },
    { ratio: 2.41, level: 0.4, lastS: 0.1 },
    { ratio: 3.37, level: 0.25, lastS: 0.07 },
  ];
  for (const p of partials) {
    const tone = ctx.createOscillator();
    tone.type = "sine";
    tone.frequency.value = base * p.ratio;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak * p.level, at + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + p.lastS);
    tone.connect(gain).connect(out);
    tone.start(at);
    tone.stop(at + p.lastS + 0.02);
  }
}

/** The suet cage's chain, `level` 0 to 1: a clink and a fainter answer. */
export function playClink(
  ctx: BaseAudioContext,
  out: AudioNode,
  level: number,
  pan: number,
  at = ctx.currentTime + 0.01,
): void {
  const to = panned(ctx, out, pan);
  const base = 2300 * (0.94 + Math.random() * 0.12);
  chime(ctx, to, at, base, 0.048 * level);
  chime(ctx, to, at + 0.06 + Math.random() * 0.06, base * 1.19, 0.024 * level);
}

/** A drop off the roof board: a short note that bends upward. */
export function playDrip(
  ctx: BaseAudioContext,
  out: AudioNode,
  pan: number,
  at = ctx.currentTime + 0.01,
): void {
  const tone = ctx.createOscillator();
  tone.type = "sine";
  const from = 650 + Math.random() * 500;
  tone.frequency.setValueAtTime(from, at);
  tone.frequency.exponentialRampToValueAtTime(from * 1.7, at + 0.045);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.03 + Math.random() * 0.02, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  tone.connect(gain).connect(panned(ctx, out, pan));
  tone.start(at);
  tone.stop(at + 0.12);
}

/** The rain itself: a steady hiss, made the first time it rains, and
 * single drops over it, some of them on the roof board. The page calls
 * `run()` on its own beat, so there is no timer here to forget. */
export class Rain {
  private hiss: GainNode | null = null;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode,
  ) {}

  /** The next `dtS` seconds: `level` is the rain, 0 to 1, and `sinceS`
   * how long ago it stopped (negative: it has not rained). */
  run(dtS: number, level: number, sinceS: number): void {
    const { ctx, out } = this;
    if (level > 0 && !this.hiss) {
      const source = ctx.createBufferSource();
      source.buffer = noise(ctx);
      source.loop = true;
      const high = ctx.createBiquadFilter();
      high.type = "highpass";
      high.frequency.value = 1300;
      const low = ctx.createBiquadFilter();
      low.type = "lowpass";
      low.frequency.value = 6500;
      const hiss = ctx.createGain();
      hiss.gain.value = 0;
      source.connect(high).connect(low).connect(hiss).connect(out);
      source.start();
      this.hiss = hiss;
    }
    // Rain comes on and eases off over a few seconds, never at a step.
    this.hiss?.gain.setTargetAtTime(0.05 * level, ctx.currentTime, 1.5);
    const now = ctx.currentTime + 0.02;
    for (let i = countIn(patterPerS(level), dtS, Math.random()); i > 0; i--) {
      const at = now + Math.random() * dtS;
      const pan = Math.random() * 1.6 - 0.8;
      // One drop in five lands on the roof board: lower and a little longer.
      if (Math.random() < 0.2) burst(ctx, out, at, 500 + Math.random() * 400, 2.5, 0.22 * level, 0.05, pan * 0.3);
      else burst(ctx, out, at, 2200 + Math.random() * 2800, 1.8, (0.1 + Math.random() * 0.14) * level, 0.022, pan);
    }
    if (level <= 0) {
      for (let i = countIn(dripsPerS(sinceS), dtS, Math.random()); i > 0; i--) {
        playDrip(ctx, out, Math.random() * 0.5 - 0.25, now + Math.random() * dtS);
      }
    }
  }
}
