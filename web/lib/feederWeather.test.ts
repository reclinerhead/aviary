import { describe, expect, it } from "vitest";
import { skyAtHour } from "./feederSky";
import {
  FAIR,
  WEATHER_SAMPLES,
  bedForWind,
  cageBuffet,
  cageSwayDeg,
  columnHeight,
  discThrough,
  isFreezing,
  readingText,
  sampleWeather,
  sceneWeather,
  skyUnder,
  visibility,
  windFromMph,
  type ThermometerScale,
} from "./feederWeather";
import { SWING_MAX, swingStep } from "./feeder";
import { STALE_AFTER_S, parseCurrent, type CurrentWeather } from "./weather";

const NOW = 1_800_000_000;

/** A reading as the weather post publishes it, through the page's own parser. */
function reading(fields: Record<string, unknown>): CurrentWeather {
  const current = parseCurrent(JSON.stringify({ ts: NOW - 60, temp_f: 28, wind_mph: 4, ...fields }));
  if (!current) throw new Error("bad fixture");
  return current;
}

describe("sceneWeather", () => {
  it("is fair weather with no reading, and with a stale one", () => {
    expect(sceneWeather(null, NOW)).toEqual(FAIR);
    const old = reading({ ts: NOW - STALE_AFTER_S - 1, condition: "Snow", description: "heavy snow" });
    expect(sceneWeather(old, NOW)).toEqual(FAIR);
    // Still fresh at the limit.
    const edge = reading({ ts: NOW - STALE_AFTER_S, condition: "Snow", description: "snow" });
    expect(sceneWeather(edge, NOW).falling).toBe("snow");
  });

  it("snows by how hard it is snowing", () => {
    const light = sceneWeather(reading({ condition: "Snow", description: "light snow" }), NOW);
    const plain = sceneWeather(reading({ condition: "Snow", description: "snow" }), NOW);
    const heavy = sceneWeather(reading({ condition: "Snow", description: "heavy snow" }), NOW);
    expect([light.falling, plain.falling, heavy.falling]).toEqual(["snow", "snow", "snow"]);
    expect(light.amount).toBeLessThan(plain.amount);
    expect(plain.amount).toBeLessThan(heavy.amount);
    expect(heavy.amount).toBe(1);
    expect(plain.cloud).toBe(1);
  });

  it("rains for rain, drizzle and thunderstorms", () => {
    expect(sceneWeather(reading({ condition: "Rain", description: "moderate rain" }), NOW).falling).toBe("rain");
    const drizzle = sceneWeather(reading({ condition: "Drizzle", description: "drizzle" }), NOW);
    expect(drizzle.falling).toBe("rain");
    expect(drizzle.amount).toBeLessThan(0.3);
    const storm = sceneWeather(reading({ condition: "Thunderstorm", description: "thunderstorm" }), NOW);
    expect(storm.falling).toBe("rain");
    expect(storm.amount).toBeGreaterThan(0.6);
  });

  it("believes the yard's own rain gauge over the forecast service", () => {
    const w = sceneWeather(
      reading({ condition: "Clouds", description: "broken clouds", raining: 1, rain_rate_inhr: 0.4 }),
      NOW,
    );
    expect(w.falling).toBe("rain");
    expect(w.amount).toBe(1);
    expect(w.cloud).toBeGreaterThanOrEqual(0.9);
    // The gauge feels only liquid: it never turns snow into rain.
    const snow = sceneWeather(reading({ condition: "Snow", description: "snow", raining: 1 }), NOW);
    expect(snow.falling).toBe("snow");
    // A gauge that is not raining changes nothing.
    const dry = sceneWeather(reading({ condition: "Clear", description: "clear sky", raining: 0 }), NOW);
    expect(dry.falling).toBe("none");
  });

  it("clouds over by how much cloud there is", () => {
    const cover = (description: string) =>
      sceneWeather(reading({ condition: "Clouds", description }), NOW).cloud;
    expect(sceneWeather(reading({ condition: "Clear", description: "clear sky" }), NOW).cloud).toBe(0);
    expect(cover("few clouds")).toBeLessThan(cover("scattered clouds"));
    expect(cover("scattered clouds")).toBeLessThan(cover("broken clouds"));
    expect(cover("broken clouds")).toBeLessThan(cover("overcast clouds"));
    expect(cover("overcast clouds")).toBe(1);
  });

  it("hazes for fog and mist, fog the thicker", () => {
    const fog = sceneWeather(reading({ condition: "Fog", description: "fog" }), NOW);
    const mist = sceneWeather(reading({ condition: "Mist", description: "mist" }), NOW);
    expect(fog.haze).toBeGreaterThan(mist.haze);
    expect(mist.haze).toBeGreaterThan(0);
    expect(fog.falling).toBe("none");
  });

  it("blows by the wind and its gusts, toward the lee side", () => {
    const calm = sceneWeather(reading({ wind_mph: 0 }), NOW);
    const gale = sceneWeather(reading({ wind_mph: 45 }), NOW);
    const gusty = sceneWeather(reading({ wind_mph: 3, wind_gust_mph: 30 }), NOW);
    expect(calm.wind).toBe(0);
    expect(gale.wind).toBe(1);
    expect(gusty.wind).toBeGreaterThan(0.5);
    // A west wind blows to the viewer's right, an east wind to the left.
    expect(sceneWeather(reading({ wind_deg: 270 }), NOW).windAcross).toBeCloseTo(1);
    expect(sceneWeather(reading({ wind_deg: 90 }), NOW).windAcross).toBeCloseTo(-1);
    // A north wind still leans a little: never dead straight down.
    expect(Math.abs(sceneWeather(reading({ wind_deg: 0 }), NOW).windAcross)).toBeGreaterThanOrEqual(0.2);
  });

  it("carries the temperature, or says there is none", () => {
    expect(sceneWeather(reading({ temp_f: 17.6 }), NOW).tempF).toBe(17.6);
    expect(sceneWeather(reading({ temp_f: null }), NOW).tempF).toBeNull();
  });

  it("reads a payload from before any of these fields existed", () => {
    const bare = parseCurrent(JSON.stringify({ ts: NOW }));
    expect(sceneWeather(bare, NOW)).toEqual({ ...FAIR, windAcross: 1 });
  });
});

describe("skyUnder", () => {
  const hours = [0, 7.6, 9, 13, 16.6, 17.4, 22];

  it("leaves clear weather exactly as the clock lit it", () => {
    for (const h of hours) {
      const sky = skyAtHour(h, 351);
      expect(skyUnder(sky, FAIR)).toBe(sky);
    }
  });

  it("never brightens anything, and dims the sun most", () => {
    for (const h of hours) {
      const sky = skyAtHour(h, 351);
      for (const name of WEATHER_SAMPLES) {
        const under = skyUnder(sky, sampleWeather(name));
        expect(under.sunStrength).toBeLessThanOrEqual(sky.sunStrength);
        expect(under.fillStrength).toBeLessThanOrEqual(sky.fillStrength);
        expect(under.rimStrength).toBeLessThanOrEqual(sky.rimStrength);
        for (const key of ["skyTop", "skyLow", "fog", "sunColor", "fillSky"] as const) {
          expect(under[key]).toMatch(/^#[0-9a-f]{6}$/);
        }
        // Where the light comes from is the clock's business alone.
        expect(under.light).toEqual(sky.light);
      }
    }
    const noon = skyAtHour(13, 351);
    const overcast = skyUnder(noon, sampleWeather("cloudy"));
    expect(overcast.sunStrength).toBeLessThan(noon.sunStrength * 0.5);
    expect(overcast.fillStrength).toBeGreaterThan(noon.fillStrength * 0.8);
  });

  it("takes the colour out of an overcast sky", () => {
    const spread = (hex: string) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return Math.max(...c) - Math.min(...c);
    };
    const golden = skyAtHour(16.6, 351);
    const under = skyUnder(golden, sampleWeather("cloudy"));
    expect(spread(under.skyLow)).toBeLessThan(spread(golden.skyLow));
    expect(spread(under.skyTop)).toBeLessThan(spread(golden.skyTop));
  });
});

describe("how far you can see", () => {
  it("is the scene's own distance in fair weather, and closes in with fog and snow", () => {
    expect(visibility(FAIR)).toEqual({ near: 30, far: 90 });
    const fog = visibility(sampleWeather("fog"));
    const blizzard = visibility(sampleWeather("blizzard"));
    const flurry = visibility({ ...sampleWeather("snow"), amount: 0.3 });
    for (const v of [fog, blizzard, flurry]) {
      expect(v.near).toBeLessThan(30);
      expect(v.far).toBeGreaterThan(v.near + 10);
    }
    expect(blizzard.far).toBeLessThan(flurry.far);
    // Cloud alone hides nothing on the ground.
    expect(visibility(sampleWeather("cloudy"))).toEqual({ near: 30, far: 90 });
  });

  it("shows the sun through thin cloud and hides it behind thick", () => {
    expect(discThrough(FAIR)).toBe(1);
    expect(discThrough({ ...FAIR, cloud: 0.4 })).toBeGreaterThan(0.4);
    expect(discThrough(sampleWeather("cloudy"))).toBe(0);
  });
});

describe("the ambient bed", () => {
  it("stays where it was tuned up to a breeze, then rises with the wind", () => {
    expect(bedForWind(0)).toBe(1);
    expect(bedForWind(0.25)).toBe(1);
    expect(bedForWind(0.6)).toBeGreaterThan(1);
    expect(bedForWind(1)).toBeGreaterThan(bedForWind(0.6));
    expect(bedForWind(5)).toBe(bedForWind(1));
  });
});

describe("the thermometer", () => {
  // tools/blender/thermometer.py's numbers, as the model carries them.
  const scale: ThermometerScale = { c_min: -40, c_max: 50, column_at_min: 0.17, column_per_c: 0.02 };

  it("stands the column at the reading", () => {
    expect(columnHeight(-40, scale)).toBeCloseTo(0.17); // -40 is -40 on both scales
    expect(columnHeight(32, scale)).toBeCloseTo(0.17 + 40 * 0.02);
    expect(columnHeight(50, scale)).toBeCloseTo(0.17 + 50 * 0.02);
    expect(columnHeight(68, scale)).toBeGreaterThan(columnHeight(50, scale));
  });

  it("stops at the ends of the scale", () => {
    expect(columnHeight(-70, scale)).toBe(columnHeight(-40, scale));
    expect(columnHeight(150, scale)).toBeCloseTo(0.17 + 90 * 0.02);
  });

  it("gives the reading in whole degrees", () => {
    expect(readingText(27.4)).toBe("27°F");
    expect(readingText(27.5)).toBe("28°F");
    expect(readingText(-3.6)).toBe("-4°F");
    expect(readingText(-0.2)).toBe("0°F");
  });

  it("knows when snow would sit on it", () => {
    expect(isFreezing({ ...FAIR, tempF: 20 })).toBe(true);
    expect(isFreezing({ ...FAIR, tempF: 45 })).toBe(false);
    expect(isFreezing(FAIR)).toBe(false);
  });
});

describe("the samples", () => {
  it("each has a temperature, and takes another", () => {
    for (const name of WEATHER_SAMPLES) {
      expect(sampleWeather(name).tempF).not.toBeNull();
      expect(sampleWeather(name, 12).tempF).toBe(12);
    }
  });
});

describe("the wind on the suet cage (#806)", () => {
  /** The cage's widest swing, degrees, over ten minutes of this wind. */
  const widest = (mph: number): number => {
    const wind = windFromMph(mph);
    let s = { angle: 0, vel: 0 };
    let most = 0;
    for (let i = 0; i < 60 * 600; i++) {
      s = swingStep(s, 1 / 60, 0, cageBuffet(wind, i / 60));
      expect(Math.abs(s.angle)).toBeLessThanOrEqual(SWING_MAX);
      most = Math.max(most, Math.abs(s.angle));
    }
    return (most * 180) / Math.PI;
  };

  it("leaves the cage still in a calm", () => {
    expect(cageSwayDeg(0)).toBe(0);
    for (const t of [0, 1.3, 47]) expect(cageBuffet(0, t)).toBe(0);
    expect(widest(0)).toBe(0);
  });

  it("barely stirs it below 10 mph, then swings it hard", () => {
    expect(cageSwayDeg(windFromMph(5))).toBeCloseTo(1);
    expect(cageSwayDeg(windFromMph(10))).toBeCloseTo(2);
    // The second five mph past 10 adds more than the first ten did.
    expect(cageSwayDeg(windFromMph(15)) - cageSwayDeg(windFromMph(10))).toBeGreaterThan(cageSwayDeg(windFromMph(10)));
    expect(cageSwayDeg(windFromMph(60))).toBe(cageSwayDeg(windFromMph(25)));
  });

  it("swings the cage about as far as it says, and never past its limit", () => {
    const light = widest(5);
    const windy = widest(15);
    const gale = widest(30);
    expect(light).toBeLessThan(1.5);
    expect(windy).toBeGreaterThan(4.5);
    expect(windy).toBeLessThan(7.5);
    expect(gale).toBeGreaterThan(10);
    // With the lean on top it still stays inside the cage's limit.
    expect(gale).toBeLessThan((SWING_MAX * 180) / Math.PI - 4);
  });

  it("comes in gusts: the shove rises and falls, not steady", () => {
    const wind = windFromMph(20);
    const strength = (from: number) => {
      let most = 0;
      for (let t = from; t < from + 5; t += 0.05) most = Math.max(most, Math.abs(cageBuffet(wind, t)));
      return most;
    };
    const spans = Array.from({ length: 24 }, (_, k) => strength(k * 5));
    expect(Math.max(...spans)).toBeGreaterThan(1.6 * Math.min(...spans));
  });
});
