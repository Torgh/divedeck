/**
 * What the phone reminds of when DiveDeck is closed: when it is time to fly, gear due for service and
 * documents running out, what is still to do before a trip, and the day's dives to log or fill in. Worked out from the log on the phone;
 * nothing is sent anywhere.
 */

import { serviceDue } from "./gearService";
import { type Key, type Lang, type Params, translate } from "./i18n";
import type { Kit } from "./kit";
import { noFlyFromLog, stillToFill } from "./onTrip";
import { type DiveRecord, effectiveDive } from "./record";
import type { TripPlan } from "./trip";
import { firstChecks, tripRow } from "./tripViews";

export interface PhoneNotice {
  /** The same for the same thing, so a newer one takes the place of the older. */
  id: number;
  /** Local time, "YYYY-MM-DDTHH:MM". */
  at: string;
  title: string;
  body: string;
  /** The page it opens. */
  path: string;
}

const SERVICE_DAYS = [14, 0];
const DOCUMENT_DAYS = [30, 0];
const TRIP_DAYS = [7, 2];
/** After the last dive and dinner, while the day is still fresh. */
const EVENING = "20:00";
/** Android keeps a limited number of alarms per app; these are the soonest. */
export const MAX_NOTICES = 40;

const daysBefore = (date: string, days: number) => new Date(Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** A positive 31-bit number from a name: what Android tells notifications apart by. */
function idOf(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) & 0x7fffffff;
  return h || 1;
}

export function phoneNotices({ dives, kit, trips }: { dives: DiveRecord[]; kit: Kit; trips: TripPlan[] }, now: string, lang: Lang): PhoneNotice[] {
  const t = (key: Key, params?: Params) => translate(lang, key, params);
  const out: PhoneNotice[] = [];
  const add = (name: string, at: string, title: string, body: string, path: string) => {
    if (at > now) out.push({ id: idOf(name), at, title, body, path });
  };

  const fly = noFlyFromLog(dives, now);
  if (fly) add("fly", fly.flyFrom, t("notices.flyTitle"), t("notices.flyBody", { hours: fly.neededHours }), "/");

  const day = now.slice(0, 10);
  const dived = new Set(dives.map((r) => effectiveDive(r).start?.slice(0, 10)));
  const toFill = new Map(stillToFill(dives, now).map((d) => [d.id, d]));
  const unfilled = dives.filter((r) => toFill.has(r.id) && effectiveDive(r).start?.startsWith(day));
  if (unfilled.length) {
    const first = toFill.get(unfilled[0].id)!;
    add("evening", `${day}T${EVENING}`, unfilled.length > 1 ? t("notices.fillSeveral", { n: unfilled.length }) : t("finish.title", { seq: first.seq }), t("notices.fillBody"), `/dives/${first.id}#went`);
  }
  // Days with dives planned and none in the log: once one is there, the log plans anew and this one goes.
  const planned = new Set(trips.flatMap((p) => p.dives.map((d) => d.date)).filter((d): d is string => !!d && d >= day && !dived.has(d)));
  for (const date of planned) add(`log:${date}`, `${date}T${EVENING}`, t("notices.logTitle"), t("notices.logBody"), "/file");

  for (const item of kit.items) {
    const due = item.rented ? null : serviceDue(item);
    if (!due) continue;
    for (const d of SERVICE_DAYS) add(`service:${item.id}:${d}`, `${daysBefore(due, d)}T10:00`, t("notices.serviceTitle", { name: item.name }), d ? t("notices.serviceBody", { n: d }) : t("notices.today"), "/gear");
  }
  for (const doc of kit.documents ?? []) {
    if (!doc.expires) continue;
    for (const d of DOCUMENT_DAYS) add(`document:${doc.id}:${d}`, `${daysBefore(doc.expires, d)}T10:00`, t("notices.documentTitle", { name: doc.name || t(`before.doc.${doc.kind}`) }), d ? t("notices.documentBody", { n: d }) : t("notices.today"), "/logbook");
  }
  const today = new Date(`${now.slice(0, 10)}T12:00:00Z`);
  const checks = firstChecks(dives, kit, today);
  for (const plan of trips) {
    const row = tripRow(plan, today, checks(plan));
    const open = row.openTodos + row.toCheck;
    if (!row.startDate || !open) continue;
    for (const d of TRIP_DAYS) add(`trip:${plan.id}:${d}`, `${daysBefore(row.startDate, d)}T18:00`, t("notices.tripTitle", { trip: plan.name, n: d }), t("notices.tripBody", { n: open }), `/trips/${plan.id}#todos`);
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).slice(0, MAX_NOTICES);
}
