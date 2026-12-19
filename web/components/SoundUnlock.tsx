"use client";

// Any click or key press, on any page, switches the site's small sounds on
// for later (#874): the species page's bird can then be heard flying in
// when the visitor arrives by a link. See lib/wingFlutter.ts. Draws nothing.

import { useEffect } from "react";
import { unlockFlutter } from "@/lib/wingFlutter";

export function SoundUnlock() {
  useEffect(() => {
    window.addEventListener("click", unlockFlutter, true);
    window.addEventListener("keydown", unlockFlutter, true);
    return () => {
      window.removeEventListener("click", unlockFlutter, true);
      window.removeEventListener("keydown", unlockFlutter, true);
    };
  }, []);
  return null;
}
