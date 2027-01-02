"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { onPhone } from "@/components/phone";
import { SiteMap } from "@/components/SiteMap";
import { useUnits } from "@/components/Units";
import { WishList } from "@/components/WishList";
import { api, useLive } from "@/components/useLive";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { SiteEntry } from "@/lib/siteCatalogue";
import type { WishView } from "@/lib/wishes";

type Data = { version: string; sites: SiteEntry[]; wishes: WishView[] };

/** Renaming a site, or merging it into another one, on every dive at it. */
function SiteEdit({ site, others, onDone }: { site: SiteEntry; others: SiteEntry[]; onDone: () => void }) {
  const t = useT();
  const [name, setName] = useState(site.name);
  const [location, setLocation] = useState(site.location ?? "");
  const [into, setInto] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function rename(to: string, from: string[], where?: string) {
    setBusy(true);
    setFailure(null);
    try {
      await api("/api/sites/rename", "POST", { from, to, ...(where !== undefined ? { location: where } : {}) });
      onDone();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const target = others.find((o) => o.key === into);
  return (
    <div className="stack">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void rename(name, site.spellings, location !== (site.location ?? "") ? location : undefined);
        }}
      >
        <label>
          {t("mySites.name")}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          {t("details.location")}
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("details.locationPlaceholder")} />
        </label>
        <div className="row" style={{ alignSelf: "end" }}>
          <button className="button" type="submit" disabled={busy}>
            {site.spellings.length > 1 && name === site.name ? t("mySites.oneSpelling") : t("mySites.rename")}
          </button>
        </div>
      </form>
      {others.length > 0 && (
        <div className="row">
          <select value={into} onChange={(e) => setInto(e.target.value)} aria-label={t("mySites.mergeInto")}>
            <option value="">{t("mySites.mergeInto")}</option>
            {others.map((o) => (
              <option key={o.key} value={o.key}>
                {o.name}
              </option>
            ))}
          </select>
          <button
            className="button"
            type="button"
            disabled={busy || !target}
            onClick={() => target && window.confirm(t("mySites.confirmMerge", { from: site.name, to: target.name, n: site.dives.length })) && void rename(target.name, site.spellings)}
          >
            {t("mySites.merge")}
          </button>
        </div>
      )}
      {failure && <div className="error" role="alert">{failure}</div>}
    </div>
  );
}

/** So many of a site's dives are listed; the older ones fold away. */
const DIVES_SHOWN = 3;

/** A site's dives, the latest first. */
function SiteDives({ dives }: { dives: SiteEntry["dives"] }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  // One more is as short as the line that would hide it.
  const shown = dives.length > DIVES_SHOWN + 1 ? DIVES_SHOWN : dives.length;
  const list = (some: SiteEntry["dives"]) => (
    <ul className="row-list">
      {some.map((d) => (
        <li key={d.id}>
          <Link href={`/dives/${d.id}`}>
            #{d.seq} · {formatDate(d.start, false, lang)}
          </Link>
          <span className="muted">
            {show("depth", d.maxDepthM)} · {Math.round(d.durationMin)} min · {t("mySites.score", { score: d.score ?? "–" })}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {list(dives.slice(0, shown))}
      {shown < dives.length && (
        <details className="older-dives">
          <summary>{t("mySites.older", { n: dives.length - shown })}</summary>
          {list(dives.slice(shown))}
        </details>
      )}
    </>
  );
}

/** Every site the diver has dived, with its dives; spellings merged into one entry. */
export default function SitesPage() {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const { data, error, reload } = useLive<Data>("/api/sites");
  const [editing, setEditing] = useState<string | null>(null);
  const noPosition = onPhone()?.hasPc() === false ? "mySites.noPositionHere" : "mySites.noPosition";
  if (error && !data) return <div className="error" role="alert">{error}</div>;
  if (!data) return <p className="muted">{t("mySites.loading")}</p>;

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("mySites.title")}</h1>
      </div>
      <p className="secondary" style={{ margin: 0 }}>
        {t("mySites.help")}
      </p>
      <WishList wishes={data.wishes} onSaved={reload} />
      {!data.sites.length && <EmptyState title={t("mySites.none")}>{t("mySites.noneHelp")}</EmptyState>}
      {data.sites.length > 1 && (
        <section className="card stack">
          <SiteMap
            label={t("mySites.mapTitle")}
            pins={data.sites.flatMap((s) => (s.position ? [{ key: s.key, name: s.name, lat: s.position.lat, lng: s.position.lng, href: `#site-${s.key.replace(/ /g, "-")}` }] : []))}
          />
          {data.sites.some((s) => !s.position) && (
            <p className="muted" style={{ margin: 0 }}>
              {t(noPosition, { names: data.sites.filter((s) => !s.position).map((s) => s.name).join(", ") })}
            </p>
          )}
        </section>
      )}
      {data.sites.map((s) => (
        <section className="card stack" key={s.key} id={`site-${s.key.replace(/ /g, "-")}`}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <h2 style={{ margin: 0 }}>{s.name}</h2>
              <div className="secondary">
                {[
                  s.location,
                  t("mySites.dives", { n: s.dives.length }),
                  t("mySites.deepest", { depth: show("depth", s.deepestM) }),
                  s.lastStart ? t("mySites.last", { date: formatDate(s.lastStart, false, lang) }) : null,
                  s.water ? t(`water.long.${s.water}`) : null,
                  s.stars !== null ? `★ ${s.stars}` : null,
                  s.wouldReturn.yes || s.wouldReturn.no ? t("mySites.wouldReturn", { yes: s.wouldReturn.yes, no: s.wouldReturn.no }) : null,
                  s.centres.length ? s.centres.join(", ") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {s.spellings.length > 1 && <div className="muted">{t("mySites.spellings", { names: s.spellings.join(", ") })}</div>}
            </div>
            <div className="row">
              <a className="button" href={s.mapUrl} target="_blank" rel="noreferrer">
                {t("mySites.map")}
              </a>
              <button className="button" type="button" onClick={() => setEditing(editing === s.key ? null : s.key)}>
                {t("mySites.edit")}
              </button>
            </div>
          </div>
          {data.sites.length === 1 &&
            (s.position ? (
              <SiteMap small label={t("mySites.mapTitle")} pins={[{ key: s.key, name: s.name, lat: s.position.lat, lng: s.position.lng, href: s.mapUrl }]} />
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                {t(noPosition, { names: s.name })}
              </p>
            ))}
          {editing === s.key && (
            <SiteEdit
              site={s}
              others={data.sites.filter((o) => o.key !== s.key)}
              onDone={() => {
                setEditing(null);
                void reload();
              }}
            />
          )}
          {s.life.length > 0 && (
            <div className="chip-list" aria-label={t("mySites.life")}>
              {s.life.map((l) => (
                <span key={l.name}>{l.dives > 1 ? `${l.name} ×${l.dives}` : l.name}</span>
              ))}
            </div>
          )}
          {s.photos.length > 0 && (
            <div className="row" style={{ flexWrap: "wrap" }}>
              {s.photos.map((p) => (
                <a key={`${p.diveId}${p.url}`} className="button" href={p.url} target="_blank" rel="noreferrer">
                  {p.caption || t("memories.photo")} · #{p.seq}
                </a>
              ))}
            </div>
          )}
          <SiteDives dives={[...s.dives].reverse()} />
        </section>
      ))}
    </div>
  );
}
