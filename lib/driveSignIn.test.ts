import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { emailFromIdToken, GOOGLE_DRIVE_FILE_SCOPE, keepOwnDrive, keepSignIn, keptOwnDrive, keptSignIn, newRefreshToken, PHONE_REDIRECT_URI, readClientFile, SignInFailed, signInSecrets, signInUrl } from "./driveSignIn";

const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.y`;
const good = { refresh_token: "new", scope: `openid ${GOOGLE_DRIVE_FILE_SCOPE}`, id_token: idToken("diver@example.com") };
const problem = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    return e instanceof SignInFailed ? e.problem : e;
  }
};

describe("signing in to Google Drive again on the phone", () => {
  it("asks Google with PKCE, for the same account, to come back to the PC's address", async () => {
    const { state, verifier, challenge } = await signInSecrets();
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(state).not.toBe(verifier);
    const url = new URL(signInUrl({ clientId: "client", redirectUri: PHONE_REDIRECT_URI, state, challenge, email: "diver@example.com" }));
    expect(url.origin).toBe("https://accounts.google.com");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      redirect_uri: "http://localhost:3001/api/auth/google/callback",
      state,
      code_challenge: challenge,
      access_type: "offline",
      login_hint: "diver@example.com",
    });
    expect(url.search).not.toContain(verifier);
  });

  it("takes the new sign-in only with access, and from the account the log is on", () => {
    expect(newRefreshToken(good, "Diver@example.com")).toBe("new");
    expect(newRefreshToken({ ...good, id_token: undefined }, "diver@example.com")).toBe("new");
    expect(problem(() => newRefreshToken(good, "other@example.com"))).toBe("otherAccount");
    expect(problem(() => newRefreshToken({ ...good, scope: "openid email" }))).toBe("noAccess");
    expect(problem(() => newRefreshToken({ error: "invalid_client" }))).toBe("client");
    expect(problem(() => newRefreshToken({ error: "invalid_grant" }))).toBe("failed");
    expect(problem(() => newRefreshToken({ scope: GOOGLE_DRIVE_FILE_SCOPE }))).toBe("failed");
  });

  it("uses the phone's sign-in until a newer build brings its own", () => {
    const kept = keepSignIn("phone", "build-1");
    expect(keptSignIn(kept, "build-1")).toBe("phone");
    expect(keptSignIn(kept, "build-2")).toBe("build-2");
    expect(keptSignIn(null, "build-1")).toBe("build-1");
    expect(keptSignIn("broken", "build-1")).toBe("build-1");
  });

  it("takes the diver's own client from Google Cloud's file, and nothing else", () => {
    const client = { clientId: "made-up.apps.googleusercontent.com", clientSecret: "made-up" };
    const file = (key: string, id = client.clientId) => JSON.stringify({ [key]: { client_id: id, client_secret: client.clientSecret } });
    expect(readClientFile(file("web"))).toEqual(client);
    expect(readClientFile(file("installed"))).toBeNull();
    expect(readClientFile(file("web", "someone@example.com"))).toBeNull();
    expect(readClientFile("null")).toBeNull();
    expect(readClientFile("broken")).toBeNull();
  });

  it("keeps a connection set up on the phone apart from a build's own", () => {
    const own = { clientId: "client", clientSecret: "secret", refreshToken: "phone", email: "diver@example.com" };
    expect(keptOwnDrive(keepOwnDrive(own))).toEqual(own);
    expect(keptOwnDrive(keepOwnDrive({ ...own, email: undefined }))).toEqual({ clientId: "client", clientSecret: "secret", refreshToken: "phone" });
    // A build with its own sign-in uses that one; its kept sign-in is no connection of the diver's.
    expect(keptSignIn(keepOwnDrive(own), "build-1")).toBe("build-1");
    expect(keptOwnDrive(keepSignIn("phone", "build-1"))).toBeNull();
    // Disconnected, never set up, or half written.
    expect(keptOwnDrive("")).toBeNull();
    expect(keptOwnDrive(null)).toBeNull();
    expect(keptOwnDrive("null")).toBeNull();
    expect(keptOwnDrive(JSON.stringify({ own: { clientId: "client" } }))).toBeNull();
  });

  it("reads the account's address, or none", () => {
    expect(emailFromIdToken(idToken("diver@example.com"))).toBe("diver@example.com");
    expect(emailFromIdToken("broken")).toBeUndefined();
    expect(emailFromIdToken()).toBeUndefined();
  });
});
