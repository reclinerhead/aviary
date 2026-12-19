// The soft wing flutter as the species page's bird flies in (#874).
//
// A browser plays no sound on a page nobody has clicked, tapped or typed
// on. A visitor who reaches a species page by a link inside the site has
// just done that (the page is the same document), so the flutter can
// play; one who opens the page cold (a bookmark, a shared link, a reload)
// has not, and the bird comes in silently. Nothing here ever asks for a
// gesture or waits for one.
//
// The sound is made, not fetched: a puff of filtered noise per wingbeat
// (`flutterBeats`). Todd's rule: subtle, it must not startle anyone. So
// it is far quieter than a recording, each puff swells in over 20 ms with
// no click, and it does not follow the page's gain slider (which goes to
// 8x for faint clips). It is silent where the visitor turned the
// feeder's sound off.

import { SOUND_KEY } from "./feederTour";
import { flutterBeats } from "./speciesBird";

/** The loudest puff, as a share of full scale before the filters. What
 * comes out peaks near -33 dB, where a recording peaks near 0: barely
 * audible, as Todd asked after hearing it at 0.15 ("about 50% less").
 * The one number to turn if it is too shy or too bold. */
export const FLUTTER_PEAK = 0.06;
/** After this long with no gesture the context is put to sleep, so an
 * open tab does not hold the sound card awake. */
const SLEEP_AFTER_MS = 20_000;

let ctx: AudioContext | null = null;
let sleep: ReturnType<typeof setTimeout> | undefined;

function restSoon(): void {
  clearTimeout(sleep);
  sleep = setTimeout(() => void ctx?.suspend().catch(() => {}), SLEEP_AFTER_MS);
}

/** Call inside a click or key press, anywhere in the app: the one moment
 * a browser lets a page's sound be switched on. Makes nothing audible. */
export function unlockFlutter(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    restSoon();
  } catch {
    // No sound on this device: the bird flies in silently.
  }
}

/** Play the flutter for a flight of `durationS` seconds, if the browser
 * will let it and the visitor has not turned the feeder's sound off.
 * True if it is playing. */
export function playFlutter(durationS: number): boolean {
  if (!ctx || ctx.state !== "running") return false;
  try {
    if (localStorage.getItem(SOUND_KEY) === "off") return false;
  } catch {
    // No storage: as for a first visit.
  }
  try {
    const rate = ctx.sampleRate;
    const noise = ctx.createBuffer(1, Math.ceil(rate * (durationS + 0.1)), rate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    // Feathers on air: a broad band round 900 Hz, nothing bright.
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 900;
    band.Q.value = 0.8;
    const soft = ctx.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 2600;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + 0.02;
    gain.gain.setValueAtTime(0, t0);
    for (const beat of flutterBeats(durationS)) {
      const at = t0 + beat.at;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(FLUTTER_PEAK * beat.gain, at + 0.02);
      gain.gain.linearRampToValueAtTime(0, at + 0.085);
    }
    source.connect(band).connect(soft).connect(gain).connect(ctx.destination);
    source.start(t0);
    source.stop(t0 + durationS + 0.05);
    restSoon();
    return true;
  } catch {
    return false;
  }
}
