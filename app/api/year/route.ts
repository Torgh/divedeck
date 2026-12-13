import { DiveStore } from "@/lib/server/diveStore";
import { assertLocal, handle, HttpError } from "@/lib/server/http";
import { logVersion } from "@/lib/server/version";
import { divingYears, yearSummary } from "@/lib/yearSummary";

/** A year of diving in numbers; ?year=, else the latest year with dives. */
export const GET = handle(async (req) => {
  assertLocal(req);
  const records = await new DiveStore().list();
  const years = divingYears(records);
  const asked = new URL(req.url).searchParams.get("year");
  if (asked !== null && !/^\d{4}$/.test(asked)) throw new HttpError(400, "year is four digits, e.g. 2026.");
  const year = asked ? Number(asked) : (years[0] ?? new Date().getFullYear());
  return { version: await logVersion(), years, summary: yearSummary(records, year) };
});
