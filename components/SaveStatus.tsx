"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/useLang";

export type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "failed"; message: string };

/** How long "Saved ✓" stays after an instant save. */
export const SAVED_MS = 2000;

/**
 * For changes saved at once (a chip, a tick): runs the save and keeps its state, "Saved ✓" for a
 * moment after it worked and the reason when it didn't. `run` resolves to whether it worked.
 */
export function useSaveState() {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const run = useCallback(async (save: () => Promise<unknown>): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    setState({ kind: "saving" });
    try {
      await save();
      setState({ kind: "saved" });
      timer.current = setTimeout(() => setState({ kind: "idle" }), SAVED_MS);
      return true;
    } catch (err) {
      setState({ kind: "failed", message: (err as Error).message });
      return false;
    }
  }, []);
  return { state, run };
}

/** The state next to a card's title: "Saving…", "Saved ✓", or nothing; a failure below it, in red. */
export function SaveStatus({ state }: { state: SaveState }) {
  const t = useT();
  return (
    <span className="save-status" role="status" aria-live="polite">
      {state.kind === "saving" ? t("common.saving") : state.kind === "saved" ? t("common.saved") : ""}
    </span>
  );
}

/** The reason a save failed, under the card. */
export function SaveError({ state }: { state: SaveState }) {
  const t = useT();
  return state.kind === "failed" ? (
    <div className="error" role="alert">
      {t("common.notSaved", { reason: state.message })}
    </div>
  ) : null;
}
