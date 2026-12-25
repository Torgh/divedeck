"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { forget, keep, type Kept, readKept } from "@/components/kept";
import { usePageTitle } from "@/components/LangAgent";
import { pageHash } from "@/components/phone";
import { TankNames } from "@/components/PlanScreen";
import { useUnits } from "@/components/Units";
import { api, ApiError } from "@/components/useLive";
import type { DiveTemplate } from "@/lib/copyPrevious";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { NAMED_TANKS, type Quantity, readNumber, readTankL, restate, toField, toMetric } from "@/lib/measure";
import { localNow } from "@/lib/onTrip";

const FIELDS = ["start", "maxDepthM", "durationMin", "avgDepthM", "tankVolumeL", "startBar", "endBar", "gas", "minTempC", "site", "location", "buddy", "notes"] as const;
type Field = (typeof FIELDS)[number];
/** Two to a line on a phone. */
const SHORT: Field[] = ["maxDepthM", "durationMin", "avgDepthM", "minTempC", "tankVolumeL", "startBar", "endBar", "gas"];
const NUMBERS: Field[] = ["maxDepthM", "durationMin", "avgDepthM", "tankVolumeL", "startBar", "endBar", "minTempC"];
const QUANTITY: Partial<Record<Field, Quantity>> = { maxDepthM: "depth", avgDepthM: "depth", startBar: "pressure", endBar: "pressure", minTempC: "temperature" };

type Form = Record<Field, string>;
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""])) as Form;
/** A dive typed but not added yet, with the dive it was filled in from. */
interface Draft {
  form: Form;
  from: { id: string; seq: number; extra: DiveTemplate["extra"] } | null;
}
const DRAFT = "divedeck-dive-draft";
/** Long enough for a trip without a quiet evening. */
const DRAFT_MS = 60 * 86_400_000;
const asked = () => /^#from-([\w-]+)$/.exec(pageHash())?.[1] ?? null;

/** A dive logged by hand: a rented computer, a flat battery, an old paper logbook. */
export default function NewDive() {
  const { system } = useUnits();
  const t = useT();
  usePageTitle(t("manual.title"));
  // What was typed is kept in this browser, which the server can't read; the fields are in the diver's units.
  const here = useSyncExternalStore(() => () => undefined, () => true, () => false);
  return here ? <DiveForm key={system} /> : null;
}

function DiveForm() {
  const t = useT();
  const lang = useLang();
  const { system, unit } = useUnits();
  const router = useRouter();
  const [kept] = useState<Kept<Draft> | null>(() => {
    const draft = readKept<Draft>(DRAFT, DRAFT_MS);
    return draft?.value.form ? { ...draft, value: { ...draft.value, form: { ...EMPTY, ...restate(draft.value.form, QUANTITY, draft.system, system) } } } : null;
  });
  const [wanted] = useState(asked);
  // Opened to log a dive like another one: an unsaved dive waits, and isn't mixed into it.
  const mine = kept && (!wanted || kept.value.from?.id === wanted) ? kept : null;
  const [restored, setRestored] = useState(mine);
  const [waiting, setWaiting] = useState(mine ? null : kept);
  const [form, setForm] = useState<Form>(mine?.value.form ?? EMPTY);
  const [failure, setFailure] = useState<string | null>(null);
  // Another dive at the same time: added only when the diver says so.
  const [sameTime, setSameTime] = useState(false);
  const [latest] = useState(() => localNow());
  const [saving, setSaving] = useState(false);
  // A dive this one is like ("/dives/new#from-<id>"), or the last one in the log: filled in from it.
  const [from, setFrom] = useState<Draft["from"]>(mine?.value.from ?? null);
  const [last, setLast] = useState<{ id: string; seq: number } | null>(null);
  async function fillFrom(id: string) {
    try {
      const { seq, template } = await api<{ seq: number; template: DiveTemplate }>(`/api/dives/${id}`, "GET");
      const filled = restate(template.form, QUANTITY, "metric", system);
      // What is typed already stays.
      setForm((now) => ({ ...now, ...Object.fromEntries(Object.entries(filled).filter(([k]) => !now[k as Field].trim())) }));
      setFrom({ id, seq, extra: template.extra });
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  useEffect(() => {
    if (wanted && !mine) void fillFrom(wanted);
    else if (!mine)
      api<{ dives: { id: string; seq: number }[] }>("/api/dives", "GET")
        .then(({ dives }) => setLast(dives.reduce<{ id: string; seq: number } | null>((a, d) => (a && a.seq > d.seq ? a : d), null)))
        .catch(() => undefined); // only the shortcut is missing
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (key: Field) => (e: { target: { value: string } }) => {
    const next = { ...form, [key]: e.target.value };
    setForm(next);
    // Only once something is typed: a dive filled in from another one is a click away.
    keep<Draft>(DRAFT, system, { form: next, from });
    setWaiting(null);
  };
  function clear() {
    forget(DRAFT);
    setForm(EMPTY);
    setFrom(null);
    setRestored(null);
  }
  function openWaiting() {
    if (!waiting) return;
    setForm(waiting.value.form);
    setFrom(waiting.value.from);
    setRestored(waiting);
    setWaiting(null);
  }
  const label = (f: Field) => t(`manual.${f}`, QUANTITY[f] ? { unit: unit(QUANTITY[f]) } : {});

  async function save(e: FormEvent | null, anyway = false) {
    e?.preventDefault();
    setFailure(null);
    setSameTime(false);
    const body: Record<string, string | number | boolean> = { ...from?.extra, ...(anyway ? { anyway } : {}) };
    for (const f of FIELDS) {
      const value = form[f].trim();
      if (!value) continue;
      if (NUMBERS.includes(f)) {
        const n = f === "tankVolumeL" ? readTankL(value) : readNumber(value);
        if (n === null) return setFailure(f === "tankVolumeL" ? t("plan.badTank") : t("manual.notNumber", { field: label(f) }));
        body[f] = QUANTITY[f] ? toMetric(QUANTITY[f], n, system) : n;
      } else body[f] = value;
    }
    setSaving(true);
    try {
      const { id } = await api<{ id: string }>("/api/dives", "POST", body);
      forget(DRAFT);
      // In the form's place: going back leads to where it was opened, not to an empty form.
      router.replace(`/dives/${id}`);
    } catch (err) {
      setFailure((err as Error).message);
      setSameTime(err instanceof ApiError && err.status === 409);
      setSaving(false);
    }
  }

  const when = (draft: Kept<Draft>) => formatDate(localNow(new Date(draft.at)), true, lang);
  // Examples in the units the field takes.
  const like = (quantity: Quantity, metric: number) => toField(quantity, metric, system);
  const input = (f: Field, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label key={f} className={SHORT.includes(f) ? "short" : undefined}>
      {label(f)}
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
      {restored && (
        <div className="notice row" role="status">
          <span>{t("manual.restored", { when: when(restored) })}</span>
          <button type="button" className="button small" onClick={clear}>
            {t("manual.clear")}
          </button>
        </div>
      )}
      {waiting && (
        <div className="notice row" role="status">
          <span>{t("manual.waiting", { when: when(waiting) })}</span>
          <button type="button" className="button small" onClick={openWaiting}>
            {t("manual.openWaiting")}
          </button>
        </div>
      )}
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
          {input("maxDepthM", { required: true, placeholder: like("depth", 18) })}
          {input("durationMin", { required: true, placeholder: "45" })}
          {input("avgDepthM", { placeholder: t("manual.ifKnown") })}
          {input("minTempC", { placeholder: t("manual.ifKnown") })}
        </div>
        <h2>{t("manual.tankGas")}</h2>
        <div className="form">
          {input("tankVolumeL", system === "metric" ? { placeholder: "12" } : { placeholder: "AL80", list: "tank-names", inputMode: "text", title: t("plan.tankHint", { names: Object.keys(NAMED_TANKS).join(", ") }) })}
          {system === "imperial" && <TankNames id="tank-names" />}
          {input("startBar", { placeholder: like("pressure", 200) })}
          {input("endBar", { placeholder: like("pressure", 60) })}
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
          <span className="muted">
            {t("manual.kept")} {t("manual.noProfile")}
          </span>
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
