"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useLang, useT } from "@/lib/i18n/useLang";
import { ALL_LINKS } from "./Nav";

let pageTitle: string | null = null;
const titleListeners = new Set<() => void>();
const followTitle = (listener: () => void) => {
  titleListeners.add(listener);
  return () => titleListeners.delete(listener);
};
const setPageTitle = (title: string | null) => {
  pageTitle = title;
  for (const l of titleListeners) l();
};

/**
 * The browser tab says which page it is: the menu's name for it, or what the page calls itself
 * (usePageTitle). The only <title> of the app: one in the layout's metadata would come back over it.
 */
export function TitleAgent() {
  const t = useT();
  const path = usePathname();
  const own = useSyncExternalStore(followTitle, () => pageTitle, () => null);
  const link = ALL_LINKS.find((l) => l.href === path);
  const title = own ?? (link ? t(link.label) : null);
  return <title>{title ? `${title} · DiveDeck` : "DiveDeck"}</title>;
}

/** What the browser's tab says for as long as the page is open ("Dive #5"); nothing of its own while `title` isn't known. */
export function usePageTitle(title: string | null) {
  useEffect(() => {
    setPageTitle(title);
    return () => setPageTitle(null);
  }, [title]);
}

/** Keeps <html lang> on the app's language, for screen readers and hyphenation; the page renders in English first. */
export function LangAgent() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return null;
}
