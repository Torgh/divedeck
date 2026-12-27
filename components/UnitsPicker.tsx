"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/useLang";
import type { UnitSystem } from "@/lib/measure";
import { useUnits } from "./Units";

/** Metric or imperial for everything the pages show; the log itself stays metric. */
export function UnitsPicker() {
  const { system, setSystem } = useUnits();
  const t = useT();
  const [failure, setFailure] = useState<string | null>(null);
  const choose = (next: UnitSystem) => setSystem(next).then(() => setFailure(null), (err: Error) => setFailure(err.message));
  return (
    <div className="card stack" id="units">
      <h2>{t("settings.units")}</h2>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: "0.4rem" }}>
        <legend className="muted">{t("settings.unitsHow")}</legend>
        <label className="row" style={{ gap: "0.5rem" }}>
          <input type="radio" name="units" checked={system === "metric"} onChange={() => choose("metric")} />
          {t("settings.metric")}
        </label>
        <label className="row" style={{ gap: "0.5rem" }}>
          <input type="radio" name="units" checked={system === "imperial"} onChange={() => choose("imperial")} />
          {t("settings.imperial")}
        </label>
      </fieldset>
      <p className="muted" style={{ margin: 0 }}>
        {t("settings.unitsNote")}
      </p>
      {failure && <div className="error" role="alert">{failure}</div>}
    </div>
  );
}
