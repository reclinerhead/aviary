// The winter layer (#723): slow snow over the page and a small lit tree line
// in the masthead, December 1 through January 6 (lib/season.ts). Decoration
// only: every piece is fixed or absolutely positioned and ignores the
// pointer, so nothing on the page moves or stops answering a tap. The
// classes and keyframes live in app/globals.css beside the seasonal inks.

/** Where the firs stand on the drift. */
const GROUND = 66;

type Fir = {
  body: string;
  snow: string;
  top: number;
  lights: { x: string; y: string; berry: boolean }[];
};

/** One fir: a stack of `tiers` boughs, `h` tall and `w` to each side at the
 * foot, with snow lying along the upper edge of every bough. `lit` strings
 * a sagging row of lights across each tier. */
function fir(x: number, h: number, w: number, tiers: number, lit = false): Fir {
  const top = GROUND - h;
  const trunk = 3;
  const tier = (h - trunk) / tiers;
  const reach = (i: number) => w * (0.34 + (0.66 * (i + 1)) / tiers);
  const right: [number, number][] = [];
  const left: [number, number][] = [];
  const lights: Fir["lights"] = [];
  let snow = "";
  let px = 0;
  let py = top;
  for (let i = 0; i < tiers; i++) {
    const y = top + (i + 1) * tier;
    const wi = reach(i);
    right.push([x + wi, y]);
    left.push([x - wi, y]);
    snow += `M${(x - px - (wi - px) * 0.25).toFixed(1)} ${(py + (y - py) * 0.25).toFixed(1)}L${(x - wi + 0.6).toFixed(1)} ${(y - 0.6).toFixed(1)}`;
    snow += `M${(x + px + (wi - px) * 0.45).toFixed(1)} ${(py + (y - py) * 0.45).toFixed(1)}L${(x + wi - 0.6).toFixed(1)} ${(y - 0.6).toFixed(1)}`;
    if (i < tiers - 1) {
      px = wi * 0.46;
      py = y - tier * 0.1;
      right.push([x + px, py]);
      left.push([x - px, py]);
    }
    if (lit) {
      const span = wi * 0.66;
      const count = i + 2;
      for (let j = 0; j < count; j++) {
        const t = j / (count - 1);
        lights.push({
          x: (x - span + 2 * span * t).toFixed(1),
          y: (y - tier * 0.34 + Math.sin(t * Math.PI) * tier * 0.2 + (t - 0.5) * 2.2).toFixed(1),
          berry: lights.length % 4 === 2,
        });
      }
    }
  }
  const foot = GROUND - trunk;
  const outline: [number, number][] = [
    [x, top],
    ...right,
    [x + 1.4, foot],
    [x + 1.4, GROUND],
    [x - 1.4, GROUND],
    [x - 1.4, foot],
    ...left.reverse(),
  ];
  const body = `M${outline.map(([px, py]) => `${px.toFixed(1)} ${py.toFixed(1)}`).join("L")}Z`;
  return { body, snow, top, lights };
}

// The stand, left to right; the far firs are the darker ones. The tall firs
// keep to the middle so the masthead lamp's column, above the right end,
// stays clear.
const FAR = [fir(22, 24, 9, 3), fir(88, 22, 9, 3), fir(196, 18, 7, 3), fir(228, 30, 11, 3), fir(352, 22, 8, 3)];
const PERCH = fir(322, 36, 12, 4);
const NEAR = [fir(52, 34, 12, 4), fir(150, 28, 10, 3), PERCH, fir(396, 34, 12, 4)];
const LIT_X = 268;
const LIT = fir(LIT_X, 50, 18, 5, true);
const STAR_Y = LIT.top - 3.5;
const STAR = `M${LIT_X} ${STAR_Y - 5}L${LIT_X + 1.2} ${STAR_Y - 1.2}L${LIT_X + 5} ${STAR_Y}L${LIT_X + 1.2} ${STAR_Y + 1.2}L${LIT_X} ${STAR_Y + 5}L${LIT_X - 1.2} ${STAR_Y + 1.2}L${LIT_X - 5} ${STAR_Y}L${LIT_X - 1.2} ${STAR_Y - 1.2}Z`;
const DRIFT = "M0 66C40 61 70 64 110 62C160 59.5 200 63.5 250 61.5C300 59.5 340 63 380 61C400 60 412 61.5 420 62";

function Fir({ tree, far = false }: { tree: Fir; far?: boolean }) {
  return (
    <>
      <path d={tree.body} className={`stroke-linebright ${far ? "fill-panel" : "fill-panel2"}`} strokeLinejoin="round" />
      <path d={tree.snow} className="fill-none stroke-ink/60" strokeWidth="1.5" strokeLinecap="round" />
    </>
  );
}

/** A wrapped box on the drift, `w` by `h`, with a ribbon and a bow. */
function Present({ x, w, h, box, ribbon }: { x: number; w: number; h: number; box: string; ribbon: string }) {
  const y = GROUND - h;
  const mid = x + w / 2;
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="0.8" className={`stroke-bg/55 ${box}`} strokeWidth="0.6" />
      <path d={`M${mid} ${y}v${h}M${x} ${y + h * 0.45}h${w}`} className={ribbon} strokeWidth="1.3" />
      <path d={`M${mid} ${y}c-3.2 -3.4 -4.6 .2 0 0c4.6 .2 3.2 -3.4 0 0`} className={`fill-none ${ribbon}`} strokeWidth="1.1" strokeLinecap="round" />
    </>
  );
}

/** The masthead's tree line. `wide` stands on the tab rule from `lg` up;
 * `small` is a crop around the lit tree for the masthead's top-right corner
 * below that. Both are in the markup all year and shown by CSS only while
 * the root layout has put `data-season="winter"` on `<html>`, which is why
 * no page has to pass the season down. */
export function WinterScene({ size }: { size: "wide" | "small" }) {
  return (
    <svg
      viewBox={size === "wide" ? "0 0 420 66" : "230 4 180 62"}
      className={
        size === "wide"
          ? "winter-scene winter-scene-wide pointer-events-none absolute right-0 bottom-0 -z-10 h-[66px] w-[420px]"
          : "winter-scene winter-scene-small pointer-events-none absolute -top-[22px] right-0 -z-10 h-11 w-32"
      }
      aria-hidden="true"
    >
      {FAR.map((t) => (
        <Fir key={t.body} tree={t} far />
      ))}
      {NEAR.map((t) => (
        <Fir key={t.body} tree={t} />
      ))}
      <Fir tree={LIT} />
      {/* Each light is its dot and a wider, fainter one for the glow, and
          so is the star (#740). The glow was a drop-shadow filter, which
          the browser redrew for every light on every frame of the blink. */}
      <g className="winter-lights">
        {LIT.lights.map((l) => (
          <g key={`${l.x} ${l.y}`} fill="currentColor" className={l.berry ? "text-berry" : "text-candle"}>
            <circle cx={l.x} cy={l.y} r="2.7" opacity="0.28" />
            <circle cx={l.x} cy={l.y} r="1.25" />
          </g>
        ))}
      </g>
      <g className="winter-star fill-candle">
        <circle cx={LIT_X} cy={STAR_Y} r="4.6" opacity="0.22" />
        <path d={STAR} />
      </g>
      <Present x={281} w={10} h={8} box="fill-berry" ribbon="stroke-ink" />
      <Present x={292.5} w={7} h={11} box="fill-ink/85" ribbon="stroke-berry" />
      <Present x={247} w={8} h={6} box="fill-linebright" ribbon="stroke-candle" />
      {/* A cardinal on the fir beside the lit one: the yard's own winter bird. */}
      <g transform={`translate(322 ${PERCH.top - 3.2})`}>
        <path d="M-3.4 2.2L-8.2 6.4L-6.6 6.9L-2.2 3.4Z" className="fill-berry/85" />
        <ellipse cx="-0.6" cy="0.9" rx="4.3" ry="2.9" transform="rotate(-24)" className="fill-berry" />
        <circle cx="2.7" cy="-2.2" r="2.25" className="fill-berry" />
        <path d="M1.2 -3.4L1.6 -7.2L3.9 -3.9Z" className="fill-berry" />
        <path d="M4.2 -2.9L6.9 -1.7L4.3 -0.9Z" className="fill-candle" />
        <path d="M3.5 -2.9L4.9 -2.3L4.4 -0.7L3.3 -1.2Z" className="fill-bg" />
      </g>
      <path d={`${DRIFT}V66H0Z`} className="fill-ink/15" />
      <path d={DRIFT} className="fill-none stroke-ink/50" strokeLinecap="round" />
    </svg>
  );
}

/** One flake: where it crosses the screen, how long the fall takes, how far
 * it drifts sideways on the way down, and how far into the fall it starts. */
type Flake = { depth: "far" | "mid" | "near"; left: string; fall: string; drift: string; at: string; rest: string };

/** The sky, drawn once when the module loads from a seeded generator, so the
 * server and the browser hold the same numbers and no flake jumps at
 * hydration. The three depths are dealt in turn (five far, three mid, two
 * near in every ten), so any leading run of the list is the same mix: that
 * is what lets globals.css thin the fall on a narrow screen with
 * `:nth-child`. Speeds are the old sheets' on a phone-tall screen, each
 * flake a little off its neighbors so no two fall in step. */
const FLAKES: Flake[] = (() => {
  let seed = 723;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const deal = ["far", "mid", "far", "near", "far", "mid", "far", "near", "far", "mid"] as const;
  const pace = { far: [104, 30, 26], mid: [68, 20, 38], near: [44, 14, 52] } as const;
  return Array.from({ length: 110 }, (_, i) => {
    const depth = deal[i % deal.length];
    const [fall, spread, drift] = pace[depth];
    const seconds = fall + rnd() * spread;
    const phase = rnd();
    return {
      depth,
      left: `${(rnd() * 100).toFixed(2)}%`,
      fall: `${seconds.toFixed(1)}s`,
      drift: `${((rnd() * 2 - 1) * drift).toFixed(0)}px`,
      at: `-${(phase * seconds).toFixed(1)}s`,
      rest: `${(phase * 100).toFixed(1)}%`,
    };
  });
})();

/** The snowfall (#723, redrawn by #740): each flake its own few pixels,
 * falling the height of the screen and starting over. The first version was
 * three sheets of flakes, each larger than the screen; a phone had to hold
 * all three and blend them over the page on every frame of a scroll, and
 * the scroll stuttered. A flake is one box with one animation, the fall
 * and its sideways drift together: a separate sway on an inner box was
 * measured waking the page's main thread several times a second, and the
 * fall alone does not. The root layout renders it only in season. */
export function WinterSnow() {
  return (
    <div className="snow-sky pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className={`snow-flake snow-${f.depth}`}
          style={{
            left: f.left,
            animationDuration: f.fall,
            animationDelay: f.at,
            ["--snow-drift" as string]: f.drift,
            ["--snow-rest" as string]: f.rest,
          }}
        />
      ))}
    </div>
  );
}
