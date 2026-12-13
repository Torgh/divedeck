import { BIN_DAYS, binRow, DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";

/** The deleted dives that can still be restored. */
export const GET = handle(async (req) => {
  assertLocal(req);
  return { version: await logVersion(), days: BIN_DAYS, dives: (await new DiveStore().bin()).map(binRow) };
});
