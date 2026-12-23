"use client";

import Link from "next/link";
import { useKeptCopyNotice } from "./Offline";
import { useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/useLang";
import type { ImportLine } from "@/lib/server/phoneImport";

/** GET /api/phone: the phone's file, what the phone sent last, and Google's sign-in. */
export interface PhoneStatus {
  location: string;
  writtenAt?: string;
  failed?: { at: string; message: string };
  fromPhone?: { at: string; lines: ImportLine[] };
  googleExpired: boolean;
  fromPhoneError: string | null;
}

/** Looked at this often while a page is open, and whenever it is shown again. */
const EVERY_MS = 60_000;
const SEEN = "divedeck.fromPhone.seen";

let status: PhoneStatus | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

async function load() {
  try {
    const res = await fetch("/api/phone", { cache: "no-store" });
    if (!res.ok) return;
    status = (await res.json()) as PhoneStatus;
    for (const l of listeners) l();
  } catch {
    // DiveDeck isn't reachable: the offline notice says so.
  }
}

const onShown = () => {
  if (document.visibilityState === "visible") void load();
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void load();
    timer = setInterval(() => document.visibilityState === "visible" && void load(), EVERY_MS);
    document.addEventListener("visibilitychange", onShown);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      if (timer) clearInterval(timer);
      timer = null;
      document.removeEventListener("visibilitychange", onShown);
    }
  };
}

/** The status, shared by every part of the page that shows it; null until the first answer. */
export function usePhoneStatus(): PhoneStatus | null {
  return useSyncExternalStore(subscribe, () => status, () => null);
}

/** Asks again now, e.g. after "Write it now". */
export const reloadPhoneStatus = load;

/** Whether something needs the diver: Google's sign-in expired, or the phone's file couldn't be written. */
export function syncProblem(s: PhoneStatus | null): "expired" | "failed" | null {
  if (!s) return null;
  if (s.googleExpired) return "expired";
  return s.failed ? "failed" : null;
}

/** "2 new dives, 1 change" from what the phone sent. */
export function fromPhoneSummary(lines: ImportLine[], t: ReturnType<typeof useT>): string {
  const added = lines.reduce((n, l) => n + (l.added ?? 0), 0);
  const changes = lines.reduce((n, l) => n + (l.dives ?? 0) + (l.todos ?? 0) + (l.trips ?? 0) + (l.kit ? 1 : 0), 0);
  const failed = lines.filter((l) => l.error).length;
  return [t("import.newDives", { n: added }), t("sync.changes", { n: changes }), failed ? t("import.failed", { n: failed }) : null].filter(Boolean).join(" · ");
}

/**
 * On every page: Google's sign-in expired (nothing can be read or written until it is renewed), the
 * phone's file couldn't be written, or what the phone just sent was saved.
 */
export function SyncNotices() {
  const s = usePhoneStatus();
  const t = useT();
  const keptCopy = useKeptCopyNotice();
  const [all, setAll] = useState(false);
  // Nothing shows before the first status, which only the browser asks for: no mismatch with the server.
  const [seen, setSeen] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(SEEN) ?? "";
    } catch {
      return "";
    }
  });
  const problem = syncProblem(s);
  const fresh = s?.fromPhone && seen !== null && s.fromPhone.at > seen ? s.fromPhone : null;
  const dismiss = () => {
    if (!fresh) return;
    try {
      localStorage.setItem(SEEN, fresh.at);
    } catch {
      // shown again on the next page: harmless
    }
    setSeen(fresh.at);
  };
  // The problems, the most pressing first: without Google nothing is read or written at all.
  const problems = [
    problem === "expired" && (
      <div key="expired" className="notice warning row" role="alert" style={{ justifyContent: "space-between" }}>
          <span>{t("sync.expired")}</span>
          <a className="button primary" href="/api/auth/google/start">
            {t("storage.reconnect")}
          </a>
      </div>
    ),
    problem === "failed" && (
      <div key="failed" className="notice warning row" role="alert" style={{ justifyContent: "space-between" }}>
        <span>{t("sync.failed", { error: s!.failed!.message })}</span>
        <Link className="button" href="/settings#phone">
          {t("sync.toSettings")}
        </Link>
      </div>
    ),
    keptCopy,
  ].filter(Boolean);
  if (!problems.length && !fresh) return null;
  const shown = all ? problems : problems.slice(0, 1);
  return (
    <div className="notices">
      {shown}
      {problems.length > 1 && (
        <button type="button" className="more-notices" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("sync.fewer") : t("sync.more", { n: problems.length - 1 })}
        </button>
      )}
      {fresh && (
        <div className="notice row" role="status" style={{ justifyContent: "space-between" }}>
          <span>
            <strong>{t("sync.fromPhone")}</strong> {fromPhoneSummary(fresh.lines, t)}
          </span>
          <span className="row" style={{ gap: "0.5rem" }}>
            <Link className="button" href="/dives" onClick={dismiss}>
              {t("sure.openLog")}
            </Link>
            <button type="button" className="button" onClick={dismiss} aria-label={t("dash.dismiss")}>
              ×
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
