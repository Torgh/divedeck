"use client";

import { useEffect, useState } from "react";
import { PlanScreen } from "@/components/PlanScreen";
import { type DiveDeckExport, readExport } from "@/lib/exportFile";
import { useT } from "@/lib/i18n/useLang";

/** The dive plan, as on the phone: from the whole log (the phone's export), worked out in the browser. */
export default function PlanPage() {
  const t = useT();
  const [log, setLog] = useState<DiveDeckExport | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Today, once: the plan compares the log's dives with it.
  const [now] = useState(() => new Date());

  useEffect(() => {
    let alive = true;
    fetch("/api/export", { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (alive) setLog(readExport(body));
      })
      .catch((err: Error) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, []);

  if (error && !log) return <div className="error" role="alert">{t("log.loadFailed", { error })}</div>;
  if (!log) return <p className="muted">{t("log.loading")}</p>;
  return <PlanScreen records={log.dives} kit={log.kit} now={now} trips={log.trips} />;
}
