/**
 * Hydrologie de crue : pluie de projet (Montana), débit de pointe (méthode
 * rationnelle avec abattement spatial), hydrogramme synthétique et
 * cartographie de l'inondation par la méthode HAND + Manning.
 */
import { BasinDefinition } from '../types';
import { RETURN_PERIODS } from '../data/basins';
import { GRID_SIZE, TerrainModel } from './hydro';

export const returnPeriodRatio = (T: number) => RETURN_PERIODS.find((r) => r.years === T)?.ratio ?? 1;

/** Intensité de pluie (mm/h) pour une durée (h) et une période de retour (ans). */
export function rainfallIntensity(def: BasinDefinition, T: number, durationH: number) {
  return def.montanaA100 * returnPeriodRatio(T) * Math.pow(Math.max(0.25, durationH), -def.montanaB);
}

/** Coefficient d'abattement spatial de la pluie (Leclerc & Schaake). */
export function arealReduction(areaKm2: number, durationH: number) {
  return 1 - 0.3549 * Math.pow(durationH, -0.4272) * (1 - Math.exp(-0.005792 * areaKm2));
}

/** Débit de pointe par la méthode rationnelle : Q = C · i · A · ARF / 3,6 */
export function peakDischarge(def: BasinDefinition, t: TerrainModel, C: number, T: number) {
  const tc = t.stats.concentrationTimeH;
  const i = rainfallIntensity(def, T, tc);
  const arf = arealReduction(t.stats.areaKm2, tc);
  return {
    q: (C * i * t.stats.areaKm2 * arf) / 3.6,
    intensity: i,
    arf,
    tc,
  };
}

export interface Hydrograph {
  peak: number;
  base: number;
  timeToPeakH: number;
  durationH: number;
  at: (h: number) => number;
  volumeHm3: number;
}

/** Hydrogramme synthétique de type gamma (forme proche de l'hydrogramme unitaire SCS). */
export function buildHydrograph(peak: number, base: number, tcH: number): Hydrograph {
  const tp = Math.max(2, 0.7 * tcH);
  const m = 3.7;
  const durationH = Math.ceil(Math.max(24, tp * 4.2));
  const at = (h: number) => {
    if (h <= 0) return base;
    const r = h / tp;
    return base + (peak - base) * Math.pow(r * Math.exp(1 - r), m);
  };
  let vol = 0;
  for (let h = 0; h < durationH; h += 0.25) vol += (at(h) - base) * 900;
  return { peak, base, timeToPeakH: tp, durationH, at, volumeHm3: vol / 1e6 };
}

/** Hauteur normale (m) en section rectangulaire large — formule de Manning. */
export function manningStage(q: number, widthM: number, n: number, slope: number) {
  return Math.pow((q * n) / (widthM * Math.sqrt(slope)), 0.6);
}

export interface FloodResult {
  depth: Float32Array;
  areaKm2: number;
  urbanKm2: number;
  agriKm2: number;
  maxDepthM: number;
  outletRiseM: number;
  outletStageM: number;
  floodedPois: string[];
}

const MIN_FLOOD_DRAIN = 70; // cellules : on ne cartographie pas l'inondation des petits ruisseaux

export function floodExtent(t: TerrainModel, def: BasinDefinition, q: number, qBase: number): FloodResult {
  const depth = new Float32Array(GRID_SIZE);
  const riseCache = new Map<number, number>();
  const riseAt = (d: number) => {
    let r = riseCache.get(d);
    if (r !== undefined) return r;
    const ratio = t.acc[d] / t.accOutlet;
    const qd = q * Math.pow(ratio, 0.8);
    const qb = qBase * Math.pow(ratio, 0.8);
    const width = Math.max(4, def.channelWidthM * Math.sqrt(ratio));
    const slope = Math.min(0.08, Math.max(0.001, t.stats.mainChannelSlope * Math.pow(ratio, -0.3)));
    r = Math.max(0, manningStage(qd, width, def.manningN, slope) - manningStage(qb, width, def.manningN, slope));
    riseCache.set(d, r);
    return r;
  };

  let cells = 0;
  let urban = 0;
  let agri = 0;
  let maxDepth = 0;
  for (let i = 0; i < GRID_SIZE; i++) {
    if (!t.mask[i]) continue;
    const d = t.drain[i];
    if (d < 0 || t.acc[d] < MIN_FLOOD_DRAIN) continue;
    const h = riseAt(d) - t.hand[i];
    if (h <= 0) continue;
    depth[i] = h;
    if (d === i) continue; // lit mineur : non compté dans l'emprise inondée
    cells++;
    if (t.landCover[i] === 0) urban++;
    if (t.landCover[i] === 1) agri++;
    if (h > maxDepth) maxDepth = h;
  }

  const outletRise = riseAt(t.outlet);
  const slopeOut = Math.max(0.001, t.stats.mainChannelSlope);
  const floodedPois = t.pois
    .filter((p) => {
      if (p.kind === 'pont') {
        const d = t.drain[p.cell] >= 0 ? t.drain[p.cell] : p.cell;
        return riseAt(d) > (p.clearanceM ?? 3);
      }
      return depth[p.cell] > 0.05;
    })
    .map((p) => p.id);

  return {
    depth,
    areaKm2: cells * t.cellAreaKm2,
    urbanKm2: urban * t.cellAreaKm2,
    agriKm2: agri * t.cellAreaKm2,
    maxDepthM: maxDepth,
    outletRiseM: outletRise,
    outletStageM: manningStage(q, def.channelWidthM, def.manningN, slopeOut),
    floodedPois,
  };
}
