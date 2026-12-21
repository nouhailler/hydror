/**
 * Passage entre coordonnées WGS 84 (longitude, latitude en degrés) et
 * cellules de la grille d'analyse d'un MNT importé, quel que soit son CRS
 * (géographique, Web Mercator ou projeté pris en charge par `projections`).
 */
import type { DemGeoref } from '../../types';
import type { GridDims } from '../hydro';
import { projectionForEpsg, type Projection } from './projections';
import { webMercatorXToLon, webMercatorYToLat } from './geodesy';

const WM_R = 6378137;
const unitToMetre = (u: DemGeoref['horizontalUnit']) => (u === 'ft' ? 0.3048 : u === 'ftUS' ? 1200 / 3937 : 1);

export interface CrsTransform {
  toCrs(lon: number, lat: number): [number, number];
  toLonLat(x: number, y: number): [number, number];
  /** Méthode utilisée, pour la traçabilité */
  label: string;
}

/** Transformation WGS 84 ↔ CRS du MNT, ou `null` si le CRS n'est pas pris en charge. */
export function crsTransform(g: DemGeoref): CrsTransform | null {
  if (g.kind === 'geographic') return { toCrs: (lon, lat) => [lon, lat], toLonLat: (x, y) => [x, y], label: 'coordonnées géographiques' };
  if (g.kind === 'web-mercator')
    return {
      toCrs: (lon, lat) => [(lon * Math.PI * WM_R) / 180, WM_R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))],
      toLonLat: (x, y) => [webMercatorXToLon(x), webMercatorYToLat(y)],
      label: 'Web Mercator sphérique',
    };
  if (g.epsg === null) return null;
  const p: Projection | null = projectionForEpsg(g.epsg);
  if (!p) return null;
  const k = unitToMetre(g.horizontalUnit);
  return {
    toCrs: (lon, lat) => {
      const [x, y] = p.forward(lon, lat);
      return [x / k, y / k];
    },
    toLonLat: (x, y) => p.inverse(x * k, y * k),
    label: `${p.method} (EPSG:${g.epsg})`,
  };
}

/** Emprise de la grille en WGS 84 (bords échantillonnés, sûre pour une projection conique). */
export function gridBoundsLonLat(g: DemGeoref, grid: GridDims) {
  const t = crsTransform(g);
  if (!t) return null;
  const x0 = g.originX, y0 = g.originY, x1 = x0 + grid.w * g.pixelX, y1 = y0 - grid.h * g.pixelY;
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  const S = 16;
  for (let i = 0; i <= S; i++) {
    const fx = x0 + ((x1 - x0) * i) / S, fy = y0 + ((y1 - y0) * i) / S;
    for (const [x, y] of [[fx, y0], [fx, y1], [x0, fy], [x1, fy]]) {
      const [lon, lat] = t.toLonLat(x, y);
      west = Math.min(west, lon); east = Math.max(east, lon);
      south = Math.min(south, lat); north = Math.max(north, lat);
    }
  }
  return { west, south, east, north };
}

/** Cellule (colonne, ligne) contenant le point WGS 84, ou `null` hors de la grille ou CRS non pris en charge. */
export function lonLatToCell(g: DemGeoref, grid: GridDims, lon: number, lat: number): { col: number; row: number; fx: number; fy: number } | null {
  const t = crsTransform(g);
  if (!t) return null;
  const [x, y] = t.toCrs(lon, lat);
  const fx = (x - g.originX) / g.pixelX;
  const fy = (g.originY - y) / g.pixelY;
  if (!Number.isFinite(fx) || !Number.isFinite(fy) || fx < 0 || fy < 0 || fx >= grid.w || fy >= grid.h) return null;
  return { col: Math.floor(fx), row: Math.floor(fy), fx, fy };
}

/** Centre d'une cellule en WGS 84. */
export function cellToLonLat(g: DemGeoref, col: number, row: number): [number, number] | null {
  const t = crsTransform(g);
  if (!t) return null;
  return t.toLonLat(g.originX + (col + 0.5) * g.pixelX, g.originY - (row + 0.5) * g.pixelY);
}
