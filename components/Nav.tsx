"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { appVersion } from "@/lib/appVersion";
import type { Key, T } from "@/lib/i18n";
import { useT } from "@/lib/i18n/useLang";
import { Glyph } from "./NavIcons";
import { useKeptCopy } from "./Offline";
import { fromPhoneSummary, syncProblem, useFromPhone, usePhoneStatus } from "./PhoneStatus";

/** On a phone the first ones are the tab bar; the rest open from More. */
const LINKS: { href: string; label: Key; icon: string }[] = [
  { href: "/", label: "nav.dashboard", icon: "dashboard" },
  { href: "/dives", label: "nav.log", icon: "log" },
  { href: "/plan", label: "nav.plan", icon: "plan" },
  { href: "/trips", label: "nav.trips", icon: "trips" },
  { href: "/gear", label: "nav.gear", icon: "gear" },
];
/** The rest, in two groups: the diver's own log, and the tools around it. */
export const MORE_GROUPS: { label: Key; links: typeof LINKS }[] = [
  {
    label: "nav.groupLog",
    links: [
      { href: "/today", label: "nav.today", icon: "today" },
      { href: "/sites", label: "nav.sites", icon: "sites" },
      { href: "/logbook", label: "nav.logbook", icon: "logbook" },
      { href: "/year", label: "nav.year", icon: "year" },
    ],
  },
  {
    label: "nav.groupTools",
    links: [
      { href: "/import", label: "nav.import", icon: "import" },
      { href: "/companion", label: "nav.companion", icon: "companion" },
      { href: "/settings", label: "nav.settings", icon: "settings" },
    ],
  },
];
const MORE_LINKS = MORE_GROUPS.flatMap((g) => g.links);
/** Every page of the menu. */
export const ALL_LINKS = [...LINKS, ...MORE_LINKS];

type Storage = { active: "local" | "onedrive" | "google"; location: string };

/** Where the log is kept, short enough for the menu; the full place is in the tooltip. */
function storageLabel(s: Storage, t: T) {
  if (s.active === "google") return s.location;
  return s.active === "onedrive" ? "OneDrive" : t("nav.thisComputer");
}

export function Nav() {
  const t = useT();
  const path = usePathname();
  const current = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const [storage, setStorage] = useState<Storage | null>(null);
  const kept = useKeptCopy();
  const problem = syncProblem(usePhoneStatus());
  const sent = useFromPhone();
  // More stays open on the page it was opened on; going to another page closes it.
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const moreOpen = moreOn === path;
  const inMore = MORE_LINKS.some((l) => current(l.href));

  useEffect(() => {
    fetch("/api/storage", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(setStorage)
      .catch(() => setStorage(null));
  }, []);

  const brand = (
    <Link href="/" className="brand">
      {/* A small static SVG: next/image would not optimise it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-small.svg" alt="" width={32} height={32} />
      DiveDeck
    </Link>
  );
  // Offline first (nothing can be saved), then a sync problem (the phone gets an old file).
  const warn = !!kept || !!problem;
  const title = kept ? t("nav.offlineTitle") : problem === "expired" ? t("sync.expired") : problem === "failed" ? t("sync.failedShort") : t("nav.liveTitle");
  const live = (
    <div className={`live ${warn ? "offline" : ""}`} title={title}>
      <span className="status">
        <span className={`dot ${warn ? "warning" : "good"}`} />
        <strong>{kept ? t("nav.offline") : problem ? t("sync.attention") : t("nav.live")}</strong>
      </span>
      {storage && <span title={storage.location}>{storageLabel(storage, t)}</span>}
      {/* What the phone sent, saved without trouble; trouble is said on the page (SyncNotices). */}
      {sent && !sent.failed && (
        <span className="from-phone" role="status">
          <Link href="/dives" onClick={sent.dismiss}>
            {t("sync.fromPhone")} {fromPhoneSummary(sent.lines, t)}
          </Link>
          <button type="button" onClick={sent.dismiss} aria-label={t("dash.dismiss")}>
            ×
          </button>
        </span>
      )}
    </div>
  );
  const link = (l: (typeof LINKS)[number]) => (
    <Link key={l.href} href={l.href} className="link" aria-current={current(l.href) ? "page" : undefined}>
      <Glyph icon={l.icon} />
      {t(l.label)}
    </Link>
  );

  return (
    <>
      {/* On a phone: the brand and the live status on top, the menu as a tab bar at the bottom. */}
      <header className="topbar">
        {brand}
        {live}
      </header>
      <nav className={`nav ${moreOpen ? "more-open" : ""}`} aria-label={t("nav.main")}>
        {brand}
        {LINKS.map(link)}
        <button
          type="button"
          className="link more"
          aria-expanded={moreOpen}
          aria-controls="more-links"
          aria-current={inMore && !moreOpen ? "page" : undefined}
          onClick={() => setMoreOn(moreOpen ? null : path)}
        >
          <Glyph icon="more" />
          {t("nav.more")}
        </button>
        <div className="more-links" id="more-links">
          {MORE_GROUPS.map((g) => (
            <div key={g.label} className="nav-group" role="group" aria-labelledby={`group-${g.label}`}>
              <span className="nav-group-label" id={`group-${g.label}`}>
                {t(g.label)}
              </span>
              {g.links.map(link)}
            </div>
          ))}
        </div>
        {live}
        {appVersion() && (
          <Link href="/settings#about" className="nav-version" aria-label={`${t("about.version")} ${appVersion()}`}>
            {/* The commit is in Settings: the menu is narrow. */}
            {t("about.version")} {appVersion().split(".").slice(0, 3).join(".")}
          </Link>
        )}
      </nav>
    </>
  );
}
