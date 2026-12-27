import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TripView } from "@/lib/tripViews";
import { keep } from "./kept";
import { TripForm, tripDraftKey } from "./TripForm";

const trip = { id: "hel", updatedAt: "2026-12-01T10:00:00.000Z", name: "Hel", destination: null, dates: { start: null, end: null }, flights: [], dives: [] } as unknown as TripView;
const typed = (name: string, over?: string) => ({
  form: { name, destination: "", startDate: "", endDate: "", flightDate: "", flightTime: "" },
  dives: [{ key: 1, site: "Wreck", date: "", startTime: "", center: "", maxDepthM: "27", gas: "", dives: "" }],
  over,
});
const form = (of?: TripView) => renderToStaticMarkup(createElement(TripForm, { trip: of, onSaved: () => undefined, onCancel: () => undefined }));

describe("a trip typed and not saved", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is back in the form, and the form says so", () => {
    expect(form()).not.toContain("is back");
    keep(tripDraftKey(), "metric", typed("Dahab"));
    const html = form();
    expect(html).toContain("save is back");
    expect(html).toContain('value="Dahab"');
    expect(html).toContain('value="Wreck"');
    expect(html).toContain('value="27"');
  });

  it("belongs to its own trip", () => {
    keep(tripDraftKey(), "metric", typed("Dahab"));
    expect(form(trip)).toContain('value="Hel"');
    keep(tripDraftKey(trip), "metric", typed("Hel in May", trip.updatedAt));
    expect(form(trip)).toContain('value="Hel in May"');
  });

  it("doesn't come back over a trip changed since", () => {
    keep(tripDraftKey(trip), "metric", typed("Hel in May", "2026-11-30T10:00:00.000Z"));
    const html = form(trip);
    expect(html).toContain('value="Hel"');
    expect(html).not.toContain("is back");
  });
});
