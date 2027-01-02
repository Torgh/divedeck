import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryStorage } from "./phoneTestKit";
import { dismissUpdate, isDismissed, newerVersion } from "./update";

const DAY = 86_400_000;
const github = vi.fn(async () => Response.json({ tag_name: "1.4.0", assets: [{ name: "DiveDeck-1.4.0.apk" }] }));
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("fetch", github);
  github.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it("asks GitHub once a day, or when the diver does", async () => {
  expect(await newerVersion("1.3.2", false, DAY)).toBe("1.4.0");
  expect(await newerVersion("1.3.2", false, DAY + 1)).toBe("1.4.0");
  expect(github).toHaveBeenCalledTimes(1);
  await newerVersion("1.3.2", true, DAY + 2);
  await newerVersion("1.3.2", false, 3 * DAY);
  expect(github).toHaveBeenCalledTimes(3);
  // Updated meanwhile: no longer offered, without asking again.
  expect(await newerVersion("1.4.0", false, 3 * DAY)).toBeNull();
});

it("offers only a release with an app in it", async () => {
  github.mockResolvedValueOnce(Response.json({ tag_name: "1.4.0", assets: [] }));
  expect(await newerVersion("1.3.2", true)).toBeNull();
  github.mockResolvedValueOnce(Response.json({ tag_name: "latest<b>", assets: [{ name: "x.apk" }] }));
  expect(await newerVersion("1.3.2", true)).toBeNull();
  github.mockResolvedValueOnce(new Response("", { status: 403 }));
  await expect(newerVersion("1.3.2", true)).rejects.toThrow("403");
});

it("stays away once put away, until the next version", async () => {
  await newerVersion("1.3.2", true);
  dismissUpdate("1.4.0");
  await newerVersion("1.3.2", true);
  expect([isDismissed("1.4.0"), isDismissed("1.5.0")]).toEqual([true, false]);
});
