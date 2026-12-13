import type { diveStreak, NoFly, stillToFill } from "@/lib/onTrip";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";

/** The diver's local time as the dive computer writes it, "YYYY-MM-DDTHH:MM". */
export function localNow(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * On a dive trip: when it is safe to fly, days of diving in a row, and the last day's dives still
 * missing the lead and how they felt. Shared by the web app and the phone app (offline).
 */
export function OnTripNow({
  noFly,
  streak,
  toFill,
  diveHref,
}: {
  noFly: NoFly | null;
  streak: ReturnType<typeof diveStreak>;
  toFill: ReturnType<typeof stillToFill>;
  diveHref: (id: string) => string;
}) {
  const t = useT();
  const lang = useLang();
  const flying = noFly && noFly.hoursLeft > 0;
  if (!flying && streak.days < 2 && !toFill.length) return null;
  return (
    <section className="card stack" aria-labelledby="trip-now-h">
      <h2 id="trip-now-h">{t("onTrip.title")}</h2>
      {flying && (
        <p>
          <strong>{t("onTrip.noFly", { time: formatDate(noFly.flyFrom, true, lang), hours: Math.ceil(noFly.hoursLeft) })}</strong>{" "}
          <span className="muted">{t(`onTrip.reason.${noFly.reason}`, { hours: noFly.neededHours })}</span>
        </p>
      )}
      {streak.days >= 2 && (
        <p className={streak.restAdvised ? "notice warning" : undefined}>
          {t("onTrip.streak", { days: streak.days, today: streak.divesToday })} {streak.restAdvised && t("onTrip.rest")}
        </p>
      )}
      {toFill.length > 0 && (
        <div>
          <p style={{ margin: 0 }}>{t("onTrip.fill")}</p>
          <ul className="bin-list">
            {toFill.map((d) => (
              <li key={d.id}>
                <a href={diveHref(d.id)}>{t("onTrip.dive", { seq: d.seq })}</a>
                <span className="muted">{d.missing.map((m) => t(`onTrip.missing.${m}`)).join(", ")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
