import { spawnSync } from "node:child_process";
import path from "node:path";

/**
 * The version being built: the release's (DIVEDECK_VERSION, set where releases are made), else from
 * git: "1.3.2" on a release's tag, "1.3.2+5.fe77298" five commits after it. "" when neither is known
 * (a folder without git, a clone without tags). package.json's number isn't the releases'.
 */
export function buildVersion(env: NodeJS.ProcessEnv = process.env): string {
  if (env.DIVEDECK_VERSION) return env.DIVEDECK_VERSION;
  const { status, stdout } = spawnSync("git", ["describe", "--tags", "--long", "--match", "[0-9]*.[0-9]*.[0-9]*"], { cwd: path.resolve(import.meta.dirname, ".."), encoding: "utf8", windowsHide: true });
  const found = status === 0 && /^(\d+\.\d+\.\d+)-(\d+)-g([0-9a-f]+)$/.exec(stdout.trim());
  if (!found) return "";
  const [, tag, after, commit] = found;
  return after === "0" ? tag : `${tag}+${after}.${commit}`;
}
