"use client";

import { useEffect, useState } from "react";

/**
 * The map's tiles, kept once seen: the maps of the diver's sites open again without the internet, on
 * the boat too. Only what was looked at is kept, never fetched ahead (OpenStreetMap's tile policy), and
 * a kept tile is asked for again after a week.
 */
export const TILE_CACHE = "divedeck-map";
const FRESH_MS = 7 * 86_400_000;
/** About fifty maps; beyond it the oldest go. */
const MAX_TILES = 500;
const SAVED = "x-divedeck-saved";

const open = () => (typeof caches === "undefined" ? Promise.resolve(null) : caches.open(TILE_CACHE).catch(() => null));

async function keep(cache: Cache, url: string, res: Response): Promise<void> {
  const headers = new Headers({ "content-type": res.headers.get("content-type") ?? "image/png", [SAVED]: String(Date.now()) });
  await cache.delete(url); // back in at the end, as the newest
  await cache.put(url, new Response(await res.blob(), { headers }));
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(old);
}

/** A tile's picture: the kept one while it is fresh, else a new one, else the kept one however old; null when there is none. */
export async function loadTile(url: string, now = Date.now()): Promise<Blob | null> {
  const cache = await open();
  const kept = await cache?.match(url);
  if (kept && now - Number(kept.headers.get(SAVED)) < FRESH_MS) return kept.blob();
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // OpenStreetMap answers a caller it turns down with a picture that says so, marked not to be kept.
    if (cache && /max-age=[1-9]/.test(res.headers.get("cache-control") ?? "")) await keep(cache, url, res.clone()).catch(() => undefined);
    return await res.blob();
  } catch {
    return (await kept?.blob()) ?? null;
  }
}

/** The tiles as addresses to draw: undefined while one loads, null when it can't be had. */
export function useTiles(urls: string[]): Record<string, string | null> {
  // Back online: what couldn't be had is asked for again.
  const [online, setOnline] = useState(0);
  useEffect(() => {
    const again = () => setOnline((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);
  const [tiles, setTiles] = useState<Record<string, string | null>>({});
  const wanted = urls.join(" ");
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    for (const url of wanted ? wanted.split(" ") : [])
      void loadTile(url).then((blob) => {
        if (!alive) return;
        const src = blob && URL.createObjectURL(blob);
        if (src) made.push(src);
        setTiles((all) => ({ ...all, [url]: src }));
      });
    return () => {
      alive = false;
      for (const src of made) URL.revokeObjectURL(src);
    };
  }, [wanted, online]);
  return tiles;
}
