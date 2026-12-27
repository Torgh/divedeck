"use client";

import { useMemo, useSyncExternalStore } from "react";
import { detectLang, hasLang, LANG_KEY, loadLang, parseLang, translator, type Lang, type T } from "./index";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** The saved language, else the first of the browser's (or phone's) languages DiveDeck speaks. */
export function readLang(): Lang {
  try {
    const saved = parseLang(localStorage.getItem(LANG_KEY));
    if (saved) return saved;
  } catch {
    // Storage blocked: fall back to the browser's languages.
  }
  return detectLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
}

let shown: Lang = "en";
/** The language the screens are in: the one chosen, or the one before while the phone still reads its texts. */
export function shownLang(): Lang {
  const lang = readLang();
  if (hasLang(lang)) shown = lang;
  return shown;
}

/** Reads the chosen language's texts where they aren't here yet (the phone app), then shows them. */
function getTexts() {
  const lang = readLang();
  if (!hasLang(lang)) loadLang(lang).then(notify, (e) => console.warn("Language:", e));
}

/** Shows the app in `lang` now and remembers it for the next visit. */
export function setLang(lang: Lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Storage blocked: the language still applies until the page is reloaded.
  }
  document.documentElement.lang = lang;
  notify();
  getTexts();
}

export function onLangChange(listener: () => void) {
  listeners.add(listener);
  // Another tab changed the language, or the browser's languages changed.
  const onStorage = (e: StorageEvent) => e.key === LANG_KEY && changed();
  const changed = () => {
    listener();
    getTexts();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("languagechange", changed);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("languagechange", changed);
  };
}

/** The app's language; English during server rendering. */
export function useLang(): Lang {
  return useSyncExternalStore(onLangChange, shownLang, () => "en");
}

/** `t("key", params)` in the app's language. */
export function useT(): T {
  const lang = useLang();
  return useMemo(() => translator(lang), [lang]);
}
