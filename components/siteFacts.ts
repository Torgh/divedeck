import type { T } from "@/lib/i18n";
import type { TripSite } from "@/lib/trip";

/** Depth range, distance, type and entry, in a few words. */
export function siteFacts(
  site: Pick<TripSite, "minDepthM" | "maxDepthM" | "distanceKm" | "type" | "entry">,
  range: (min: number | undefined, max: number | undefined) => string | null,
  t: T,
): string {
  return [
    range(site.minDepthM, site.maxDepthM),
    site.distanceKm !== undefined ? t("sites.fromShop", { km: site.distanceKm }) : null,
    site.type,
    site.entry ? t("sites.entry", { entry: site.entry }) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
