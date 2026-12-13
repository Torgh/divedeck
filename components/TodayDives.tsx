import Link from "next/link";
import { useT } from "@/lib/i18n/useLang";
import { diveDayAhead, type TripView } from "@/lib/tripViews";
import { Icon } from "./Icons";
import { useUnits } from "./Units";

/**
 * Today's dives on the trip (or else tomorrow's): where, how deep, the gas and the companion's
 * verdict, each opening its card. On the dashboard of the web app and the phone app, during a trip.
 */
export function TodayDives({ trip, now }: { trip: TripView; now: Date }) {
  const { show } = useUnits();
  const t = useT();
  const ahead = diveDayAhead(trip.dives, now);
  if (!ahead) return null;
  return (
    <section className="card today-dives" aria-labelledby="today-h">
      <span className="eyebrow coming">{trip.name}</span>
      <h2 id="today-h">{t(ahead.when === "today" ? "today.title" : "today.tomorrow")}</h2>
      <ul>
        {ahead.cards.map((card) => (
          <li key={card.itemId}>
            <Link href={`/trips/${trip.id}#card-${card.itemId}`} className="today-card">
              <span className="when figures">{card.startTime ?? ""}</span>
              <span className="what">
                <strong>{card.site || card.title}</strong>
                <span className="secondary figures">
                  {[card.maxDepthM !== undefined ? t("today.maxDepth", { depth: show("depth", card.maxDepthM) }) : null, card.gas || null, card.center || null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {card.verdict && <span className="muted">{card.verdict.summary}</span>}
              </span>
              {card.verdict &&
                (card.verdict.status === "ready" ? (
                  <span className="badge good">
                    {Icon.check}
                    {t("today.ready")}
                  </span>
                ) : (
                  <span className="badge warning">
                    {Icon.alert}
                    {t("today.check")}
                  </span>
                ))}
            </Link>
          </li>
        ))}
      </ul>
      <div className="row">
        <Link className="button" href="/plan">
          {t("today.plan")}
        </Link>
      </div>
    </section>
  );
}
