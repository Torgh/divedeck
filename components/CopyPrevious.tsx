"use client";

import { SaveError, useSaveState } from "@/components/SaveStatus";
import { useUnits } from "@/components/Units";
import { api } from "@/components/useLive";
import { copyFrom, type PreviousDive } from "@/lib/copyPrevious";
import { useT } from "@/lib/i18n/useLang";
import type { Kit } from "@/lib/kit";
import type { DiveDetails } from "@/lib/record";

/** Fills the fields still empty with the dive before's buddy, gear set, lead and dive centre, named before they are copied. */
export function CopyPrevious({ id, details, previous, kit, onChanged }: { id: string; details: DiveDetails; previous: PreviousDive | null; kit: Kit | null; onChanged: () => void }) {
  const t = useT();
  const { show } = useUnits();
  const saving = useSaveState();
  const copied = kit && copyFrom(previous, details, kit.sets.map((s) => s.id));
  if (!copied) return null;
  const what = [
    copied.buddy && `${t("details.buddy")}: ${copied.buddy}`,
    copied.gearSetId && `${t("details.gearSet")}: ${kit.sets.find((s) => s.id === copied.gearSetId)?.name}`,
    copied.ballastKg !== undefined && `${t("details.lead")}: ${show("weight", copied.ballastKg)}`,
    copied.centre && `${t("went.centre")}: ${copied.centre}`,
  ].filter(Boolean);
  return (
    <div className="notice copy-previous">
      <button
        type="button"
        className="button small"
        disabled={saving.state.kind === "saving"}
        onClick={() =>
          void saving.run(async () => {
            await api(`/api/dives/${id}`, "PATCH", copied);
            onChanged();
          })
        }
      >
        {t("dive.copyPrevious", { seq: previous!.seq })}
      </button>
      <span className="secondary">{what.join(" · ")}</span>
      <SaveError state={saving.state} />
    </div>
  );
}
