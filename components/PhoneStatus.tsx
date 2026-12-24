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
  const failedOnly = failed > 0 && !added && !changes;
  return [added || (!changes && !failedOnly) ? t("import.newDives", { n: added }) : null, changes ? t("sync.changes", { n: changes }) : null, failed ? t("import.failed", { n: failed }) : null].filter(Boolean).join(" · ");
}

/** Shared by the notice and the menu's line: putting one away puts away the other. */
let seenAt: string | null | undefined;
const seenListeners = new Set<() => void>();
function readSeen(): string {
  if (seenAt === undefined) {
    try {
      seenAt = localStorage.getItem(SEEN);
    } catch {
      seenAt = null;
    }
  }
  return seenAt ?? "";
}
const subscribeSeen = (listener: () => void) => {
  seenListeners.add(listener);
  return () => void seenListeners.delete(listener);
};

/** What the phone sent last, until the diver has seen it. */
export function useFromPhone(): { lines: ImportLine[]; failed: boolean; dismiss: () => void } | null {
  const sent = usePhoneStatus()?.fromPhone;
  const seen = useSyncExternalStore(subscribeSeen, readSeen, () => null);
  if (!sent || seen === null || sent.at <= seen) return null;
  return {
    lines: sent.lines,
    failed: sent.lines.some((l) => l.error),
    dismiss: () => {
      seenAt = sent.at;
      try {
        localStorage.setItem(SEEN, sent.at);
      } catch {
        // shown again on the next visit: harmless
      }
      for (const l of seenListeners) l();
    },
  };
}

/**
 * On every page: Google's sign-in expired (nothing can be read or written until it is renewed), the
 * phone's file couldn't be written, or something the phone sent couldn't be saved.
 */
export function SyncNotices() {
  const s = usePhoneStatus();
  const t = useT();
  const keptCopy = useKeptCopyNotice();
  const [all, setAll] = useState(false);
  const sent = useFromPhone();
  const fresh = sent?.failed ? sent : null;
  const problem = syncProblem(s);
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
        <div className="notice warning row" role="status" style={{ justifyContent: "space-between" }}>
          <span>
            <strong>{t("sync.fromPhone")}</strong> {fromPhoneSummary(fresh.lines, t)}
          </span>
          <span className="row" style={{ gap: "0.5rem" }}>
            <Link className="button" href="/dives" onClick={fresh.dismiss}>
              {t("sure.openLog")}
            </Link>
            <button type="button" className="button" onClick={fresh.dismiss} aria-label={t("dash.dismiss")}>
              ×
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
