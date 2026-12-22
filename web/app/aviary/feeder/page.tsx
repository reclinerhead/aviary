import type { Metadata } from "next";
import { FeederScene } from "@/components/FeederScene";
import { stationBrandingFromEnv } from "@/lib/aviary";
import { PRESENT_S, QUIET_BEFORE_REPLAY_S } from "@/lib/feeder";
import { WEATHER_SAMPLES, type WeatherSample } from "@/lib/feederWeather";
import { CRITTER_IDLE_S } from "@/lib/feederCritter";
import { yardDayIn } from "@/lib/feederYard";

// The feeder scene (#725): a simulated live view of the feeder, full
// screen, and replays of the day's busy spells for when it is quiet (#728).
// The Aviary's "feeder" tab points here. three.js is imported only under
// this route, so no other page's bundle carries it.
//
//   /aviary/feeder             the live scene
//   /aviary/feeder?demo=1      a made-up cast, no bus and no clips
//   /aviary/feeder?demo=quiet  the same with an empty feeder, earlier visits
//                              to replay, and one live arrival after 45 s
//   ?scene=1                  open My scenes and play a surprise
//   ?quiet=<seconds>           how long an empty feeder waits before it
//                              replays the latest busy spell by itself
//   ?demo=1&cast=all           the demo walks every species with a look
//   /aviary/feeder/looks       every look beside its portrait, as a sheet
//   ?present=<seconds>         how long a bird stays after it was last heard
//   ?retro=<rows>              draw at that many rows, scaled up unsmoothed
//   ?enh=1                     prefer each clip's enhanced sibling
//   ?bed=<percent>             the ambient bed's level; 100 is default, 0 off
//   ?hour=<0-24>               light the scene for that clock hour (16.5 is half past four)
//   ?season=<name>             show the yard, and reckon the sun, for winter, spring,
//                              summer or fall (#918); ?day=<1-365> for any day of
//                              the year. Otherwise the yard follows the calendar
//   ?yard=0                    draw the built-in yard in place of the modelled one
//                              (public/models/yard.glb and yard-seasons.json)
//   ?wx=<name>                 made-up weather instead of the real conditions: clear,
//                              cloudy, snow, blizzard, rain, storm or fog
//   ?temp=<degrees F>          show this temperature on the thermometer
//   ?wind=<mph>                blow this wind instead of the real one: the suet
//                              cage swings with it, hard from 10 mph (#806)
//   ?chat=1                    every song by two or three settled birds starts a
//                              conversation (#788); with ?demo=1 two birds come
//                              and stay, and a third joins them after 90 s
//   ?ground=1                  with ?demo=1: a turkey, a pheasant and a duck
//                              among the cast, walking in to feed on the
//                              ground (#794, #799)
//   ?flyover=1                 with ?demo=1: hawks, geese, a heron, swallows and
//                              more cross the sky over the feeder (#803)
//   ?swoop=1                   every pass that can come down close past the
//                              camera does (#905), rather than one now and
//                              then: ?demo=1&flyover=1&swoop=1
//   ?squirrel=<seconds>        how long the live feeder must be empty before a
//                              squirrel comes to try the post (#826); 120 by
//                              default. ?demo=quiet&squirrel=5 shows one soon.
//                              It also puts one in every replay, that many
//                              seconds in (#901)
//   ?critter=<kind>            which animal comes when one is due (#851):
//                              squirrel, chipmunk or both. Otherwise either,
//                              and now and then the two together
//   ?peek=<seconds>            a bird looks in at the camera this often (#850),
//                              rather than once in a long while after one
//                              leaves over the viewer's head. ?peekedge=left
//                              or right says which side it comes in from
//   ?tour=1                    show the guided tour (#843) now; ?tour=0 never.
//                              Otherwise it opens once per browser, and not
//                              by itself in the demo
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

function critterKindIn(raw: string | undefined): "squirrel" | "chipmunk" | "both" | null {
  return raw === "squirrel" || raw === "chipmunk" || raw === "both" ? raw : null;
}

function peekEdgeIn(raw: string | undefined): "left" | "right" | null {
  return raw === "left" || raw === "right" ? raw : null;
}

function hourIn(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 && n <= 24 ? n : null;
}

function weatherIn(raw: string | undefined): WeatherSample | null {
  return (WEATHER_SAMPLES as readonly string[]).includes(raw ?? "") ? (raw as WeatherSample) : null;
}

function tempIn(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= -80 && n <= 140 ? n : null;
}

function windIn(raw: string | undefined): number | null {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 && n <= 120 ? n : null;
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
  const demo = one("demo") === "1" ? "busy" : one("demo") === "quiet" ? "quiet" : "off";
  const chat = one("chat") === "1";
  return (
    <FeederScene
      title={title}
      demo={demo}
      autoScene={one("scene") === "1"}
      castAll={one("cast") === "all"}
      // The demo turns its cast over quickly, so leaving is on show too.
      // The conversation demo keeps its few birds for ten minutes.
      presentS={numberIn(one("present"), demo === "off" ? PRESENT_S : chat ? 600 : 45, 5, 3600)}
      quietS={numberIn(one("quiet"), QUIET_BEFORE_REPLAY_S, 5, 86400)}
      retroRows={one("retro") === undefined ? 0 : numberIn(one("retro"), 270, 120, 720)}
      enhanced={one("enh") === "1"}
      bed={numberIn(one("bed"), 100, 0, 400) / 100}
      hour={hourIn(one("hour"))}
      yardDay={yardDayIn(one("day"), one("season"))}
      yardModel={one("yard") === "1" ? true : one("yard") === "0" ? false : undefined}
      wx={weatherIn(one("wx"))}
      temp={tempIn(one("temp"))}
      windMph={windIn(one("wind"))}
      chatDemo={chat}
      groundDemo={one("ground") === "1"}
      flyoverDemo={one("flyover") === "1"}
      swoopDemo={one("swoop") === "1"}
      critterS={one("squirrel") === undefined ? null : numberIn(one("squirrel"), CRITTER_IDLE_S, 1, 3600)}
      critterKind={critterKindIn(one("critter"))}
      peekS={one("peek") === undefined ? null : numberIn(one("peek"), 20, 1, 3600)}
      peekEdge={peekEdgeIn(one("peekedge"))}
      tourParam={one("tour") ?? null}
      debug={one("debug") === "1"}
    />
  );
}
