import Link from "next/link";
import { useT } from "@/lib/i18n/useLang";
import { isReady } from "@/lib/cardCheck";
import { gasText } from "@/lib/gasText";
import { diveDayAhead, type TripView } from "@/lib/tripViews";
import { Icon } from "./Icons";
import { useUnits } from "./Units";

/** The verdict in a line, while it holds; else the first thing the log says to sort out. */
const line = (card: TripView["dives"][number]) => (card.state !== "changed" && card.verdict ? card.verdict.summary : card.check.reasons[0]);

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
                  {[card.maxDepthM !== undefined ? t("today.maxDepth", { depth: show("depth", card.maxDepthM) }) : null, card.gas ? gasText(card.gas, t) : null, card.center || null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {line(card) && <span className="muted">{line(card)}</span>}
              </span>
              {card.state !== "none" &&
                (isReady(card.state) ? (
                  <span className="badge good">
                    {Icon.check}
                    {t(`prep.ui.state.${card.state}`)}
                  </span>
                ) : (
                  <span className="badge warning">
                    {Icon.alert}
                    {t(`prep.ui.state.${card.state}`)}
                  </span>
                ))}
            </Link>
          </li>
        ))}
      </ul>
      <div className="row">
        {/* Large, for the boat. */}
        <Link className="button primary" href="/today">
          {t("today.open")}
        </Link>
        <Link className="button" href="/plan">
          {t("today.plan")}
        </Link>
      </div>
    </section>
  );
}
