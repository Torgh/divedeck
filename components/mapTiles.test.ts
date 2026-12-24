import { afterEach, describe, expect, it, vi } from "vitest";
import { loadTile } from "./mapTiles";

const URL_ = "https://tile.openstreetmap.org/2/1/1.png";
const DAY = 86_400_000;

/** A cache that keeps its entries in order, as the browser's does. */
function fakeCaches() {
  const kept = new Map<string, Response>();
  const cache = {
    match: async (url: string) => kept.get(url)?.clone(),
    put: async (url: string, res: Response) => void kept.set(url, res),
    delete: async (url: string) => kept.delete(url),
    keys: async () => [...kept.keys()],
  };
  vi.stubGlobal("caches", { open: async () => cache });
  return kept;
}
const answer = (text: string, cacheControl = "max-age=604800") => vi.fn(async () => new Response(text, { headers: { "cache-control": cacheControl, "content-type": "image/png" } }));
const offline = () => vi.fn(async () => Promise.reject(new TypeError("Failed to fetch")));

afterEach(() => vi.unstubAllGlobals());

describe("the map's tiles", () => {
  it("are kept once seen, and shown without the internet however old", async () => {
    fakeCaches();
    vi.stubGlobal("fetch", answer("sea"));
    expect(await (await loadTile(URL_))?.text()).toBe("sea");
    const net = offline();
    vi.stubGlobal("fetch", net);
    expect(await (await loadTile(URL_))?.text()).toBe("sea");
    expect(net).not.toHaveBeenCalled(); // still fresh
    expect(await (await loadTile(URL_, Date.now() + 90 * DAY))?.text()).toBe("sea");
    expect(net).toHaveBeenCalledOnce();
  });

  it("are asked for again after a week", async () => {
    fakeCaches();
    vi.stubGlobal("fetch", answer("old"));
    await loadTile(URL_);
    vi.stubGlobal("fetch", answer("new"));
    expect(await (await loadTile(URL_, Date.now() + 8 * DAY))?.text()).toBe("new");
  });

  it("aren't kept when the server says not to, and are none when they never came", async () => {
    const kept = fakeCaches();
    vi.stubGlobal("fetch", answer("blocked", "no-cache"));
    expect(await loadTile(URL_)).not.toBeNull();
    expect(kept.size).toBe(0);
    vi.stubGlobal("fetch", offline());
    expect(await loadTile(URL_)).toBeNull();
  });

  it("still load where the browser has no cache to keep them in", async () => {
    vi.stubGlobal("caches", undefined);
    vi.stubGlobal("fetch", answer("sea"));
    expect(await (await loadTile(URL_))?.text()).toBe("sea");
  });
});
