import { wishViews } from "@/lib/wishes";
import { siteCatalogue } from "@/lib/siteCatalogue";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";
import { logVersion } from "@/lib/server/version";

/** The diver's dive sites, one entry per site, from the log. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const [records, kit, trips] = await Promise.all([new DiveStore().list(), new KitStore().get(), new TripStore().list()]);
  return { version: await logVersion(), sites: siteCatalogue(records, kit, trips), wishes: wishViews(kit, records) };
});
