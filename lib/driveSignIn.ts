/**
 * Google's sign-in (OAuth with PKCE), the parts the PC (lib/server/cloudAuth.ts) and the diver's own
 * phone build (mobile/src/drive.ts) share. The app asks only for `drive.file`: the files it created
 * itself, never the diver's other files.
 */
export const GOOGLE_DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const SCOPES = ["openid", "email", GOOGLE_DRIVE_FILE_SCOPE];
export const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Where Google sends the phone's browser back: the PC's own address, already on the OAuth client. */
export const PHONE_REDIRECT = { port: 3001, path: "/api/auth/google/callback" };
export const PHONE_REDIRECT_URI = `http://localhost:${PHONE_REDIRECT.port}${PHONE_REDIRECT.path}`;

export function signInUrl(opts: { clientId: string; redirectUri: string; state: string; challenge: string; email?: string }): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    state: opts.state,
    code_challenge: opts.challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    ...(opts.email ? { login_hint: opts.email } : {}),
  }).toString();
  return url.toString();
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** A sign-in's own secrets, made with the browser's crypto: its state, and PKCE's verifier and challenge. */
export async function signInSecrets(): Promise<{ state: string; verifier: string; challenge: string }> {
  const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = random();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { state: random(), verifier, challenge: base64url(new Uint8Array(digest)) };
}

/** The id_token comes straight from Google over TLS, so its payload can be read without verifying. */
export function emailFromIdToken(idToken?: string): string | undefined {
  try {
    return (JSON.parse(atob(idToken!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { email?: string }).email;
  } catch {
    return undefined;
  }
}

/** Why signing in again on the phone didn't work: each is said in its own words. */
export type SignInProblem = "cancelled" | "noAccess" | "otherAccount" | "client" | "failed";
export class SignInFailed extends Error {
  constructor(
    readonly problem: SignInProblem,
    detail?: string,
  ) {
    super(detail ?? problem);
  }
}

interface TokenAnswer {
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

/** The new refresh token from Google's answer; the log is on `email`'s Drive, so no other account will do. */
export function newRefreshToken(answer: TokenAnswer, email?: string): string {
  if (answer.error === "invalid_client" || answer.error === "unauthorized_client") throw new SignInFailed("client", answer.error_description);
  if (answer.error || !answer.refresh_token) throw new SignInFailed("failed", answer.error_description ?? answer.error);
  if (!answer.scope?.split(" ").includes(GOOGLE_DRIVE_FILE_SCOPE)) throw new SignInFailed("noAccess");
  const signedIn = emailFromIdToken(answer.id_token);
  if (email && signedIn && signedIn.toLowerCase() !== email.toLowerCase()) throw new SignInFailed("otherAccount");
  return answer.refresh_token;
}

/** The diver's own OAuth client, from Google Cloud. */
export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

export const validClient = (c: OAuthClient): boolean => /^[\w-]+\.apps\.googleusercontent\.com$/.test(c.clientId) && /^\S+$/.test(c.clientSecret);

/** The client from the JSON file Google Cloud offers when a web client is made, or null. */
export function readClientFile(text: string): OAuthClient | null {
  try {
    const web = (JSON.parse(text) as { web?: { client_id?: unknown; client_secret?: unknown } } | null)?.web;
    const client = { clientId: String(web?.client_id ?? ""), clientSecret: String(web?.client_secret ?? "") };
    return validClient(client) ? client : null;
  } catch {
    return null;
  }
}

/** What the PC's QR code says: the same JSON as Google's file, so readClientFile() reads both. */
export const clientCode = (c: OAuthClient): string => JSON.stringify({ web: { client_id: c.clientId, client_secret: c.clientSecret } });

/** A connection set up on the phone itself: the diver's own client with the sign-in made through it. */
export interface OwnDrive extends OAuthClient {
  refreshToken: string;
  email?: string;
}

export const keepOwnDrive = (own: OwnDrive): string => JSON.stringify({ own });

export function keptOwnDrive(text: string | null | undefined): OwnDrive | null {
  try {
    const own = (JSON.parse(text ?? "") as { own?: Partial<OwnDrive> } | null)?.own;
    if (!own?.clientId || !own.clientSecret || !own.refreshToken) return null;
    return { clientId: own.clientId, clientSecret: own.clientSecret, refreshToken: own.refreshToken, ...(own.email ? { email: own.email } : {}) };
  } catch {
    return null;
  }
}

/**
 * The sign-in made on the phone is kept with the one its build came with: a newer build brings a
 * newer sign-in, which then counts.
 */
export const keepSignIn = (refreshToken: string, built: string): string => JSON.stringify({ refreshToken, built });

export function keptSignIn(text: string | null | undefined, built: string): string {
  try {
    const kept = JSON.parse(text ?? "") as { refreshToken?: unknown; built?: unknown };
    if (kept.built === built && typeof kept.refreshToken === "string" && kept.refreshToken) return kept.refreshToken;
  } catch {
    // nothing kept
  }
  return built;
}
