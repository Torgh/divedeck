import { fold } from "./fold";
import { formatDate } from "./format";
import { type Lang, LOCALE } from "./i18n";
import type { DiveRow } from "./views";

/** What a dive is found by: its number, date (as shown, the month's full name, 2026-09-14), site, place, buddy, gas and depth. */
export function searchText(d: DiveRow, lang: Lang): string {
  const month = d.start ? new Date(`${d.start.slice(0, 10)}T00:00:00Z`).toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", timeZone: "UTC" }) : "";
  return fold([`#${d.seq}`, formatDate(d.start, true, lang), month, d.start?.slice(0, 10), d.site, d.location, d.buddy, d.gases.join(" "), `${Math.round(d.maxDepthM)}m`].filter(Boolean).join(" "));
}

/** Whether every word typed is somewhere in the dive's text; case and accents don't count, and "30 m" is one word. */
export function matchesDive(d: DiveRow, query: string, lang: Lang): boolean {
  const text = searchText(d, lang);
  return fold(query)
    .replace(/(\d)\s+m(?=\s|$)/g, "$1m")
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}
