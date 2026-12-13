/** When each piece of gear is due for service, from its last service and how often it needs one. */

import type { GearItem, Kit } from "./kit";

export type ServiceStatus = "overdue" | "dueBy" | "soon" | "ok";

export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** The day it is due, or null when its last service or interval isn't known. */
export function serviceDue(item: GearItem): string | null {
  return item.lastService && item.serviceMonths ? addMonths(item.lastService, item.serviceMonths) : null;
}

/**
 * Each item with a due day: overdue, due by `until` (a trip's last day), due within 30 days, or fine.
 * Rented gear is the dive centre's to service.
 */
export function serviceStatus(kit: Kit, today: string, until: string | null = null): { item: GearItem; due: string; status: ServiceStatus }[] {
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  return kit.items.flatMap((item) => {
    const due = serviceDue(item);
    if (!due || item.rented) return [];
    const status: ServiceStatus = due < today ? "overdue" : until && due <= until ? "dueBy" : due <= soon ? "soon" : "ok";
    return [{ item, due, status }];
  });
}
