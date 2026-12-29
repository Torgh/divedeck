import Link from "next/link";
import { formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { TripView } from "@/lib/tripViews";
import { useUnits } from "./Units";

/** The trip as it was dived: how much, how deep, what was new and how it went, once dives are logged. */
export function TripRecap({ recap: r }: { recap: NonNullable<TripView["recap"]> }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const tile = (label: string, value: string, note?: string | null, href?: string) => (
    <div className="tile" key={label}>
      <div className="label">{label}</div>
      <div className="value">{href ? <Link href={href}>{value}</Link> : value}</div>
      {note && <div className="note">{note}</div>}
    </div>
  );
  return (
    <section className="card stack" aria-labelledby="recap-h">
      <h2 id="recap-h">{t("recap.title")}</h2>
      <div className="tiles">
        {tile(t("year.dives"), String(r.dives), t("year.days", { n: r.days }))}
        {tile(t("year.underwater"), `${Math.floor(r.minutes / 60)} h ${r.minutes % 60} min`)}
        {r.deepest && tile(t("year.deepest"), show("depth", r.deepest.maxDepthM), `#${r.deepest.seq}`, `/dives/${r.deepest.id}`)}
        {r.best && tile(t("year.best"), String(r.best.score), `#${r.best.seq}`, `/dives/${r.best.id}`)}
        {r.rmv && tile(t("year.rmv"), `${show("flow", r.rmv.first)} → ${show("flow", r.rmv.last)}`, t("recap.firstLast"))}
        {r.costPerDive && tile(t("recap.costPerDive"), `${formatNumber(r.costPerDive.amount, r.costPerDive.amount < 100 ? 2 : 0, "", lang)} ${r.costPerDive.currency}`, t("recap.costFrom"))}
      </div>
      {r.siteNames.length > 0 && (
        <p style={{ margin: 0 }}>
          <strong>{t("year.sites", { n: r.siteNames.length })}:</strong> {r.siteNames.join(", ")}
          {r.newSites.length > 0 && <span className="muted"> · {t("year.newSites", { names: r.newSites.join(", ") })}</span>}
        </p>
      )}
      {r.life.length > 0 && (
        <p style={{ margin: 0 }}>
          <strong>{t("year.species", { n: r.life.length })}:</strong> {r.life.join(", ")}
          {r.newSpecies.length > 0 && <span className="muted"> · {t("year.newSpecies", { names: r.newSpecies.join(", ") })}</span>}
        </p>
      )}
      {r.photos.length > 0 && (
        <div className="row" style={{ flexWrap: "wrap" }}>
          {r.photos.map((p) => (
            <a key={p.url} className="button small" href={p.url} target="_blank" rel="noreferrer">
              {p.caption || t("memories.photo")} · #{p.seq}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
