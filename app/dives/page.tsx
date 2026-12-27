"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { DiveList } from "@/components/DiveList";
import { onPhone, pageHash } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { useUnits } from "@/components/Units";
import { formatDate } from "@/lib/format";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { LogView } from "@/lib/views";

type Data = LogView & { version: string; dataFolder: string };

interface BinData {
  version: string;
  days: number;
  dives: { id: string; start: string | null; site: string | null; maxDepthM: number; durationMin: number; deletedAt: string; restoreUntil: string }[];
}

/** Deleted dives, until they are removed for good: restore one, or remove it now. */
function Bin() {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const { data, reload } = useLive<BinData>("/api/dives/bin");
  // Just deleted on its page, which sent the diver here: say where it went.
  const [justDeleted] = useState(() => typeof window !== "undefined" && pageHash() === "#bin");
  const [failure, setFailure] = useState<string | null>(null);
  if (!data?.dives.length) return null;

  async function act(url: string, method: string) {
    setFailure(null);
    try {
      await api(url, method);
      reload();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }

  return (
    <section className="card stack" id="bin" aria-labelledby="bin-h">
      <h2 id="bin-h">
        {t("log.bin")} ({data.dives.length})
      </h2>
      {justDeleted && (
        <div className="notice" role="status">
          {t("dive.deleted", { days: data.days })}
        </div>
      )}
      <p className="muted">{t("log.binHelp", { days: data.days })}</p>
      <ul className="row-list">
        {data.dives.map((d) => (
          <li key={d.id}>
            <span>
              <strong>{[formatDate(d.start, true, lang), d.site].filter(Boolean).join(" · ")}</strong>
              <span className="muted">
                {" "}
                · {show("depth", d.maxDepthM)} · {d.durationMin} min ·{" "}
                {t("log.deletedOn", { date: formatDate(d.deletedAt.slice(0, 19), false, lang), until: formatDate(d.restoreUntil.slice(0, 19), false, lang) })}
              </span>
            </span>
            <span className="row">
              <button className="button" onClick={() => void act(`/api/dives/bin/${d.id}`, "POST")}>
                {t("log.restore")}
              </button>
              <button
                className="button danger"
                onClick={() => window.confirm(t("log.confirmPurge")) && void act(`/api/dives/bin/${d.id}`, "DELETE")}
              >
                {t("log.deleteForGood")}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}

export default function DiveLog() {
  const { data, error, loading } = useLive<Data>("/api/dives");
  const t = useT();
  if (error && !data) return <div className="error" role="alert">{t("log.loadFailed", { error })}</div>;
  if (!data) return <p className="muted">{t("log.loading")}</p>;

  return (
    <div className={`stack ${loading ? "loading" : ""}`} style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.log")}</h1>
        <div className="row page-actions">
          <Link className="button" href="/dives/new">
            {t("manual.title")}
          </Link>
          <Link className="button primary" href="/import">
            {t("log.import")}
          </Link>
        </div>
      </div>
      {!data.dives.length ? (
        <EmptyState
          title={t("log.emptyTitle")}
          action={
            <Link className="button primary" href="/import">
              {t("log.import")}
            </Link>
          }
        >
          {rich(t("log.empty"), { a: (s) => <Link href="/import">{s}</Link> })}
        </EmptyState>
      ) : (
        <>
          <DiveList log={data} />
          <p className="muted" style={{ fontSize: "0.85rem", overflowWrap: "anywhere" }}>
            {t("log.count", { n: data.dives.length })}
            {!onPhone() && ` · ${data.dataFolder}`}
          </p>
        </>
      )}
      <Bin />
    </div>
  );
}
