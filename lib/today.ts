import type { Key } from "./i18n";
import { nextDiveFocus } from "./typical";
import type { LogView } from "./views";

/** One thing to work on in the next dive: the first habit being built, else what the latest dive needs most. */
export function diveGoal(log: Pick<LogView, "goals" | "dives">): Key | null {
  if (log.goals.length) return `goals.${log.goals[0].id}`;
  const latest = [...log.dives].reverse().find((d) => !d.leftOut);
  return latest ? `few.focus.${nextDiveFocus(latest)}` : null;
}
