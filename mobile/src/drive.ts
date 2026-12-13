import { CapacitorHttp, type HttpOptions, type HttpResponse } from "@capacitor/core";

/**
 * The diver's own build ("for me", bun run android:me) carries the Google Drive sign-in of DiveDeck
 * on the PC: its OAuth client and refresh token. With them the phone fetches the file the PC keeps up
 * to date (My Drive › DiveDeck › phone › DiveDeck.divedeck.json) by itself. Other builds carry
 * nothing: `__DIVEDECK_PERSONAL__` is then an empty string and these functions are never offered.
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

export const PHONE_FILE_NAME = "DiveDeck.divedeck.json";
/** What the phone sends back, next to the PC's file; DiveDeck on the PC reads it and removes it (lib/server/phoneFile.ts). */
export const FROM_PHONE_FILE_NAME = "from-phone.divedeck.json";

/**
 * Google turned the sign-in down (expired, revoked, or the OAuth client changed): only a new
 * "for me" build helps, so the app says so instead of staying quiet as it does offline.
 */
export class DriveSignInError extends Error {}
export const driveAccount = (): string | null => (personal?.google ? (personal.google.email ?? "Google Drive") : null);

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

let token: { value: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  const google = personal?.google;
  if (!google) throw new Error("This build has no Google Drive sign-in.");
  if (token && token.until > Date.now()) return token.value;
  const res = await http({
    method: "POST",
    url: "https://oauth2.googleapis.com/token",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: new URLSearchParams({
      client_id: google.clientId,
      client_secret: google.clientSecret,
      refresh_token: google.refreshToken,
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

interface DriveFile {
  id: string;
  modifiedTime: string;
  parents?: string[];
}

/** The newest file of this name on Drive (the app sees only the files DiveDeck made), or null. */
async function findFile(name: string, parent?: string): Promise<DriveFile | null> {
  const q = `name = '${name}' and trashed = false${parent ? ` and '${parent}' in parents` : ""}`;
  const res = await http({
    method: "GET",
    url: "https://www.googleapis.com/drive/v3/files",
    params: { q, fields: "files(id,modifiedTime,parents)", orderBy: "modifiedTime desc", pageSize: "1" },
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

/**
 * Puts what the phone sends to the PC next to the PC's file (DiveDeck › phone), replacing one the
 * PC hasn't read yet: it holds everything still waiting, as each new one does.
 */
export async function uploadFromPhone(content: string): Promise<void> {
  const home = await findFile(PHONE_FILE_NAME);
  const folder = home?.parents?.[0];
  if (!folder) throw new Error("no DiveDeck folder on Google Drive yet");
  const existing = await findFile(FROM_PHONE_FILE_NAME, folder);
  const boundary = `divedeck${Date.now().toString(36)}`;
  const metadata = existing ? { name: FROM_PHONE_FILE_NAME } : { name: FROM_PHONE_FILE_NAME, parents: [folder] };
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const url = existing
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=multipart`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
  const res = await http({
    url,
    method: existing ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    data: body,
  });
  check(res);
}

/** The file's text. */
export async function downloadPhoneFile(id: string): Promise<string> {
  const res = await http({
    method: "GET",
    url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`,
    params: { alt: "media" },
    headers: { Authorization: `Bearer ${await accessToken()}` },
    responseType: "text",
  });
  check(res);
  return typeof res.data === "string" ? res.data : JSON.stringify(res.data);
}
