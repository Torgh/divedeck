"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/useLang";
import type { SiteCandidate } from "@/lib/sites";
import type { TripShop } from "@/lib/trip";
import { siteFacts } from "./siteFacts";
import { useUnits } from "./Units";
import { api } from "./useLive";

interface Found {
  place: { place: string };
  sites: SiteCandidate[];
  more: number;
  known: number;
}

/** Dive sites on OpenStreetMap around the trip, for the diver to add without the companion. */
export function FindSites({ tripId, shop, destination, startOpen, onAdded }: { tripId: string; shop: TripShop | null; destination?: string; startOpen: boolean; onAdded: () => void }) {
  const t = useT();
  const { range } = useUnits();
  const [open, setOpen] = useState(startOpen);
  const [place, setPlace] = useState("");
  const [km, setKm] = useState("30");
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function act(what: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await what();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const search = () =>
    act(async () => {
      setFound(null);
      setFound(await api<Found>(`/api/trips/${tripId}/sites/search?${new URLSearchParams({ place, km })}`, "GET"));
    });
  const add = (site: SiteCandidate) =>
    act(async () => {
      await api(`/api/trips/${tripId}/sites`, "PUT", { id: site.id, name: site.name, lat: site.lat, lng: site.lng, minDepthM: site.minDepthM, maxDepthM: site.maxDepthM, type: site.type, entry: site.entry, source: site.url });
      setFound((now) => now && { ...now, sites: now.sites.filter((s) => s.id !== site.id) });
      onAdded();
    });
  return (
    <details className="card fold-card" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h3>{t("sites.find")}</h3>
      </summary>
      <div className="stack">
        <p className="muted">{t("sites.findHelp")}</p>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <label>
            {t("sites.place")}
            <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder={shop?.name ?? destination ?? t("sites.placeEg")} maxLength={200} />
          </label>
          <label>
            {t("sites.within")}
            <select value={km} onChange={(e) => setKm(e.target.value)}>
              {["10", "30", "60"].map((n) => (
                <option key={n} value={n}>
                  {n} km
                </option>
              ))}
            </select>
          </label>
          <div className="row" style={{ alignSelf: "end" }}>
            <button type="submit" className="button primary" disabled={busy}>
              {busy && !found ? t("sites.searching") : t("sites.search")}
            </button>
          </div>
        </form>
        {failure && <div className="error" role="alert">{failure}</div>}
        {found && (
          <>
            <p role="status">
              {t(found.sites.length ? "sites.foundNear" : found.known ? "sites.foundAllHere" : "sites.foundNone", { place: found.place.place })}
              {found.more > 0 && ` ${t("sites.foundMore", { n: found.more })}`}
            </p>
            <ul className="row-list with-action">
              {found.sites.map((s) => (
                <li key={s.id}>
                  <span>
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.name}
                    </a>
                    <br />
                    <span className="muted">{[`${s.distanceKm} km`, siteFacts({ ...s, distanceKm: undefined }, (min, max) => range("depth", min, max), t)].filter(Boolean).join(" · ")}</span>
                  </span>
                  <button type="button" className="button small" disabled={busy} onClick={() => void add(s)} aria-label={t("sites.addNamed", { name: s.name })}>
                    {t("sites.add")}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
