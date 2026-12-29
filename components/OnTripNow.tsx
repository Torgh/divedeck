import Link from "next/link";
import type { diveStreak, FlightAhead, NoFly, stillToFill } from "@/lib/onTrip";
export { localNow } from "@/lib/onTrip";
import { formatDate, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";

/**
 * On a dive trip: when it is safe to fly, days of diving in a row, and the last day's dives still
 * missing the lead and how they felt. Shared by the web app and the phone app (offline).
 */
export function OnTripNow({
  noFly,
  flight,
  streak,
  toFill,
  onTrip,
  diveHref,
}: {
  noFly: NoFly | null;
  flight: FlightAhead | null;
  streak: ReturnType<typeof diveStreak>;
  toFill: ReturnType<typeof stillToFill>;
  /** A trip is on: without one this is simply after a dive. */
  onTrip: boolean;
  diveHref: (id: string) => string;
}) {
  const t = useT();
  const lang = useLang();
  const flying = noFly && noFly.hoursLeft > 0;
  if (!flying && !flight && streak.days < 2 && !toFill.length) return null;
  return (
    <section className="card stack" aria-labelledby="trip-now-h">
      <h2 id="trip-now-h">{t(onTrip ? "onTrip.title" : "onTrip.after")}</h2>
      {flying && (
        <p>
          <strong>{t("onTrip.noFly", { time: formatDate(noFly.flyFrom, true, lang), hours: Math.ceil(noFly.hoursLeft) })}</strong>{" "}
          <span className="muted">{t(`onTrip.reason.${noFly.reason}`, { hours: noFly.neededHours })}</span>
        </p>
      )}
      {flight && (
        <p className={flight.marginHours !== null && flight.marginHours < 0 ? "notice warning" : undefined}>
          <Link href={`/trips/${flight.tripId}`}>{t("onTrip.flight", { time: formatDate(flight.timeAssumed ? flight.flight.date : flight.departs, !flight.timeAssumed, lang) })}</Link>{" "}
          {flight.marginHours !== null && (
            <strong>
              {flight.marginHours < 0
                ? t("onTrip.tooSoon", { hours: formatNumber(-flight.marginHours, 1, "", lang) })
                : t("onTrip.margin", { hours: formatNumber(flight.marginHours, 1, "", lang) })}
            </strong>
          )}{" "}
          {flight.surfaceBy && t("onTrip.surfaceBy", { time: formatDate(flight.surfaceBy, true, lang) })}
          {flight.timeAssumed && <span className="muted"> {t("onTrip.flightNoTime")}</span>}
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
          <ul className="row-list">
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
