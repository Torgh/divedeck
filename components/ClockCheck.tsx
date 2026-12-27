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

/** The usual mistakes, one tap each: a clock left on summer time or an hour or two out of zone. */
export const PRESETS_MIN = [-60, 60, -120];

/** A shift as a button says it: "−1 h", "+1 h", "−1:30 h". */
export function presetLabel(minutes: number): string {
  const sign = minutes < 0 ? "−" : "+";
  const m = Math.abs(minutes);
  return `${sign}${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""} h`;
}

/** Dive times that can't be right, each with a way to move it. */
export function ClockCheck({ findings, onFixed }: { findings: ClockFinding[]; onFixed: () => void }) {
  const t = useT();
  const lang = useLang();
  const [shift, setShift] = useState<Record<string, string>>({});
  const [typing, setTyping] = useState<Record<string, boolean>>({});
  const [failure, setFailure] = useState<string | null>(null);
  if (!findings.length) return null;

  async function fix(id: string, minutes: number | null) {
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
      <ul className="row-list">
        {findings.map((f) => (
          <li key={f.id}>
            <span>
              <Link href={`/dives/${f.id}`}>#{f.seq}</Link> · {formatDate(f.start, true, lang)} ·{" "}
              <span className="badge warning">{f.issue === "overlap" ? t("clock.overlap", { seq: f.during ?? 0 }) : t(`clock.${f.issue}`)}</span>
            </span>
            {f.issue !== "reset" && !typing[f.id] ? (
              <span className="row" role="group" aria-label={t("clock.shift")}>
                {PRESETS_MIN.map((m) => (
                  <button key={m} className="button" type="button" onClick={() => void fix(f.id, m)}>
                    {presetLabel(m)}
                  </button>
                ))}
                <button className="button small" type="button" onClick={() => setTyping({ ...typing, [f.id]: true })}>
                  {t("clock.other")}
                </button>
              </span>
            ) : (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void fix(f.id, readShift(shift[f.id] ?? ""));
                }}
              >
                <input className="small-input" value={shift[f.id] ?? ""} onChange={(e) => setShift({ ...shift, [f.id]: e.target.value })} placeholder="-1:00" aria-label={t("clock.shift")} />
                <button className="button" type="submit" disabled={readShift(shift[f.id] ?? "") === null}>
                  {t("clock.move")}
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}
