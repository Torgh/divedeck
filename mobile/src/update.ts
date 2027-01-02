import { compareVersions } from "@/lib/appVersion";

/**
 * Whether a newer DiveDeck is out: an app installed from a file isn't updated by a store. Asks GitHub's
 * list of releases, without saying anything about the diver or the log, at most once a day by itself.
 */
const ASK = "https://api.github.com/repos/Torgh/divedeck/releases/latest";
const KEY = "divedeck-update";
const EVERY_MS = 86_400_000;

interface Kept {
  at: number;
  /** The newest release with an APK; "" when the last one has none. */
  latest: string;
  /** The one the diver put away. */
  dismissed?: string;
}

function kept(): Kept | null {
  try {
    const json = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    return json && typeof json.at === "number" && typeof json.latest === "string" ? json : null;
  } catch {
    return null;
  }
}
function keep(next: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // not kept: asked again next time
  }
}

/** The newer version, or null when this one is the newest. `asked`: by the diver, whenever the last time was. Throws when GitHub can't be reached. */
export async function newerVersion(current: string, asked: boolean, now = Date.now()): Promise<string | null> {
  const last = kept();
  let latest = last?.latest ?? "";
  if (asked || !last || now - last.at >= EVERY_MS || now < last.at) {
    const res = await fetch(ASK, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
    const { tag_name: tag, assets } = (await res.json()) as { tag_name?: unknown; assets?: { name?: unknown }[] };
    const hasApk = Array.isArray(assets) && assets.some((a) => typeof a?.name === "string" && a.name.endsWith(".apk"));
    latest = hasApk && typeof tag === "string" && /^\d+\.\d+\.\d+$/.test(tag) ? tag : "";
    keep({ ...last, at: now, latest });
  }
  return compareVersions(latest, current) > 0 ? latest : null;
}

export const isDismissed = (version: string): boolean => kept()?.dismissed === version;
export function dismissUpdate(version: string): void {
  const last = kept();
  if (last) keep({ ...last, dismissed: version });
}
