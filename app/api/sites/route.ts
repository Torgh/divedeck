import { siteCatalogue } from "@/lib/siteCatalogue";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { logVersion } from "@/lib/server/version";

/** The diver's dive sites, one entry per site, from the log. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const [records, kit] = await Promise.all([new DiveStore().list(), new KitStore().get()]);
  return { version: await logVersion(), sites: siteCatalogue(records, kit) };
});
