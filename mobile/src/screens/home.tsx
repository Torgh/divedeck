import Dashboard from "@/app/page";
import { EmptyState } from "@/components/EmptyState";
import type { Key } from "@/lib/i18n";
import { rich } from "@/lib/i18n/rich";
import { formatDate, localTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type DiveRecord, effectiveDive } from "@/lib/record";
import { UpdateNotice } from "../UpdateNotice";
import { SignInNotice } from "./notices";

/** Dives imported on the phone that the PC doesn't have yet, with the way to send them. */
function OnPhoneNotice({ count }: { count: number }) {
  const t = useT();
  if (!count) return null;
  return <div className="notice">{rich(t("phone.onlyHere", { n: count }), { a: (s) => <a href="#/file">{s}</a> })}</div>;
}

/** A log kept only on this phone, and no recent copy of it anywhere else. */
function BackupNotice({ at, onSave }: { at: string | null; onSave: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="notice row">
      <span>{at ? t("phone.backupOld", { date: formatDate(localTime(at), false, lang) }) : t("phone.backupNone")}</span>
      <button type="button" className="button small" onClick={onSave}>
        {t("phone.backupSave")}
      </button>
    </div>
  );
}

/** What the dive computer doesn't record and a dive still misses (the labels of the missing parts). */
function missingDetails(record: DiveRecord): Key[] {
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
function FinishDive({ dive, seq, now }: { dive: DiveRecord; seq: number; now: Date }) {
  const t = useT();
  const missing = missingDetails(dive);
  const recent = dive.dive.start && now.getTime() - Date.parse(dive.dive.start) < 2 * 86_400_000;
  if (!missing.length || !recent) return null;
  return (
    <section className="card stack finish-dive" aria-labelledby="finish-h">
      <h2 id="finish-h" style={{ margin: 0 }}>
        {t("finish.title", { seq })}
      </h2>
      <p className="secondary" style={{ margin: 0 }}>
        {t("finish.missing", { parts: missing.map((k) => t(k)).join(", ") })}
      </p>
      <div className="row actions">
        <a className="button primary" href={`#/dives/${encodeURIComponent(dive.id)}#went`}>
          {t("finish.fill")}
        </a>
      </div>
    </section>
  );
}

/** What only the phone has to say, then the web app's dashboard. `dives` oldest first. */
export function Home({ dives, onPhone, backup, signIn, onReconnect, reconnecting, now }: { dives: DiveRecord[]; onPhone: number; backup: { at: string | null; onSave: () => void } | null; signIn: boolean; onReconnect?: () => void; reconnecting: boolean; now: Date }) {
  const t = useT();
  const latest = dives[dives.length - 1];
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.dashboard")}</h1>
      </div>
      <UpdateNotice />
      {signIn && <SignInNotice onReconnect={onReconnect} reconnecting={reconnecting} />}
      <OnPhoneNotice count={onPhone} />
      {backup && <BackupNotice {...backup} />}
      {latest ? (
        <FinishDive dive={latest} seq={dives.length} now={now} />
      ) : (
        <EmptyState title={t("phone.noDivesTitle")} action={
            <>
              <a className="button primary" href="#/dives/new">{t("manual.title")}</a>
              <a className="button" href="#/file">{t("phone.importUddf")}</a>
            </>
          }>
          {t("log.emptyPhone")}
        </EmptyState>
      )}
      {/* Left open overnight, it starts again on the new day. */}
      <Dashboard key={now.toDateString()} />
    </div>
  );
}
