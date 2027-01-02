/** Which DiveDeck this is. Put in when the app is built or started (scripts/buildVersion.ts); "" when that wasn't known. */
export const appVersion = (): string => process.env.NEXT_PUBLIC_APP_VERSION ?? "";

export const REPO_URL = "https://github.com/Torgh/divedeck";
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LATEST_URL = `${RELEASES_URL}/latest`;

/** The release a version is of or comes after: "1.3.2-5-gfe77298" is [1, 3, 2]. */
function release(version: string): number[] | null {
  const found = /^(\d+)\.(\d+)\.(\d+)(?:[+-]|$)/.exec(version);
  return found && found.slice(1, 4).map(Number);
}

/** Below 0: `a` is older; 0 also when one of them isn't known. `parts`: 2 leaves the last number out. */
export function compareVersions(a: string, b: string, parts = 3): number {
  const [x, y] = [release(a), release(b)];
  if (!x || !y) return 0;
  for (let i = 0; i < parts; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
