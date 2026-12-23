import { gasLabel } from "./dive";
import type { DiveDetails } from "./record";

/** The Details form's fields, as text. */
export interface DetailsFields {
  site: string;
  location: string;
  buddy: string;
  tankVolumeL: string;
  gas: string;
  notes: string;
}

/** What the dive computer's file already says (one tank only: with more, the tank and gas are the diver's to name). */
export type Recorded = Partial<Omit<DetailsFields, "buddy">>;

/** The form as it opens: what the diver wrote, else what the file says. */
export function detailsFields(details: DiveDetails, recorded: Recorded): DetailsFields {
  return {
    site: details.site ?? recorded.site ?? "",
    location: details.location ?? recorded.location ?? "",
    buddy: details.buddy ?? "",
    tankVolumeL: details.tankVolumeL?.toString() ?? recorded.tankVolumeL ?? "",
    gas: details.gas ? gasLabel({ id: "", name: "", ...details.gas }) : (recorded.gas ?? ""),
    notes: details.notes ?? recorded.notes ?? "",
  };
}

/** The fields to save: one the diver left as the file has it stays the file's, not a detail of the diver's. */
export function ownFields(fields: DetailsFields, details: DiveDetails, recorded: Recorded): DetailsFields {
  const own = { ...fields };
  for (const key of ["site", "location", "tankVolumeL", "gas", "notes"] as const)
    if (details[key] === undefined && fields[key] === recorded[key]) own[key] = "";
  return own;
}
