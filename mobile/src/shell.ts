import { App as NativeApp } from "@capacitor/app";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UnitSystem } from "@/lib/measure";
import { hashOf } from "@/components/phone";
import { useTheme } from "@/components/useTheme";
import { go } from "./useHashPath";

/**
 * The phone app's frame around the screens: boat mode, the Android back button, scrolling to a place
 * on a screen, and pull to refresh.
 */

const BOAT = "divedeck.boat";
/** How far to pull down (px) before letting go fetches the file again. */
export const PULL_PX = 80;

/** Boat mode: larger text and buttons, stronger contrast, for sun and wet fingers. Kept on the phone. */
export function useBoatMode(): [boolean, (on: boolean) => void] {
  const [boat, setBoatRaw] = useState(() => {
    try {
      return localStorage.getItem(BOAT) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.toggleAttribute("data-boat", boat);
  }, [boat]);
  const setBoat = (on: boolean) => {
    try {
      localStorage.setItem(BOAT, on ? "1" : "0");
    } catch {
      // not kept: on until the app closes
    }
    setBoatRaw(on);
  };
  return [boat, setBoat];
}

/** Android's clock and battery stay readable over a theme chosen in the app, whatever the phone's own is. */
export function useSystemBars() {
  const theme = useTheme();
  useEffect(() => {
    const style = theme === "dark" ? SystemBarsStyle.Dark : theme === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Default;
    // Not there in a browser: nothing to colour.
    SystemBars.setStyle({ style }).catch(() => undefined);
  }, [theme]);
}

const UNITS = "divedeck.units";

/** The units chosen on this phone; null while the PC's choice holds. */
export function usePhoneUnits(): [UnitSystem | null, (units: UnitSystem) => void] {
  const [units, setUnitsRaw] = useState<UnitSystem | null>(() => {
    try {
      const kept = localStorage.getItem(UNITS);
      return kept === "metric" || kept === "imperial" ? kept : null;
    } catch {
      return null;
    }
  });
  const setUnits = useCallback((next: UnitSystem) => {
    try {
      localStorage.setItem(UNITS, next);
    } catch {
      // not kept: until the app closes
    }
    setUnitsRaw(next);
  }, []);
  return [units, setUnits];
}

/** Android back button: back through the screens opened, out of the app from the dashboard. */
export function useBackButton(path: string, onResume: () => void) {
  const pathRef = useRef(path);
  const resumeRef = useRef(onResume);
  useEffect(() => {
    pathRef.current = path;
    resumeRef.current = onResume;
  });
  useEffect(() => {
    const back = NativeApp.addListener("backButton", () => {
      if (pathRef.current === "/") void NativeApp.exitApp();
      else history.back();
    });
    const resume = NativeApp.addListener("resume", () => resumeRef.current());
    return () => {
      void back.then((h) => h.remove());
      void resume.then((h) => h.remove());
    };
  }, []);
}

/** How far down a screen was, kept with its entry in the history: a new entry has none, one gone back to has its own. */
const keptPlace = () => (history.state as { y?: number } | null)?.y ?? 0;
/** While a screen gone back to loads, its first short drafts must not overwrite the place kept. */
let returning = false;
/** The screen before this one, for the "‹ Log" links. */
let before: string | null = null;

/** Down to where the screen was left, once it is long enough again (its data loads after it opens). */
function returnTo(y: number): () => void {
  returning = true;
  const giveUp = Date.now() + 2000;
  const timer = setInterval(() => {
    const there = document.documentElement.scrollHeight - window.innerHeight >= y;
    if (!there && Date.now() < giveUp) return;
    window.scrollTo(0, y);
    done();
  }, 30);
  const done = () => {
    clearInterval(timer);
    window.removeEventListener("touchstart", done);
    returning = false;
  };
  // The diver scrolls already: leave the screen where they take it.
  window.addEventListener("touchstart", done, { passive: true });
  return done;
}

/** Notes how far down each screen is, and turns a link back to the screen before into going back there. */
export function useKeepPlace(path: string) {
  useEffect(() => {
    history.scrollRestoration = "manual";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const note = () => {
      clearTimeout(timer);
      if (returning) return;
      timer = setTimeout(() => history.replaceState({ ...(history.state as object | null), y: Math.round(window.scrollY) }, ""), 100);
    };
    // Left for another screen: what is still to be noted belongs to the one left.
    const left = () => clearTimeout(timer);
    const back = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a.back");
      if (!link || link.getAttribute("href") !== `#${before}`) return;
      e.preventDefault();
      history.back();
    };
    window.addEventListener("scroll", note, { passive: true });
    window.addEventListener("hashchange", left);
    document.addEventListener("click", back);
    return () => {
      left();
      window.removeEventListener("scroll", note);
      window.removeEventListener("hashchange", left);
      document.removeEventListener("click", back);
    };
  }, []);
  useEffect(
    () => () => {
      before = path;
    },
    [path],
  );
}

/** A new screen starts at its top, or at the place its address names; one gone back to, where it was left. */
export function useScrollToPlace(path: string, anchor: string | null) {
  useEffect(() => {
    // Not `return window.scrollTo(…)`: newer WebViews (Chrome 159) answer it with a Promise, which React
    // then calls as the effect's cleanup on the next screen change, taking the whole app down.
    if (!anchor) {
      const place = keptPlace();
      if (!place) {
        window.scrollTo(0, 0);
        return;
      }
      return returnTo(place);
    }
    // After the screen has laid out (its charts take a moment).
    const timer = setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }), 250);
    return () => clearTimeout(timer);
  }, [path, anchor]);
}

/**
 * Links as the web app writes them: one to a place on the screen ("#card-…", "#details") opens its tab
 * and scrolls there, one to a page ("/dives/x") opens that screen.
 */
export function useInScreenLinks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const href = (e.target as Element).closest?.("a")?.getAttribute("href");
      if (!href || href.startsWith("#/") || !/^[#/]/.test(href)) return;
      e.preventDefault();
      if (href.startsWith("/")) {
        go(href);
        return;
      }
      const id = decodeURIComponent(href.slice(1));
      history.replaceState(null, "", hashOf(id));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      // Once more when it is already the address's place, which then changes nothing.
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}

/** Pulled down from the very top past PULL_PX and let go: `onRelease`. Answers how far it is pulled. */
export function usePullToRefresh(enabled: boolean, onRelease: () => void): number {
  const [pull, setPull] = useState(0);
  const releaseRef = useRef(onRelease);
  useEffect(() => {
    releaseRef.current = onRelease;
  });
  useEffect(() => {
    if (!enabled) return;
    let from: number | null = null;
    let pulled = 0;
    const start = (e: TouchEvent) => {
      from = window.scrollY <= 0 ? e.touches[0].clientY : null;
      pulled = 0;
    };
    const move = (e: TouchEvent) => {
      if (from === null) return;
      pulled = Math.max(0, e.touches[0].clientY - from);
      setPull(Math.min(pulled, PULL_PX * 1.5));
    };
    const end = () => {
      if (from !== null && pulled >= PULL_PX) releaseRef.current();
      from = null;
      pulled = 0;
      setPull(0);
    };
    window.addEventListener("touchstart", start, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    return () => {
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
    };
  }, [enabled]);
  return pull;
}
