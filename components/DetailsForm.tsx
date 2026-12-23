"use client";

import { type FormEvent, useState } from "react";
import { gasLabel } from "@/lib/dive";
import { useT } from "@/lib/i18n/useLang";
import type { DetailsChange } from "@/lib/phoneEdits";
import type { DiveDetails } from "@/lib/record";
import type { SiteSuggestion } from "@/lib/diveDefaults";
import { api } from "./useLive";

/** What the dive computer doesn't record, filled in by the diver. Empty fields are removed; the lead has its own card (DiveLead). */
export function DetailsForm({
  id,
  details,
  onSaved,
  siteSuggestions = [],
}: {
  id: string;
  details: DiveDetails;
  onSaved: () => void;
  /** Sites to pick from: the trip's cards on the dive's day first, then the diver's sites. */
  siteSuggestions?: SiteSuggestion[];
}) {
  const initial = {
    site: details.site ?? "",
    location: details.location ?? "",
    buddy: details.buddy ?? "",
    tankVolumeL: details.tankVolumeL?.toString() ?? "",
    gas: details.gas ? gasLabel({ id: "", name: "", ...details.gas }) : "",
    notes: details.notes ?? "",
  };
  const t = useT();
  const [form, setForm] = useState(initial);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const fromTrip = siteSuggestions.find((s) => s.trip);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const volume = form.tankVolumeL.trim().replace(",", ".");
    if (volume && !(Number(volume) > 0)) {
      setStatus({ ok: false, text: t("details.badVolume") });
      return;
    }
    setSaving(true);
    try {
      const change: DetailsChange = {
        site: form.site,
        location: form.location,
        buddy: form.buddy,
        notes: form.notes,
        tankVolumeL: volume ? Number(volume) : null,
        gas: form.gas.trim() || null,
      };
      await api(`/api/dives/${id}`, "PATCH", change);
      setStatus({ ok: true, text: t("details.saved") });
      onSaved();
    } catch (err) {
      setStatus({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={save}>
      <label>
        {t("details.site")}
        <input value={form.site} onChange={set("site")} placeholder={t("details.sitePlaceholder")} list={siteSuggestions.length ? `sites-${id}` : undefined} />
        {siteSuggestions.length > 0 && (
          <datalist id={`sites-${id}`}>
            {siteSuggestions.map((s) => (
              <option key={s.name} value={s.name}>
                {[s.location, s.trip].filter(Boolean).join(" · ")}
              </option>
            ))}
          </datalist>
        )}
        {!form.site && fromTrip && (
          <button
            type="button"
            className="link-button"
            onClick={() => setForm({ ...form, site: fromTrip.name, location: form.location || (fromTrip.location ?? "") })}
          >
            {t("details.fromTrip", { site: fromTrip.name, trip: fromTrip.trip! })}
          </button>
        )}
      </label>
      <label>
        {t("details.location")}
        <input value={form.location} onChange={set("location")} placeholder={t("details.locationPlaceholder")} />
      </label>
      <label>
        {t("details.buddy")}
        <input value={form.buddy} onChange={set("buddy")} />
      </label>
      <label>
        {t("details.volume")}
        <input value={form.tankVolumeL} onChange={set("tankVolumeL")} inputMode="decimal" placeholder={t("details.volumePlaceholder")} />
      </label>
      <label>
        {t("details.gas")}
        <input value={form.gas} onChange={set("gas")} placeholder="air, EAN32, Tx 18/45" />
      </label>
      <label className="wide">
        {t("details.notes")}
        <textarea value={form.notes} onChange={set("notes")} rows={3} />
      </label>
      <div className="row wide">
        <button className="button primary" type="submit" disabled={saving}>
          {saving ? t("common.saving") : t("details.save")}
        </button>
        {status && (
          <span className={status.ok ? "secondary" : ""} role="status" style={status.ok ? undefined : { color: "var(--critical)" }}>
            {status.text}
          </span>
        )}
      </div>
    </form>
  );
}
