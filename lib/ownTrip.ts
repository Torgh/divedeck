/**
 * A trip added in DiveDeck by hand, for a diver who doesn't plan in TripDeck: name, dates, the dives
 * and the flight home. It is saved like a TripDeck trip, so everything about trips works on it too.
 */

import { mergeTripPlan, type TripDive, type TripFlight, TripInputError, type TripPlan, type TripPlanInput } from "./trip";

export interface OwnTripDive {
  /** Of a dive saved before; left out for a new one. */
  itemId?: string;
  site: string;
  date?: string;
  startTime?: string;
  center?: string;
  maxDepthM?: number;
  gas?: string;
  dives?: number;
}

/** The form's whole content: a dive left out is removed. */
export interface OwnTripForm {
  name: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  /** The flight home, which the no-fly time is counted to. */
  flight?: Pick<TripFlight, "date" | "time">;
  dives: OwnTripDive[];
}

/** Random, so trips and dives added on the phone and on the PC never share one. */
export function newTripId(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A saved card with the form's changes; what the companion wrote about another site is let go. */
function card(form: OwnTripDive, old: TripDive | undefined): TripPlanInput["dives"][number] {
  const site = form.site.trim();
  if (!site) throw new TripInputError("Every dive needs a site.");
  const fields = { itemId: old?.itemId ?? newTripId(), site, date: form.date, startTime: form.startTime, center: form.center?.trim(), maxDepthM: form.maxDepthM, gas: form.gas?.trim(), dives: form.dives };
  if (!old) return { ...fields, title: site };
  if (old.site !== site) return { ...fields, title: site, siteId: "", prepMarkdown: "", verdict: "" };
  return { ...fields, title: old.title, lat: old.lat, lng: old.lng };
}

/** The trip as the form leaves it; `saved` is the one being edited. */
export function saveOwnTrip(saved: TripPlan | undefined, form: OwnTripForm, now: string): TripPlan {
  if (saved && !saved.own) throw new TripInputError("This trip is from TripDeck: change it there.");
  if (form.startDate && form.endDate && form.endDate < form.startDate) throw new TripInputError("The trip ends before it starts.");
  const before = new Map(saved?.dives.map((d) => [d.itemId, d]));
  // The form knows the last flight; earlier ones (from the companion) stay.
  const flights = saved?.flights ?? [];
  const last = flights.at(-1);
  const plan = mergeTripPlan(
    saved,
    {
      id: saved?.id ?? newTripId(),
      name: form.name,
      destination: form.destination,
      startDate: form.startDate,
      endDate: form.endDate,
      flights: [...flights.slice(0, -1), ...(form.flight ? [{ from: last?.from, to: last?.to, date: form.flight.date, time: form.flight.time }] : [])],
      dives: form.dives.map((d) => card(d, d.itemId ? before.get(d.itemId) : undefined)),
    },
    now,
  );
  return { ...plan, own: true };
}
