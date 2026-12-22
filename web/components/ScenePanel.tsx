"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import {
  pickBirds, surpriseScene, type SavedScene, type Scene, type SceneBird,
  type ScenePools, type SceneTime, type SceneWeather,
} from "@/lib/feederDirector";
import { SEASON_NAMES, type SeasonName } from "@/lib/feederYard";
import SceneIcon from "./SceneIcon";
import SceneThumbnail from "./SceneThumbnail";

type Station = { pools: ScenePools; saved: SavedScene[]; writable: boolean };
type Props = {
  demo: boolean;
  autoPlay: boolean;
  hidden?: boolean;
  controlsRef: (node: HTMLElement | null) => void;
  onPlay: (scene: Scene, pool: SceneBird[]) => void;
  onPreview: (scene: Scene | null) => void;
};
type View = "open" | "season" | "weather" | "birds" | "playing" | "change" | "save";
const endpoint = "/aviary/feeder/scenes";
const panel = "pointer-events-auto max-h-full overflow-y-auto rounded-lg bg-[rgba(20,30,44,.88)] shadow-[0_6px_18px_rgba(0,0,0,.35)] [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.35)_transparent]";
const button = "min-h-12 cursor-pointer rounded-lg px-3 leading-tight disabled:cursor-default disabled:opacity-50";
const secondary = button + " bg-white/15 enabled:hover:bg-white/25";
const primary = button + " bg-[#226e4e] font-bold enabled:hover:brightness-115";
const title = "font-display text-2xl leading-tight font-semibold sm:text-4xl";
const caption = "text-sm tracking-wider text-slate-200 uppercase";
const tile = "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[10px] px-2 py-3 ring-2 ring-white/50 ring-inset enabled:hover:ring-white disabled:cursor-default disabled:opacity-50 sm:gap-2.5 sm:py-5";
const back = <><span aria-hidden>‹ </span>Back</>;
const tips = {
  winter: "Snow and bare trees", spring: "Blossom and petals", summer: "Fireflies at dusk", fall: "Leaves coming down",
  outside: "Follow the real sky", clear: "Sun and blue sky", cloudy: "Soft grey light", rain: "A steady shower", snow: "Falling flakes",
};
const times: SceneTime[] = ["morning", "afternoon", "evening", "night"];
function isSeason(value: SeasonName | SceneWeather): value is SeasonName {
  return SEASON_NAMES.some(s => value === s);
}
function label(value: string) {
  return value === "outside" ? "As outside" : value.charAt(0).toUpperCase() + value.slice(1);
}
function seed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

// For the demo on a machine without a station record. Never offered for saving.
function exampleFlock(season: SeasonName): SceneBird[] {
  const names = [
    ["Cyanocitta cristata", "Blue Jay"], ["Cardinalis cardinalis", "Northern Cardinal"],
    ["Poecile atricapillus", "Black-capped Chickadee"], ["Baeolophus bicolor", "Tufted Titmouse"],
    ["Sitta carolinensis", "White-breasted Nuthatch"], ["Dryobates pubescens", "Downy Woodpecker"],
    season === "winter" || season === "fall" ? ["Junco hyemalis", "Dark-eyed Junco"] : ["Turdus migratorius", "American Robin"],
    ["Spinus tristis", "American Goldfinch"], ["Zenaida macroura", "Mourning Dove"],
    ["Haemorhous mexicanus", "House Finch"], ["Bombycilla cedrorum", "Cedar Waxwing"],
    ["Meleagris gallopavo", "Wild Turkey"], ["Accipiter cooperii", "Cooper’s Hawk"],
    ["Melanerpes carolinus", "Red-bellied Woodpecker"],
  ];
  if (season === "spring") names.push(["Icterus galbula", "Baltimore Oriole"]);
  if (season === "summer") names.push(["Passerina cyanea", "Indigo Bunting"]);
  if (season === "winter") names.push(["Sitta canadensis", "Red-breasted Nuthatch"]);
  return names.map(([sci, common]) => ({ sci, common, clips: [] }));
}

function Progress({ step }: { step: number }) {
  return (
    <p className={caption + " mb-3 flex items-center gap-1.5"}>
      <span className="mr-1.5">Step {step} of 3</span>
      {[1, 2, 3].map(n => <span key={n} className={"h-2 w-8 rounded-full " + (step >= n ? "bg-white" : "bg-white/30")} />)}
    </p>
  );
}

function BirdPicker({ scene, pool, editing, cancel, play }: {
  scene: Scene; pool: SceneBird[]; editing: boolean; cancel: () => void; play: (scene: Scene) => void;
}) {
  const [chosen, setChosen] = useState(scene.birds);
  const [limit, setLimit] = useState(12);
  // Keep the order stable under the pointer while tapping birds on and off.
  const [ordered, setOrdered] = useState(() => chosenFirst(scene.birds));
  function chosenFirst(birds: string[]) {
    return pool.slice().sort((a, b) => Number(birds.includes(b.sci)) - Number(birds.includes(a.sci)));
  }
  function pickForMe() {
    const birds = pickBirds(pool, seed());
    setChosen(birds);
    setOrdered(chosenFirst(birds));
    grid.current?.scrollTo(0, 0);
  }
  const grid = useRef<HTMLDivElement>(null);
  return (
    <section className={panel + " flex w-full max-w-[960px] flex-col p-3 sm:px-6 sm:py-[18px]"}>
      {!editing && <Progress step={3} />}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-2">
        <h2 className={title + " text-balance max-[365px]:text-xl sm:text-[34px]"}>Which birds would you like to see?</h2>
        <span className="text-slate-200">Birds around in {scene.season}</span>
      </div>
      <div ref={grid} className="grid min-h-28 grid-cols-2 gap-2.5 overflow-y-auto p-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.35)_transparent] min-[28.75rem]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {ordered.slice(0, limit).map(bird => {
          const picked = chosen.includes(bird.sci);
          return (
            <button key={bird.sci} type="button" aria-pressed={picked}
              className={"relative flex cursor-pointer flex-col rounded-[10px] p-1.5 text-sm leading-tight hover:brightness-110 " +
                (picked ? "bg-[#226e4e] ring-3 ring-white ring-inset" : "bg-white/15 hover:bg-white/25")}
              onClick={() => setChosen(picked ? chosen.filter(s => s !== bird.sci) : [...chosen, bird.sci])}>
              <span className="relative aspect-[11/7] w-full overflow-hidden rounded-md bg-[#c9dcea]">
                <SceneThumbnail bird={bird} />
              </span>
              {picked && <span aria-hidden className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-white text-base text-[#226e4e]">✓</span>}
              <span className="grid min-h-10 flex-1 place-items-center self-stretch pt-1">{bird.common}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 max-sm:[&>button]:px-2 max-[365px]:[&>button]:text-sm sm:gap-3 sm:text-lg">
        <button className={secondary + " mr-auto sm:px-5"} onClick={cancel}>{back}</button>
        {limit < ordered.length && <button className={secondary} aria-label="Show more birds" onClick={() => setLimit(limit + 12)}>
          <span className="max-sm:hidden">Show more birds</span><span className="sm:hidden">More</span>
        </button>}
        <button className={secondary} onClick={pickForMe}>Pick for me</button>
        <div className="flex items-center gap-3 max-md:ml-auto">
          <span role="status">{chosen.length} chosen</span>
          <button className={primary + " min-w-24 sm:min-h-[54px] sm:min-w-[130px] sm:text-xl"}
            disabled={!chosen.length} onClick={() => play({ ...scene, birds: chosen })}>Go</button>
        </div>
      </div>
    </section>
  );
}

function SaveScene({ scene, cancel, saved }: {
  scene: Scene; cancel: () => void; saved: (scene: SavedScene) => void;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (busy || !name.trim()) return;
    setBusy(true);
    const entry = { ...scene, name: name.trim() };
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) saved(entry);
    else if (response?.status === 409) setError("That name is already taken. Try another name.");
    else if (response?.status === 429) setError("This station has reached its limit of 100 saved scenes.");
    else setError("Couldn’t save this scene. Please try again.");
  }
  return (
    <form className={panel + " grid w-full max-w-[620px] gap-[18px] p-4 sm:px-[30px] sm:py-7"}
      onSubmit={event => { event.preventDefault(); void save(); }}>
      <h2 className={title}>Name this scene</h2>
      <label htmlFor="scene-name" className="text-[17px]">So you can find it again next time.</label>
      <input id="scene-name" aria-label="Scene name" autoFocus required maxLength={60} value={name}
        className="min-h-14 w-full min-w-0 rounded-lg bg-white px-4 text-xl text-[#141e2c] select-text"
        onChange={event => { setName(event.target.value); setError(""); }} disabled={busy} />
      <p className="text-[15px] text-slate-200">Saved on this station, so every screen that opens this Aviary can play it.</p>
      {error && <p role="alert">{error}</p>}
      <div className="flex justify-end gap-3 text-lg">
        <button type="button" className={secondary} onClick={cancel} disabled={busy}>Not now</button>
        <button type="submit" className={primary + " min-h-[52px] min-w-28 sm:min-w-[150px]"} disabled={!name.trim() || busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

function Options<T extends string>({ heading, values, current, choose, disabled }: {
  heading: string; values: readonly T[]; current: T; choose: (value: T) => void; disabled?: (value: T) => boolean;
}) {
  return (
    <fieldset>
      <legend className={caption + " mb-1"}>{heading}</legend>
      <div className="grid grid-cols-2 gap-1.5 min-[375px]:max-lg:grid-cols-4">
        {values.map(value => <button key={value} disabled={disabled?.(value)} aria-pressed={value === current}
          className={(value === current ? primary + " ring-2 ring-white ring-inset" : secondary) + " px-0! min-[375px]:max-[430px]:text-sm"}
          onClick={() => choose(value)}>{label(value)}</button>)}
      </div>
    </fieldset>
  );
}

export function ScenePanel({ demo, autoPlay, hidden, controlsRef, onPlay, onPreview }: Props) {
  const [station, setStation] = useState<Station>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<View>("open");
  const [scene, setScene] = useState<Scene>({ season: "winter", weather: "clear", time: "morning", birds: [], seed: 0 });
  const [expanded, setExpanded] = useState(false);
  const [notice, setNotice] = useState("");
  const container = useRef<HTMLDivElement>(null);

  function play(next: Scene, data = station) {
    if (!data) return;
    const pool = data.pools[next.season];
    // A saved scene can outlive a change in the station's seasonal list.
    const birds = next.birds.filter(sci => pool.some(b => b.sci === sci));
    if (!birds.length) return;
    const playable = { ...next, birds };
    setScene(playable);
    setView("playing");
    setNotice(birds.length < next.birds.length ? "Some birds are no longer available." : "");
    onPlay(playable, pool);
  }

  const loaded = useEffectEvent((data: Station | null) => {
    if (demo && (!data || !Object.values(data.pools).some(pool => pool.length))) {
      data = {
        pools: { winter: exampleFlock("winter"), spring: exampleFlock("spring"), summer: exampleFlock("summer"), fall: exampleFlock("fall") },
        saved: [], writable: false,
      };
    }
    if (!data) {
      setFailed(true);
      return;
    }
    setStation(data);
    if (autoPlay) {
      const next = surpriseScene(data.pools, seed());
      if (next) play(next, data);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .catch(() => null)
      .then(data => { if (!controller.signal.aborted) loaded(data); });
    return () => controller.abort();
  }, [attempt]);

  // Each step replaces its trigger. Move keyboard focus to the new content.
  useLayoutEffect(() => {
    if (!hidden && view !== "save") {
      container.current?.focus({ preventScroll: true });
      container.current?.firstElementChild?.scrollTo(0, 0);
    }
  }, [view, hidden, expanded]);

  const pool = station?.pools[scene.season] ?? [];
  const weather: SceneWeather[] = ["clear", "cloudy", "rain"];
  if (scene.season === "winter") weather.push("snow");
  const empty = (season: SeasonName) => !station?.pools[season].length;
  const hasBirds = SEASON_NAMES.some(s => !empty(s));
  function surprise() {
    const next = station && surpriseScene(station.pools, seed());
    if (next) play(next);
  }
  function preview(next: Scene, step: View) {
    setScene(next);
    setView(step);
    onPreview(step === "open" ? null : next);
  }
  function chooseSeason(season: SeasonName) {
    if (!station) return;
    const candidates = station.pools[season];
    const birds = scene.birds.filter(sci => candidates.some(b => b.sci === sci));
    const next = { ...scene, season, birds };
    if (season !== "winter" && next.weather === "snow") next.weather = "clear";
    if (view === "season") preview(next, "weather");
    else if (season !== scene.season) {
      if (!birds.length) next.birds = pickBirds(candidates, scene.seed);
      play(next);
      if (birds.length < scene.birds.length) setNotice("Birds adjusted for " + season + ".");
    }
  }
  function backStep() {
    if (view === "season") preview(scene, "open");
    if (view === "weather") preview(scene, "season");
    if (view === "birds") preview(scene, "weather");
    if (view === "change" || view === "save") setView("playing");
    if (view === "playing") setExpanded(false);
  }
  const playing = view === "playing";
  const align = playing ? "inset-x-0 bottom-0 items-end lg:inset-x-4 lg:bottom-4 lg:items-start lg:justify-start"
    : "inset-x-3 bottom-20 " + (view === "season" || view === "weather" ? "items-end" : view === "open" ? "items-start pt-[3vh]" : "items-center");
  const dim = view === "open" ? "bg-[#0a101a]/38" : view === "save" ? "bg-[#0a101a]/42" : view === "season" ? "bg-[#0a101a]/12" : "bg-[#0a101a]/8";
  const year = view === "season";
  return (
    <>
      {!hidden && !playing && <div className={"pointer-events-none absolute inset-0 " + dim} />}
      <div hidden={hidden} ref={container} tabIndex={-1} role="region" aria-label="My scenes"
        onKeyDown={event => { if (event.key === "Escape") backStep(); }}
        className={"pointer-events-none absolute top-20 flex justify-center font-mono text-white outline-none [&_button:focus-visible]:outline-3 [&_button:focus-visible]:-outline-offset-4 [&_button:focus-visible]:outline-white [&[hidden]]:hidden " + align + (view === "save" || view === "change" ? " max-md:top-36" : "")}>
        {view === "open" && (
          <section className={panel + " grid w-full max-w-[780px] gap-4 p-4 sm:gap-5 sm:px-8 sm:py-7"}>
            <h2 className={title + " text-center sm:text-[40px]"}>What would you like to watch?</h2>
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-[18px]">
              <button className={tile + " bg-[#226e4e] sm:px-[18px]"} disabled={!hasBirds} onClick={surprise}>
                <SceneIcon name="surprise" />
                <span className="font-display text-2xl leading-tight font-semibold sm:text-[32px]">Surprise me</span>
                <span className="leading-snug sm:text-[17px]">We pick a season, the weather and the birds. You sit back.</span>
              </button>
              <button className={tile + " bg-[#2b5a8a] sm:px-[18px]"} disabled={!hasBirds}
                onClick={() => preview({ ...scene, birds: [], seed: seed() }, "season")}>
                <SceneIcon name="build" />
                <span className="font-display text-2xl leading-tight font-semibold sm:text-[32px]">Build my own</span>
                <span className="leading-snug sm:text-[17px]">Start with an empty feeder and choose it all yourself.</span>
              </button>
            </div>
            {!hasBirds && <div role="status">{failed ? <>Couldn’t load the birds. <button className={secondary}
              onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Try again</button></> :
              station ? "This station hasn’t heard any birds yet." : "Loading birds…"}</div>}
            {!!station?.saved.length && <div>
              <h3 className={caption + " mb-2"}>Your saved scenes</h3>
              <div className="flex flex-wrap gap-2.5">
                {station.saved.map(entry => {
                  const available = station.pools[entry.season].some(bird => entry.birds.includes(bird.sci));
                  return <button key={entry.name} className={secondary + " wrap-anywhere sm:px-[18px] sm:text-[17px]"}
                    disabled={!available} onClick={() => play(entry)}>
                    {entry.name}{!available && " (birds unavailable)"}
                  </button>;
                })}
              </div>
            </div>}
          </section>
        )}
        {(year || view === "weather") && (
          <section className={panel + " w-full max-w-[860px] p-3 sm:px-[26px] sm:py-[22px]"}>
            <Progress step={year ? 1 : 2} />
            <h2 className={title + " mb-4 sm:text-[38px]"}>{year ? "What time of year?" : "What weather would you like?"}</h2>
            <div className={"grid grid-cols-2 gap-2 sm:gap-3 " + (!year && weather.length === 4 ? "md:grid-cols-5" : "md:grid-cols-4")}>
              {(year ? SEASON_NAMES : ["outside" as const, ...weather]).map(value => {
                const unavailable = isSeason(value) && empty(value);
                return <button key={value} className={tile + " bg-white/12 enabled:hover:bg-white/20 max-[365px]:gap-1 max-[365px]:py-1.5"}
                  disabled={unavailable} onClick={() => isSeason(value) ? chooseSeason(value) :
                    preview({ ...scene, weather: value }, "birds")}>
                  <SceneIcon name={value} />
                  <span className="font-display text-xl leading-tight font-semibold sm:text-[27px]">{label(value)}</span>
                  <span className="text-sm leading-tight sm:text-[15px]">{unavailable ? "No birds yet" : tips[value]}</span>
                </button>;
              })}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button className={secondary + " shrink-0 sm:px-5 sm:text-lg"} onClick={backStep}>{back}</button>
              <p className="text-right text-sm text-slate-200 sm:text-base">
                {year ? "Tap one and the yard changes behind." : label(scene.season) + " is chosen. Snow is offered in winter only."}
              </p>
            </div>
          </section>
        )}
        {(view === "birds" || view === "change") &&
          <BirdPicker scene={scene} pool={pool} editing={view === "change"} cancel={backStep} play={play} />}
        {view === "save" && station && (
          <SaveScene scene={scene} cancel={backStep} saved={entry => {
            setStation({ ...station, saved: [entry, ...station.saved] });
            setNotice("Saved on this station.");
            setView("playing");
          }} />
        )}
        {playing && station && <>
          <button className={secondary + " pointer-events-auto absolute bottom-20 bg-[#141e2c]/90! shadow-lg lg:hidden " + (expanded ? "hidden" : "")}
            onClick={() => setExpanded(true)}>Scene controls</button>
          {!expanded && notice && <p role="status" className="absolute bottom-36 rounded-lg bg-[#141e2c]/95 p-2 text-center lg:hidden">{notice}</p>}
          <section ref={controlsRef} className={panel + " w-full max-w-[560px] max-lg:max-h-[min(55dvh,100%)] space-y-2 p-3 text-[15px] leading-tight max-lg:z-10 max-lg:rounded-t-2xl max-lg:rounded-b-none max-lg:bg-[#192332] max-lg:pb-[max(.75rem,env(safe-area-inset-bottom))] lg:w-[264px] lg:p-[14px] " + (expanded ? "" : "max-lg:hidden")}>
            <div aria-hidden className="mx-auto h-1 w-11 rounded-full bg-white/40 lg:hidden" />
            <div className="flex items-center justify-between max-lg:sticky max-lg:top-0 max-lg:z-10 max-lg:bg-[#192332]">
              <h2 className="font-display text-[26px] font-semibold">This scene</h2>
              <button className={secondary + " lg:hidden"} onClick={() => setExpanded(false)}>Done</button>
            </div>
            <Options heading="Time of year" values={SEASON_NAMES} current={scene.season} choose={chooseSeason} disabled={empty} />
            <Options heading="Time of day" values={times} current={scene.time} choose={time => play({ ...scene, time })} />
            <Options heading="Weather" values={[...weather, "outside"]} current={scene.weather} choose={weather => play({ ...scene, weather })} />
            <div>
              <h3 className={caption + " mb-1"}>Birds · {scene.birds.length} chosen</h3>
              <div className="flex items-center gap-1.5">
                {scene.birds.slice(0, 4).map((sci, index) => {
                  const bird = pool.find(b => b.sci === sci);
                  return bird && <span key={sci} title={bird.common} className={"relative aspect-[5/4] w-10 overflow-hidden rounded-md bg-[#c9dcea] min-[375px]:max-lg:w-14 " + (index === 3 ? "hidden min-[375px]:max-lg:block" : "")}>
                    <SceneThumbnail bird={bird} />
                  </span>;
                })}
                <button className={secondary + " flex-1"} aria-label="Change birds" onClick={() => setView("change")}>Change</button>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button className={secondary + " flex-1"} onClick={surprise}>Another surprise</button>
              {station.writable && <button className={primary + " flex-1"} onClick={() => setView("save")}>Save this scene</button>}
            </div>
            {notice && <p role="status">{notice}</p>}
          </section>
        </>}
      </div>
    </>
  );
}
