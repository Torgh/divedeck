import { type DiveConditions, geocodeUrl, NoConditionsError, parseGeocode, placeNames, type Point, pointFromTrips, readConditions, seaUrl, weatherUrl } from "../conditions";
import type { DiveRecord } from "../record";
import { DiveNotFoundError, DiveStore } from "./diveStore";
import { getJson } from "./siteSources";
import { TripStore } from "./tripStore";

/** Where the dive was: the trips first, then the map's answer for its location or site. */
async function pointOf(record: DiveRecord, trips: TripStore): Promise<Point> {
  const fromTrip = pointFromTrips(record, await trips.list());
  if (fromTrip) return fromTrip;
  for (const name of placeNames(record)) {
    const found = parseGeocode(await getJson(geocodeUrl(name)));
    if (found) return found;
  }
  throw new NoConditionsError(
    placeNames(record).length ? `Couldn't find ${placeNames(record).join(" or ")} on the map. Add the town or region as the dive's location.` : "The dive has no site or location to look up.",
  );
}

/** Looks up the weather and sea at the dive's place and hour, and saves them on the dive. */
export async function fillConditions(id: string, today = new Date().toISOString().slice(0, 10), store = new DiveStore(), trips = new TripStore()): Promise<DiveConditions> {
  const record = await store.get(id);
  if (!record) throw new DiveNotFoundError(`No dive with id ${id}.`);
  const start = record.dive.start;
  if (!start) throw new NoConditionsError("The dive has no date.");
  if (start.slice(0, 10) > today) throw new NoConditionsError("The dive is in the future.");
  const point = await pointOf(record, trips);
  const day = start.slice(0, 10);
  const weather = await getJson(weatherUrl(point, day, today));
  // Inland, the marine API has nothing (or answers an error): the sea's values stay empty.
  const sea = await getJson(seaUrl(point, day)).catch(() => null);
  const conditions = readConditions(point, start, weather, sea, new Date().toISOString());
  await store.update(id, (r) => {
    r.details.conditions = conditions;
  });
  return conditions;
}
