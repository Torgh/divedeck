import { afterEach, describe, expect, it, vi } from "vitest";
import { hashOf, onPhone, pageHash, type PhoneSide, request, runOnPhone } from "./phone";

afterEach(() => {
  runOnPhone(null as unknown as PhoneSide);
  vi.unstubAllGlobals();
});

describe("the pages on the phone", () => {
  it("are answered by the phone once it registers, by the server otherwise", async () => {
    const fetched = vi.fn(async () => new Response("server"));
    vi.stubGlobal("fetch", fetched);
    expect(onPhone()).toBeNull();
    expect(await (await request("/api/dives")).text()).toBe("server");
    runOnPhone({ answer: async (url) => new Response(`phone ${url}`), subscribe: () => () => {}, shareFile: async () => undefined, shareText: async () => {}, print: async () => undefined, hasPc: () => false });
    expect(await (await request("/api/dives")).text()).toBe("phone /api/dives");
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("find the place in the address after the phone's screen", () => {
    expect(pageHash("#details")).toBe("#details");
    expect(pageHash("#/dives/x")).toBe("");
    expect(pageHash("#/dives/x#details")).toBe("#details");
    expect(hashOf("went", "#details")).toBe("#went");
    expect(hashOf("went", "#/dives/x")).toBe("#/dives/x#went");
    expect(hashOf("went", "#/dives/x#details")).toBe("#/dives/x#went");
  });
});
