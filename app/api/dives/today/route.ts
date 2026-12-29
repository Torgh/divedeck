import { diveStreak, flightAhead, noFlyFromLog, stillToFill } from "@/lib/onTrip";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { TripStore } from "@/lib/server/tripStore";
import { logVersion } from "@/lib/server/version";

/** Flying after diving, days in a row, and what the last day's dives still miss; ?now= is the diver's local time. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const now = new URL(req.url).searchParams.get("now") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(now)) throw new HttpError(400, "now is the local time, YYYY-MM-DDTHH:MM.");
  const store = new DiveStore();
  const [records, trips] = await Promise.all([store.list(), new TripStore(store.backend).list()]);
  return { version: await logVersion(), noFly: noFlyFromLog(records, now), flight: flightAhead(trips, records, now), streak: diveStreak(records, now.slice(0, 10)), toFill: stillToFill(records, now) };
});
