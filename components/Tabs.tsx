"use client";

import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { hashOf, pageHash } from "./phone";

export interface Tab {
  id: string;
  label: string;
  /** A dot beside the label: something to fill in there. */
  dot?: boolean;
}

/**
 * The tab a hash opens: "#details" or "#details-h" open "details"; anything else, the first. An alias
 * ending in "*" stands for every hash that starts so ("card-*": "#card-c1").
 */
export function tabFromHash(hash: string, tabs: { id: string }[], aliases: Record<string, string> = {}): string {
  const h = hash.replace(/^#/, "").replace(/-h$/, "");
  const prefix = Object.keys(aliases).find((a) => a.endsWith("*") && h.startsWith(a.slice(0, -1)));
  return tabs.find((t) => t.id === h)?.id ?? aliases[h] ?? (prefix && aliases[prefix]) ?? tabs[0].id;
}

/** The tab a key leads to from the one at `now`, round the ends; null when the key isn't for tabs. */
export function tabForKey(key: string, now: number, count: number): number | null {
  if (key === "ArrowRight") return (now + 1) % count;
  if (key === "ArrowLeft") return (now - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * For the `onKeyDown` of a tab list: the arrow keys, Home and End open a tab and move the focus to it.
 * The Tab key stops only at the open tab (`tabIndex` 0, the others -1), then goes on to the page.
 */
export function onTabKey(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const now = tabs.indexOf(e.target as HTMLElement);
  const next = now < 0 ? null : tabForKey(e.key, now, tabs.length);
  if (next === null) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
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
    for (const tab of el.querySelectorAll("button")) sizes.observe(tab);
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
    const follow = () => {
      const hash = pageHash();
      const id = decodeURIComponent(hash.slice(1));
      const there = !id || !!document.getElementById(id);
      setTab(tabFromHash(hash, latest.current.tabs, latest.current.aliases));
      // The place is on a tab that opens only now: to it once it is drawn.
      if (!there) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const open = (id: string) => {
    setTab(id);
    history.replaceState(null, "", hashOf(id));
  };
  return (
    <>
      <div className="tabs" role="tablist" ref={list} aria-label={label} onKeyDown={onTabKey}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={t.id === tab} tabIndex={t.id === tab ? 0 : -1} aria-controls={`panel-${t.id}`} className="tab" onClick={() => open(t.id)}>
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
