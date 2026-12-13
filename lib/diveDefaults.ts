/**
 * Less to fill in after a dive. A new dive gets the gear set marked for new dives with its tank's
 * volume, and the site of the trip card planned for that day (TripDeck) when there is one. For the
 * site field, the trip's cards that day come first among the suggestions, then the diver's sites.
 */

import type { Dive } from "./dive";
import type { Kit } from "./kit";
import { type DiveDetails, type DiveRecord, parseGas } from "./record";
import { siteCatalogue } from "./siteCatalogue";
import type { TripPlan } from "./trip";

/** The trip cards planned on the dive's day that name a site. */
function cardsOn(dive: Dive, trips: TripPlan[]) {
  const day = dive.start?.slice(0, 10);
  if (!day) return [];
  return trips.flatMap((t) => t.dives.filter((d) => d.date === day && d.site?.trim()).map((d) => ({ card: d, trip: t })));
}

/** What a dive just imported is given before anyone looks at it. */
export function newDiveDetails(dive: Dive, kit: Kit, trips: TripPlan[]): DiveDetails {
  const details: DiveDetails = {};
  const set = kit.sets.find((s) => s.forNewDives);
  if (set) {
    details.gearSetId = set.id;
    const tank = set.itemIds.map((id) => kit.items.find((i) => i.id === id)).find((i) => i?.kind === "tank" && i.volumeL);
    if (tank?.volumeL && !dive.tanks.some((t) => t.volumeL)) details.tankVolumeL = tank.volumeL;
  }
  if (!dive.site?.trim()) {
    const cards = cardsOn(dive, trips);
    const sites = new Set(cards.map((c) => c.card.site!.trim()));
    // Only when the day had one site: with two dives at two sites, the diver says which.
    if (sites.size === 1) {
      const { card, trip } = cards[0];
      details.site = card.site!.trim();
      if (!dive.location?.trim() && trip.destination?.trim()) details.location = trip.destination.trim();
      const gas = card.gas ? parseGas(card.gas) : null;
      if (gas && !Object.keys(dive.gasMixes).length) details.gas = gas;
    }
  }
  return details;
}

export interface SiteSuggestion {
  name: string;
  location: string | null;
  /** The trip whose card planned this site on the dive's day; absent for a site from the log. */
  trip?: string;
}

/** Sites for the dive's site field: the trip cards of its day first, then the log's sites, most recent first. */
export function siteSuggestions(record: DiveRecord, records: DiveRecord[], trips: TripPlan[]): SiteSuggestion[] {
  const out: SiteSuggestion[] = cardsOn(record.dive, trips).map(({ card, trip }) => ({ name: card.site!.trim(), location: trip.destination ?? null, trip: trip.name }));
  for (const s of siteCatalogue(records)) if (!out.some((o) => o.name.toLowerCase() === s.name.toLowerCase())) out.push({ name: s.name, location: s.location });
  return out.slice(0, 30);
}
