import { EmptyState } from "@/components/EmptyState";
import { LatestDive } from "@/components/LatestDive";
import { TodayDives } from "@/components/TodayDives";
import { SummaryTiles } from "@/components/SummaryTiles";
import { TripCard } from "@/components/TripCard";
import { rich } from "@/lib/i18n/rich";
import { useT } from "@/lib/i18n/useLang";
import type { Key } from "@/lib/i18n";
import { type DiveRecord, effectiveDive } from "@/lib/record";
import { diveStreak, noFlyFromLog, stillToFill } from "@/lib/onTrip";
import { localNow, OnTripNow } from "@/components/OnTripNow";
import { AttentionStrip } from "@/components/AttentionStrip";
import { attentionItems } from "@/lib/attention";
import { daysSince, REFRESHER_DAYS } from "@/lib/progressPath";
import { kitReminders } from "@/lib/kitReminders";
import type { Kit } from "@/lib/kit";
import { type TripRow, type TripView } from "@/lib/tripViews";
import { type LogView } from "@/lib/views";
import { SignInNotice } from "./notices";

/** Dives imported on the phone that the PC doesn't have yet, with the way to send them. */
function OnPhoneNotice({ count }: { count: number }) {
  const t = useT();
  if (!count) return null;
  return <div className="notice">{rich(t("phone.onlyHere", { n: count }), { a: (s) => <a href="#/file">{s}</a> })}</div>;
}

/** What the dive computer doesn't record and a dive still misses (the labels of the missing parts). */
export function missingDetails(record: DiveRecord): Key[] {
  const d = record.details;
  const dive = effectiveDive(record);
  const missing: (Key | false)[] = [
    !(d.site || dive.site) && "finish.site",
    !d.buddy && "finish.buddy",
    !(d.tankVolumeL || dive.tanks.some((x) => x.volumeL)) && "finish.tank",
    d.ballastKg === undefined && "finish.lead",
    !d.weighting && "finish.feel",
  ];
  return missing.filter((x): x is Key => !!x);
}

/** Back on the boat: the latest dive (of the last two days) and what to fill in while it is fresh. */
function FinishDive({ dive, missing, now }: { dive: LogView["dives"][number]; missing: Key[]; now: Date }) {
  const t = useT();
  const recent = dive.start && now.getTime() - Date.parse(dive.start) < 2 * 86_400_000;
  if (!missing.length || !recent) return null;
  return (
    <section className="card stack finish-dive" aria-labelledby="finish-h">
      <h2 id="finish-h" style={{ margin: 0 }}>
        {t("finish.title", { seq: dive.seq })}
      </h2>
      <p className="secondary" style={{ margin: 0 }}>
        {t("finish.missing", { parts: missing.map((k) => t(k)).join(", ") })}
      </p>
      <div className="row actions">
        <a className="button primary" href={`#/dives/${encodeURIComponent(dive.id)}#details`}>
          {t("finish.fill")}
        </a>
      </div>
    </section>
  );
}

export function Home({
  log,
  next,
  onPhone,
  signIn,
  diveDay,
  now,
  latestMissing,
  records,
  kit,
}: {
  log: LogView;
  next: TripRow | null;
  onPhone: number;
  signIn: boolean;
  diveDay: TripView | null;
  now: Date;
  latestMissing: Key[];
  /** Every dive, for flying after diving and days in a row (offline). */
  records: DiveRecord[];
  kit: Kit;
}) {
  const t = useT();
  const latest = log.dives[log.dives.length - 1];
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.dashboard")}</h1>
      </div>
      {signIn && <SignInNotice />}
      <OnPhoneNotice count={onPhone} />
      {latest && <FinishDive dive={latest} missing={latestMissing} now={now} />}
      <OnTripNow
        noFly={noFlyFromLog(records, localNow(now))}
        streak={diveStreak(records, localNow(now).slice(0, 10))}
        toFill={stillToFill(records, localNow(now)).filter((d) => d.id !== latest?.id)}
        diveHref={(id) => `#/dives/${id}`}
      />
      {diveDay && <TodayDives trip={diveDay} now={now} />}
      <AttentionStrip
        items={attentionItems({
          dives: log.dives,
          reminders: kitReminders(kit, localNow(now).slice(0, 10)),
          daysSinceLastDive: daysSince(latest?.start ?? null, localNow(now).slice(0, 10)),
          refresherDays: REFRESHER_DAYS,
        })}
        href={(i) => (i.kind === "safety" ? `#/dives/${i.id}` : i.kind === "refresher" ? "#/plan" : "#/gear")}
      />
      {next && <TripCard trip={next} />}
      {latest ? (
        <>
          <LatestDive dive={latest} />
          <SummaryTiles log={log} />
        </>
      ) : (
        <EmptyState title={t("phone.noDivesTitle")} action={<a className="button primary" href="#/file">{t("phone.importUddf")}</a>}>
          {t("phone.noDives")}
        </EmptyState>
      )}
    </div>
  );
}
