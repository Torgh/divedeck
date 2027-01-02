"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { usePageTitle } from "@/components/LangAgent";
import { onPhone } from "@/components/phone";
import { useUnits } from "@/components/Units";
import { api, useLive } from "@/components/useLive";
import type { TravelDocument } from "@/lib/beforeTrip";
import { centreCard, SIZE_FIELDS } from "@/lib/centreCard";
import { type Cert, certDepth } from "@/lib/certs";
import type { Experience } from "@/lib/experience";
import { formatDate } from "@/lib/format";
import { type Lang, translator } from "@/lib/i18n";
import { useLang } from "@/lib/i18n/useLang";
import type { Kit } from "@/lib/kit";

interface Logbook {
  version: string;
  name: string | null;
  certs: Cert[];
  documents: TravelDocument[];
  experience: Experience;
  tripSetId: string | null;
}

/** The sizes the gear doesn't say; saved with the kit. */
function Sizes({ kit, onSaved }: { kit: Kit; onSaved: () => void }) {
  const t = translator(useLang());
  const [sizes, setSizes] = useState(() => Object.fromEntries(SIZE_FIELDS.map((f) => [f, kit.diver[f] ?? ""])));
  const [failure, setFailure] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    try {
      await api("/api/kit", "PUT", { diver: Object.fromEntries(Object.entries(sizes).map(([f, v]) => [f, v.trim() || null])) });
      onSaved();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <section className="card stack no-print" aria-labelledby="sizes-h">
      <h2 id="sizes-h">{t("centreCard.yourSizes")}</h2>
      <form className="form" onSubmit={submit}>
        {SIZE_FIELDS.map((f) => (
          <label key={f} className="short">
            {t(`centreCard.${f}`)}
            <input value={sizes[f]} maxLength={20} onChange={(e) => setSizes({ ...sizes, [f]: e.target.value })} />
          </label>
        ))}
        <div className="row" style={{ alignSelf: "end" }}>
          <button className="button" type="submit">
            {t("common.save")}
          </button>
        </div>
      </form>
      <p className="muted" style={{ margin: 0 }}>{t("centreCard.sizesHelp")}</p>
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}

/** One page to show or send a dive centre: who, cards, experience, insurance, sizes and what to rent. */
export default function CentreCardPage() {
  const appLang = useLang();
  const { show } = useUnits();
  const book = useLive<Logbook>("/api/logbook");
  const { data: kit, error, reload } = useLive<Kit & { version: string }>("/api/kit");
  // The desk abroad rarely reads the diver's language.
  const [english, setEnglish] = useState(true);
  const [setId, setSetId] = useState<string | null>(null);
  const ui = translator(appLang);
  usePageTitle(ui("centreCard.title"));
  const failed = error || book.error;
  if (failed && !(kit && book.data)) return <div className="error" role="alert">{failed}</div>;
  if (!kit || !book.data) return <p className="muted">{ui("logbook.loading")}</p>;

  const lang: Lang = english ? "en" : appLang;
  const t = translator(lang);
  const { name, certs, documents, experience: e } = book.data;
  const set = kit.sets.find((s) => s.id === (setId ?? book.data?.tripSetId)) ?? kit.sets.find((s) => s.forNewDives) ?? kit.sets[0];
  const card = centreCard(kit, set);
  const rows: [string, string][] = [];
  const row = (label: string, value: string | null | undefined | false) => value && rows.push([label, value]);
  for (const c of certs)
    row(
      t("centreCard.cert"),
      [[c.agency, c.name || t(`certs.${c.level}`)].filter(Boolean).join(" "), c.number && `#${c.number}`, c.date && formatDate(c.date, false, lang), certDepth(c) !== null && t("logbook.upTo", { depth: show("depth", certDepth(c)) })].filter(Boolean).join(" · "),
    );
  row(t("centreCard.dives"), String(e.total));
  row(t("centreCard.last"), e.lastDate && formatDate(e.lastDate, false, lang));
  row(t("centreCard.deepest"), e.deepestM !== null && show("depth", e.deepestM));
  for (const d of documents) row(t(`before.doc.${d.kind}`), [d.name, d.number && `#${d.number}`, d.phone, d.expires && t("before.expires", { date: formatDate(d.expires, false, lang) })].filter(Boolean).join(" · "));
  row(t("centreCard.body"), [card.heightCm && `${card.heightCm} cm`, card.massKg && show("weight", card.massKg)].filter(Boolean).join(" · "));
  for (const f of SIZE_FIELDS) row(t(`centreCard.${f}`), card.sizes[f]);
  row(t("centreCard.lead"), card.lead && `${show("weight", card.lead.kg)} (${card.lead.set})`);
  row(t("centreCard.own"), card.own.join(", "));
  row(t("centreCard.rent"), card.rent.map((k) => t(`gear.kind.${k}`)).join(", "));

  const print = () => {
    const phone = onPhone();
    if (phone) void phone.print(`DiveDeck ${t("centreCard.title")}`);
    else window.print();
  };
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head no-print">
        <div>
          <Link className="back" href="/logbook">
            ‹ {ui("nav.logbook")}
          </Link>
          <h1>{ui("centreCard.title")}</h1>
        </div>
        <button className="button primary" type="button" onClick={print}>
          {ui("logbook.print")}
        </button>
      </div>
      <p className="secondary no-print" style={{ margin: 0 }}>{ui("centreCard.help")}</p>
      <div className="form no-print">
        {kit.sets.length > 1 && (
          <label>
            {ui("before.gearSet")}
            <select value={set?.id ?? ""} onChange={(ev) => setSetId(ev.target.value)}>
              {kit.sets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {appLang !== "en" && (
          <label style={{ flexDirection: "row", alignItems: "center", gap: "0.5rem", alignSelf: "end" }}>
            <input type="checkbox" checked={english} onChange={(ev) => setEnglish(ev.target.checked)} />
            {ui("centreCard.inEnglish")}
          </label>
        )}
      </div>
      <section className="card stack" lang={lang} aria-labelledby="centre-h">
        <h2 id="centre-h">{name ?? t("centreCard.diver")}</h2>
        <dl className="centre-card">
          {rows.map(([label, value], i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Sizes kit={kit} onSaved={() => void reload()} />
    </div>
  );
}
