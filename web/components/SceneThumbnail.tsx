"use client";

import { useEffect, useRef } from "react";
import { WebGLRenderer } from "three";
import type { SceneBird } from "@/lib/feederDirector";
import { BirdStage } from "./birdStage";

// Reuse a single offscreen canvas across the whole picker. Only render
// visible tiles, once per species, and release the context when idle.
const shots = new Map<string, string>();
let queue = Promise.resolve();
let renderer: WebGLRenderer | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

async function snapshot(sci: string) {
  const cached = shots.get(sci);
  if (cached) return cached;
  clearTimeout(idle);
  const shared = renderer ??= new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  const stage = new BirdStage(shared.domElement, sci, shared);
  try {
    await stage.load();
    stage.turn.yaw = -1.9;
    stage.resize(216, 144);
    const url = shared.domElement.toDataURL("image/webp", 0.92);
    shots.set(sci, url);
    return url;
  } finally {
    stage.dispose();
    idle = setTimeout(() => {
      shared.dispose();
      shared.forceContextLoss();
      renderer = undefined;
    }, 5000);
  }
}

export default function SceneThumbnail({ bird: { sci } }: { bird: SceneBird }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (!img) return;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      queue = queue.then(async () => {
        if (!active) return;
        const src = await snapshot(sci).catch(() => `/aviary/portrait/${encodeURIComponent(sci)}?size=thumb`);
        if (active) img.src = src;
      });
    });
    observer.observe(img);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [sci]);
  // eslint-disable-next-line @next/next/no-img-element -- local canvas snapshot, with the station thumbnail as fallback
  return <img key={sci} ref={ref} alt="" className="h-full w-full bg-[#c9dbe8] object-contain" />;
}
