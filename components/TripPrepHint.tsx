"use client";

import { useT } from "@/lib/i18n/useLang";
import { Command } from "./Command";
import { onPhone } from "./phone";

/** How a trip gets here: your companion copies it from TripDeck. `own`: it was added here, and only the preparation is asked for. */
export function TripPrepHint({ trip, own }: { trip?: string; own?: boolean }) {
  const t = useT();
  if (onPhone()) return null; // the companion is on the PC
  return (
    <p className="muted">
      {own ? t("tripHint.askOwn") : trip ? t("tripHint.ask") : t("tripHint.plan")} <Command text={`/mcp__divedeck__trip-prep ${trip ?? t("tripHint.tripName")}`} />.{" "}
      {own ? t("tripHint.againOwn") : trip ? t("tripHint.again") : t("tripHint.appear")}
    </p>
  );
}
