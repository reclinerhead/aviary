import type { Metadata } from "next";
import { FeederNotes } from "@/components/FeederNotes";
import { stationBrandingFromEnv } from "@/lib/aviary";

// The notes page (#810): every improvement note left on a feeder bird's card,
// open ones grouped by species beside its portrait, for tidying before a
// touch-up pass and marking fixed after it. Unlinked, like the looks sheet.
//
//   /aviary/feeder/notes      open notes (fixed ones one tap away)
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { title } = stationBrandingFromEnv();
  return {
    title: `Feeder Notes — ${title}`,
    description: "What's not quite right about the feeder's birds.",
    robots: { index: false },
  };
}

export default function FeederNotesPage() {
  return <FeederNotes />;
}
