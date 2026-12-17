import type { Metadata } from "next";
import { FeederScene } from "@/components/FeederScene";
import { stationBrandingFromEnv } from "@/lib/aviary";
import { PRESENT_S, QUIET_BEFORE_REPLAY_S } from "@/lib/feeder";

// The feeder scene (#725): a simulated live view of the feeder, full
// screen, and replays of the day's busy spells for when it is quiet (#728).
// The Aviary's "feeder" tab points here. three.js is imported only under
// this route, so no other page's bundle carries it.
//
//   /aviary/feeder             the live scene
//   /aviary/feeder?demo=1      a made-up cast, no bus and no clips
//   /aviary/feeder?demo=quiet  the same with an empty feeder, earlier visits
//                              to replay, and one live arrival after 45 s
//   /aviary/feeder?cast=<page> the species table six at a time, seated and
//                              staying: the review sheet for new looks (#727)
//   ?quiet=<seconds>           how long an empty feeder waits before it
//                              replays the latest busy spell by itself
//   ?present=<seconds>         how long a bird stays after it was last heard
//   ?retro=<rows>              draw at that many rows, scaled up unsmoothed
//   ?enh=1                     prefer each clip's enhanced sibling
//   ?bed=<percent>             the ambient bed's level; 100 is default, 0 off
//   ?hour=<0-24>               light the scene for that clock hour (16.5 is half past four)
//   ?debug=1                   show the clip timing
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { title } = stationBrandingFromEnv();
  return {
    title: `At the Feeder — ${title}`,
    description: "Who is at the feeder right now.",
    robots: { index: false },
  };
}

function numberIn(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

function hourIn(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 && n <= 24 ? n : null;
}

export default async function FeederPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = await searchParams;
  const one = (key: string) => {
    const v = q[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const { title } = stationBrandingFromEnv();
  const cast = numberIn(one("cast"), 0, 0, 999);
  const demo = cast ? "cast" : one("demo") === "1" ? "busy" : one("demo") === "quiet" ? "quiet" : "off";
  return (
    <FeederScene
      title={title}
      demo={demo}
      cast={cast}
      // The demo turns its cast over quickly, so leaving is on show too.
      presentS={numberIn(one("present"), demo === "off" ? PRESENT_S : demo === "cast" ? 3600 : 45, 5, 3600)}
      quietS={numberIn(one("quiet"), QUIET_BEFORE_REPLAY_S, 5, 86400)}
      retroRows={one("retro") === undefined ? 0 : numberIn(one("retro"), 270, 120, 720)}
      enhanced={one("enh") === "1"}
      bed={numberIn(one("bed"), 100, 0, 400) / 100}
      hour={hourIn(one("hour"))}
      debug={one("debug") === "1"}
    />
  );
}
