import { depthLimit } from "@/lib/certs";
import { experience } from "@/lib/experience";
import { nextCourses } from "@/lib/progressPath";
import { analyzeRecord, chronological, effectiveDive } from "@/lib/record";
import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle } from "@/lib/server/http";
import { KitStore } from "@/lib/server/kitStore";
import { logVersion } from "@/lib/server/version";

/** The logbook a dive centre asks for: the diver, the cards, the experience and every dive. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const [records, kit] = await Promise.all([new DiveStore().list(), new KitStore().get()]);
  const certs = kit.certs ?? [];
  const before = kit.diver.divesBefore ?? 0;
  return {
    version: await logVersion(),
    name: kit.diver.name ?? null,
    certs,
    documents: kit.documents ?? [],
    limit: depthLimit(certs),
    experience: experience(records, before),
    nextCourses: nextCourses(certs, records, before),
    dives: chronological(records).map((r, i) => {
      const dive = effectiveDive(r);
      return {
        id: r.id,
        number: before + i + 1,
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
