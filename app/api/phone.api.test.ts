import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSettings } from "../../lib/server/config";
import { DiveStore } from "../../lib/server/diveStore";
import { forgetFromPhoneLooks, FROM_PHONE_FILE_NAME, PHONE_FILE_NAME } from "../../lib/server/phoneFile";
import { buildPhoneDives, phoneFile } from "../../lib/phoneDives";
import { GET as getPhone } from "./phone/route";
import { read, req, ROOT, tempHomePerTest } from "./apiTestKit";

/** How the phone's file is doing, asked by every page; the same request saves what the phone sent. */

const home = tempHomePerTest();
const SPRING = new Uint8Array(fs.readFileSync(path.join(ROOT, "examples", "spring-2026.uddf")));
const ask = async () => read(await getPhone(req("/api/phone"), {}));
const fromPhone = () => path.join(home(), "phone", FROM_PHONE_FILE_NAME);

function phoneSends(text: string) {
  fs.mkdirSync(path.dirname(fromPhone()), { recursive: true });
  fs.writeFileSync(fromPhone(), text);
}

beforeEach(() => {
  forgetFromPhoneLooks();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API: the phone's file", () => {
  it("says where the file is, and nothing more before the first write", async () => {
    expect(await ask()).toEqual([200, { location: path.join(home(), "phone", PHONE_FILE_NAME), googleExpired: false, fromPhoneError: null }]);
  });

  it("saves the dives the phone sent and says what they were", async () => {
    const at = "2026-12-01T10:00:00.000Z";
    phoneSends(JSON.stringify(buildPhoneDives([phoneFile("spring.uddf", SPRING, at).file], at)));
    const [status, answer] = await ask();
    expect(status).toBe(200);
    expect(answer.fromPhone.lines).toEqual([expect.objectContaining({ added: 5 })]);
    expect(answer.fromPhoneError).toBeNull();
    expect(await new DiveStore().list()).toHaveLength(5);
    expect(fs.existsSync(fromPhone())).toBe(false);
  });

  describe("with the log on Google Drive", () => {
    beforeEach(async () => {
      await updateSettings({ storage: "google", googleClientId: "id-1", googleClientSecret: "secret-1" });
      // Signed in, with an access token that has run out.
      fs.writeFileSync(path.join(home(), "google-token.json"), JSON.stringify({ refreshToken: "refresh-1", accessToken: "access-1", expiresAt: 0, email: "diver@example.com" }));
    });

    it("says that the sign-in expired, and doesn't look for the phone's file", async () => {
      const fetch = vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
      vi.stubGlobal("fetch", fetch);
      const [status, answer] = await ask();
      expect(status).toBe(200);
      expect(answer).toMatchObject({ location: `My Drive › DiveDeck › phone › ${PHONE_FILE_NAME}`, googleExpired: true, fromPhoneError: null });
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("doesn't call it expired when there is no internet", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
      const [status, answer] = await ask();
      expect(status).toBe(200);
      expect(answer.googleExpired).toBe(false);
      expect(answer.fromPhoneError).toMatch(/online/);
    });
  });

  it("answers only this computer", async () => {
    expect((await read(await getPhone(req("/api/phone", { headers: { host: "evil.example" } }), {})))[0]).toBe(403);
  });
});
