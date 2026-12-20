/**
 * Hydrologie de crue : pluie de projet (Montana), débit de pointe (méthode
 * rationnelle avec abattement spatial), hydrogramme synthétique et
 * cartographie de l'inondation par la méthode HAND + Manning.
 */
import { BasinDefinition } from '../types';
import { RETURN_PERIODS } from '../data/basins';
import { GRID_SIZE, TerrainModel } from './hydro';

/** Superficie au-delà de laquelle la méthode rationnelle est appliquée hors de son domaine usuel. */
export const RATIONAL_METHOD_MAX_AREA_KM2 = 10;

/** Description du passage d'une période de retour à l'autre (rapports fixes, hypothèse de démonstration). */
export const RETURN_PERIOD_NOTE = 'i(T) = i(100 ans) × 0,64 / 0,80 / 1 pour T = 10 / 30 / 100 ans';

export const returnPeriodRatio = (T: number) => RETURN_PERIODS.find((r) => r.years === T)?.ratio ?? 1;

/** Intensité de pluie (mm/h) pour une durée (h) et une période de retour (ans). */
export function rainfallIntensity(def: BasinDefinition, T: number, durationH: number) {
  // Durée plancher de 15 min : la loi de Montana n'est pas définie pour t → 0.
  return def.montanaA100 * returnPeriodRatio(T) * Math.pow(Math.max(0.25, durationH), -def.montanaB);
}

/**
 * Coefficient d'abattement spatial de la pluie : ajustement de Leclerc & Schaake
 * (1972) des courbes du U.S. Weather Bureau (TP-29), A en km², d en heures.
 * Vaut 1 pour A = 0 et décroît avec la surface ; borné à [0, 1].
 */
export function arealReduction(areaKm2: number, durationH: number) {
  const d = Math.max(0.25, durationH);
  const arf = 1 - 0.3549 * Math.pow(d, -0.4272) * (1 - Math.exp(-0.005792 * Math.max(0, areaKm2)));
  return Math.min(1, Math.max(0, arf));
}

/**
 * Débit de pointe du ruissellement direct par la méthode rationnelle :
 * Q (m³/s) = C · i (mm/h) · A (km²) · ARF / 3,6.
 * Domaine de validité usuel : petits bassins (quelques km² au plus, souvent
 * < 1 km² en milieu urbain). Au-delà, le résultat n'est qu'un ordre de grandeur
 * (voir RATIONAL_METHOD_MAX_AREA_KM2).
 */
export function peakDischarge(def: BasinDefinition, t: TerrainModel, C: number, T: number) {
  const tc = t.stats.concentrationTimeH;
  const i = rainfallIntensity(def, T, tc);
  const arf = arealReduction(t.stats.areaKm2, tc);
  return {
    q: (Math.max(0, C) * i * t.stats.areaKm2 * arf) / 3.6,
    /** Hauteur de pluie de projet sur la durée tc (mm) */
    rainDepthMm: i * tc,
    outOfDomain: t.stats.areaKm2 > RATIONAL_METHOD_MAX_AREA_KM2,
    intensity: i,
    arf,
    tc,
  };
}

export interface Hydrograph {
  /** Débit de pointe total (base + ruissellement), m³/s */
  peak: number;
  /** Débit de pointe du ruissellement direct, m³/s */
  runoffPeak: number;
  base: number;
  timeToPeakH: number;
  durationH: number;
  at: (h: number) => number;
  volumeHm3: number;
}

/** Exposant de forme de l'hydrogramme gamma (forme proche de l'hydrogramme unitaire du SCS). */
export const HYDROGRAPH_SHAPE_M = 3.7;

/**
 * Intégrale de (r·e^(1-r))^m sur [0, ∞[ : e^m · Γ(m+1) / m^(m+1).
 * Γ est évaluée par l'approximation de Lanczos (erreur relative < 1e-12).
 */
export function gammaShapeIntegral(m: number) {
  return (Math.exp(m) * gammaFn(m + 1)) / Math.pow(m, m + 1);
}

function gammaFn(z: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gammaFn(1 - z));
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

/**
 * Hydrogramme synthétique de type gamma à l'exutoire.
 *
 * - `runoffPeak` : débit de pointe du ruissellement direct (méthode rationnelle), m³/s ;
 * - `base` : débit de base, m³/s, ajouté au ruissellement (débit total = base + ruissellement) ;
 * - `tcH` : temps de concentration, h.
 *
 * Le temps de montée tp est choisi pour conserver la masse : le volume ruisselé
 * de l'hydrogramme, Qr · tp · K(m) · 3600, égale le volume implicite de la
 * méthode rationnelle (pluie d'intensité i pendant tc) : C · i · tc · A · ARF,
 * soit Qr · tc · 3600. D'où tp = tc / K(m) (≈ 0,75 tc pour m = 3,7).
 */
export function buildHydrograph(runoffPeak: number, base: number, tcH: number): Hydrograph {
  const qr = Math.max(0, runoffPeak);
  const m = HYDROGRAPH_SHAPE_M;
  const tp = Math.max(0.1, tcH) / gammaShapeIntegral(m);
  const durationH = Math.ceil(Math.max(24, tp * 5));
  const peak = base + qr;
  const at = (h: number) => {
    if (h <= 0) return base;
    const r = h / tp;
    return base + qr * Math.pow(r * Math.exp(1 - r), m);
  };
  // Volume ruisselé (hors débit de base), intégré sur [0, ∞[ analytiquement.
  const volumeHm3 = (qr * tp * gammaShapeIntegral(m) * 3600) / 1e6;
  return { peak, base, runoffPeak: qr, timeToPeakH: tp, durationH, at, volumeHm3 };
}

/** Hauteur normale (m) en section rectangulaire large — formule de Manning. */
export function manningStage(q: number, widthM: number, n: number, slope: number) {
  // Q = (1/n) · B · h^(5/3) · S^(1/2)  (rayon hydraulique ≈ h pour B ≫ h)
  if (!(q > 0) || !(widthM > 0) || !(slope > 0) || !(n > 0)) return 0;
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

/**
 * Estimation des zones POTENTIELLEMENT inondables (méthode HAND + courbe de
 * tarage de Manning), à ne pas confondre avec une simulation hydraulique :
 * pas d'équations de Saint-Venant, pas de laminage, pas d'ouvrages, régime
 * permanent uniforme supposé sur chaque tronçon.
 *
 * Pour chaque cellule rattachée à un cours d'eau « drain » (≥ 70 cellules) :
 *   débit local  q_d = q · (A_d / A)^0,8 (même rapport pour le débit de base) ;
 *   largeur      B_d = B · √(A_d / A), au moins 4 m ;
 *   pente        S_d = S_talweg · (A_d / A)^-0,3, bornée à [0,001 ; 0,08] ;
 *   surélévation Δh = h_Manning(q_d) − h_Manning(q_base,d) ;
 *   la cellule est inondée si Δh > HAND, avec une hauteur d'eau Δh − HAND (m).
 * Le lit mineur (cellules drain) reçoit une hauteur mais n'est pas compté dans
 * la surface inondée. Une hausse du débit ne peut qu'étendre l'emprise
 * (Δh croît avec q).
 */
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
