import { assertLocal, handle, readBody } from "@/lib/server/http";
import { ownTripBody } from "@/lib/server/ownTripBody";
import { TripStore } from "@/lib/server/tripStore";
import { logVersion } from "@/lib/server/version";
import { tripsView } from "@/lib/tripViews";

export const GET = handle(async (req) => {
  assertLocal(req);
  const version = await logVersion();
  return { version, ...tripsView(await new TripStore().list()) };
});

/** Adds a trip planned here, without TripDeck. */
export const POST = handle(async (req) => {
  assertLocal(req);
  const plan = await new TripStore().saveOwn(await readBody(req, ownTripBody));
  return { id: plan!.id };
});
