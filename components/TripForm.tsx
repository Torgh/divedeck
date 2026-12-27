"use client";

import { type FormEvent, useState } from "react";
import { DRAFT_MS, forget, keep, type Kept, readKept } from "@/components/kept";
import { api } from "@/components/useLive";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { localNow } from "@/lib/onTrip";
import type { OwnTripForm } from "@/lib/ownTrip";
import { parseGas } from "@/lib/record";
import type { TripView } from "@/lib/tripViews";

interface DiveFields {
  /** For React; a saved dive's own id is `itemId`. */
  key: number;
  itemId?: string;
  site: string;
  date: string;
  startTime: string;
  center: string;
  maxDepthM: string;
  gas: string;
  dives: string;
}

interface Fields {
  form: { name: string; destination: string; startDate: string; endDate: string; flightDate: string; flightTime: string };
  dives: DiveFields[];
}

/** A trip typed but not saved yet. */
interface Draft extends Fields {
  /** The saved trip's `updatedAt` it was typed over. */
  over?: string;
}

let keys = 0;
const text = (v: string | number | undefined) => (v === undefined ? "" : String(v));
const given = (v: string) => v.trim() || undefined;

/** The form as the saved trip fills it in; empty for a new one. */
function fieldsOf(trip: TripView | undefined): Fields {
  const flight = trip?.flights.at(-1);
  return {
    form: {
      name: trip?.name ?? "",
      destination: trip?.destination ?? "",
      startDate: trip?.dates.start ?? "",
      endDate: trip?.dates.end ?? "",
      flightDate: flight?.date ?? "",
      flightTime: flight?.time ?? "",
    },
    dives: (trip?.dives ?? []).map((d) => ({
      key: ++keys,
      itemId: d.itemId,
      site: d.site ?? d.title,
      date: text(d.date),
      startTime: text(d.startTime),
      center: text(d.center),
      maxDepthM: text(d.maxDepthM),
      gas: text(d.gas),
      dives: text(d.dives),
    })),
  };
}

/** Where a trip's unsaved changes are kept; a new trip has a place of its own. */
export const tripDraftKey = (trip?: { id: string }) => (trip ? `divedeck-trip-draft-${trip.id}` : "divedeck-trip-draft");

/**
 * What was typed and not saved. Not over a trip changed since (by the companion, on the phone): saving
 * the old form would undo that change.
 */
function readDraft(trip: TripView | undefined): Kept<Draft> | null {
  const kept = readKept<Draft>(tripDraftKey(trip), DRAFT_MS);
  if (!kept?.value.form || !Array.isArray(kept.value.dives) || kept.value.over !== trip?.updatedAt) return null;
  // The keys are of an earlier visit: new ones, so a dive added now doesn't share one.
  return { ...kept, value: { ...kept.value, dives: kept.value.dives.map((d) => ({ ...d, key: ++keys })) } };
}

/** A trip planned here, without TripDeck: added on its own page, changed on the trip's. */
export function TripForm({ trip, onSaved, onCancel }: { trip?: TripView; onSaved: (id: string) => void; onCancel: () => void }) {
  const t = useT();
  const lang = useLang();
  const [restored, setRestored] = useState(() => readDraft(trip));
  const [{ form, dives }, setFields] = useState<Fields>(() => restored?.value ?? fieldsOf(trip));
  const change = (part: Partial<Fields>) => {
    const next = { form, dives, ...part };
    setFields(next);
    // The depths here are in metres, whatever the diver's units.
    keep<Draft>(tripDraftKey(trip), "metric", { ...next, over: trip?.updatedAt });
  };
  const setDives = (next: DiveFields[]) => change({ dives: next });
  function startOver() {
    forget(tripDraftKey(trip));
    setFields(fieldsOf(trip));
    setRestored(null);
  }
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => change({ form: { ...form, [key]: e.target.value } });
  const setDive = (key: number, field: Exclude<keyof DiveFields, "key" | "itemId">) => (e: { target: { value: string } }) => setDives(dives.map((d) => (d.key === key ? { ...d, [field]: e.target.value } : d)));
  /** The next dive starts from the one above: the same day, centre and gas are the usual case. */
  const addDive = () => {
    const last = dives.at(-1);
    setDives([...dives, { key: ++keys, site: "", date: last?.date || form.startDate, startTime: "", center: last?.center ?? "", maxDepthM: "", gas: last?.gas ?? "", dives: "" }]);
  };

  /** What the form says, or why it can't be saved. */
  function content(): OwnTripForm {
    if (form.startDate && form.endDate && form.endDate < form.startDate) throw new Error(t("tripForm.endsBefore"));
    if (form.flightTime && !form.flightDate) throw new Error(t("tripForm.flightNoDate"));
    return {
      name: form.name.trim(),
      destination: given(form.destination),
      startDate: given(form.startDate),
      endDate: given(form.endDate),
      ...(form.flightDate ? { flight: { date: form.flightDate, time: given(form.flightTime) } } : {}),
      dives: dives.map((d) => {
        const number = (value: string, ok: (n: number) => boolean, message: string) => {
          if (!value.trim()) return undefined;
          const n = Number(value.trim().replace(",", "."));
          if (!ok(n)) throw new Error(message);
          return n;
        };
        // A gas saved earlier ("nitrox", from the companion) may stay as it was.
        if (d.gas.trim() && !parseGas(d.gas) && trip?.dives.find((x) => x.itemId === d.itemId)?.gas !== d.gas) throw new Error(t("tripForm.badGas", { gas: d.gas.trim() }));
        return {
          itemId: d.itemId,
          site: d.site.trim(),
          date: given(d.date),
          startTime: given(d.startTime),
          center: given(d.center),
          maxDepthM: number(d.maxDepthM, (n) => n > 0 && n <= 200, t("tripForm.badDepth", { site: d.site.trim() })),
          gas: given(d.gas),
          dives: number(d.dives, (n) => Number.isInteger(n) && n >= 1 && n <= 10, t("tripForm.badDives", { site: d.site.trim() })),
        };
      }),
    };
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    setSaving(true);
    try {
      const { id } = await api<{ id: string }>(trip ? `/api/trips/${encodeURIComponent(trip.id)}` : "/api/trips", trip ? "PUT" : "POST", content());
      forget(tripDraftKey(trip));
      onSaved(id);
    } catch (err) {
      setFailure((err as Error).message);
      setSaving(false);
    }
  }

  function cancel() {
    forget(tripDraftKey(trip));
    onCancel();
  }

  return (
    <form className="card stack" onSubmit={save}>
      {restored && (
        <div className="notice row" role="status">
          <span>{t("tripForm.restored", { when: formatDate(localNow(new Date(restored.at)), true, lang) })}</span>
          <button type="button" className="button small" onClick={startOver}>
            {t("tripForm.startOver")}
          </button>
        </div>
      )}
      <div className="form">
        <label>
          {t("tripForm.name")}
          <input value={form.name} onChange={set("name")} required maxLength={200} placeholder={t("tripForm.nameExample")} />
        </label>
        <label>
          {t("tripForm.destination")}
          <input value={form.destination} onChange={set("destination")} maxLength={200} />
        </label>
        <label className="short">
          {t("tripForm.from")}
          <input type="date" value={form.startDate} onChange={set("startDate")} />
        </label>
        <label className="short">
          {t("tripForm.to")}
          <input type="date" value={form.endDate} min={form.startDate || undefined} onChange={set("endDate")} />
        </label>
        <label className="short">
          {t("tripForm.flightDate")}
          <input type="date" value={form.flightDate} onChange={set("flightDate")} />
        </label>
        <label className="short">
          {t("tripForm.flightTime")}
          <input type="time" value={form.flightTime} onChange={set("flightTime")} />
        </label>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {t("tripForm.flightHelp")}
      </p>

      <h2 style={{ margin: 0 }}>{t("tripForm.dives")}</h2>
      {!dives.length && (
        <p className="muted" style={{ margin: 0 }}>
          {t("tripForm.noDives")}
        </p>
      )}
      {dives.map((d, i) => (
        <fieldset key={d.key} className="trip-dive">
          <legend>{t("tripForm.dive", { n: i + 1 })}</legend>
          <div className="form">
            <label>
              {t("tripForm.site")}
              <input value={d.site} onChange={setDive(d.key, "site")} required maxLength={200} />
            </label>
            <label className="short">
              {t("tripForm.date")}
              <input type="date" value={d.date} onChange={setDive(d.key, "date")} />
            </label>
            <label className="short">
              {t("tripForm.time")}
              <input type="time" value={d.startTime} onChange={setDive(d.key, "startTime")} />
            </label>
            <label className="short">
              {t("tripForm.depth")}
              <input value={d.maxDepthM} onChange={setDive(d.key, "maxDepthM")} inputMode="decimal" placeholder="18" />
            </label>
            <label className="short">
              {t("details.gas")}
              <input value={d.gas} onChange={setDive(d.key, "gas")} maxLength={40} placeholder="air, EAN32" />
            </label>
            <label className="short">
              {t("tripForm.count")}
              <input value={d.dives} onChange={setDive(d.key, "dives")} inputMode="numeric" placeholder="1" />
            </label>
            <label>
              {t("went.centre")}
              <input value={d.center} onChange={setDive(d.key, "center")} maxLength={200} />
            </label>
          </div>
          <div className="row" style={{ marginTop: "0.6rem" }}>
            <button type="button" className="button small" onClick={() => setDives(dives.filter((x) => x.key !== d.key))}>
              {t("tripForm.removeDive")}
            </button>
          </div>
        </fieldset>
      ))}
      <div className="row">
        <button type="button" className="button" onClick={addDive}>
          {t("tripForm.addDive")}
        </button>
      </div>

      {failure && (
        <div className="error" role="alert">
          {failure}
        </div>
      )}
      <div className="row">
        <button type="submit" className="button primary" disabled={saving}>
          {saving ? t("common.saving") : t("tripForm.save")}
        </button>
        <button type="button" className="button" onClick={cancel}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
