/**
 * The diver's own phone app, "for me": a signed release that carries the Google Drive sign-in of
 * DiveDeck on this PC (its OAuth client and refresh token), so the phone fetches the log from Drive
 * by itself. Only for the diver's own phone: never share this APK, and never build it in CI.
 * Every other build (bun run android:release) carries no credential at all.
 *
 *   bun run android:me                      # the APK lands in mobile/android/app/build/outputs/apk/release/
 *   bun run android:me -- --out "C:\some\folder"
 *
 * The version comes from git, as in TripDeck: 1.3.2 on a release's tag, 1.3.2-20-gf2a8569 twenty commits
 * after it, in the file's name and in the app. Code that isn't committed isn't built, and an APK already
 * there is never written over.
 *
 * Afterwards the build folders are rebuilt without the credentials, and Gradle's outputs that held
 * them are removed, so nothing with them stays behind but the APK itself.
 */
import { spawnSync } from "node:child_process";
import { constants, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { oauthClient, savedSignIn } from "../../lib/server/cloudAuth";
import { buildVersion } from "../../scripts/buildVersion";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const APP = path.join(ROOT, "mobile", "android", "app");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit", env, shell: process.platform === "win32" });
  if (result.status !== 0) fail(`${command} ${args.join(" ")} failed.`);
}

const git = (...args: string[]) => {
  const { status, stdout } = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (status !== 0) fail(`git ${args.join(" ")} failed.`);
  return stdout.trim();
};
const version = buildVersion({ ...process.env, DIVEDECK_VERSION: "" });
if (!version) fail("Git knows no release before this code: git fetch --tags, then build again.");
const changed = git("status", "--porcelain", "--", "app", "components", "lib", "examples", "public", "mobile/src", "mobile/index.html", "mobile/vite.config.mts", "package.json", "bun.lock");
if (changed) fail(`The app differs from ${version}: commit it, or put it away first.\n${changed}`);

const outArg = process.argv.indexOf("--out");
const outDir = outArg > 0 ? process.argv[outArg + 1] : path.join(APP, "build", "outputs", "apk", "release");
const target = path.join(outDir, `DiveDeck-${version}-dla-mnie.apk`);
if (existsSync(target)) fail(`${target} is already there, and is left as it is.`);

const client = oauthClient();
if (!client) fail("No Google OAuth client in DiveDeck's settings on this PC: connect Google Drive in Settings first.");
// Opened with this PC's key when it is sealed (lib/server/secretBox.ts).
const token: { refreshToken?: string; email?: string } = savedSignIn() ?? {};
if (!token.refreshToken) fail("Google Drive isn't connected on this PC: connect it in DiveDeck's Settings first.");

// A sign-in Google no longer takes would build an app that can't reach Drive: found out here, not on the phone.
const answer = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, refresh_token: token.refreshToken, grant_type: "refresh_token" }),
}).catch(() => fail("Google can't be reached to check the Drive sign-in: are you online?"));
if (!answer.ok) {
  const { error, error_description: why } = (await answer.json().catch(() => ({}))) as { error?: string; error_description?: string };
  fail(`Google turned the Drive sign-in down (${why ?? error ?? `HTTP ${answer.status}`}). Reconnect Google Drive in DiveDeck's Settings, then build again.`);
}

const clean: NodeJS.ProcessEnv = { ...process.env, DIVEDECK_VERSION: version };
delete clean.DIVEDECK_PERSONAL_BUILD;
const personal: NodeJS.ProcessEnv = {
  ...clean,
  DIVEDECK_PERSONAL_BUILD: JSON.stringify({ google: { clientId: client.id, clientSecret: client.secret, refreshToken: token.refreshToken, email: token.email } }),
};

try {
  run("bun", ["run", "build:mobile"], personal);
  run("bunx", ["cap", "sync", "android"], clean);
  run("node", ["mobile/scripts/android.mjs", "release"], clean);
  const built = path.join(APP, "build", "outputs", "apk", "release", "app-release.apk");
  if (!existsSync(built)) fail(`The APK wasn't built: ${built}`);
  mkdirSync(outDir, { recursive: true });
  copyFileSync(built, target, constants.COPYFILE_EXCL);
} finally {
  // Nothing with the credentials stays in the build folders: the web assets are built again without
  // them, and Gradle's outputs (APK, bundle, intermediates) are removed.
  run("bun", ["run", "build:mobile"], clean);
  run("bunx", ["cap", "sync", "android"], clean);
  for (const dir of ["intermediates", path.join("outputs", "bundle"), path.join("outputs", "apk")]) {
    const full = path.join(APP, "build", dir);
    if (!target.startsWith(full)) rmSync(full, { recursive: true, force: true });
  }
  if (target.startsWith(path.join(APP, "build"))) {
    rmSync(path.join(APP, "build", "outputs", "apk", "release", "app-release.apk"), { force: true });
  }
}
console.log(`\nYour own build, with Google Drive sign-in for ${token.email ?? "your account"}:\n  ${target}\nInstall it only on your own phone; don't share it.`);
