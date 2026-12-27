"use client";

import { useCallback, useState } from "react";
import { type Quantity, restate, type UnitSystem } from "@/lib/measure";

/**
 * What is typed and not saved yet, kept in this browser or on this phone: another page, a closed tab
 * or Android closing the app doesn't lose it.
 */

export interface Kept<T> {
  /** Milliseconds, when it was last changed. */
  at: number;
  system: UnitSystem;
  value: T;
}

/** How long an unsaved dive or trip is kept: long enough for a trip without a quiet evening. */
export const DRAFT_MS = 60 * 86_400_000;

export function readKept<T>(key: string, maxAgeMs: number, now = Date.now()): Kept<T> | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Kept<T> | null;
    return kept && typeof kept.value === "object" && kept.value !== null && now - kept.at < maxAgeMs ? kept : null;
  } catch {
    return null;
  }
}

export function keep<T>(key: string, system: UnitSystem, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), system, value } satisfies Kept<T>));
  } catch {
    // not kept: it lasts until the page is left
  }
}

export function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // nothing was kept
  }
}

const DAY_MS = 86_400_000;

/**
 * The fields of a plan the diver changed, over what the app fills in: kept for a day. Read again when
 * the units change, so the part of the page using it is keyed by them.
 */
export function useKeptFields<T extends object>(key: string, system: UnitSystem, quantities: Partial<Record<keyof T, Quantity>>) {
  const [typed, setTyped] = useState<Partial<T>>(() => {
    const kept = readKept<Partial<T>>(key, DAY_MS);
    return kept ? restate(kept.value, quantities as Record<string, Quantity>, kept.system, system) : {};
  });
  const change = useCallback(
    (fields: Partial<T>) => {
      const next = { ...typed, ...fields };
      setTyped(next);
      keep(key, system, next);
    },
    [typed, key, system],
  );
  const clear = useCallback(() => {
    setTyped({});
    forget(key);
  }, [key]);
  return [typed, change, clear] as const;
}
