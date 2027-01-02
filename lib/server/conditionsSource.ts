import { type DiveConditions, geocodeUrl, NoConditionsError, parseGeocode, placeNames, type Point, pointFromTrips, readConditions, seaUrl, WeatherUnreachableError, weatherUrl } from "../conditions";
import { type DiveRecord, effectiveDive } from "../record";
import { DiveNotFoundError, DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";
import { getJson } from "./siteSources";
import { TripStore } from "./tripStore";

/** An answer the lookup can't do without. */
async function ask(url: string): Promise<unknown> {
  try {
    return await getJson(url);
  } catch (cause) {
    throw new WeatherUnreachableError("The weather service can't be reached. Check the internet connection, or try again later.", { cause });
  }
}

/** Where the dive was: its site as the diver placed it on the map, then the trips, then the map's answer for its location or site. */
async function pointOf(record: DiveRecord, trips: TripStore, kits: KitStore): Promise<Point> {
  const site = effectiveDive(record).site?.trim().toLowerCase();
  const placed = site ? (await kits.get()).sitePositions?.find((p) => p.name.trim().toLowerCase() === site) : undefined;
  if (placed) return { lat: placed.lat, lng: placed.lng, place: placed.name };
  const fromTrip = pointFromTrips(record, await trips.list());
  if (fromTrip) return fromTrip;
  for (const name of placeNames(record)) {
    const found = parseGeocode(await ask(geocodeUrl(name)));
    if (found) return found;
  }
  throw new NoConditionsError(
    placeNames(record).length ? `Couldn't find ${placeNames(record).join(" or ")} on the map. Add the town or region as the dive's location.` : "The dive has no site or location to look up.",
  );
}

/** Looks up the weather and sea at the dive's place and hour, and saves them on the dive. */
export async function fillConditions(id: string, today = new Date().toISOString().slice(0, 10), store = new DiveStore(), trips = new TripStore(), kits = new KitStore()): Promise<DiveConditions> {
  const record = await store.get(id);
  if (!record) throw new DiveNotFoundError(`No dive with id ${id}.`);
  const start = record.dive.start;
  if (!start) throw new NoConditionsError("The dive has no date.");
  if (start.slice(0, 10) > today) throw new NoConditionsError("The dive is in the future.");
  const point = await pointOf(record, trips, kits);
  const day = start.slice(0, 10);
  const weather = await ask(weatherUrl(point, day, today));
  // Inland, the marine API has nothing (or answers an error): the sea's values stay empty.
  const sea = await getJson(seaUrl(point, day)).catch(() => null);
  const conditions = readConditions(point, start, weather, sea, new Date().toISOString());
  await store.update(id, (r) => {
    r.details.conditions = conditions;
  });
  return conditions;
}
