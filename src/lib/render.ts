/**
 * Rendu cartographique : rasters (relief ombré, pentes, occupation du sol,
 * accumulation, inondation) et géométries vectorielles (courbes de niveau,
 * limite de bassin, zonages) à partir du modèle de terrain.
 */
import { contours } from 'd3-contour';
import { GridDims, TerrainModel, StreamChain } from './hydro';
import { LAND_COVER_CLASSES } from '../data/basins';

type RGB = [number, number, number];

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Teintes hypsométriques : vallées vertes → alpages → roches → névés. */
const HYPSO_STOPS: [number, RGB][] = [
  [0.0, hex('#1d5b4a')],
  [0.12, hex('#2f7a55')],
  [0.3, hex('#6c9a52')],
  [0.48, hex('#b5a76a')],
  [0.66, hex('#a7835f')],
  [0.82, hex('#8e8a8c')],
  [0.94, hex('#d9dfe8')],
  [1.0, hex('#f4f7fb')],
];

const SLOPE_STOPS: [number, RGB][] = [
  [0, hex('#0e3a4f')],
  [0.15, hex('#1a7f8e')],
  [0.35, hex('#7fc97f')],
  [0.55, hex('#f0d264')],
  [0.75, hex('#f08a4b')],
  [1, hex('#d7304f')],
];

const ACC_STOPS: [number, RGB][] = [
  [0, hex('#08101f')],
  [0.3, hex('#123a6b')],
  [0.55, hex('#1d7fc1')],
  [0.8, hex('#38d6f5')],
  [1, hex('#e6fbff')],
];

export function ramp(stops: [number, RGB][], t: number): RGB {
  const v = Math.min(1, Math.max(0, t));
  for (let k = 1; k < stops.length; k++) {
    if (v <= stops[k][0]) {
      const [t0, c0] = stops[k - 1];
      const [t1, c1] = stops[k];
      const f = (v - t0) / (t1 - t0 || 1);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return stops[stops.length - 1][1];
}

export const hypsoColor = (t: number) => ramp(HYPSO_STOPS, t);
export const slopeColor = (t: number) => ramp(SLOPE_STOPS, t);
export const accColor = (t: number) => ramp(ACC_STOPS, t);
export const HYPSO_GRADIENT = HYPSO_STOPS.map(([t, c]) => `rgb(${c.join(',')}) ${Math.round(t * 100)}%`).join(', ');
export const SLOPE_GRADIENT = SLOPE_STOPS.map(([t, c]) => `rgb(${c.join(',')}) ${Math.round(t * 100)}%`).join(', ');
export const ACC_GRADIENT = ACC_STOPS.map(([t, c]) => `rgb(${c.join(',')}) ${Math.round(t * 100)}%`).join(', ');

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

/**
 * Échantillonnage bilinéaire d'un champ scalaire de la grille (w × h).
 * Un voisin NaN (NoData) est ignoré : la moyenne porte sur les voisins renseignés.
 */
function bilinear(field: ArrayLike<number>, g: GridDims, x: number, y: number) {
  const fx = Math.min(g.w - 1.001, Math.max(0, x));
  const fy = Math.min(g.h - 1.001, Math.max(0, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const i = y0 * g.w + x0;
  const a = field[i];
  const b = field[i + 1];
  const c = field[i + g.w];
  const d = field[i + g.w + 1];
  const v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  if (!Number.isNaN(v)) return v;
  let s = 0;
  let wsum = 0;
  for (const [val, wt] of [[a, (1 - tx) * (1 - ty)], [b, tx * (1 - ty)], [c, (1 - tx) * ty], [d, tx * ty]] as [number, number][]) {
    if (Number.isNaN(val)) continue;
    s += val * wt;
    wsum += wt;
  }
  return wsum > 0 ? s / wsum : NaN;
}

/** Masque adouci (flou 3×3) pour des limites de bassin plus naturelles. */
function softMask(mask: Uint8Array, g: GridDims, passes = 2): Float32Array {
  const { w: W, h: H } = g;
  let cur = Float32Array.from(mask);
  for (let p = 0; p < passes; p++) {
    const next = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0;
        let w = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            s += cur[ny * W + nx] * wt;
            w += wt;
          }
        }
        next[y * W + x] = s / w;
      }
    }
    cur = next;
  }
  return cur;
}

const softMaskCache = new WeakMap<TerrainModel, Float32Array>();
function getSoftMask(t: TerrainModel) {
  let m = softMaskCache.get(t);
  if (!m) {
    m = softMask(t.mask, t.grid);
    softMaskCache.set(t, m);
  }
  return m;
}

export interface RasterOptions {
  /** Pixels par cellule ; par défaut ≈ 576 px sur le plus grand côté (4 pour la grille 144 × 144) */
  scale?: number;
  dimOutside?: boolean;
}

/** Facteur d'échelle par défaut : 4 px/cellule pour 144 cellules, moins pour les grandes grilles. */
export const defaultRasterScale = (g: GridDims) => Math.min(4, 576 / Math.max(g.w, g.h));

/** Ombrage (azimut 315°, hauteur 45°) à partir d'un champ d'altitude échantillonné. */
function shade(t: TerrainModel, x: number, y: number, exaggeration = 2.2) {
  const h = 0.5;
  const g = t.grid;
  const dzdx = (bilinear(t.elev, g, x + h, y) - bilinear(t.elev, g, x - h, y)) / (2 * h * g.dxKm * 1000);
  const dzdy = (bilinear(t.elev, g, x, y + h) - bilinear(t.elev, g, x, y - h)) / (2 * h * g.dyKm * 1000);
  if (Number.isNaN(dzdx) || Number.isNaN(dzdy)) return 0.7;
  const nx = -dzdx * exaggeration;
  const ny = -dzdy * exaggeration;
  const nz = 1;
  const len = Math.hypot(nx, ny, nz);
  // lumière venant du nord-ouest
  const lx = -0.5;
  const ly = -0.5;
  const lz = 0.7071;
  return Math.max(0, (nx * lx + ny * ly + nz * lz) / len);
}

function renderField(
  t: TerrainModel,
  colorAt: (x: number, y: number, cell: number) => RGB | null,
  { scale = defaultRasterScale(t.grid), dimOutside = true, shadeStrength = 0.75 }: RasterOptions & { shadeStrength?: number } = {},
) {
  const { w: GW, h: GH } = t.grid;
  const W = Math.max(1, Math.round(GW * scale));
  const H = Math.max(1, Math.round(GH * scale));
  const sx = W / GW;
  const sy = H / GH;
  const { canvas, ctx } = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const soft = getSoftMask(t);
  const minE = t.stats.minElevationM;
  const relief = t.stats.reliefM;
  void minE;
  void relief;
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const x = (px + 0.5) / sx - 0.5;
      const y = (py + 0.5) / sy - 0.5;
      const cell = Math.min(GW - 1, Math.floor((px + 0.5) / sx)) + Math.min(GH - 1, Math.floor((py + 0.5) / sy)) * GW;
      const o = (py * W + px) * 4;
      if (t.valid && !t.valid[cell]) {
        img.data[o + 3] = 0;
        continue;
      }
      const base = colorAt(x, y, cell);
      if (!base || Number.isNaN(base[0])) {
        img.data[o + 3] = 0;
        continue;
      }
      const sh = shade(t, x, y);
      const lum = 1 - shadeStrength + shadeStrength * (sh * 1.35);
      let [r, g, b] = base;
      r *= lum;
      g *= lum;
      b *= lum;
      if (dimOutside) {
        const inside = bilinear(soft, t.grid, x, y);
        const k = 0.28 + 0.72 * Math.min(1, inside * 1.6);
        const grey = (r + g + b) / 3;
        const desat = 0.35 + 0.65 * Math.min(1, inside * 1.6);
        r = (grey + (r - grey) * desat) * k;
        g = (grey + (g - grey) * desat) * k;
        b = (grey + (b - grey) * desat) * k * 1.08 + (1 - k) * 18;
      }
      img.data[o] = Math.min(255, r);
      img.data[o + 1] = Math.min(255, g);
      img.data[o + 2] = Math.min(255, b);
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function renderRelief(t: TerrainModel, opts?: RasterOptions) {
  const minE = t.stats.minElevationM;
  const rel = t.stats.reliefM;
  return renderField(t, (x, y) => hypsoColor((bilinear(t.elev, t.grid, x, y) - minE) / rel), opts);
}

export function renderSlope(t: TerrainModel, opts?: RasterOptions) {
  return renderField(t, (x, y) => slopeColor(bilinear(t.slopeDeg, t.grid, x, y) / 25), { ...opts, shadeStrength: 0.45 });
}

export function renderAccumulation(t: TerrainModel, opts?: RasterOptions) {
  const maxLog = Math.log(t.accOutlet);
  return renderField(
    t,
    (_x, _y, cell) => accColor(Math.log(t.acc[cell]) / maxLog),
    { ...opts, shadeStrength: 0.35 },
  );
}

const LC_RGB = LAND_COVER_CLASSES.map((c) => hex(c.color));

export function renderLandCover(t: TerrainModel, lc: Uint8Array, opts?: RasterOptions) {
  return renderField(
    t,
    (_x, _y, cell) => {
      if (lc[cell] >= LC_RGB.length) return null; // occupation du sol indisponible
      const [r, g, b] = LC_RGB[lc[cell]];
      // Atténuation pour une lecture plus douce sur fond sombre
      return [r * 0.82 + 20, g * 0.82 + 20, b * 0.82 + 24];
    },
    { ...opts, shadeStrength: 0.55 },
  );
}

/** Raster d'inondation (transparent hors zones inondées) — rendu rapide à la résolution de la grille. */
export function renderFloodCanvas(depth: Float32Array, canvas: HTMLCanvasElement, g: GridDims) {
  canvas.width = g.w;
  canvas.height = g.h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(g.w, g.h);
  for (let i = 0; i < depth.length; i++) {
    const d = depth[i];
    if (d <= 0) continue;
    const t = Math.min(1, d / 3);
    const o = i * 4;
    img.data[o] = 40 + 30 * (1 - t);
    img.data[o + 1] = 140 + 80 * (1 - t);
    img.data[o + 2] = 255;
    img.data[o + 3] = 150 + 90 * t;
  }
  ctx.putImageData(img, 0, 0);
}

export function floodDataUrl(depth: Float32Array, g: GridDims) {
  const canvas = document.createElement('canvas');
  renderFloodCanvas(depth, canvas, g);
  return canvas.toDataURL('image/png');
}

// ---------------------------------------------------------------------------
// Géométries vectorielles
// ---------------------------------------------------------------------------
const ringToPath = (ring: number[][]) =>
  ring.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + 'Z';

function multiPolygonPath(coords: number[][][][]) {
  return coords.map((poly) => poly.map(ringToPath).join('')).join('');
}

export interface ContourLine {
  value: number;
  major: boolean;
  d: string;
}

/** Équidistance « ronde » visant une quinzaine de courbes sur le relief du bassin. */
export function contourInterval(reliefM: number) {
  const raw = reliefM / 18;
  for (const b of [1, 2, 5, 10, 20, 25, 50, 80, 100, 200, 250, 500]) if (b >= raw) return b;
  return 1000;
}

/**
 * Courbes de niveau. Limite connue : les cellules NoData sont traitées par
 * d3-contour comme inférieures à tous les seuils, ce qui trace des courbes le
 * long des bords de NoData d'un MNT importé.
 */
export function contourLines(t: TerrainModel, interval = 100): ContourLine[] {
  const { minElevationM, maxElevationM } = t.stats;
  const thresholds: number[] = [];
  for (let v = Math.ceil(minElevationM / interval) * interval; v < maxElevationM + 600; v += interval) thresholds.push(v);
  const gen = contours().size([t.grid.w, t.grid.h]).thresholds(thresholds);
  return gen(Array.from(t.elev)).map((c) => ({
    value: c.value,
    major: c.value % (interval * 5) === 0,
    d: multiPolygonPath(c.coordinates as number[][][][]),
  }));
}

export function maskOutline(mask: Uint8Array | Float32Array, g: GridDims, soft = true): string {
  const field = soft ? softMask(mask instanceof Uint8Array ? mask : Uint8Array.from(mask), g, 1) : mask;
  const [c] = contours().size([g.w, g.h]).thresholds([0.5])(Array.from(field));
  return c ? multiPolygonPath(c.coordinates as number[][][][]) : '';
}

export function streamPath(chain: StreamChain) {
  return chain.points.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
}

// ---------------------------------------------------------------------------
// Conversion grille ↔ coordonnées géographiques (approximation locale)
// ---------------------------------------------------------------------------
export function gridToLonLat(t: TerrainModel, centerLat: number, centerLon: number, x: number, y: number): [number, number] {
  const dxKm = (x - t.grid.w / 2) * t.grid.dxKm;
  const dyKm = (y - t.grid.h / 2) * t.grid.dyKm;
  const lat = centerLat - dyKm / 110.574;
  const lon = centerLon + dxKm / (111.32 * Math.cos((centerLat * Math.PI) / 180));
  return [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
}

export function formatLatLon(lon: number, lat: number) {
  const fmt = (v: number, pos: string, neg: string) => {
    const a = Math.abs(v);
    const d = Math.floor(a);
    const m = (a - d) * 60;
    return `${d}°${m.toFixed(2).padStart(5, '0')}′${v >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, 'N', 'S')} ${fmt(lon, 'E', 'O')}`;
}
