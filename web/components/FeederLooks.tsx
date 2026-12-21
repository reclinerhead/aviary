"use client";

// The looks sheet (#727): each species' look drawn once on the feeder's
// songbird and shown beside the portrait it was derived from. One small
// WebGL canvas draws every bird in turn and hands each picture to an <img>,
// so a hundred birds cost one context. three.js arrives with this route and
// the feeder's, and no other.

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { cloneBird } from "@/lib/songbird";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MODEL_URL, dressBird, loadPlumages, plumageFor, poseAtRest, type Rim } from "@/components/feederStage";
import { LOOK_ENTRIES, PLAIN_LOOK, REGIONS, lookFrom, paintFitsSongbird, type LookEntry, type SpeciesLook } from "@/lib/feederSpecies";

const SHOT_W = 300;
const SHOT_H = 240;

/** Draw each look on a copy of the model; yields between birds so the page
 * fills in instead of freezing. Returns a function that stops it. */
function drawLooks(
  looks: { key: string; look: SpeciesLook }[],
  onShot: (key: string, url: string) => void,
  onError: (message: string) => void,
): () => void {
  let dead = false;
  const canvas = document.createElement("canvas");
  let renderer: THREE.WebGLRenderer | null = null;
  let plumages = new Map<string, THREE.Texture>();
  void (async () => {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(2);
      renderer.setSize(SHOT_W, SHOT_H, false);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#c9dbe8");
      // Plain daylight, the same every time, so two looks compare fairly.
      scene.add(new THREE.HemisphereLight("#ffffff", "#9fb4cc", 1.5));
      const sun = new THREE.DirectionalLight("#fff4e0", 1.9);
      sun.position.set(3, 6, 5);
      scene.add(sun);
      const camera = new THREE.PerspectiveCamera(26, SHOT_W / SHOT_H, 0.1, 50);
      camera.position.set(0, 0.5, 4.1);
      camera.lookAt(0.1, 0.4, 0);
      const rim: Rim = { color: { value: new THREE.Color("#fff1d6") }, strength: { value: 0.3 } };
      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      plumages = await loadPlumages();
      const model = gltf.scene.getObjectByName("bird") ?? gltf.scene;
      for (const { key, look } of looks) {
        if (dead) break;
        const bird = cloneBird(model, key);
        // Every species is drawn on the songbird here, and a painting made
        // for a model of its own (#909, the Cooper's Hawk) does not fit it.
        const paint = paintFitsSongbird(key) ? plumageFor(look, plumages) : undefined;
        const materials = dressBird(bird, look.colors, rim, look.marks, paint);
        poseAtRest(bird, Boolean(look.crest));
        const root = new THREE.Group();
        root.add(bird);
        // Three-quarter view, and the species' own size against one frame,
        // so a crow looks bigger than a chickadee here as it does there.
        root.rotation.y = -0.95;
        root.scale.setScalar(look.size ?? 1);
        scene.add(root);
        renderer.render(scene, camera);
        onShot(key, canvas.toDataURL("image/png"));
        scene.remove(root);
        materials.forEach((m) => m.dispose());
        await new Promise((r) => setTimeout(r, 0));
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      for (const texture of plumages.values()) texture.dispose();
      renderer?.dispose();
    }
  })();
  return () => {
    dead = true;
  };
}

function Card({ entry, shot }: { entry: LookEntry; shot: string | undefined }) {
  const [noPortrait, setNoPortrait] = useState(false);
  const portrait = useRef<HTMLImageElement>(null);
  // A portrait that failed before the page woke up never fires onError.
  useEffect(() => {
    const img = portrait.current;
    if (img && img.complete && img.naturalWidth === 0) setNoPortrait(true);
  }, []);
  const hand = entry.source === "hand";
  return (
    <article className="overflow-hidden rounded-lg border border-black/10 bg-white text-neutral-900 shadow-sm">
      <div className="grid grid-cols-2">
        <div className="aspect-[5/4] bg-neutral-200">
          {!noPortrait && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={portrait}
              src={`/aviary/portrait/${encodeURIComponent(entry.species_sci)}?size=thumb`}
              alt={`${entry.species_common}, portrait`}
              loading="lazy"
              className="h-full w-full object-cover"
              onError={() => setNoPortrait(true)}
            />
          )}
          {noPortrait && (
            <div className="flex h-full items-center justify-center text-xs text-neutral-500">no portrait here</div>
          )}
        </div>
        <div className="aspect-[5/4] bg-[#c9dbe8]">
          {shot && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shot} alt={`${entry.species_common}, as drawn`} className="h-full w-full object-cover" />
          )}
        </div>
      </div>
      <div className="px-3 py-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold leading-tight">{entry.species_common}</h2>
          <span
            className={`shrink-0 rounded px-1.5 text-[10px] uppercase tracking-wide ${
              hand ? "bg-amber-200 text-amber-900" : "bg-neutral-100 text-neutral-500"
            }`}
          >
            {hand ? "hand" : "generated"}
          </span>
        </div>
        <p className="text-xs italic text-neutral-500">{entry.species_sci}</p>
        <p className="mt-1 text-xs text-neutral-600">
          {entry.plumage ?? "no plumage note"} · size {entry.size}
          {entry.crest ? " · crest" : ""}
        </p>
        {entry.marks && Object.keys(entry.marks).length > 0 && (
          <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-neutral-600">
            {Object.entries(entry.marks).map(([mark, color]) => (
              <span key={mark} className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm border border-black/20"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                {mark}
              </span>
            ))}
          </p>
        )}
        <div className="mt-2 flex gap-px" aria-hidden="true">
          {REGIONS.map((region) => (
            <span
              key={region}
              title={`${region} ${entry.colors[region] ?? ""}`}
              className="h-4 flex-1 first:rounded-l last:rounded-r"
              style={{ background: entry.colors[region] ?? "transparent" }}
            />
          ))}
        </div>
      </div>
    </article>
  );
}

export function FeederLooks({
  query,
  missing = [],
}: {
  query: string;
  /** Birds this box has heard with no look yet (#829). */
  missing?: readonly { species_sci: string; species_common: string }[];
}) {
  const [shots, setShots] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LOOK_ENTRIES.filter(
      (e) => !q || e.species_common.toLowerCase().includes(q) || e.species_sci.toLowerCase().includes(q),
    )
      .slice()
      .sort((a, b) => a.species_common.localeCompare(b.species_common));
  }, [query]);

  useEffect(() => {
    const looks = [
      { key: "", look: PLAIN_LOOK },
      ...shown.map((e) => ({ key: e.species_sci, look: lookFrom(e) })),
    ];
    return drawLooks(
      looks,
      (key, url) => setShots((s) => ({ ...s, [key]: url })),
      (message) => setError(message),
    );
  }, [shown]);

  const hand = shown.filter((e) => e.source === "hand").length;
  return (
    <main className="min-h-screen bg-neutral-100 px-4 py-6 text-neutral-900">
      <header className="mx-auto mb-4 max-w-7xl">
        <h1 className="text-xl font-semibold">Feeder looks</h1>
        <p className="text-sm text-neutral-600">
          {shown.length} species, each drawn beside its portrait. {hand} corrected by hand. A species with no look is
          the plain bird, shown last.
        </p>
        {error && <p className="mt-2 text-sm text-red-700">The birds could not be drawn: {error}</p>}
        {missing.length > 0 && (
          <section className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
            <h2 className="text-sm font-semibold">Heard, no look yet ({missing.length})</h2>
            <p className="text-xs text-neutral-600">
              These are drawn as the plain bird until the next looks run, which picks them up on its own.
            </p>
            <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">
              {missing.map((m) => (
                <li key={m.species_sci}>
                  {m.species_common} <span className="text-xs italic text-neutral-500">{m.species_sci}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </header>
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {shown.map((e) => (
          <Card key={e.species_sci} entry={e} shot={shots[e.species_sci]} />
        ))}
        <article className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm">
          <div className="aspect-[5/2] bg-[#c9dbe8]">
            {shots[""] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shots[""]} alt="The plain bird" className="mx-auto h-full object-cover" />
            )}
          </div>
          <div className="px-3 py-2">
            <h2 className="text-sm font-semibold">The plain bird</h2>
            <p className="text-xs text-neutral-600">Any species with no entry in the table.</p>
          </div>
        </article>
      </div>
    </main>
  );
}
