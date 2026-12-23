/**
 * Merging two copies of the same JSON that were changed apart: here and there, since a common copy.
 * What only one side changed is taken from it; what both changed goes to the later one. Lists whose
 * entries have an id (or a name, or a link) are merged entry by entry, lists of texts as sets.
 */

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** The same content, whatever the order of the keys; a field that is undefined counts as absent. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameJson(a[k], b[k]));
}

/** Objects with one of these are one value: half of one gas mix and half of another is neither. */
const WHOLE = ["o2", "savedAt", "hour"];

const keyOf = (v: unknown): string | null => {
  if (!isObject(v)) return null;
  const key = v.id ?? v.itemId ?? v.url ?? v.name;
  return typeof key === "string" ? key : null;
};

/** The list by its entries' keys, or null when an entry has none or two share one. */
function byKey(list: unknown[]): Map<string, unknown> | null {
  const out = new Map<string, unknown>();
  for (const v of list) {
    const key = keyOf(v);
    if (key === null || out.has(key)) return null;
    out.set(key, v);
  }
  return out;
}

function mergeLists(base: unknown[], mine: unknown[], theirs: unknown[], mineWins: boolean): unknown[] {
  if ([...base, ...mine, ...theirs].every((v) => typeof v === "string")) {
    return [...theirs.filter((v) => mine.includes(v) || !base.includes(v)), ...mine.filter((v) => !theirs.includes(v) && !base.includes(v))];
  }
  const [b, m, t] = [byKey(base), byKey(mine), byKey(theirs)];
  if (!b || !m || !t) return mineWins ? mine : theirs;
  return [...new Set([...t.keys(), ...m.keys()])].map((k) => merge3(b.get(k), m.get(k), t.get(k), mineWins)).filter((v) => v !== undefined);
}

/** `undefined` stands for a value that isn't there: added, or removed. */
export function merge3(base: unknown, mine: unknown, theirs: unknown, mineWins: boolean): unknown {
  if (sameJson(mine, base)) return theirs;
  if (sameJson(theirs, base) || sameJson(mine, theirs)) return mine;
  if (isObject(mine) && isObject(theirs) && ![mine, theirs].some((v) => WHOLE.some((k) => k in v))) {
    const b = isObject(base) ? base : {};
    const out: Json = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge3(b[k], mine[k], theirs[k], mineWins);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // A list one side had none of yet, or emptied, is an empty one: the other's entries are kept apart.
  if ((Array.isArray(mine) && (Array.isArray(theirs) || !theirs)) || (Array.isArray(theirs) && !mine)) {
    const list = mergeLists(Array.isArray(base) ? base : [], (mine as unknown[]) ?? [], (theirs as unknown[]) ?? [], mineWins);
    return list.length || (mine && theirs) ? list : undefined;
  }
  return mineWins ? mine : theirs;
}
