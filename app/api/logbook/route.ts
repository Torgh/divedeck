import { tripSet } from "@/lib/beforeTrip";
import { depthLimit } from "@/lib/certs";
import { experience } from "@/lib/experience";
import { nextCourses } from "@/lib/progressPath";
import { analyzeRecord, chronological, effectiveDive } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { TripStore } from "@/lib/server/tripStore";
import { logVersion } from "@/lib/server/version";
import { tripsView } from "@/lib/tripViews";

/** The logbook a dive centre asks for: the diver, the cards, the experience and every dive. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const store = new DiveStore();
  const [records, kit, trips] = await Promise.all([store.list(), new KitStore(store.backend).get(), new TripStore(store.backend).list()]);
  const next = tripsView(trips).next;
  const trip = trips.find((p) => p.id === next?.id);
  const certs = kit.certs ?? [];
  const before = kit.diver.divesBefore ?? 0;
  return {
    version: await logVersion(),
    name: kit.diver.name ?? null,
    certs,
    documents: kit.documents ?? [],
    limit: depthLimit(certs),
    experience: experience(records, before),
    // What the card for the dive centre is filled in with: the set of the trip under way or next.
    tripSetId: (trip && tripSet(kit, records, trip)?.id) ?? null,
    nextCourses: nextCourses(certs, records, before),
    dives: chronological(records).map((r, i) => {
      const dive = effectiveDive(r);
      return {
        id: r.id,
        // As everywhere in the app; `overall` counts the dives before DiveDeck too.
        seq: i + 1,
        overall: before + i + 1,
        start: dive.start,
        site: dive.site,
        location: dive.location,
        maxDepthM: dive.maxDepthM,
        durationMin: Math.round(dive.durationS / 60),
        gas: analyzeRecord(r).metrics.gases.join(", "),
        buddy: r.details.buddy ?? null,
        centre: r.details.centre ?? null,
        manual: !!dive.manual,
      };
    }),
  };
});
