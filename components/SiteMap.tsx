/**
 * The diver's dive sites on an OpenStreetMap map: a few tiles drawn in an SVG, zoomed to fit the
 * sites, one pin per site. No map library: the tiles are plain images.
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
export function fitZoom(pins: { lat: number; lng: number }[]): number {
  for (let z = 13; z > 2; z--) {
    const xy = pins.map((p) => project(p.lat, p.lng, z));
    const xs = xy.map(([x]) => x);
    const ys = xy.map(([, y]) => y);
    if (Math.max(...xs) - Math.min(...xs) <= W - 2 * PAD && Math.max(...ys) - Math.min(...ys) <= H - 2 * PAD) return z;
  }
  return 2;
}

/** About how wide a name is written beside a pin, in map pixels. */
const textWidth = (name: string) => name.length * 6.6;

export interface PinLabel {
  x: number;
  y: number;
  anchor: "start" | "end";
}

/**
 * Where each pin's name goes: to its right, or to its left near the right edge; null when it would
 * cover a name already placed (the pin keeps its tooltip and its card below).
 */
export function placeLabels(points: [number, number][], names: string[]): (PinLabel | null)[] {
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
  return points.map(([px, py], i) => {
    const w = textWidth(names[i]);
    const right = px + 11 + w <= W - 4;
    const x0 = right ? px + 11 : px - 11 - w;
    const box = { x0, x1: x0 + w, y0: py - 8, y1: py + 8 };
    if (box.x0 < 4 || taken.some((b) => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1)) return null;
    taken.push(box);
    return { x: right ? px + 11 : px - 11, y: py + 4.5, anchor: right ? "start" : "end" };
  });
}

export function SiteMap({ pins, label, small }: { pins: MapPin[]; label: string; small?: boolean }) {
  if (!pins.length) return null;
  const z = fitZoom(pins);
  const xy = pins.map((p) => project(p.lat, p.lng, z));
  const xs = xy.map(([x]) => x);
  const ys = xy.map(([, y]) => y);
  const left = (Math.min(...xs) + Math.max(...xs)) / 2 - W / 2;
  const top = (Math.min(...ys) + Math.max(...ys)) / 2 - H / 2;
  const n = 2 ** z;
  const tiles: { x: number; y: number; href: string }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++)
    for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(n - 1, Math.floor((top + H) / TILE)); ty++)
      tiles.push({ x: tx * TILE - left, y: ty * TILE - top, href: `https://tile.openstreetmap.org/${z}/${((tx % n) + n) % n}/${ty}.png` });
  const labels = placeLabels(
    xy.map(([x, y]) => [x - left, y - top]),
    pins.map((p) => p.name),
  );
  return (
    <figure className={`site-map ${small ? "small" : ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <g className="site-tiles">
          {tiles.map((t) => (
            <image key={`${t.x},${t.y}`} href={t.href} x={t.x} y={t.y} width={TILE} height={TILE} />
          ))}
        </g>
        {pins.map((p, i) => (
          <a key={p.key} href={p.href}>
            <title>{p.name}</title>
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
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
      </figcaption>
    </figure>
  );
}
