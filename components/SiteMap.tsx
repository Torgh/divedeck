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

export function SiteMap({ pins, label }: { pins: MapPin[]; label: string }) {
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
  return (
    <figure className="site-map">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {tiles.map((t) => (
          <image key={`${t.x},${t.y}`} href={t.href} x={t.x} y={t.y} width={TILE} height={TILE} />
        ))}
        {pins.map((p, i) => (
          <a key={p.key} href={p.href}>
            <title>{p.name}</title>
            <circle cx={xy[i][0] - left} cy={xy[i][1] - top} r={7} className="site-pin" />
          </a>
        ))}
      </svg>
      <figcaption className="muted">
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
      </figcaption>
    </figure>
  );
}
