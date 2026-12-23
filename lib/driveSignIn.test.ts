import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { emailFromIdToken, GOOGLE_DRIVE_FILE_SCOPE, keepSignIn, keptSignIn, newRefreshToken, PHONE_REDIRECT_URI, SignInFailed, signInSecrets, signInUrl } from "./driveSignIn";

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

  it("reads the account's address, or none", () => {
    expect(emailFromIdToken(idToken("diver@example.com"))).toBe("diver@example.com");
    expect(emailFromIdToken("broken")).toBeUndefined();
    expect(emailFromIdToken()).toBeUndefined();
  });
});
