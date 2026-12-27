import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOGLE_DRIVE_FILE_SCOPE, keepOwnDrive } from "@/lib/driveSignIn";
import { FakeDrive, memoryStorage } from "./phoneTestKit";

/** The phone's Google Drive: whose log is written where, and what happens when Google says no. */

const phone = vi.hoisted(() => ({
  native: true,
  request: (async () => undefined) as (o: never) => Promise<unknown>,
  plugin: { signIn: (async () => ({})) as (o: { url: string; state: string }) => Promise<{ code?: string; error?: string }>, kept: "" },
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => phone.native },
  CapacitorHttp: { request: (o: never) => phone.request(o) },
  registerPlugin: () => ({
    signIn: (o: { url: string; state: string }) => phone.plugin.signIn(o),
    save: async ({ value }: { value: string }) => void (phone.plugin.kept = value),
    read: async () => ({ value: phone.plugin.kept }),
  }),
}));

const CLIENT = { clientId: "client-1", clientSecret: "made-up-value" };
const OWN = { ...CLIENT, refreshToken: "refresh-1", email: "diver@example.com" };
const PC_FILE = "DiveDeck.divedeck.json";
const FROM_PHONE = "from-phone.divedeck.json";

let cloud: FakeDrive;

/** The app started anew; `personal`: the sign-in the diver's own build carries. */
async function start(personal?: typeof OWN) {
  vi.stubGlobal("__DIVEDECK_PERSONAL__", personal ? JSON.stringify({ google: personal }) : "");
  vi.resetModules();
  const drive = await import("./drive");
  await drive.loadDrive();
  return drive;
}
/** Another phone: the same Google account, nothing else shared. */
const otherPhone = () => {
  vi.stubGlobal("localStorage", memoryStorage());
  return start();
};

/** The id_token's payload is all the app reads. */
const idToken = (email: string) => `h.${btoa(JSON.stringify({ email }))}.s`;
const signedIn = (over: object = {}) => ({
  status: 200,
  data: { access_token: "x", refresh_token: "refresh-2", scope: `openid ${GOOGLE_DRIVE_FILE_SCOPE}`, id_token: idToken(OWN.email), ...over },
});

beforeEach(() => {
  cloud = new FakeDrive();
  phone.native = true;
  phone.request = cloud.request as never;
  phone.plugin.kept = keepOwnDrive(OWN);
  phone.plugin.signIn = async () => ({ code: "code-1" });
  vi.stubGlobal("fetch", cloud.fetch);
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the connection", () => {
  it("is none until one is set up, and nothing is asked of Google", async () => {
    phone.plugin.kept = "";
    const drive = await start();
    expect(drive.driveAccount()).toBeNull();
    expect(drive.canReconnect()).toBe(false);
    await expect(drive.findPhoneFile()).rejects.toThrow("isn't connected");
    expect(cloud.asked).toEqual([]);
  });

  it("is the one kept on this phone, and can be disconnected", async () => {
    const drive = await start();
    expect([drive.driveAccount(), drive.isOwnDrive()]).toEqual([OWN.email, true]);
    await drive.disconnectDrive();
    expect(drive.driveAccount()).toBeNull();
    expect((await start()).driveAccount()).toBeNull();
  });

  it("is the build's own when it carries one", async () => {
    phone.plugin.kept = "";
    const drive = await start(OWN);
    expect([drive.driveAccount(), drive.isOwnDrive()]).toEqual([OWN.email, false]);
    await drive.findPhoneFile();
    expect(cloud.signIns[0].get("refresh_token")).toBe("refresh-1");
  });

  it("signs in once for many requests, and again when that has run out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const drive = await start();
    await drive.findPhoneFile();
    await drive.findPhoneFile();
    expect(cloud.signIns).toHaveLength(1);
    vi.setSystemTime(Date.now() + 3600_000);
    await drive.findPhoneFile();
    expect(cloud.signIns).toHaveLength(2);
  });
});

describe("when Google says no", () => {
  it.each(["invalid_grant", "invalid_client"])("%s asks for a new sign-in", async (error) => {
    const drive = await start();
    cloud.token = { status: 400, data: { error, error_description: "Token has been expired or revoked." } };
    await expect(drive.findPhoneFile()).rejects.toThrow(drive.DriveSignInError);
  });

  it("a failing Google or Drive is not taken for a lost sign-in", async () => {
    const drive = await start();
    cloud.token = { status: 503, data: "" };
    const down = await drive.findPhoneFile().catch((e: unknown) => e);
    expect(down).toBeInstanceOf(Error);
    expect(down).not.toBeInstanceOf(drive.DriveSignInError);

    cloud.token = new FakeDrive().token;
    cloud.instead = { status: 500, data: "<html>" };
    const broken = await drive.findPhoneFile().catch((e: unknown) => e);
    expect(broken).toEqual(new Error("Drive answered 500"));
    expect(broken).not.toBeInstanceOf(drive.DriveSignInError);
  });

  it("Drive refusing the sign-in asks for a new one too", async () => {
    const drive = await start();
    cloud.instead = { status: 401, data: JSON.stringify({ error: { message: "Invalid Credentials" } }) };
    await expect(drive.findPhoneFile()).rejects.toThrow(drive.DriveSignInError);
  });

  it("gives up on a request that is never answered", async () => {
    const drive = await start();
    phone.request = () => new Promise(() => undefined);
    vi.useFakeTimers();
    const asked = expect(drive.findPhoneFile()).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(45_000);
    await asked;
  });
});

describe("the files", () => {
  it("finds the newest file of the PC and reads it", async () => {
    const drive = await start();
    expect(await drive.findPhoneFile()).toBeNull();
    cloud.add({ name: PC_FILE, content: "old" });
    const newest = cloud.add({ name: PC_FILE, content: '{"żółw":1}' });
    const found = await drive.findPhoneFile();
    expect(found).toEqual({ id: newest.id, modifiedTime: newest.modifiedTime });
    expect(await drive.downloadPhoneFile(found!.id)).toBe('{"żółw":1}');
    await expect(drive.downloadPhoneFile("gone")).rejects.toThrow("File not found");
  });

  it("goes next to the PC's file, and replaces what is still there", async () => {
    cloud.add({ name: PC_FILE, parents: ["pc-folder"] });
    const drive = await start();
    await drive.uploadFromPhone("first");
    await drive.uploadFromPhone("second: ąę");
    expect(cloud.named(FROM_PHONE)).toEqual([expect.objectContaining({ content: "second: ąę", parents: ["pc-folder"] })]);
  });

  it("makes DiveDeck › phone once when no PC keeps its log there", async () => {
    const drive = await start();
    await drive.uploadFromPhone("a");
    await drive.uploadFromPhone("b");
    const [[top], [inside], copies] = ["DiveDeck", "phone", FROM_PHONE].map(cloud.named);
    expect(top.parents).toEqual(["root"]);
    expect(inside.parents).toEqual([top.id]);
    expect(copies).toEqual([expect.objectContaining({ content: "b", parents: [inside.id] })]);
    expect(cloud.files).toHaveLength(3);
    expect(await drive.findPhoneCopy()).toMatchObject({ id: copies[0].id, mine: true });
  });

  it("never replaces another phone's copy, unless it was joined first", async () => {
    await (await start()).uploadFromPhone("phone A's log");
    const b = await otherPhone();
    expect(await b.findPhoneCopy()).toMatchObject({ mine: false });
    await expect(b.uploadFromPhone("phone B's log")).rejects.toThrow(b.OtherCopyError);
    expect(cloud.named(FROM_PHONE)[0].content).toBe("phone A's log");

    await b.uploadFromPhone("both logs", true);
    expect(cloud.named(FROM_PHONE)).toEqual([expect.objectContaining({ content: "both logs" })]);
    expect(await b.findPhoneCopy()).toMatchObject({ mine: true });
  });

  it("doesn't replace its own copy after the log was removed here", async () => {
    const drive = await start();
    await drive.uploadFromPhone("my log");
    drive.forgetPhoneId();
    await expect(drive.uploadFromPhone("an empty log")).rejects.toThrow(drive.OtherCopyError);
    expect(cloud.named(FROM_PHONE)[0].content).toBe("my log");
  });

  it("keeps to its own copy when the phone's storage is blocked", async () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    const drive = await start();
    await drive.uploadFromPhone("a");
    await drive.uploadFromPhone("b");
    expect(cloud.named(FROM_PHONE)).toEqual([expect.objectContaining({ content: "b" })]);
    drive.forgetPhoneId();
    await expect(drive.uploadFromPhone("c")).rejects.toThrow(drive.OtherCopyError);
  });

  it("sends a large log past the plugin, new and again", async () => {
    const drive = await start();
    const large = "ż".repeat(2_300_000); // over the limit in bytes, not in characters
    await drive.uploadFromPhone(large);
    await drive.uploadFromPhone(`${large}!`);
    expect(cloud.asked.filter((a) => a.startsWith("fetch PUT"))).toHaveLength(2);
    expect(cloud.asked.some((a) => a.includes("uploadType=multipart"))).toBe(false);
    const copies = cloud.named(FROM_PHONE);
    expect(copies).toHaveLength(1);
    expect(copies[0].content!.length).toBe(large.length + 1);
  });

  it("doesn't send a large log to an address that isn't Google's", async () => {
    const drive = await start();
    cloud.uploadTo = "https://www.googleapis.com.evil.example/upload";
    await expect(drive.uploadFromPhone("x".repeat(4_600_000))).rejects.toThrow("no address");
    expect(cloud.asked.some((a) => a.startsWith("fetch PUT"))).toBe(false);
  });
});

describe("signing in on the phone", () => {
  it("connects with the diver's own client, and keeps it for the next start", async () => {
    phone.plugin.kept = "";
    const drive = await start();
    const opened = vi.fn(async (_: { url: string; state: string }) => ({ code: "code-1" }));
    phone.plugin.signIn = opened;
    cloud.token = signedIn();
    await drive.connectDrive(CLIENT, "done", "waiting");
    const { url, state } = opened.mock.calls[0][0];
    expect(new URL(url).searchParams.get("state")).toBe(state);
    expect(Object.fromEntries(cloud.signIns[0])).toMatchObject({ grant_type: "authorization_code", code: "code-1", client_id: CLIENT.clientId });
    expect(cloud.signIns[0].get("code_verifier")).toBeTruthy();
    expect((await start()).driveAccount()).toBe(OWN.email);
  });

  it.each([
    ["closed by the diver", async () => Promise.reject({ code: "cancelled" }), "cancelled"],
    ["access refused", async () => ({ error: "access_denied" }), "noAccess"],
    ["no code", async () => ({}), "failed"],
  ])("%s: says so and keeps nothing", async (_, answer, problem) => {
    phone.plugin.kept = "";
    const drive = await start();
    phone.plugin.signIn = answer as typeof phone.plugin.signIn;
    await expect(drive.connectDrive(CLIENT, "", "")).rejects.toMatchObject({ problem });
    expect([phone.plugin.kept, drive.driveAccount()]).toEqual(["", null]);
  });

  it("doesn't change to another account when signing in again", async () => {
    const drive = await start();
    const before = phone.plugin.kept;
    cloud.token = signedIn({ id_token: idToken("other@example.com") });
    await expect(drive.reconnectDrive("", "")).rejects.toMatchObject({ problem: "otherAccount" });
    expect(phone.plugin.kept).toBe(before);
  });

  it.each([
    ["set up here", undefined],
    ["the build's own", OWN],
  ])("uses the new sign-in from then on (%s), also after a restart", async (_, personal) => {
    if (personal) phone.plugin.kept = "";
    const drive = await start(personal);
    await drive.findPhoneFile();
    cloud.token = signedIn();
    await drive.reconnectDrive("", "");
    cloud.token = new FakeDrive().token;
    await drive.findPhoneFile();
    expect(cloud.signIns.at(-1)!.get("refresh_token")).toBe("refresh-2");
    await (await start(personal)).findPhoneFile();
    expect(cloud.signIns.at(-1)!.get("refresh_token")).toBe("refresh-2");
  });

  it("isn't offered in a desktop browser", async () => {
    phone.native = false;
    const drive = await start(OWN);
    expect(drive.canReconnect()).toBe(false);
    await expect(drive.reconnectDrive("", "")).rejects.toMatchObject({ problem: "failed" });
  });
});
