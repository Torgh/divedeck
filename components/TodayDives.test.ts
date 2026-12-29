import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TripView } from "@/lib/tripViews";
import { TodayDives } from "./TodayDives";
import { UnitsProvider } from "./Units";

/** UnitsProvider with its children optional, as createElement passes them separately. */
const Units = UnitsProvider as (props: { fixed: "metric"; children?: ReactNode }) => ReactNode;

/** The card as the page shows it: with the units around it. */
const render = (props: Parameters<typeof TodayDives>[0]) => renderToStaticMarkup(createElement(Units, { fixed: "metric" }, createElement(TodayDives, props)));

const card = (itemId: string, date: string, more: object = {}) => ({ itemId, title: `Card ${itemId}`, date, prep: null, logged: [], loggedThatDay: [], notes: [], check: { status: null, reasons: [] }, state: "none", changes: [], ...more });
const trip = (dives: object[]) => ({ id: "t1", name: "Koh Tao", dives }) as unknown as TripView;
const now = new Date(2027, 0, 12, 7, 0);

describe("TodayDives", () => {
  it("lists today's dives with depth, gas, verdict and a link to each card", () => {
    const html = render({
        trip: trip([
          card("a", "2027-01-12", { site: "Sail Rock", startTime: "08:00", maxDepthM: 30, gas: "EAN32", state: "check", verdict: { status: "check", summary: "Plan the turn pressure", savedAt: "" } }),
          card("b", "2027-01-13", { site: "Chumphon" }),
        ]),
        now,
    });
    expect(html).toContain("Today you dive");
    expect(html).toContain("Sail Rock");
    expect(html).toContain("EAN32");
    expect(html).toContain("Plan the turn pressure");
    expect(html).toContain('href="/trips/t1#card-a"');
    expect(html).not.toContain("Chumphon");
  });

  it("doesn't call a dive ready once its plan has changed", () => {
    const html = render({ trip: trip([card("a", "2027-01-12", { state: "changed", verdict: { status: "ready", summary: "All set", savedAt: "" }, check: { status: "check", reasons: ["Too deep for your card."] } })]), now });
    expect(html).toContain("Plan changed");
    expect(html).toContain("Too deep for your card.");
    expect(html).not.toContain("All set");
  });

  it("says tomorrow when there is nothing today, and nothing when the next dive is later", () => {
    expect(render({ trip: trip([card("b", "2027-01-13")]), now })).toContain("Tomorrow you dive");
    expect(render({ trip: trip([card("b", "2027-01-20")]), now })).toBe("");
  });
});
