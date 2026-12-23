"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { hashOf, pageHash } from "./phone";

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

/** Marks the sides where tabs are hidden; the stylesheet fades them out. */
function markHidden(el: HTMLElement) {
  el.toggleAttribute("data-more-left", el.scrollLeft > 4);
  el.toggleAttribute("data-more-right", el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
}

/**
 * On a phone the tabs scroll sideways: the open one comes into view (sideways only, the page stays put),
 * and a side with more tabs fades out.
 */
export function useOpenTabInView(open: string | undefined) {
  const list = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = list.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !tab) return;
    const [a, b] = [el.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (b.left < a.left || b.right > a.right) el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
    markHidden(el);
  }, [open]);
  // A ref callback: the list can come later than the page (after its data), or go and come back.
  return useCallback((el: HTMLDivElement | null) => {
    list.current = el;
    if (!el) return;
    const mark = () => markHidden(el);
    const sizes = new ResizeObserver(mark);
    sizes.observe(el);
    for (const tab of el.children) sizes.observe(tab);
    el.addEventListener("scroll", mark, { passive: true });
    return () => {
      list.current = null;
      sizes.disconnect();
      el.removeEventListener("scroll", mark);
    };
  }, []);
}

/**
 * Tabs kept in the address's hash, so a link like "/dives/x#details" opens its tab and the back
 * button goes back to it. `aliases` maps other hashes (a card's id) to the tab holding them.
 */
export function Tabs({ tabs, label, aliases, children }: { tabs: Tab[]; label: string; aliases?: Record<string, string>; children: (tab: string) => ReactNode }) {
  const [tab, setTab] = useState(() => (typeof window === "undefined" ? tabs[0].id : tabFromHash(pageHash(), tabs, aliases)));
  const list = useOpenTabInView(tab);
  // One listener for as long as the tabs are shown: on the phone the same event renders the page anew,
  // and a listener replaced meanwhile would miss it.
  const latest = useRef({ tabs, aliases });
  useEffect(() => {
    latest.current = { tabs, aliases };
  });
  useEffect(() => {
    const follow = () => setTab(tabFromHash(pageHash(), latest.current.tabs, latest.current.aliases));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const open = (id: string) => {
    setTab(id);
    history.replaceState(null, "", hashOf(id));
  };
  return (
    <>
      <div className="tabs" role="tablist" ref={list} aria-label={label}>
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
