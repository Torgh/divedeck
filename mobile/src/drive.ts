import { Capacitor, CapacitorHttp, type HttpOptions, type HttpResponse, registerPlugin } from "@capacitor/core";
import { emailFromIdToken, keepOwnDrive, keepSignIn, keptOwnDrive, keptSignIn, newRefreshToken, type OAuthClient, type OwnDrive, PHONE_REDIRECT, PHONE_REDIRECT_URI, SignInFailed, signInSecrets, signInUrl, TOKEN_URL } from "@/lib/driveSignIn";

/**
 * Google Drive on the phone, connected in one of two ways. Anyone can set it up in the app (More ›
 * Google Drive) with their own OAuth client, the one DiveDeck on their PC uses; it is kept on this
 * phone, encrypted. Or the diver's own build ("for me", bun run android:me) carries the Google Drive
 * sign-in of DiveDeck on the PC: its OAuth client and refresh token; it then counts. With either the phone fetches the file the PC keeps up
 * to date (My Drive › DiveDeck › phone › DiveDeck.divedeck.json) by itself. Other builds carry
 * nothing: `__DIVEDECK_PERSONAL__` is then an empty string.
 * The same OAuth client as the PC's, so with the drive.file scope both see the files either made:
 * the phone also sends its own dives and changes back next to that file (uploadFromPhone).
 * CapacitorHttp goes through Android's own HTTP stack, so Google's endpoints need no CORS.
 */
interface Personal {
  google?: { clientId: string; clientSecret: string; refreshToken: string; email?: string };
}

declare const __DIVEDECK_PERSONAL__: string;

const personal: Personal | null = (() => {
  try {
    return __DIVEDECK_PERSONAL__ ? (JSON.parse(__DIVEDECK_PERSONAL__) as Personal) : null;
  } catch {
    return null;
  }
})();
/** The diver's own build ("for me"): signed with its own key, so the public releases can't update it. */
export const isPersonalBuild = personal !== null;

export const PHONE_FILE_NAME = "DiveDeck.divedeck.json";
/** What the phone sends back, next to the PC's file; DiveDeck on the PC reads it and removes it (lib/server/phoneFile.ts). */
export const FROM_PHONE_FILE_NAME = "from-phone.divedeck.json";
/** Where both are, as on the PC: My Drive › DiveDeck › phone. */
const CLOUD_FOLDER = "DiveDeck";
const PHONE_FOLDER = "phone";

/**
 * Google turned the sign-in down (expired, revoked, or the OAuth client changed): signing in again
 * helps, so the app says so instead of staying quiet as it does offline.
 */
export class DriveSignInError extends Error {}
/** The connection set up on this phone, once loadDrive() has read it. */
let own: OwnDrive | null = null;
const connection = (): OwnDrive | null => personal?.google ?? own;

export const driveAccount = (): string | null => (connection() ? (connection()!.email ?? "Google Drive") : null);
/** Set up in the app, so it can be disconnected there. */
export const isOwnDrive = () => !personal?.google && !!own;

/**
 * A weak signal on the boat (or a proxy that stalls the connection) must not leave the app waiting
 * for ever: each request gives up after these, and the app says Drive couldn't be reached.
 */
const CONNECT_MS = 15_000;
const READ_MS = 30_000;
const GIVE_UP_MS = 45_000;

/** One request to Google, with the time limits above. */
async function http(options: HttpOptions & { method: string }): Promise<HttpResponse> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("no answer from Google (timed out)")), GIVE_UP_MS);
  });
  try {
    return await Promise.race([CapacitorHttp.request({ connectTimeout: CONNECT_MS, readTimeout: READ_MS, ...options }), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The Android side (DriveSignInPlugin.java): the browser's sign-in, and keeping the new one encrypted. */
interface DriveSignInPlugin {
  signIn(options: { url: string; port: number; path: string; state: string; done: string; waiting: string }): Promise<{ code?: string; error?: string }>;
  save(options: { value: string }): Promise<void>;
  read(): Promise<{ value?: string }>;
}
const DriveSignIn = registerPlugin<DriveSignInPlugin>("DriveSignIn");

/** Signing in needs the phone's browser and the app's Android side: not there in `dev:mobile`. */
export const canSignIn = () => Capacitor.isNativePlatform();
export const canReconnect = () => !!connection() && canSignIn();

/** Reads the connection set up on this phone; before that driveAccount() doesn't know it. */
export async function loadDrive(): Promise<void> {
  if (personal?.google || !canSignIn()) return;
  own = keptOwnDrive((await DriveSignIn.read().catch(() => null))?.value);
}

let token: { value: string; until: number } | null = null;
/** The sign-in in use: the one made on this phone, else the one this build came with. */
let refreshToken: string | null = null;

async function currentSignIn(built: string): Promise<string> {
  if (!personal?.google) return built;
  if (refreshToken) return refreshToken;
  const kept = canReconnect() ? await DriveSignIn.read().catch(() => null) : null;
  return (refreshToken = keptSignIn(kept?.value, built));
}

/**
 * Signs in to Google in the phone's browser: the new refresh token and whose it is. `done`: what the browser says if the app doesn't come back to the front by itself;
 * `waiting`: the notification's text meanwhile.
 */
async function signIn(google: OAuthClient & { email?: string }, done: string, waiting: string): Promise<{ refreshToken: string; email?: string }> {
  if (!canSignIn()) throw new SignInFailed("failed");
  const { state, verifier, challenge } = await signInSecrets();
  const url = signInUrl({ clientId: google.clientId, redirectUri: PHONE_REDIRECT_URI, state, challenge, email: google.email });
  const answer = await DriveSignIn.signIn({ url, ...PHONE_REDIRECT, state, done, waiting }).catch((e: { code?: string; message?: string }) => {
    throw new SignInFailed(e.code === "cancelled" ? "cancelled" : "failed", e.message);
  });
  if (!answer.code) throw new SignInFailed(answer.error === "access_denied" ? "noAccess" : "failed", answer.error);
  const res = await http({
    method: "POST",
    url: TOKEN_URL,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: new URLSearchParams({
      client_id: google.clientId,
      client_secret: google.clientSecret,
      code: answer.code,
      code_verifier: verifier,
      redirect_uri: PHONE_REDIRECT_URI,
      grant_type: "authorization_code",
    }).toString(),
  });
  const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  return { refreshToken: newRefreshToken(body, google.email), email: emailFromIdToken(body.id_token) ?? google.email };
}

/** Signs in to the same account again; the new sign-in is kept on this phone and used from then on. */
export async function reconnectDrive(done: string, waiting: string): Promise<void> {
  const google = connection();
  if (!google) throw new SignInFailed("failed");
  const fresh = await signIn(google, done, waiting);
  if (personal?.google) {
    await DriveSignIn.save({ value: keepSignIn(fresh.refreshToken, google.refreshToken) });
    refreshToken = fresh.refreshToken;
  } else {
    await keepOwn({ ...google, ...fresh });
  }
  token = null;
}

async function keepOwn(next: OwnDrive) {
  await DriveSignIn.save({ value: keepOwnDrive(next) });
  own = next;
}

/** Connects Google Drive with the diver's own OAuth client; nothing is kept unless the sign-in works. */
export async function connectDrive(client: OAuthClient, done: string, waiting: string): Promise<void> {
  await keepOwn({ ...client, ...(await signIn(client, done, waiting)) });
  token = null;
}

/**
 * Forgets the connection on this phone. Not revoked at Google: that would sign DiveDeck on the PC out
 * too, as both use the same OAuth client.
 */
export async function disconnectDrive(): Promise<void> {
  await DriveSignIn.save({ value: "" });
  own = null;
  token = null;
}

async function accessToken(): Promise<string> {
  const google = connection();
  if (!google) throw new Error("Google Drive isn't connected.");
  if (token && token.until > Date.now()) return token.value;
  const res = await http({
    method: "POST",
    url: TOKEN_URL,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: new URLSearchParams({
      client_id: google.clientId,
      client_secret: google.clientSecret,
      refresh_token: await currentSignIn(google.refreshToken),
      grant_type: "refresh_token",
    }).toString(),
  });
  const body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  if (res.status !== 200 || !body?.access_token) {
    const message = body?.error_description ?? body?.error ?? `sign-in failed (${res.status})`;
    // invalid_grant: the refresh token expired or was revoked; invalid_client: the OAuth client is gone.
    if (body?.error === "invalid_grant" || body?.error === "invalid_client" || res.status === 401) throw new DriveSignInError(message);
    throw new Error(message);
  }
  token = { value: body.access_token, until: Date.now() + (Number(body.expires_in) - 60) * 1000 };
  return token.value;
}

const parse = (data: unknown) => (typeof data === "string" ? (data ? JSON.parse(data) : {}) : data) as Record<string, unknown> & { error?: { message?: string } };

function check(res: { status: number; data: unknown }, ok = [200]) {
  if (ok.includes(res.status)) return;
  let message = `Drive answered ${res.status}`;
  try {
    message = parse(res.data)?.error?.message ?? message;
  } catch {
    // not JSON: the status says enough
  }
  if (res.status === 401) throw new DriveSignInError(message);
  throw new Error(message);
}

/** Ten minutes: a log with every profile over a weak signal. */
const LARGE_MS = 10 * 60_000;

/** A request with a whole log in it, straight from the web view (Drive allows that): through the plugin a large one runs out of memory. */
async function large(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(LARGE_MS) });
  if (!res.ok) check({ status: res.status, data: await res.text() });
  return res;
}

interface DriveFile {
  id: string;
  modifiedTime: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

/** The newest file of this name on Drive (the app sees only the files DiveDeck made), or null. */
async function findFile(name: string, parent?: string): Promise<DriveFile | null> {
  const q = `name = '${name}' and trashed = false${parent ? ` and '${parent}' in parents` : ""}`;
  const res = await http({
    method: "GET",
    url: "https://www.googleapis.com/drive/v3/files",
    params: { q, fields: "files(id,modifiedTime,parents,appProperties)", orderBy: "modifiedTime desc", pageSize: "1" },
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  check(res);
  return ((parse(res.data).files as DriveFile[] | undefined) ?? [])[0] ?? null;
}

/** The phone's file on Drive: its id and when it was last written, or null when there is none yet. */
export async function findPhoneFile(): Promise<{ id: string; modifiedTime: string } | null> {
  const found = await findFile(PHONE_FILE_NAME);
  return found ? { id: found.id, modifiedTime: found.modifiedTime } : null;
}

/** The copy a phone keeps on Drive when no PC does (lib/phoneCopy.ts), and whether this phone wrote it. */
export async function findPhoneCopy(): Promise<{ id: string; modifiedTime: string; mine: boolean } | null> {
  const found = await findFile(FROM_PHONE_FILE_NAME);
  return found ? { id: found.id, modifiedTime: found.modifiedTime, mine: found.appProperties?.phone === phoneId() } : null;
}

const PHONE_ID = "divedeck-phone-id";
let unkeptId: string | null = null;

/** Names this phone's log on Drive, so a phone never writes over another's copy (or its own from before its log was removed). */
function phoneId(): string {
  try {
    const kept = localStorage.getItem(PHONE_ID);
    if (kept) return kept;
    const made = crypto.randomUUID();
    localStorage.setItem(PHONE_ID, made);
    return made;
  } catch {
    return (unkeptId ??= crypto.randomUUID());
  }
}

/** The log was removed here: the copy on Drive is no longer this phone's to replace. */
export function forgetPhoneId() {
  unkeptId = null;
  try {
    localStorage.removeItem(PHONE_ID);
  } catch {
    // not kept
  }
}

/** The copy on Drive holds another phone's log: it is joined first (App.tsx), never replaced. */
export class OtherCopyError extends Error {}

const FOLDER = "application/vnd.google-apps.folder";

/** A folder DiveDeck made, as the PC looks for it (lib/server/googleDrive.ts), or a new one. */
async function folder(name: string, parent?: string): Promise<string> {
  const headers = { Authorization: `Bearer ${await accessToken()}` };
  const url = "https://www.googleapis.com/drive/v3/files";
  const q = `mimeType='${FOLDER}' and name='${name}' and trashed=false and '${parent ?? "root"}' in parents`;
  const res = await http({ method: "GET", url, params: { q, fields: "files(id)", orderBy: "createdTime", pageSize: "1" }, headers });
  check(res);
  const found = (parse(res.data).files as { id: string }[] | undefined)?.[0];
  if (found) return found.id;
  const made = await http({ method: "POST", url, params: { fields: "id" }, headers: { ...headers, "Content-Type": "application/json" }, data: { name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) } });
  check(made);
  return parse(made.data).id as string;
}

/** Google takes up to 5 MB in one request; more goes in a second one, to an address it gives. */
const ONE_REQUEST = 4_500_000;

/**
 * Puts what the phone sends to the PC next to the PC's file (DiveDeck › phone), replacing one the
 * PC hasn't read yet: it holds everything still waiting, as each new one does. Without a PC's file
 * there it is this phone's copy of its log; `joined`: another phone's copy is in it already.
 */
export async function uploadFromPhone(content: string, joined = false): Promise<void> {
  const home = await findFile(PHONE_FILE_NAME);
  const existing = await findFile(FROM_PHONE_FILE_NAME, home?.parents?.[0]);
  if (!home && !joined && existing && existing.appProperties?.phone !== phoneId()) throw new OtherCopyError("another phone's copy is on Google Drive");
  const parent = existing ? null : (home?.parents?.[0] ?? (await folder(PHONE_FOLDER, await folder(CLOUD_FOLDER))));
  const boundary = `divedeck${Date.now().toString(36)}`;
  const metadata = { name: FROM_PHONE_FILE_NAME, appProperties: { phone: phoneId() }, ...(parent ? { parents: [parent] } : {}) };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const url = `https://www.googleapis.com/upload/drive/v3/files${existing ? `/${encodeURIComponent(existing.id)}` : ""}`;
  const method = existing ? "PATCH" : "POST";
  const Authorization = `Bearer ${await accessToken()}`;
  if (new Blob([content]).size > ONE_REQUEST) {
    const started = await large(`${url}?uploadType=resumable`, { method, headers: { Authorization, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(metadata) });
    const to = started.headers.get("location");
    if (!to?.startsWith("https://www.googleapis.com/")) throw new Error("Drive gave no address to upload to");
    await large(to, { method: "PUT", headers: { "Content-Type": "application/json" }, body: content });
    return;
  }
  check(await http({ url: `${url}?uploadType=multipart`, method, headers: { Authorization, "Content-Type": `multipart/related; boundary=${boundary}` }, data: body }));
}

/** The file's text. */
export async function downloadPhoneFile(id: string): Promise<string> {
  const res = await large(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  return res.text();
}
