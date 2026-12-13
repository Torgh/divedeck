import { divesToRename, siteKey } from "../siteCatalogue";
import { DiveStore } from "./diveStore";
import { KitStore } from "./kitStore";

/**
 * Gives every dive at the sites `from` the name `to` (merging them into one site), and the location
 * when one is given. Each dive keeps its earlier version, so it can be undone on the dive. The
 * site's water moves to the new name when only an old one had it.
 */
export async function renameSite(from: string[], to: string, location?: string, store = new DiveStore(), kits = new KitStore()): Promise<number> {
  const name = to.trim();
  if (!name) throw new Error("The site needs a name.");
  const records = await store.list();
  const ids = new Set(divesToRename(records, [...from, name], name));
  // A location given for the site applies to the dives already called `to` too.
  if (location?.trim()) for (const r of records) if ((r.details.site ?? r.dive.site)?.trim() === name) ids.add(r.id);
  for (const id of ids) {
    await store.update(id, (r) => {
      r.details.site = name;
      if (location?.trim()) r.details.location = location.trim();
    });
  }
  const kit = await kits.get();
  const water = kit.sites.find((s) => from.some((f) => siteKey(f) === siteKey(s.name)));
  if (water && !kit.sites.some((s) => siteKey(s.name) === siteKey(name))) {
    await kits.update({ sites: [{ name, water: water.water, density: water.density ?? null }] });
  }
  return ids.size;
}
