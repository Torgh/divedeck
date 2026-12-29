import type { TripView } from "./tripViews";

/**
 * The two phone apps, without a computer between them: TripDeck shares a trip's dives as a file, which
 * goes in as TripDeck on the PC would send them (PUT /api/trips/:id/plan), and gets back what DiveDeck
 * knows about the trip. TripDeck's side: lib/diveDeckFile.ts there.
 */
const PLAN_FILE = "tripdeck/dive-plan";
const TRIP_FILE = "divedeck/trip";

/** A trip's dives from TripDeck's phone app; null: another file. */
export function tripDeckPlan(json: unknown): { id: string; plan: unknown } | null {
  const file = json as { format?: unknown; version?: unknown; id?: unknown; plan?: unknown } | null;
  if (file?.format !== PLAN_FILE) return null;
  if (file.version !== 1 || typeof file.id !== "string") throw new Error("This export comes from a newer DiveDeck. Update the phone app, then import it again.");
  return { id: file.id, plan: file.plan };
}

/** The dives that go with the trip: linked to its cards, or logged on their days. */
export const diveIdsOf = (trip: TripView): string[] => [...new Set(trip.dives.flatMap((c) => [...c.logged, ...c.loggedThatDay].map((d) => d.id)))];

/** What TripDeck's phone app takes: the trip with its verdicts, dives, gear and wishes, and the profiles. */
export function fileForTripDeck(trip: TripView, profiles: Record<string, [number, number][]>): { name: string; text: string } {
  const safe = trip.name.replace(/[\\/:*?"<>|\s]+/g, " ").trim() || "trip";
  return { name: `${safe}.divedeck-trip.json`, text: JSON.stringify({ format: TRIP_FILE, version: 1, id: trip.id, name: trip.name, trip, profiles }) };
}
