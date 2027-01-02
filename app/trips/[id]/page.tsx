"use client";

import Link from "next/link";
import { Tabs } from "@/components/Tabs";
import { TripPacking, TripReady, useTripReady } from "@/components/TripReady";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Icon } from "@/components/Icons";
import { usePageTitle } from "@/components/LangAgent";
import { LoadFailed } from "@/components/LoadFailed";
import { TripForm } from "@/components/TripForm";
import { TripPrepHint } from "@/components/TripPrepHint";
import { BeforeYouGo, DiveDays, RecurringIssues, tripLine } from "@/components/TripPrep";
import { TripRecap } from "@/components/TripRecap";
import { TripSites } from "@/components/TripSites";
import { TripTodos } from "@/components/TripTodos";
import { onPhone, pageHash } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { diveIdsOf, fileForTripDeck } from "@/lib/tripDeckFile";
import { localDay, type TripView } from "@/lib/tripViews";

type Data = TripView & { version: string };

/** TripDeck's web app, for the "Open in TripDeck" link. */
const TRIPDECK_URL = process.env.NEXT_PUBLIC_TRIPDECK_URL ?? "http://localhost:3000";

/** The parts of a trip a link may point at, and the tab that holds them ("*": anything after it). */
const TAB_ALIASES: Record<string, string> = { days: "dives", "card-*": "dives", todos: "ready", emergency: "ready", documents: "ready", notes: "sites", "site-*": "sites" };

export default function TripPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload } = useLive<Data>(`/api/trips/${id}`);
  const prep = useTripReady(id);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const t = useT();
  const lang = useLang();
  // A link to a part of the trip ("#todos", "#card-…"): there once the trip is on screen.
  // Without one, on the trip: today's first dive.
  const ready = !!data;
  const today = data?.dives.find((d) => d.date === localDay(new Date()))?.itemId;
  useEffect(() => {
    const place = decodeURIComponent(pageHash().slice(1)) || (today && `card-${today}`);
    if (ready && place) document.getElementById(place)?.scrollIntoView({ block: "start" });
    // Only when the trip first shows: not again at midnight or after a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  usePageTitle(data?.name ?? null);
  if (error && !data) return <LoadFailed error={error} back="/trips" />;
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
  /** TripDeck's phone app takes the trip as a file: the verdicts, the dives as they went, the gear. */
  async function toTripDeck() {
    if (!data) return;
    setFailure(null);
    try {
      const dives = await Promise.all(diveIdsOf(data).map(async (dive) => [dive, (await api<{ profile: { tMin: number; depthM: number }[] }>(`/api/dives/${dive}`, "GET")).profile.map((p): [number, number] => [p.tMin, p.depthM])] as const));
      const file = fileForTripDeck(data, Object.fromEntries(dives));
      await onPhone()?.shareFile(file.name, file.text);
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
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
        <div className="row">
          {/* One tap away on every tab; before the trip it says when the card is still empty. */}
          {prep.data && (prep.data.emergency || data.when !== "past") && (
            <a className={`button emergency ${prep.data.emergency ? "" : "missing"}`} href="#emergency">
              {prep.data.emergency ? Icon.stop : Icon.alert}
              {t(prep.data.emergency ? "before.emergency" : "trip.emergencyMissing")}
            </a>
          )}
          {data.own && editButton("button")}
          {!data.own && onPhone() && (
            <button type="button" className="button" onClick={() => void toTripDeck()}>
              {Icon.external}
              <span style={{ marginLeft: "0.4rem" }}>{t("trip.sendTripDeck")}</span>
            </button>
          )}
          {tripDeck && (
            <a className="button" href={tripDeck}>
              {Icon.external}
              <span style={{ marginLeft: "0.4rem" }}>{t("trip.openTripDeck")}</span>
            </a>
          )}
        </div>
      </div>
      {failure && <div className="error" role="alert">{failure}</div>}

      <Tabs
        label={t("trip.tabs")}
        tabs={[
          { id: "dives", label: t("trip.tab.dives") },
          { id: "ready", label: t("trip.tab.ready"), dot: data.openTodos > 0 || prep.docsWarn },
          { id: "packing", label: `${t("trip.tab.packing")}${prep.count.total ? ` ${prep.count.done}/${prep.count.total}` : ""}` },
          { id: "sites", label: t("trip.tab.sites") },
        ]}
        aliases={TAB_ALIASES}
      >
        {(tab) =>
          tab === "dives" ? (
            <>
              {data.recap && <TripRecap recap={data.recap} />}
              {/* Over, there is nothing left to get ready for. */}
              {data.when !== "past" && <BeforeYouGo data={data} edit />}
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
              <RecurringIssues data={data} />
            </>
          ) : tab === "ready" ? (
            <>
              <TripTodos todos={data.todos} cards={data.dives.map((d) => ({ itemId: d.itemId, title: d.date ? `${d.title} (${formatDate(d.date, false, lang)})` : d.title }))} edit={edit} />
              <TripReady ready={prep} />
            </>
          ) : tab === "packing" ? (
            <TripPacking ready={prep} />
          ) : (
            <>
              <section className="card review" aria-labelledby="notes-h">
                <h2 id="notes-h">{t("trip.notes")}</h2>
                {data.summary ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{data.summary.markdown}</ReactMarkdown> : <p className="muted">{onPhone()?.hasPc() ? t("phone.noNotes") : t("trip.noNotes")}</p>}
                <TripPrepHint trip={data.name} own={data.own} />
              </section>

              <TripSites trip={data.name} destination={data.destination ?? undefined} dates={{ startDate: data.startDate ?? undefined, endDate: data.endDate ?? undefined }} shop={data.shop} sites={data.sites} notes={data.siteNotes} edit={edit} />
            </>
          )
        }
      </Tabs>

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
