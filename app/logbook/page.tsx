"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";
import { useUnits } from "@/components/Units";
import { onPhone } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { type Cert, certDepth, CERT_LEVEL_IDS, type CertLevel } from "@/lib/certs";
import type { Experience } from "@/lib/experience";
import type { NextCourse } from "@/lib/progressPath";
import { DOCUMENT_KINDS, type DocumentKind, type TravelDocument } from "@/lib/beforeTrip";
import { formatDate, formatNumber } from "@/lib/format";
import { gasText } from "@/lib/gasText";
import { useLang, useT } from "@/lib/i18n/useLang";

interface Data {
  version: string;
  name: string | null;
  certs: Cert[];
  documents: TravelDocument[];
  limit: { maxDepthM: number; cert: Cert } | null;
  experience: Experience;
  nextCourses: NextCourse[];
  dives: { id: string; seq: number; overall: number; start: string | null; site: string | null; location: string | null; maxDepthM: number; durationMin: number; gas: string; buddy: string | null; centre: string | null; manual: boolean }[];
}

/** The name is the PDF's file name on the phone; a browser takes the page's title. */
async function print(name: string) {
  const phone = onPhone();
  if (phone) await phone.print(`DiveDeck ${name}`);
  else window.print();
}

const save = (change: object) => api("/api/kit", "PUT", change);

/** The diver's name and the dives before DiveDeck. */
function DiverForm({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const t = useT();
  const [name, setName] = useState(data.name ?? "");
  const [before, setBefore] = useState(data.experience.before ? String(data.experience.before) : "");
  const [failure, setFailure] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    const n = before.trim() ? Number(before) : null;
    if (n !== null && !(Number.isInteger(n) && n >= 0)) return setFailure(t("logbook.badCount"));
    try {
      await save({ diver: { name: name.trim() || null, divesBefore: n } });
      onSaved();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <form className="form no-print" onSubmit={submit}>
      <label>
        {t("logbook.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {t("logbook.before")}
        <input value={before} onChange={(e) => setBefore(e.target.value)} inputMode="numeric" placeholder="0" />
      </label>
      <div className="row" style={{ alignSelf: "end" }}>
        <button className="button" type="submit">
          {t("common.save")}
        </button>
      </div>
      {failure && <div className="error" role="alert">{failure}</div>}
    </form>
  );
}

/** What is rarely done to a row (removing it), behind "⋯" so it doesn't outshine the row itself. */
function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  const t = useT();
  return (
    <details className="row-menu no-print">
      <summary aria-label={t("logbook.moreFor", { name: label })}>⋯</summary>
      {children}
    </details>
  );
}

/** A form that adds something, behind its button until it is needed. */
function Adding({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return children(() => setOpen(false));
  return (
    <div className="row no-print">
      <button className="button" type="button" onClick={() => setOpen(true)}>
        + {label}
      </button>
    </div>
  );
}

/** Adding a card; the list is sent whole, as the kit keeps it. */
function AddCert({ certs, onSaved, onClose }: { certs: Cert[]; onSaved: () => void; onClose: () => void }) {
  const t = useT();
  const [card, setCard] = useState({ level: "ow" as CertLevel, agency: "", number: "", date: "", name: "", maxDepthM: "" });
  const [failure, setFailure] = useState<string | null>(null);
  const set = (k: keyof typeof card) => (e: { target: { value: string } }) => setCard({ ...card, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure(null);
    const depth = card.maxDepthM.trim() ? Number(card.maxDepthM.replace(",", ".")) : undefined;
    const next = { level: card.level, agency: card.agency, number: card.number, date: card.date, name: card.name, ...(depth ? { maxDepthM: depth } : {}) };
    try {
      await save({ certs: [...certs, next] });
      onSaved();
      onClose();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <form className="form no-print" onSubmit={submit}>
      <label className="short">
        {t("logbook.level")}
        <select value={card.level} onChange={set("level")}>
          {CERT_LEVEL_IDS.map((l) => (
            <option key={l} value={l}>
              {t(`certs.${l}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="short">
        {t("logbook.agency")}
        <input value={card.agency} onChange={set("agency")} placeholder="PADI, SSI, CMAS…" />
      </label>
      <label className="short">
        {t("logbook.number")}
        <input value={card.number} onChange={set("number")} />
      </label>
      <label className="short">
        {t("logbook.date")}
        <input type="date" value={card.date} onChange={set("date")} />
      </label>
      <label className="short">
        {t("logbook.certName")}
        <input value={card.name} onChange={set("name")} placeholder={t("logbook.certNameHint")} />
      </label>
      <label className="short">
        {t("logbook.depth")}
        <input value={card.maxDepthM} onChange={set("maxDepthM")} inputMode="decimal" placeholder={String(CERT_LEVELS_DEPTH(card.level))} />
      </label>
      <div className="row" style={{ alignSelf: "end" }}>
        <button className="button primary" type="submit">
          {t("logbook.addCert")}
        </button>
        <button className="button" type="button" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
      {failure && <div className="error" role="alert">{failure}</div>}
    </form>
  );
}

/** Dive medical, insurance, nitrox card…: a trip warns when one runs out before it ends. */
function Documents({ docs, onSaved }: { docs: TravelDocument[]; onSaved: () => void }) {
  const t = useT();
  const lang = useLang();
  const empty = { kind: "insurance" as DocumentKind, name: "", number: "", phone: "", expires: "" };
  const [doc, setDoc] = useState(empty);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (k: keyof typeof doc) => (e: { target: { value: string } }) => setDoc({ ...doc, [k]: e.target.value });
  async function change(next: object[]) {
    setFailure(null);
    try {
      await save({ documents: next });
      onSaved();
      return true;
    } catch (err) {
      setFailure((err as Error).message);
      return false;
    }
  }
  return (
    <section className={`card stack ${docs.length ? "" : "no-print"}`} id="documents">
      <h2>{t("logbook.documents")}</h2>
      {docs.length ? (
        <ul className="row-list with-action">
          {docs.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{d.name || t(`before.doc.${d.kind}`)}</strong>
                <span className="muted">
                  {" · "}
                  {[t(`before.doc.${d.kind}`), d.number && `#${d.number}`, d.phone, d.expires && t("before.expires", { date: formatDate(d.expires, false, lang) })].filter(Boolean).join(" · ")}
                </span>
              </span>
              <RowMenu label={d.name || t(`before.doc.${d.kind}`)}>
                <button className="button small danger" type="button" onClick={() => window.confirm(t("logbook.confirmRemove")) && void change(docs.filter((x) => x.id !== d.id))}>
                  {t("logbook.remove")}
                </button>
              </RowMenu>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("logbook.noDocuments")}</p>
      )}
      <Adding label={t("logbook.addDoc")}>
        {(close) => (
          <form
            className="form no-print"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!(await change([...docs, doc]))) return;
              setDoc(empty);
              close();
            }}
          >
            <label className="short">
              {t("logbook.docKind")}
              <select value={doc.kind} onChange={set("kind")}>
                {DOCUMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`before.doc.${k}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="short">
              {t("logbook.docName")}
              <input value={doc.name} onChange={set("name")} placeholder="DAN Europe" />
            </label>
            <label className="short">
              {t("logbook.number")}
              <input value={doc.number} onChange={set("number")} />
            </label>
            <label className="short">
              {t("logbook.docPhone")}
              <input value={doc.phone} onChange={set("phone")} inputMode="tel" />
            </label>
            <label>
              {t("logbook.docExpires")}
              <input type="date" value={doc.expires} onChange={set("expires")} />
            </label>
            <div className="row" style={{ alignSelf: "end" }}>
              <button className="button primary" type="submit">
                {t("logbook.addDoc")}
              </button>
              <button className="button" type="button" onClick={close}>
                {t("common.cancel")}
              </button>
            </div>
          </form>
        )}
      </Adding>
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}

const CERT_LEVELS_DEPTH = (level: CertLevel) => certDepth({ id: "", level }) ?? "–";

/** The logbook a dive centre asks for: who, which cards, how many dives, and the dives. Prints to PDF. */
export default function LogbookPage() {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const { data, error, reload } = useLive<Data>("/api/logbook");
  if (error && !data) return <div className="error" role="alert">{error}</div>;
  if (!data) return <p className="muted">{t("logbook.loading")}</p>;
  const e = data.experience;

  async function removeCert(id: string) {
    if (!data || !window.confirm(t("logbook.confirmRemove"))) return;
    await save({ certs: data.certs.filter((c) => c.id !== id) });
    void reload();
  }

  return (
    <div className="stack logbook" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>
          {t("logbook.title")}
          {data.name ? `: ${data.name}` : ""}
        </h1>
        <div className="row no-print">
          <Link className="button" href="/logbook/card">
            {t("centreCard.title")}
          </Link>
          <button className="button primary" type="button" onClick={() => void print(t("logbook.title"))}>
            {t("logbook.print")}
          </button>
        </div>
      </div>
      <p className="secondary no-print">{t("logbook.help")}</p>

      <section className="card stack">
        <h2>{t("logbook.experience")}</h2>
        <div className="tiles">
          <div className="tile">
            <div className="value">{e.total}</div>
            <div className="label">{e.before ? t("logbook.totalWithBefore", { logged: e.logged, before: e.before }) : t("logbook.total")}</div>
          </div>
          <div className="tile">
            <div className="value">{formatNumber(e.hours, 1, "", lang)}</div>
            <div className="label">{t("logbook.hours")}</div>
          </div>
          <div className="tile">
            <div className="value">{show("depth", e.deepestM)}</div>
            <div className="label">{t("logbook.deepest")}</div>
          </div>
          <div className="tile">
            <div className="value">{e.lastDate ? formatDate(e.lastDate, false, lang) : "–"}</div>
            <div className="label">{t("logbook.last")}</div>
          </div>
        </div>
        <DiverForm key={`${data.name}|${e.before}`} data={data} onSaved={reload} />
      </section>

      <section className="card stack">
        <h2>{t("logbook.certs")}</h2>
        {data.certs.length ? (
          <ul className="row-list with-action">
            {data.certs.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{[c.agency, c.name || t(`certs.${c.level}`)].filter(Boolean).join(" ")}</strong>
                  <span className="muted">
                    {" · "}
                    {[c.number && `#${c.number}`, c.date && formatDate(c.date, false, lang), certDepth(c) !== null && t("logbook.upTo", { depth: show("depth", certDepth(c)) })].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <RowMenu label={c.name || t(`certs.${c.level}`)}>
                  <button className="button small danger" type="button" onClick={() => void removeCert(c.id)}>
                    {t("logbook.remove")}
                  </button>
                </RowMenu>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t("logbook.noCerts")}</p>
        )}
        {data.limit && <p>{t("logbook.limit", { depth: show("depth", data.limit.maxDepthM) })}</p>}
        <Adding label={t("logbook.addCert")}>{(close) => <AddCert certs={data.certs} onSaved={reload} onClose={close} />}</Adding>
      </section>

      <Documents docs={data.documents} onSaved={reload} />

      {data.nextCourses.length > 0 && (
        <section className="card stack no-print">
          <h2>{t("logbook.next")}</h2>
          <p className="muted">{t("logbook.nextHelp")}</p>
          <ul className="row-list">
            {data.nextCourses.map((c) => (
              <li key={c.id}>
                <span>
                  <strong>{t(`certs.${c.id}`)}</strong>
                  <span className="muted">
                    {" · "}
                    {[
                      t(c.hasCard ? "logbook.hasCard" : "logbook.needsCard", { card: c.needs.map((n) => t(`certs.${n}`)).join(" / ") }),
                      c.dives && t("logbook.needDives", { have: c.dives.have, need: c.dives.need }),
                      c.deepDives && t("logbook.needDeep", { have: c.deepDives.have, need: c.deepDives.need }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                {c.ready && <span className="badge">{t("logbook.ready")}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>{t("logbook.dives")}</h2>
        <div className="table-wrap">
          <table className="logbook-table">
            <thead>
              <tr>
                <th>#</th>
                {e.before > 0 && <th>{t("logbook.col.overall")}</th>}
                <th>{t("logbook.col.date")}</th>
                <th>{t("logbook.col.site")}</th>
                <th>{t("logbook.col.depth")}</th>
                <th>{t("logbook.col.time")}</th>
                <th>{t("logbook.col.gas")}</th>
                <th>{t("logbook.col.buddy")}</th>
                <th>{t("logbook.col.centre")}</th>
              </tr>
            </thead>
            <tbody>
              {[...data.dives].reverse().map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link href={`/dives/${d.id}`}>{d.seq}</Link>
                  </td>
                  {e.before > 0 && <td>{d.overall}</td>}
                  <td>{formatDate(d.start, false, lang)}</td>
                  <td>{[d.site, d.location].filter(Boolean).join(", ") || "–"}</td>
                  <td>{show("depth", d.maxDepthM)}</td>
                  <td>{d.durationMin} min</td>
                  <td>{d.gas.split(", ").map((g) => gasText(g, t)).join(", ") || "–"}</td>
                  <td>{d.buddy ?? ""}</td>
                  <td>{d.centre ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
