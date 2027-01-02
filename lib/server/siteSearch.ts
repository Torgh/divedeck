import { geocodeUrl, parseGeocode, type Point } from "../conditions";
import type { SiteCandidate } from "../sites";
import { TripInputError, type TripPlan } from "../trip";
import { findDiveSites, getJson } from "./siteSources";

/** More than this is a list nobody reads; the nearest come first. */
export const SITES_SHOWN = 40;

/** Where to look: the place the diver typed, else the trip's dive shop, its first card on the map, or its destination. */
async function placeOf(plan: TripPlan, typed: string): Promise<Point> {
  if (!typed) {
    const { shop } = plan;
    if (shop?.lat !== undefined && shop.lng !== undefined) return { lat: shop.lat, lng: shop.lng, place: shop.name };
    const card = plan.dives.find((d) => d.lat !== undefined && d.lng !== undefined);
    if (card) return { lat: card.lat!, lng: card.lng!, place: card.center ?? card.site ?? card.title };
  }
  const name = typed || plan.destination?.trim();
  if (!name) throw new TripInputError("Say where to look for dive sites.");
  const found = parseGeocode(await getJson(geocodeUrl(name)));
  if (!found) throw new TripInputError(`No place called "${name}" was found.`);
  return found;
}

/** The dive sites OpenStreetMap knows around the trip's place, without those the trip has already. */
export async function searchTripSites(plan: TripPlan, typed: string, radiusKm: number): Promise<{ place: Point; sites: SiteCandidate[]; more: number; known: number }> {
  const place = await placeOf(plan, typed);
  const all = await findDiveSites(place.lat, place.lng, radiusKm);
  const have = new Set((plan.sites ?? []).map((s) => s.id));
  const fresh = all.filter((s) => !have.has(s.id));
  return { place, sites: fresh.slice(0, SITES_SHOWN), more: Math.max(0, fresh.length - SITES_SHOWN), known: all.length - fresh.length };
}
