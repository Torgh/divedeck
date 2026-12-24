import Link from "next/link";
import { formatDateRange, formatTripWhen } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { TripRow } from "@/lib/tripViews";
import { Icon } from "./Icons";
import { useUnits } from "./Units";

/**
 * A trip as a card: when, where, and how far its preparation is (or, once past, the dives logged).
 * The card opens the trip; what is still to check or sort out opens that part of it.
 */
export function TripCard({ trip: t }: { trip: TripRow }) {
  const { range } = useUnits();
  const tr = useT();
  const lang = useLang();
  const left = t.cards - t.prepared;
  // The whole preparation: the dive cards with nothing left to check and the to-dos done.
  const total = t.cards + t.todoCount;
  const ready = t.readyCards + (t.todoCount - t.openTodos);
  const depth = (s: TripRow["chosenSites"][number]) => range("depth", s.minDepthM, s.maxDepthM);
  const past = t.when === "past";
  return (
    <article className="card trip-card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className={`eyebrow ${past ? "quiet" : "coming"}`}>{formatTripWhen(t, new Date(), lang)}</span>
        {past ? (
          <span className="badge">{tr("tripCard.logged", { n: t.loggedDives })}</span>
        ) : (
          t.cards > 0 &&
          (t.toCheck > 0 || left > 0 ? (
            <Link className="badge warning" href={`/trips/${t.id}#days-h`}>
              {Icon.alert}
              {[t.toCheck ? tr("tripCard.toCheck", { n: t.toCheck }) : null, left ? tr("tripCard.toPrepare", { n: left }) : null].filter(Boolean).join(" · ")}
            </Link>
          ) : (
            <span className="badge good">
              {Icon.check}
              {tr("tripCard.allPrepared")}
            </span>
          ))
        )}
      </div>
      <h2>
        {/* Stretched over the whole card (CSS); the links inside the card sit above it. */}
        <Link className="stretched" href={`/trips/${t.id}`}>
          {t.name}
        </Link>
      </h2>
      <span className="secondary">
        {[
          formatDateRange(t.startDate, t.endDate, lang),
          t.destination?.toLowerCase() === t.name.toLowerCase() ? null : t.destination,
          t.diveDays ? tr("tripCard.diveDays", { n: t.diveDays }) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {!past && t.openTodos > 0 && (
        <Link className="open-todos" href={`/trips/${t.id}#todos`}>
          {Icon.alert}
          {tr("tripCard.openTodos", { n: t.openTodos })}
        </Link>
      )}
      {t.chosenSites.length > 0 && (
        <span className="muted" style={{ fontSize: "0.85rem" }}>
          {tr("tripCard.sites", { sites: t.chosenSites.map((s) => [s.name, depth(s)].filter(Boolean).join(" ")).join(" · ") })}
        </span>
      )}
      {!past && total > 0 && (
        <div className="stack" style={{ gap: "var(--space-1)" }}>
          <div className={`meter ${ready === total ? "full" : ""}`} role="img" aria-label={tr("tripCard.ready", { done: ready, n: total })}>
            <span style={{ width: `${(100 * ready) / total}%` }} />
          </div>
          <span className="muted" style={{ fontSize: "0.85rem" }}>
            {t.todoCount ? tr("tripCard.ready", { done: ready, n: total }) : tr("tripCard.prepared", { done: ready, n: t.cards })}
          </span>
        </div>
      )}
    </article>
  );
}
