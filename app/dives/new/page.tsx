"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { usePageTitle } from "@/components/LangAgent";
import { pageHash } from "@/components/phone";
import { api, ApiError } from "@/components/useLive";
import type { DiveTemplate } from "@/lib/copyPrevious";
import { localNow } from "@/lib/onTrip";
import { useT } from "@/lib/i18n/useLang";

const FIELDS = ["start", "maxDepthM", "durationMin", "avgDepthM", "tankVolumeL", "startBar", "endBar", "gas", "minTempC", "site", "location", "buddy", "notes"] as const;
type Field = (typeof FIELDS)[number];
/** Two to a line on a phone. */
const SHORT: Field[] = ["maxDepthM", "durationMin", "avgDepthM", "minTempC", "tankVolumeL", "startBar", "endBar", "gas"];
const NUMBERS: Field[] = ["maxDepthM", "durationMin", "avgDepthM", "tankVolumeL", "startBar", "endBar", "minTempC"];

/** A dive logged by hand: a rented computer, a flat battery, an old paper logbook. */
export default function NewDive() {
  const t = useT();
  const router = useRouter();
  usePageTitle(t("manual.title"));
  const [form, setForm] = useState<Record<Field, string>>(() => Object.fromEntries(FIELDS.map((f) => [f, ""])) as Record<Field, string>);
  const [failure, setFailure] = useState<string | null>(null);
  // Another dive at the same time: added only when the diver says so.
  const [sameTime, setSameTime] = useState(false);
  // Known only in the browser (the server's clock may be in another time zone).
  const latest = useSyncExternalStore(() => () => undefined, () => localNow(), () => undefined);
  const [saving, setSaving] = useState(false);
  // A dive this one is like ("/dives/new#from-<id>"), or the last one in the log: filled in from it.
  const [from, setFrom] = useState<{ seq: number; extra: DiveTemplate["extra"] } | null>(null);
  const [last, setLast] = useState<{ id: string; seq: number } | null>(null);
  async function fillFrom(id: string) {
    try {
      const { seq, template } = await api<{ seq: number; template: DiveTemplate }>(`/api/dives/${id}`, "GET");
      // What is typed already stays.
      setForm((now) => ({ ...now, ...Object.fromEntries(Object.entries(template.form).filter(([k]) => !now[k as Field].trim())) }));
      setFrom({ seq, extra: template.extra });
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  useEffect(() => {
    const id = /^#from-([\w-]+)$/.exec(pageHash())?.[1];
    if (id) void fillFrom(id);
    else
      api<{ dives: { id: string; seq: number }[] }>("/api/dives", "GET")
        .then(({ dives }) => setLast(dives.reduce<{ id: string; seq: number } | null>((a, d) => (a && a.seq > d.seq ? a : d), null)))
        .catch(() => undefined); // only the shortcut is missing
  }, []);
  const set = (key: Field) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  async function save(e: FormEvent | null, anyway = false) {
    e?.preventDefault();
    setFailure(null);
    setSameTime(false);
    const body: Record<string, string | number | boolean> = { ...from?.extra, ...(anyway ? { anyway } : {}) };
    for (const f of FIELDS) {
      const value = form[f].trim();
      if (!value) continue;
      if (NUMBERS.includes(f)) {
        const n = Number(value.replace(",", "."));
        if (!Number.isFinite(n)) return setFailure(t("manual.notNumber", { field: t(`manual.${f}`) }));
        body[f] = n;
      } else body[f] = value;
    }
    setSaving(true);
    try {
      const { id } = await api<{ id: string }>("/api/dives", "POST", body);
      router.push(`/dives/${id}`);
    } catch (err) {
      setFailure((err as Error).message);
      setSameTime(err instanceof ApiError && err.status === 409);
      setSaving(false);
    }
  }

  const input = (f: Field, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label key={f} className={SHORT.includes(f) ? "short" : undefined}>
      {t(`manual.${f}`)}
      <input value={form[f]} onChange={set(f)} inputMode={NUMBERS.includes(f) ? "decimal" : undefined} {...extra} />
    </label>
  );

  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div>
        <Link className="back" href="/dives">
          ‹ {t("nav.log")}
        </Link>
        <h1>{t("manual.title")}</h1>
        <p className="secondary">{t("manual.help")}</p>
      </div>
      {from ? (
        <div className="notice" role="status">
          {t(Object.keys(from.extra).length ? "manual.filledGear" : "manual.filled", { seq: from.seq })}
        </div>
      ) : (
        last && (
          <div className="row">
            <button type="button" className="button" onClick={() => void fillFrom(last.id)}>
              {t("manual.likeLast", { seq: last.seq })}
            </button>
          </div>
        )
      )}
      <form className="card stack" onSubmit={(e) => void save(e)}>
        <h2>{t("manual.dive")}</h2>
        <div className="form">
          {input("start", { type: "datetime-local", required: true, max: latest })}
          {input("maxDepthM", { required: true, placeholder: "18" })}
          {input("durationMin", { required: true, placeholder: "45" })}
          {input("avgDepthM", { placeholder: t("manual.ifKnown") })}
          {input("minTempC", { placeholder: t("manual.ifKnown") })}
        </div>
        <h2>{t("manual.tankGas")}</h2>
        <div className="form">
          {input("tankVolumeL", { placeholder: "12" })}
          {input("startBar", { placeholder: "200" })}
          {input("endBar", { placeholder: "60" })}
          {input("gas", { placeholder: "air, EAN32" })}
        </div>
        <h2>{t("manual.where")}</h2>
        <div className="form">
          {input("site")}
          {input("location")}
          {input("buddy")}
          <label>
            {t("manual.notes")}
            <textarea value={form.notes} onChange={set("notes")} rows={3} />
          </label>
        </div>
        <div className="row">
          <button className="button primary" type="submit" disabled={saving}>
            {t("manual.save")}
          </button>
          <span className="muted">{t("manual.noProfile")}</span>
        </div>
        {failure && (
          <div className="error row" role="alert">
            <span>{failure}</span>
            {sameTime && (
              <button className="button small" type="button" disabled={saving} onClick={() => void save(null, true)}>
                {t("manual.addAnyway")}
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
