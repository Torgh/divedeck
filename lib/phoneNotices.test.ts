import { describe, expect, it } from "vitest";
import { LANGS } from "./i18n";
import { emptyKit, type Kit } from "./kit";
import { manualDive } from "./manualDive";
import { MAX_NOTICES, phoneNotices } from "./phoneNotices";
import type { TripPlan } from "./trip";

const NOW = "2027-02-10T12:00";
const dive = (start: string) => manualDive({ start, maxDepthM: 18, durationMin: 60 }, "2027-02-10T11:00:00.000Z", "a".repeat(24));
const kit = (change: Partial<Kit>): Kit => ({ ...emptyKit(), ...change });
const trip = (change: Partial<TripPlan>) => ({ id: "t1", name: "Red Sea", startDate: "2027-02-20", endDate: "2027-02-27", dives: [], updatedAt: "2027-01-01T00:00:00.000Z", ...change }) as TripPlan;
const todo = (id: string, done = false) => ({ id, text: id, done });
const none = { dives: [], kit: emptyKit(), trips: [] };

describe("what the phone reminds of", () => {
  it("is nothing when nothing is coming", () => {
    expect(phoneNotices(none, NOW, "en")).toEqual([]);
    expect(phoneNotices({ ...none, dives: [dive("2027-02-01T09:00")] }, NOW, "en")).toEqual([]);
  });

  it("says when the wait before flying is over", () => {
    expect(phoneNotices({ ...none, dives: [dive("2027-02-10T09:00")] }, NOW, "en")).toMatchObject([{ at: "2027-02-10T22:00", path: "/", body: expect.stringContaining("12 hours") }]);
  });

  it("warns of service and documents ahead and on the day; not for rented gear, nor for what has passed", () => {
    const items = [
      { id: "reg", name: "Regulator", kind: "regulator", lastService: "2026-02-20", serviceMonths: 12 },
      { id: "rent", name: "BCD", kind: "bcd", lastService: "2026-02-20", serviceMonths: 12, rented: true },
    ] as Kit["items"];
    const documents = [{ id: "ins", kind: "insurance" as const, expires: "2027-04-01" }];
    const all = phoneNotices({ ...none, kit: kit({ items, documents }) }, NOW, "en");
    // 14 days before the service was on 6 February.
    expect(all.map((n) => n.at)).toEqual(["2027-02-20T10:00", "2027-03-02T10:00", "2027-04-01T10:00"]);
    expect(all[0]).toMatchObject({ title: "Regulator: service", path: "/gear" });
  });

  it("asks before a trip only while something is left to do", () => {
    const open = phoneNotices({ ...none, trips: [trip({ todos: [todo("visa"), todo("hotel", true)] as TripPlan["todos"] })] }, NOW, "en");
    expect(open).toMatchObject([
      { at: "2027-02-13T18:00", title: "Red Sea: in 7 days", path: "/trips/t1#todos" },
      { at: "2027-02-18T18:00", title: "Red Sea: in 2 days" },
    ]);
    expect(phoneNotices({ ...none, trips: [trip({ todos: [todo("visa", true)] as TripPlan["todos"] })] }, NOW, "en")).toEqual([]);
  });

  it("keeps each one's number whatever else changes, in every language, and not too many", () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ id: `i${i}`, name: `Item ${i}`, kind: "other", lastService: "2027-01-01", serviceMonths: 6 })) as unknown as Kit["items"];
    const many = phoneNotices({ ...none, kit: kit({ items }) }, NOW, "en");
    expect(many).toHaveLength(MAX_NOTICES);
    expect(new Set(many.map((n) => n.id)).size).toBe(MAX_NOTICES);
    const one = { ...none, dives: [dive("2027-02-10T09:00")] };
    const ids = LANGS.map((l) => phoneNotices(one, NOW, l)[0]);
    expect(new Set(ids.map((n) => n.id)).size).toBe(1);
    for (const n of ids) expect(n.title + n.body).not.toMatch(/[{}]/);
    expect(phoneNotices({ ...one, kit: kit({ items }) }, NOW, "en")[0].id).toBe(ids[0].id);
  });
});
