/** Gear to service and documents running out, any time and not only before a trip. */

import { documentStatus } from "./beforeTrip";
import { serviceStatus } from "./gearService";
import type { Kit } from "./kit";

export interface KitReminder {
  kind: "service" | "document";
  /** The item's or document's id. */
  id: string;
  /** The item's name, or the document's (empty when it has none: show its kind). */
  name: string;
  /** For a document: its kind. */
  docKind?: string;
  /** "YYYY-MM-DD": when it is due or runs out. */
  date: string;
  /** Overdue or expired, or within 30 days. */
  late: boolean;
}

/** What is overdue or due within 30 days, the most urgent first. */
export function kitReminders(kit: Kit, today: string): KitReminder[] {
  const service = serviceStatus(kit, today)
    .filter((s) => s.status === "overdue" || s.status === "soon")
    .map((s): KitReminder => ({ kind: "service", id: s.item.id, name: s.item.name, date: s.due, late: s.status === "overdue" }));
  const documents = documentStatus(kit.documents ?? [], null, today)
    .filter((d) => d.status === "expired" || d.status === "expiresSoon")
    .map((d): KitReminder => ({ kind: "document", id: d.doc.id, name: d.doc.name ?? "", docKind: d.doc.kind, date: d.doc.expires!, late: d.status === "expired" }));
  return [...service, ...documents].sort((a, b) => a.date.localeCompare(b.date));
}

/** The reminders as lines for the companion. */
export function reminderLines(reminders: KitReminder[]): string[] {
  return reminders.map((r) =>
    r.kind === "service"
      ? `- ${r.name}: service ${r.late ? "overdue since" : "due"} ${r.date}.`
      : `- ${r.name || r.docKind} (document): ${r.late ? "expired on" : "runs out on"} ${r.date}.`,
  );
}
