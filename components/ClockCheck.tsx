"use client";

import Link from "next/link";
import { useState } from "react";
import type { ClockFinding } from "@/lib/clockCheck";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { api } from "./useLive";

/** Hours (may be "-1.5" or "-1:30") read as whole minutes; null when it isn't a shift. */
export function readShift(text: string): number | null {
  const s = text.trim().replace(",", ".");
  const hm = /^([+-]?)(\d{1,2}):(\d{2})$/.exec(s);
  const minutes = hm ? (hm[1] === "-" ? -1 : 1) * (Number(hm[2]) * 60 + Number(hm[3])) : Math.round(Number(s) * 60);
  return s && Number.isFinite(minutes) && minutes !== 0 ? minutes : null;
}

/** Dive times that can't be right, each with a way to move it. */
export function ClockCheck({ findings, onFixed }: { findings: ClockFinding[]; onFixed: () => void }) {
  const t = useT();
  const lang = useLang();
  const [shift, setShift] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  if (!findings.length) return null;

  async function fix(id: string) {
    const minutes = readShift(shift[id] ?? "");
    if (minutes === null) return;
    setFailure(null);
    try {
      await api(`/api/dives/${id}/clock`, "POST", { minutes });
      onFixed();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }
  return (
    <section className="card stack" aria-labelledby="clock-h">
      <h2 id="clock-h">{t("clock.title")}</h2>
      <p className="muted" style={{ margin: 0 }}>
        {t("clock.help")}
      </p>
      <ul className="bin-list">
        {findings.map((f) => (
          <li key={f.id}>
            <span>
              <Link href={`/dives/${f.id}`}>#{f.seq}</Link> · {formatDate(f.start, true, lang)} ·{" "}
              <span className="badge warning">{f.issue === "overlap" ? t("clock.overlap", { seq: f.during ?? 0 }) : t(`clock.${f.issue}`)}</span>
            </span>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                void fix(f.id);
              }}
            >
              <input className="small-input" value={shift[f.id] ?? ""} onChange={(e) => setShift({ ...shift, [f.id]: e.target.value })} placeholder="-1:00" aria-label={t("clock.shift")} />
              <button className="button" type="submit" disabled={readShift(shift[f.id] ?? "") === null}>
                {t("clock.move")}
              </button>
            </form>
          </li>
        ))}
      </ul>
      {failure && <div className="error">{failure}</div>}
    </section>
  );
}
