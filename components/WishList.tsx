import Link from "next/link";
import { type FormEvent, useState } from "react";
import { CERT_LEVEL_IDS, type CertLevel } from "@/lib/certs";
import type { T } from "@/lib/i18n";
import { useT } from "@/lib/i18n/useLang";
import type { TripRow } from "@/lib/tripViews";
import type { Wish, WishMissing, WishView } from "@/lib/wishes";
import { Icon } from "./Icons";
import { useUnits } from "./Units";
import { api, useLive } from "./useLive";

type Show = ReturnType<typeof useUnits>["show"];

function missingText(m: WishMissing, t: T, show: Show): string {
  switch (m.kind) {
    case "level":
      return t("wishes.needLevel", { card: t(`certs.${m.level}`) });
    case "depth":
      return t("wishes.needDepth", { limit: show("depth", m.limitM, 0) });
    case "dives":
      return t("wishes.needDives", { have: m.have, need: m.need });
    case "experience":
      return t("wishes.needExperience", { deepest: show("depth", m.deepestM, 0) });
  }
}

/** A wish as it is saved: without what was worked out for the page. */
const plain = ({ dived: _dived, missing: _missing, unknown: _unknown, ...wish }: WishView): Wish => wish;

/** Sends a wish to a trip still to come: a card there, or an idea in TripDeck. */
function ToTrip({ wish, trips, onSent }: { wish: WishView; trips: TripRow[]; onSent: () => void }) {
  const t = useT();
  const [failure, setFailure] = useState<string | null>(null);
  const waiting = trips.find((x) => x.id === wish.tripId);
  if (waiting) return <span className="muted">{t("wishes.waiting", { trip: waiting.name })}</span>;
  if (!trips.length) return null;
  async function send(tripId: string) {
    setFailure(null);
    try {
      await api(`/api/trips/${tripId}/wish`, "POST", { wishId: wish.id });
      onSent();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <>
      <select value="" aria-label={t("wishes.toTripOf", { name: wish.name })} onChange={(e) => e.target.value && void send(e.target.value)}>
        <option value="">{t("wishes.toTrip")}</option>
        {trips.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      {failure && <span className="error" role="alert">{failure}</span>}
    </>
  );
}

function AddWish({ onAdd, onClose }: { onAdd: (wish: Omit<Wish, "id">) => Promise<void>; onClose: () => void }) {
  const t = useT();
  const [form, setForm] = useState({ name: "", location: "", maxDepthM: "", minDives: "", level: "", notes: "" });
  const [failure, setFailure] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    const num = (s: string) => (s.trim() ? Number(s.replace(",", ".")) : undefined);
    try {
      await onAdd({ name: form.name, location: form.location || undefined, maxDepthM: num(form.maxDepthM), minDives: num(form.minDives), level: (form.level || undefined) as CertLevel | undefined, notes: form.notes || undefined });
      onClose();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>
        {t("details.site")}
        <input value={form.name} onChange={set("name")} required maxLength={200} />
      </label>
      <label>
        {t("details.location")}
        <input value={form.location} onChange={set("location")} maxLength={200} />
      </label>
      <label className="short">
        {t("wishes.depth")}
        <input value={form.maxDepthM} onChange={set("maxDepthM")} inputMode="decimal" />
      </label>
      <label className="short">
        {t("wishes.minDives")}
        <input value={form.minDives} onChange={set("minDives")} inputMode="numeric" />
      </label>
      <label className="short">
        {t("wishes.level")}
        <select value={form.level} onChange={set("level")}>
          <option value="">–</option>
          {CERT_LEVEL_IDS.filter((l) => l !== "other").map((l) => (
            <option key={l} value={l}>
              {t(`certs.${l}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("wishes.why")}
        <input value={form.notes} onChange={set("notes")} maxLength={1000} />
      </label>
      <div className="row" style={{ alignSelf: "end" }}>
        <button className="button primary" type="submit">
          {t("common.save")}
        </button>
        <button className="button" type="button" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
      {failure && <div className="error" role="alert">{failure}</div>}
    </form>
  );
}

/** The sites the diver dreams of: which are within reach, and what the others still take. */
export function WishList({ wishes, onSaved }: { wishes: WishView[]; onSaved: () => void }) {
  const t = useT();
  const { show } = useUnits();
  const trips = useLive<{ version: string; trips: TripRow[] }>("/api/trips").data?.trips.filter((x) => x.when !== "past") ?? [];
  const [adding, setAdding] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const save = async (list: (Omit<Wish, "id"> & { id?: string })[]) => {
    await api("/api/kit", "PUT", { wishes: list });
    onSaved();
  };
  const remove = (w: WishView) => {
    if (!window.confirm(t("wishes.confirmRemove", { name: w.name }))) return;
    setFailure(null);
    save(wishes.filter((x) => x.id !== w.id).map(plain)).catch((err: Error) => setFailure(err.message));
  };
  return (
    <section className="card stack" id="wishes" aria-labelledby="wishes-h">
      <h2 id="wishes-h">{t("wishes.title")}</h2>
      <p className="muted" style={{ margin: 0 }}>{t("wishes.help")}</p>
      {wishes.length > 0 && (
        <ul className="row-list divided">
          {wishes.map((w) => (
            <li key={w.id}>
              <span className="stack" style={{ gap: "0.2rem", flex: "1 1 16rem" }}>
                <span>
                  <strong>{w.name}</strong>
                  <span className="muted">{[w.location, w.maxDepthM && show("depth", w.maxDepthM, 0)].filter(Boolean).map((x) => ` · ${x}`)}</span>
                </span>
                {w.missing.length > 0 && !w.dived && <span className="secondary">{w.missing.map((m) => missingText(m, t, show)).join(" · ")}</span>}
                {w.notes && <span className="muted">{w.notes}</span>}
              </span>
              <span className="row" style={{ gap: "0.5rem" }}>
                {w.dived ? (
                  <Link className="badge good" href={`/dives/${w.dived.id}`}>
                    {Icon.check} {t("wishes.dived", { seq: w.dived.seq })}
                  </Link>
                ) : (
                  !w.unknown && (
                    <span className={`badge ${w.missing.length ? "" : "good"}`}>
                      {!w.missing.length && Icon.check} {t(w.missing.length ? "wishes.notYet" : "wishes.ready")}
                    </span>
                  )
                )}
                <ToTrip wish={w} trips={trips} onSent={onSaved} />
                <button className="button small" type="button" aria-label={t("wishes.remove", { name: w.name })} onClick={() => remove(w)}>
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {failure && <div className="error" role="alert">{failure}</div>}
      {adding ? (
        <AddWish onAdd={(wish) => save([...wishes.map(plain), wish])} onClose={() => setAdding(false)} />
      ) : (
        <div className="row">
          <button className="button" type="button" onClick={() => setAdding(true)}>
            + {t("wishes.add")}
          </button>
        </div>
      )}
    </section>
  );
}
