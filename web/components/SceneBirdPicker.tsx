"use client";

import { useRef, useState } from "react";
import { pickBirds, type Scene, type SceneBird } from "@/lib/feederDirector";
import { sceneChoices, selectedChoices, toggleChoice } from "@/lib/sceneChoices";
import SceneThumbnail from "./SceneThumbnail";
import { back, panel, primary, Progress, secondary, seed, title } from "./scenePanelParts";

export default function BirdPicker({ scene, pool, editing, cancel, play }: {
  scene: Scene; pool: SceneBird[]; editing: boolean; cancel: () => void; play: (scene: Scene) => void;
}) {
  const [choices] = useState(() => sceneChoices(pool));
  const [chosen, setChosen] = useState(scene.birds);
  const [limit, setLimit] = useState(12);
  // Keep the order stable under the pointer while tapping birds on and off.
  const [ordered, setOrdered] = useState(() => chosenFirst(scene.birds));
  function chosenFirst(birds: string[]) {
    const selected = new Set(selectedChoices(choices, birds));
    return choices.slice().sort((a, b) => Number(selected.has(b)) - Number(selected.has(a)));
  }
  function pickForMe() {
    const birds = pickBirds(pool, seed());
    setChosen(birds);
    setOrdered(chosenFirst(birds));
    grid.current?.scrollTo(0, 0);
  }
  const selected = new Set(selectedChoices(choices, chosen));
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
          const picked = selected.has(bird);
          return (
            <button key={bird.icon} type="button" aria-pressed={picked}
              className={"relative flex cursor-pointer flex-col rounded-[10px] p-1.5 text-sm leading-tight hover:brightness-110 " +
                (picked ? "bg-[#226e4e] ring-3 ring-white ring-inset" : "bg-white/15 hover:bg-white/25")}
              onClick={() => setChosen(toggleChoice(chosen, bird))}>
              <span className="relative aspect-[11/7] w-full overflow-hidden rounded-md bg-[#c9dcea]">
                <SceneThumbnail sci={bird.icon} />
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
          <span role="status">{selected.size} chosen</span>
          <button className={primary + " min-w-24 sm:min-h-[54px] sm:min-w-[130px] sm:text-xl"}
            disabled={!chosen.length} onClick={() => play({ ...scene, birds: chosen })}>Go</button>
        </div>
      </div>
    </section>
  );
}
