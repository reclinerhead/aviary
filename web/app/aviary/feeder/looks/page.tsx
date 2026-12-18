import type { Metadata } from "next";
import { DatabaseSync } from "node:sqlite";
import { FeederLooks } from "@/components/FeederLooks";
import { stationBrandingFromEnv } from "@/lib/aviary";
import { speciesWithoutLooks } from "@/lib/feederSpecies";

// The looks sheet (#727): every species in data/feeder-looks.json drawn on
// the feeder's songbird, beside its portrait, so a batch of generated looks
// can be checked by eye. Unlinked, like the feeder scene it belongs to.
//
//   /aviary/feeder/looks            every look
//   /aviary/feeder/looks?q=wood     only names containing "wood"
//
// Since #829 it also lists the birds THIS box has heard that have no look
// yet, read from its own life list: a vagrant the year's mask did not
// expect, waiting for the next looks run. Each box answers for its own
// record, so a station's sheet shows a bird only that station has heard.
export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const { title } = stationBrandingFromEnv();
  return {
    title: `Feeder Looks — ${title}`,
    description: "How each species is drawn at the feeder.",
    robots: { index: false },
  };
}

/** The life list's names, or [] for no store, no table or any failure: an
 * empty list is the quiet answer, never an error page. */
function lifeList(): { species_sci: string; species_common: string | null }[] {
  const dbPath = process.env.MERLE_EARL_DB;
  if (!dbPath) return [];
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    return db.prepare("SELECT species_sci, species_common FROM life_list").all() as {
      species_sci: string;
      species_common: string | null;
    }[];
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

export default async function FeederLooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = (await searchParams).q;
  return <FeederLooks query={(Array.isArray(q) ? q[0] : q) ?? ""} missing={speciesWithoutLooks(lifeList())} />;
}
