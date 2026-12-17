import type { Metadata } from "next";
import { FeederLooks } from "@/components/FeederLooks";
import { stationBrandingFromEnv } from "@/lib/aviary";

// The looks sheet (#727): every species in data/feeder-looks.json drawn on
// the feeder's songbird, beside its portrait, so a batch of generated looks
// can be checked by eye. Unlinked, like the feeder scene it belongs to.
//
//   /aviary/feeder/looks            every look
//   /aviary/feeder/looks?q=wood     only names containing "wood"
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { title } = stationBrandingFromEnv();
  return {
    title: `Feeder Looks — ${title}`,
    description: "How each species is drawn at the feeder.",
    robots: { index: false },
  };
}

export default async function FeederLooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = (await searchParams).q;
  return <FeederLooks query={(Array.isArray(q) ? q[0] : q) ?? ""} />;
}
