import { serviceStatus } from "../gearService";
import { documentStatus, missingDocuments, packingList, suitAdvice } from "../beforeTrip";
import { DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";
import { TripStore } from "./tripStore";

/** What to sort out before a trip: documents, the packing list, and the suits against the water when it is known. */
export async function tripReadiness(id: string, waterC: number | null, today = new Date().toISOString().slice(0, 10)) {
  const store = new DiveStore();
  const [plan, kit, records] = await Promise.all([new TripStore(store.backend).get(id), new KitStore().get(), store.list()]);
  if (!plan) return null;
  const dates = plan.dives.flatMap((d) => (d.date ? [d.date] : [])).sort();
  const end = plan.endDate ?? dates[dates.length - 1] ?? null;
  const docs = kit.documents ?? [];
  return {
    end,
    documents: documentStatus(docs, end, today),
    missing: missingDocuments(docs, plan),
    packing: packingList(kit, records, plan),
    waterC,
    suits: waterC === null ? [] : suitAdvice(kit, records, waterC),
    emergency: plan.emergency ?? null,
    packed: plan.packed ?? [],
    // Gear to service before the trip ends (rented gear is the dive centre's).
    service: serviceStatus(kit, today, end).filter((s) => s.status !== "ok"),
  };
}
