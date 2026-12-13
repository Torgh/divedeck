import { FoldedMarkdown } from "@/components/FoldedMarkdown";
import { DocumentList, documentWarns, EmergencyCard, PackingChecklist, packedCount, ReadySection } from "@/components/TripChecklists";
import { documentStatus, packingList } from "@/lib/beforeTrip";
import type { Kit } from "@/lib/kit";
import { BeforeYouGo, DiveDays, RecurringIssues, tripLine } from "@/components/TripPrep";
import { TripSites } from "@/components/TripSites";
import { TripTodos } from "@/components/TripTodos";
import { TripCard } from "@/components/TripCard";
import { formatDate } from "@/lib/format";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type DiveRecord } from "@/lib/record";
import type { TripPlan } from "@/lib/trip";
import { type TripRow, tripView } from "@/lib/tripViews";

function Group({ title, trips }: { title: string; trips: TripRow[] }) {
  if (!trips.length) return null;
  return (
    <section className="stack" style={{ gap: "0.75rem" }} aria-label={title}>
      <h2 style={{ margin: 0 }}>{title}</h2>
      <div className="trip-cards">
        {trips.map((t) => (
          <TripCard key={t.id} trip={t} />
        ))}
      </div>
    </section>
  );
}

export function TripsScreen({ trips }: { trips: TripRow[] }) {
  const t = useT();
  const of = (...when: TripRow["when"][]) => trips.filter((trip) => when.includes(trip.when));
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.trips")}</h1>
      </div>
      {!trips.length ? (
        <div className="notice">{t("phone.noTrips")}</div>
      ) : (
        <>
          <Group title={t("trips.comingUp")} trips={of("now", "upcoming")} />
          <Group title={t("format.noDatesYet")} trips={of("undated")} />
          <Group title={t("trips.past")} trips={of("past")} />
        </>
      )}
    </div>
  );
}

/** Documents, the packing list (ticked here, sent to the PC) and the emergency card, offline. */
function PhoneReady({ plan, records, kit, onPack }: { plan: TripPlan; records: DiveRecord[]; kit: Kit; onPack: (key: string, done: boolean) => void }) {
  const t = useT();
  const end = plan.dives.map((d) => d.date).filter((d): d is string => !!d).sort().pop() ?? null;
  const documents = documentStatus(kit.documents ?? [], end, new Date().toISOString().slice(0, 10));
  const packed = new Set(plan.packed ?? []);
  const lines = packingList(kit, records, plan);
  const count = packedCount(lines, packed);
  return (
    <section className="card stack" aria-labelledby="ready-h">
      <h2 id="ready-h">{t("before.title")}</h2>
      {documents.length > 0 && (
        <ReadySection title={t("before.documents")} open={documents.some((d) => documentWarns(d.status))}>
          <DocumentList documents={documents} />
        </ReadySection>
      )}
      <ReadySection
        title={t("before.packing")}
        open={count.done < count.total}
        aside={<span className="badge">{t("before.packedCount", { done: count.done, total: count.total })}</span>}
      >
        <PackingChecklist lines={lines} packed={packed} onToggle={(key) => onPack(key, !packed.has(key))} />
      </ReadySection>
      <ReadySection title={t("before.emergency")} open={!plan.emergency}>
        <EmergencyCard emergency={plan.emergency ?? null} />
      </ReadySection>
    </section>
  );
}

/** One trip's preparation, as on the PC; to-dos are ticked off here, the sites and logged dives are changed there. */
export function TripScreen({
  plans,
  records,
  id,
  now,
  ticked,
  onTick,
  kit,
  onPack,
}: {
  plans: TripPlan[];
  records: DiveRecord[];
  kit: Kit;
  onPack: (key: string, done: boolean) => void;
  id: string;
  now: Date;
  ticked: number;
  onTick: (todoId: string, done: boolean) => void;
}) {
  const t = useT();
  const lang = useLang();
  const data = tripView(plans, records, id, now, lang);
  if (!data) return <div className="notice">{rich(t("phone.noTrip"), { a: (s) => <a href="#/trips">{s}</a> })}</div>;
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="dive-head">
        <div>
          <a className="back" href="#/trips">
            ‹ {t("nav.trips")}
          </a>
          <h1>{data.name}</h1>
          <div className="secondary">{tripLine(data, t, lang)}</div>
        </div>
      </div>

      <TripTodos
        todos={data.todos}
        cards={data.dives.map((d) => ({ itemId: d.itemId, title: d.date ? `${d.title} (${formatDate(d.date, false, lang)})` : d.title }))}
        onTick={onTick}
      />
      {ticked > 0 && <p className="muted" style={{ margin: "-0.75rem 0 0" }}>{t("phone.todosHere")}</p>}

      <BeforeYouGo data={data} />

      <PhoneReady plan={plans.find((p) => p.id === id)!} records={records} kit={kit} onPack={onPack} />

      <RecurringIssues data={data} />

      <section className="card review" aria-labelledby="notes-h">
        <h2 id="notes-h">{t("trip.notes")}</h2>
        {data.summary ? <FoldedMarkdown markdown={data.summary.markdown} /> : <p className="muted">{t("phone.noNotes")}</p>}
      </section>

      <TripSites trip={data.name} shop={data.shop} sites={data.sites} notes={data.siteNotes} />

      <DiveDays data={data} />
    </div>
  );
}
