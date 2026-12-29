import { assertLocal, handle, readBody } from "@/lib/server/http";
import { ownTripBody } from "@/lib/server/ownTripBody";
import { DiveStore } from "@/lib/server/diveStore";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";
import { logVersion } from "@/lib/server/version";
import { firstChecks, tripsView } from "@/lib/tripViews";

export const GET = handle(async (req) => {
  assertLocal(req);
  const version = await logVersion();
  const store = new DiveStore();
  const [trips, records, kit] = await Promise.all([new TripStore(store.backend).list(), store.list(), new KitStore(store.backend).get()]);
  const today = new Date();
  return { version, ...tripsView(trips, today, firstChecks(records, kit, today)) };
});

/** Adds a trip planned here, without TripDeck. */
export const POST = handle(async (req) => {
  assertLocal(req);
  const plan = await new TripStore().saveOwn(await readBody(req, ownTripBody));
  return { id: plan!.id };
});
