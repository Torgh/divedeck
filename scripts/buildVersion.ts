import { spawnSync } from "node:child_process";
import path from "node:path";

/**
 * The version being built: the release's (DIVEDECK_VERSION, set where releases are made), else from
 * git, as in TripDeck: "1.3.2" on a release's tag, "1.3.2-5-gfe77298" five commits after it. "" when neither is known
 * (a folder without git, a clone without tags). package.json's number isn't the releases'.
 */
export function buildVersion(env: NodeJS.ProcessEnv = process.env): string {
  if (env.DIVEDECK_VERSION) return env.DIVEDECK_VERSION;
  const { status, stdout } = spawnSync("git", ["describe", "--tags", "--match", "[0-9]*.[0-9]*.[0-9]*"], { cwd: path.resolve(import.meta.dirname, ".."), encoding: "utf8", windowsHide: true });
  const described = status === 0 ? stdout.trim() : "";
  return /^\d+\.\d+\.\d+(-\d+-g[0-9a-f]+)?$/.test(described) ? described : "";
}
