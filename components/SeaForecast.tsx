"use client";

import { useState } from "react";
import { formatDate, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { localNow } from "@/lib/onTrip";
import { FORECAST_DAYS, type MarineDay } from "@/lib/sites";
import { useUnits } from "./Units";
import { api } from "./useLive";

const KMH_PER_KNOT = 1.852;
/** Without the trip's dates: the days a diver can still choose between. */
const NEXT_DAYS = 5;

/** The days to ask for: the trip's that are still to come, or the next few. */
export function forecastDays(today: string, startDate?: string, endDate?: string): { start: string; days: number } {
  if (!startDate || (endDate ?? startDate) < today) return { start: today, days: NEXT_DAYS };
  const start = startDate > today ? startDate : today;
  const days = Math.round((Date.parse(endDate ?? startDate) - Date.parse(start)) / 86_400_000) + 1;
  return { start, days: Math.min(FORECAST_DAYS, Math.max(1, days)) };
}

/** The waves, the water and the surface current at a site on the trip's days; asked for on a tap, as it needs the internet. */
export function SeaForecast({ lat, lng, startDate, endDate }: { lat: number; lng: number; startDate?: string; endDate?: string }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const [found, setFound] = useState<{ days: MarineDay[]; tooFar: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function ask() {
    setBusy(true);
    setFailure(null);
    try {
      const today = localNow().slice(0, 10);
      const { start, days } = forecastDays(today, startDate, endDate);
      setFound(await api(`/api/sites/forecast?${new URLSearchParams({ lat: String(lat), lng: String(lng), start, days: String(days), today })}`, "GET"));
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack" style={{ gap: "var(--space-2)" }}>
      <div className="row">
        <button type="button" className="button small" disabled={busy} onClick={() => void ask()}>
          {busy ? t("sites.asking") : t("sites.forecast")}
        </button>
      </div>
      {found && !found.days.length && <p className="muted" role="status">{t(found.tooFar ? "sites.forecastTooFar" : "sites.forecastNone", { n: FORECAST_DAYS })}</p>}
      {found && found.days.length > 0 && (
        <>
          <ul className="row-list">
            {found.days.map((d) => (
              <li key={d.date}>
                <span>{formatDate(d.date, false, lang)}</span>
                <span className="secondary">
                  {[
                    d.waveMaxM !== null && t("sites.waves", { height: show("depth", d.waveMaxM) }),
                    d.waterTempC !== null && t("sites.water", { temp: show("temperature", d.waterTempC, 0) }),
                    d.currentMaxKmh !== null && t("sites.current", { speed: formatNumber(d.currentMaxKmh / KMH_PER_KNOT, 1, "kn", lang) }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted">{t("sites.forecastNote")}</p>
        </>
      )}
      {failure && <div className="error" role="alert">{failure}</div>}
    </div>
  );
}
