"use client";

import Link from "next/link";
import { TripReady } from "@/components/TripReady";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Icon } from "@/components/Icons";
import { TripForm } from "@/components/TripForm";
import { TripPrepHint } from "@/components/TripPrepHint";
import { BeforeYouGo, DiveDays, RecurringIssues, tripLine } from "@/components/TripPrep";
import { TripSites } from "@/components/TripSites";
import { TripTodos } from "@/components/TripTodos";
import { onPhone, pageHash } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { TripView } from "@/lib/tripViews";

type Data = TripView & { version: string };

/** TripDeck's web app, for the "Open in TripDeck" link. */
const TRIPDECK_URL = process.env.NEXT_PUBLIC_TRIPDECK_URL ?? "http://localhost:3000";

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload } = useLive<Data>(`/api/trips/${id}`);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const t = useT();
  const lang = useLang();
  // A link to a part of the trip ("#todos", "#card-…"): there once the trip is on screen.
  const ready = !!data;
  useEffect(() => {
    const hash = pageHash();
    if (!ready || !hash) return;
    document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "start" });
  }, [ready]);
  if (error && !data) return <div className="error">{error}</div>;
  if (!data) return <p className="muted">{t("trip.loading")}</p>;

  async function forget() {
    if (!window.confirm(t(data!.own ? "trip.confirmDelete" : "trip.confirmForget", { name: data!.name }))) return;
    try {
      await api(`/api/trips/${id}`, "DELETE");
      router.push("/trips");
    } catch (err) {
      setFailure((err as Error).message);
    }
  }

  const edit = { tripId: data.id, onChange: reload };
  // TripDeck's web app runs on the PC.
  const tripDeck = data.own || onPhone() ? null : `${TRIPDECK_URL}/trip?id=${encodeURIComponent(data.id)}`;
  const editButton = (className: string) => (
    <button type="button" className={className} onClick={() => setEditing(true)}>
      {t("tripForm.edit")}
    </button>
  );
  if (editing)
    return (
      <div className="stack" style={{ gap: "1.25rem" }}>
        <h1 style={{ margin: 0 }}>{data.name}</h1>
        <TripForm
          trip={data}
          onSaved={() => {
            setEditing(false);
            void reload();
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  return (
    <div className={`stack ${loading ? "loading" : ""}`} style={{ gap: "1.25rem" }}>
      <div className="dive-head">
        <div>
          <Link className="back" href="/trips">
            ‹ {t("nav.trips")}
          </Link>
          <h1>{data.name}</h1>
          <div className="secondary">{tripLine(data, t, lang)}</div>
        </div>
        {data.own && <div className="row">{editButton("button")}</div>}
        {tripDeck && (
          <div className="row">
            <a className="button" href={tripDeck}>
              {Icon.external}
              <span style={{ marginLeft: "0.4rem" }}>{t("trip.openTripDeck")}</span>
            </a>
          </div>
        )}
      </div>
      {failure && <div className="error">{failure}</div>}

      <TripTodos todos={data.todos} cards={data.dives.map((d) => ({ itemId: d.itemId, title: d.date ? `${d.title} (${formatDate(d.date, false, lang)})` : d.title }))} edit={edit} />

      <BeforeYouGo data={data} edit />

      <TripReady tripId={data.id} />

      <RecurringIssues data={data} />

      <section className="card review" aria-labelledby="notes-h">
        <h2 id="notes-h">{t("trip.notes")}</h2>
        {data.summary ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.summary.markdown}</ReactMarkdown> : <p className="muted">{onPhone() ? t("phone.noNotes") : t("trip.noNotes")}</p>}
        <TripPrepHint trip={data.name} own={data.own} />
      </section>

      <TripSites trip={data.name} shop={data.shop} sites={data.sites} notes={data.siteNotes} edit={edit} />

      <DiveDays
        data={data}
        edit={edit}
        noCardsAction={
          data.own ? editButton("button primary") : tripDeck && (
            <a className="button primary" href={tripDeck}>
              {t("trip.openTripDeck")}
            </a>
          )
        }
      />

      <section className="danger-zone stack" style={{ gap: "0.5rem" }} aria-labelledby="forget-h">
        <h2 id="forget-h" className="visually-hidden">
          {t(data.own ? "trip.delete" : "trip.forget")}
        </h2>
        <p className="muted" style={{ margin: 0 }}>
          {t(data.own ? "trip.deleteHelp" : "trip.forgetHelp")}
        </p>
        <div className="row">
          <button className="button danger" onClick={forget}>
            {t(data.own ? "trip.delete" : "trip.forget")}
          </button>
        </div>
      </section>
    </div>
  );
}
