"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/useLang";
import { useTiles } from "./mapTiles";

/**
 * The diver's dive sites on an OpenStreetMap map: a few tiles drawn in an SVG, zoomed to fit the
 * sites, one pin per site. As many map pixels as the screen gives it, so the names keep their size on a
 * phone. No map library: the tiles are plain images, kept once seen (mapTiles.ts). Without them the pins
 * still show how the sites lie.
 */

const TILE = 256;
const W = 640;
const H = 320;
const PAD = 40;

export interface MapPin {
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** Where the pin leads. */
  href: string;
}

/** World pixels at zoom z (Web Mercator). */
export function project(lat: number, lng: number, z: number): [number, number] {
  const scale = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * scale, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale];
}

/** The closest zoom (2–13) that shows every pin, with some room around them. */
export function fitZoom(pins: { lat: number; lng: number }[], w = W, h = H): number {
  for (let z = 13; z > 2; z--) {
    const xy = pins.map((p) => project(p.lat, p.lng, z));
    const xs = xy.map(([x]) => x);
    const ys = xy.map(([, y]) => y);
    if (Math.max(...xs) - Math.min(...xs) <= w - 2 * PAD && Math.max(...ys) - Math.min(...ys) <= h - 2 * PAD) return z;
  }
  return 2;
}

/** About how wide a name is written beside a pin, in map pixels. */
const textWidth = (name: string) => name.length * 7;

export interface PinLabel {
  x: number;
  y: number;
  anchor: "start" | "end";
}

/**
 * Where each pin's name goes: to its right, or to its left near the right edge; null when it would
 * cover a name already placed (the pin keeps its tooltip and its card below).
 */
export function placeLabels(points: [number, number][], names: string[], width = W): (PinLabel | null)[] {
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  return points.map(([px, py], i) => {
    const w = textWidth(names[i]);
    const right = px + 11 + w <= width - 4;
    const x0 = right ? px + 11 : px - 11 - w;
    const box = { x0, x1: x0 + w, y0: py - 8, y1: py + 8 };
    if (box.x0 < 4 || taken.some((b) => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1)) return null;
    taken.push(box);
    return { x: right ? px + 11 : px - 11, y: py + 4.5, anchor: right ? "start" : "end" };
  });
}

const NONE: string[] = [];

/** The longest round distance (1, 2 or 5 × 10ⁿ metres) that takes at most `max` map pixels at this latitude. */
export function scaleBar(lat: number, z: number, max = 110): { metres: number; px: number } {
  const perPx = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** z);
  const ten = 10 ** Math.floor(Math.log10(max * perPx));
  const metres = ten * ([5, 2].find((k) => k * ten <= max * perPx) ?? 1);
  return { metres, px: metres / perPx };
}

/** Until a map is there: a grid and a scale, so the pins still say how far apart the sites are. */
function Grid({ w, h, lat, z }: { w: number; h: number; lat: number; z: number }) {
  const { metres, px } = scaleBar(lat, z);
  const across = Array.from({ length: Math.ceil(w / px) }, (_, i) => i * px);
  const down = Array.from({ length: Math.ceil(h / px) }, (_, i) => i * px);
  return (
    <g className="site-grid">
      {across.map((x) => (
        <line key={`x${x}`} x1={x} x2={x} y1={0} y2={h} />
      ))}
      {down.map((y) => (
        <line key={`y${y}`} x1={0} x2={w} y1={y} y2={y} />
      ))}
      <path d={`M12 ${h - 18}v6h${px}v-6`} />
      <text x={18} y={h - 18}>
        {metres < 1000 ? `${metres} m` : `${metres / 1000} km`}
      </text>
    </g>
  );
}

export function SiteMap({ pins, label, small }: { pins: MapPin[]; label: string; small?: boolean }) {
  const box = useRef<HTMLElement>(null);
  const [w, setW] = useState<number | null>(null);
  const any = pins.length > 0;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, [any]);
  if (!any) return null;
  return (
    <figure ref={box} className={`site-map ${small ? "small" : ""}`}>
      {/* Drawn once its width is known: tiles for another zoom would be fetched for nothing. */}
      <Drawing pins={pins} label={label} width={w ?? W} measured={w !== null} />
    </figure>
  );
}

function Drawing({ pins, label, width: w, measured }: { pins: MapPin[]; label: string; width: number; measured: boolean }) {
  const t = useT();
  // Half as high as wide, but never a strip on a phone or a wall on a wide screen.
  const h = Math.min(420, Math.max(240, Math.round(w / 2)));
  const z = fitZoom(pins, w, h);
  const xy = pins.map((p) => project(p.lat, p.lng, z));
  const xs = xy.map(([x]) => x);
  const ys = xy.map(([, y]) => y);
  const left = (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2;
  const top = (Math.min(...ys) + Math.max(...ys)) / 2 - h / 2;
  const n = 2 ** z;
  const tiles: { x: number; y: number; href: string }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w) / TILE); tx++)
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(n - 1, Math.floor((top + h) / TILE)); ty++)
      tiles.push({ x: tx * TILE - left, y: ty * TILE - top, href: `https://tile.openstreetmap.org/${z}/${((tx % n) + n) % n}/${ty}.png` });
  const pictures = useTiles(measured ? tiles.map((x) => x.href) : NONE);
  const missing = measured && tiles.every((x) => pictures[x.href] === null);
  const labels = placeLabels(
    xy.map(([x, y]) => [x - left, y - top]),
    pins.map((p) => p.name),
    w,
  );
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        {!tiles.some((x) => pictures[x.href]) && <Grid w={w} h={h} lat={pins[0].lat} z={z} />}
        <g className="site-tiles">
          {tiles.map((x) => pictures[x.href] && <image key={`${x.x},${x.y}`} href={pictures[x.href]!} x={x.x} y={x.y} width={TILE} height={TILE} />)}
        </g>
        {pins.map((p, i) => (
          <a key={p.key} href={p.href}>
            <title>{p.name}</title>
            {/* Room for a finger around the pin. */}
            <circle cx={xy[i][0] - left} cy={xy[i][1] - top} r={16} fill="transparent" />
            <circle cx={xy[i][0] - left} cy={xy[i][1] - top} r={7} className="site-pin" />
            {labels[i] && (
              <text x={labels[i].x} y={labels[i].y} textAnchor={labels[i].anchor} className="site-pin-label">
                {p.name}
              </text>
            )}
          </a>
        ))}
      </svg>
      <figcaption className="muted">
        {missing ? (
          t("sitesPage.mapOffline")
        ) : (
          <>
            © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
          </>
        )}
      </figcaption>
    </>
  );
}
