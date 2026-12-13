"use client";

import { type ReactNode, useEffect, useState } from "react";

export interface Tab {
  id: string;
  label: string;
  /** A dot beside the label: something to fill in there. */
  dot?: boolean;
}

/** The tab a hash opens: "#details" or "#details-h" open "details"; anything else, the first. */
export function tabFromHash(hash: string, tabs: { id: string }[], aliases: Record<string, string> = {}): string {
  const h = hash.replace(/^#/, "").replace(/-h$/, "");
  return tabs.find((t) => t.id === h)?.id ?? aliases[h] ?? tabs[0].id;
}

/**
 * Tabs kept in the address's hash, so a link like "/dives/x#details" opens its tab and the back
 * button goes back to it. `aliases` maps other hashes (a card's id) to the tab holding them.
 */
export function Tabs({ tabs, label, aliases, children }: { tabs: Tab[]; label: string; aliases?: Record<string, string>; children: (tab: string) => ReactNode }) {
  const [tab, setTab] = useState(() => (typeof window === "undefined" ? tabs[0].id : tabFromHash(window.location.hash, tabs, aliases)));
  useEffect(() => {
    const follow = () => setTab(tabFromHash(window.location.hash, tabs, aliases));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [tabs, aliases]);
  const open = (id: string) => {
    setTab(id);
    history.replaceState(null, "", `#${id}`);
  };
  return (
    <>
      <div className="tabs" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={t.id === tab} aria-controls={`panel-${t.id}`} className="tab" onClick={() => open(t.id)}>
            {t.label}
            {t.dot && <span className="tab-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="stack" style={{ gap: "1.25rem" }}>
        {children(tab)}
      </div>
    </>
  );
}
