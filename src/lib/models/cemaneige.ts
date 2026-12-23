/**
 * CemaNeige — module de neige degré-jour à deux paramètres, couplé à GR4J
 * (Valéry, Andréassian et Perrin, 2014, Journal of Hydrology 517, 1166–1175).
 *
 * Implémentation écrite à partir du code d'airGR 1.7.9 (INRAE, GPL-2) :
 * `frun_CEMANEIGE.f90` (routine de neige, version sans hystérésis),
 * `DataAltiExtrapolation_Valery.R` (bandes d'altitude, extrapolation de la
 * pluie et de la température, fraction solide), `CreateRunOptions.R`
 * (seuil de fonte) et `RunModel_CemaNeigeGR4J.R` (couplage).
 *
 *   - Le bassin est découpé en N bandes d'altitude de même surface (5 par
 *     défaut), d'après sa courbe hypsométrique (101 altitudes : minimum,
 *     centiles 1 à 99, maximum).
 *   - Pluie : P·exp(β·(Z_bande − Z_entrée)), β = 0,00041 m⁻¹ (plafonné à
 *     4 000 m), puis remise à l'échelle pour conserver la pluie moyenne.
 *   - Température : T + (Z_entrée − Z_bande)·|gradient|/100, gradient
 *     journalier de Valéry (2010), en °C pour 100 m.
 *   - Fraction solide (méthode USACE, température moyenne seule) :
 *     1 − (T + 1)/4, bornée à [0, 1] (solide sous −1 °C, liquide au-dessus
 *     de 3 °C). La variante Hydrotel d'airGR (Tmin, Tmax) n'est pas reprise.
 *   - Par bande : état thermique eTG = CNX1·eTG + (1 − CNX1)·T (≤ 0) ;
 *     fonte potentielle CNX2·T si eTG = 0 et T > 0, limitée au stock ;
 *     fonte = (0,9·G/Gseuil + 0,1)·fonte potentielle si G < Gseuil, avec
 *     Gseuil = 0,9 × précipitation solide annuelle moyenne.
 *   - GR4J reçoit la moyenne des bandes de (pluie liquide + fonte).
 *
 * Le module est pur. Il ne comble aucune lacune : pluie et température
 * doivent être complètes sur la période simulée.
 */
import { Gr4jParams } from './gr4j';

export interface CemaNeigeParams {
  /** Coefficient de pondération de l'état thermique du manteau (−), [0, 1] */
  cnx1: number;
  /** Facteur degré-jour de fonte (mm/°C/j), > 0 */
  cnx2: number;
}

export type CemaNeigeGr4jParams = Gr4jParams & CemaNeigeParams;

/**
 * Jeu de départ (non calé) : valeur centrale de la distribution de départ du
 * calage d'airGR 1.7.9 (`CreateCalibOptions`, valeurs transformées −9,14 et
 * +6,90 : CNX1 = 0,85/19,98, CNX2 = e^6,90/200). Ne représente aucun bassin.
 */
export const CEMANEIGE_DEFAULT_PARAMS: CemaNeigeParams = { cnx1: 0.0425, cnx2: 4.96 };
/** Les trois jeux de départ d'airGR (quantiles de sa distribution de départ), utilisés pour le criblage du calage. */
export const CEMANEIGE_START_GRID = { cnx1: [0.0015, 0.0425, 0.7052], cnx2: [3.79, 4.96, 6.76] };

/** Gradient de pluie avec l'altitude (m⁻¹), Valéry (2010), repris par airGR. */
export const GRAD_P = 0.00041;
const Z_THRESHOLD_P = 4000;
const USACE_TMIN = -1;
const USACE_TMAX = 3;
const T_MELT = 0;
const MIN_SPEED = 0.1;
/** Gseuil = 0,9 × précipitation solide annuelle moyenne (mm) */
const G_THRESHOLD_RATIO = 0.9;

/**
 * Gradient de température moyenne journalière (°C pour 100 m, valeur absolue)
 * du 1er janvier au 31 décembre, 29 février inclus (366 valeurs) :
 * Valéry (2010), table `.GradT_Valery2010` d'airGR 1.7.9.
 */
export const GRAD_T_MEAN: readonly number[] = [
  0.434,0.434,0.435,0.436,0.437,0.439,0.440,0.441,0.442,0.444,0.445,0.446,0.448,0.450,0.451,0.453,0.455,0.456,0.458,0.460,
  0.462,0.464,0.466,0.468,0.470,0.472,0.474,0.476,0.478,0.480,0.483,0.485,0.487,0.489,0.492,0.494,0.496,0.498,0.501,0.503,
  0.505,0.508,0.510,0.512,0.515,0.517,0.519,0.522,0.524,0.526,0.528,0.530,0.533,0.535,0.537,0.539,0.541,0.543,0.545,0.546,
  0.547,0.549,0.551,0.553,0.555,0.557,0.559,0.560,0.562,0.564,0.566,0.567,0.569,0.570,0.572,0.573,0.575,0.576,0.577,0.579,
  0.580,0.581,0.582,0.583,0.584,0.585,0.586,0.587,0.588,0.589,0.590,0.591,0.591,0.592,0.593,0.593,0.594,0.595,0.595,0.596,
  0.596,0.597,0.597,0.597,0.598,0.598,0.598,0.599,0.599,0.599,0.599,0.600,0.600,0.600,0.600,0.600,0.601,0.601,0.601,0.601,
  0.601,0.601,0.601,0.601,0.601,0.601,0.601,0.601,0.601,0.601,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,
  0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,
  0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.602,0.601,0.601,0.601,
  0.601,0.601,0.601,0.600,0.600,0.600,0.600,0.599,0.599,0.599,0.598,0.598,0.598,0.597,0.597,0.597,0.596,0.596,0.595,0.595,
  0.594,0.594,0.593,0.593,0.592,0.592,0.591,0.590,0.590,0.589,0.588,0.588,0.587,0.586,0.586,0.585,0.584,0.583,0.583,0.582,
  0.581,0.580,0.579,0.578,0.578,0.577,0.576,0.575,0.574,0.573,0.572,0.571,0.570,0.569,0.569,0.568,0.567,0.566,0.565,0.564,
  0.563,0.562,0.561,0.560,0.558,0.557,0.556,0.555,0.554,0.553,0.552,0.551,0.550,0.549,0.548,0.546,0.545,0.544,0.543,0.542,
  0.541,0.540,0.538,0.537,0.536,0.535,0.533,0.532,0.531,0.530,0.528,0.527,0.526,0.525,0.523,0.522,0.521,0.519,0.518,0.517,
  0.515,0.514,0.512,0.511,0.510,0.508,0.507,0.505,0.504,0.502,0.501,0.499,0.498,0.496,0.495,0.493,0.492,0.490,0.489,0.487,
  0.485,0.484,0.482,0.481,0.479,0.478,0.476,0.475,0.473,0.471,0.470,0.468,0.467,0.465,0.464,0.462,0.461,0.459,0.458,0.456,
  0.455,0.454,0.452,0.451,0.450,0.448,0.447,0.446,0.445,0.443,0.442,0.441,0.440,0.439,0.438,0.437,0.436,0.435,0.434,0.434,
  0.433,0.432,0.431,0.431,0.430,0.430,0.429,0.429,0.429,0.428,0.428,0.428,0.428,0.428,0.428,0.428,0.428,0.429,0.429,0.429,
  0.430,0.430,0.431,0.431,0.432,0.433
];

const MONTH_START = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];
/** Rang (0 à 365) d'une date AAAA-MM-JJ dans une année bissextile. */
export function leapDayIndex(date: string): number {
  return MONTH_START[Number(date.slice(5, 7)) - 1] + Number(date.slice(8, 10)) - 1;
}

export class CemaNeigeError extends Error {}

/** Courbe hypsométrique au format airGR : 101 altitudes (minimum, centiles 1 à 99, maximum), quantiles de type 7. */
export function hypsoFromElevations(z: ArrayLike<number>): number[] {
  const v: number[] = [];
  for (let i = 0; i < z.length; i++) if (Number.isFinite(z[i])) v.push(z[i]);
  if (v.length < 2) throw new CemaNeigeError('Altitudes insuffisantes pour une courbe hypsométrique.');
  v.sort((a, b) => a - b);
  const out: number[] = [];
  for (let k = 0; k <= 100; k++) {
    const h = ((v.length - 1) * k) / 100;
    const lo = Math.floor(h);
    const hi = Math.min(lo + 1, v.length - 1);
    out.push(v[lo] + (h - lo) * (v[hi] - v[lo]));
  }
  return out;
}

/** Altitudes médianes des bandes de même surface (algorithme d'airGR). */
export function layerElevations(hypso: readonly number[], nLayers: number): number[] {
  if (hypso.length !== 101 || hypso.some((z) => !Number.isFinite(z))) throw new CemaNeigeError('Courbe hypsométrique attendue : 101 altitudes.');
  if (!Number.isInteger(nLayers) || nLayers < 1 || nLayers > 100) throw new CemaNeigeError('Nombre de bandes d’altitude entre 1 et 100.');
  const z: number[] = [];
  const nmoy = Math.floor(100 / nLayers);
  let nreste = 100 % nLayers;
  let ncont = 0;
  for (let i = 0; i < nLayers; i++) {
    let nn = nmoy;
    if (nreste > 0) {
      nn++;
      nreste--;
    }
    // Indices R (base 1) ramenés en base 0 ; nn/2 non entier tronqué comme en R
    if (nn === 1) z.push(hypso[ncont]);
    else if (nn === 2) z.push(0.5 * (hypso[ncont] + hypso[ncont + 1]));
    else z.push(hypso[ncont + Math.floor(nn / 2)]);
    ncont += nn;
  }
  return z;
}

export interface SnowSetup {
  /** Courbe hypsométrique (101 altitudes, m) ; null = une seule bande, sans extrapolation */
  hypso: readonly number[] | null;
  /** Altitude à laquelle pluie et température sont fournies (m) ; défaut : médiane du bassin */
  zInputs?: number | null;
  /** Nombre de bandes d'altitude (défaut 5) */
  nLayers?: number;
}

export interface SnowLayers {
  zLayers: number[];
  zInputs: number | null;
  /** Par bande : pluie totale (mm/j), température (°C), fraction solide (−) */
  p: Float64Array[];
  t: Float64Array[];
  fracSolid: Float64Array[];
}

/** Répartit pluie et température sur les bandes d'altitude (DataAltiExtrapolation_Valery, USACE). */
export function snowLayers(dates: readonly string[], p: ArrayLike<number>, t: ArrayLike<number>, setup: SnowSetup): SnowLayers {
  const n = dates.length;
  if (p.length !== n || t.length !== n) throw new CemaNeigeError('Séries de dates, pluie et température de longueurs différentes.');
  for (let i = 0; i < n; i++) {
    if (!(p[i] >= 0)) throw new CemaNeigeError(`Pluie manquante ou négative le ${dates[i]}.`);
    if (!Number.isFinite(t[i])) throw new CemaNeigeError(`Température manquante le ${dates[i]} : le module neige en a besoin chaque jour.`);
  }
  const lp: Float64Array[] = [];
  const lt: Float64Array[] = [];
  let zLayers: number[];
  let zInputs: number | null;
  if (!setup.hypso) {
    zLayers = [setup.zInputs ?? NaN];
    zInputs = setup.zInputs ?? null;
    lp.push(Float64Array.from(p));
    lt.push(Float64Array.from(t));
  } else {
    const nL = setup.nLayers ?? 5;
    zLayers = layerElevations(setup.hypso, nL);
    zInputs = setup.zInputs ?? setup.hypso[50];
    if (!Number.isFinite(zInputs)) throw new CemaNeigeError('Altitude des données d’entrée invalide.');
    const zi = zInputs;
    if (zi === setup.hypso[50] && nL === 1) {
      lp.push(Float64Array.from(p));
      lt.push(Float64Array.from(t));
    } else {
      const fac = zLayers.map((z) => (z <= Z_THRESHOLD_P ? Math.exp(GRAD_P * (z - zi)) : zi <= Z_THRESHOLD_P ? Math.exp(GRAD_P * (Z_THRESHOLD_P - zi)) : 1));
      for (let l = 0; l < nL; l++) lp.push(new Float64Array(n));
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let l = 0; l < nL; l++) {
          lp[l][i] = p[i] * fac[l];
          s += lp[l][i];
        }
        const m = s / nL;
        // Remise à l'échelle : moyenne des bandes = pluie d'entrée (0/0 → 0)
        for (let l = 0; l < nL; l++) lp[l][i] = m > 0 ? (lp[l][i] / m) * p[i] : 0;
      }
      for (let l = 0; l < nL; l++) {
        const a = new Float64Array(n);
        for (let i = 0; i < n; i++) a[i] = t[i] + ((zi - zLayers[l]) * Math.abs(GRAD_T_MEAN[leapDayIndex(dates[i])])) / 100;
        lt.push(a);
      }
    }
  }
  const fracSolid = lt.map((tl) => {
    const f = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const T = tl[i];
      f[i] = T > USACE_TMAX ? 0 : T < USACE_TMIN ? 1 : 1 - (T - USACE_TMIN) / (USACE_TMAX - USACE_TMIN);
    }
    return f;
  });
  return { zLayers, zInputs, p: lp, t: lt, fracSolid };
}

/** Précipitation solide annuelle moyenne (mm/an) sur l'ensemble des jours fournis, identique pour toutes les bandes (défaut d'airGR). */
export function meanAnnualSolidPrecip(layers: SnowLayers): number {
  const nL = layers.p.length;
  const n = layers.p[0].length;
  let s = 0;
  for (let i = 0; i < n; i++) {
    let d = 0;
    for (let l = 0; l < nL; l++) d += (layers.fracSolid[l][i] * layers.p[l][i]) / nL;
    s += d;
  }
  return (s / n) * 365.25;
}

export interface CemaNeigeState {
  /** Stock de neige par bande (mm) */
  g: number[];
  /** État thermique par bande (°C, ≤ 0) */
  etg: number[];
}

export interface CemaNeigeResult {
  /** Pluie liquide + fonte, moyenne des bandes (mm/j) : entrée de GR4J */
  pliqAndMelt: Float64Array;
  /** Moyennes des bandes (mm/j ou mm) */
  pliq: Float64Array;
  psol: Float64Array;
  melt: Float64Array;
  snowPack: Float64Array;
  /** Stock de neige par bande (mm) */
  layerSnowPack: Float64Array[];
  gThreshold: number[];
  state: CemaNeigeState;
}

/** Routine CemaNeige (sans hystérésis) sur toutes les bandes. */
export function runCemaNeige(params: CemaNeigeParams, layers: SnowLayers, opt: { meanAnSolidPrecip?: number; state?: CemaNeigeState } = {}): CemaNeigeResult {
  const { cnx1: ctg, cnx2: kf } = params;
  if (!(ctg >= 0 && ctg <= 1)) throw new CemaNeigeError('CNX1 doit être compris entre 0 et 1.');
  if (!(kf >= 0) || !Number.isFinite(kf)) throw new CemaNeigeError('CNX2 doit être positif.');
  const nL = layers.p.length;
  const n = layers.p[0].length;
  const masp = opt.meanAnSolidPrecip ?? meanAnnualSolidPrecip(layers);
  const out = {
    pliqAndMelt: new Float64Array(n),
    pliq: new Float64Array(n),
    psol: new Float64Array(n),
    melt: new Float64Array(n),
    snowPack: new Float64Array(n),
  };
  const layerSnowPack: Float64Array[] = [];
  const gThreshold: number[] = [];
  const end: CemaNeigeState = { g: [], etg: [] };
  for (let l = 0; l < nL; l++) {
    let G = opt.state?.g[l] ?? 0;
    let eTG = opt.state?.etg[l] ?? 0;
    const gth = G_THRESHOLD_RATIO * masp;
    const P = layers.p[l];
    const T = layers.t[l];
    const F = layers.fracSolid[l];
    const sp = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const pliq = (1 - F[k]) * P[k];
      const psol = F[k] * P[k];
      G += psol;
      eTG = ctg * eTG + (1 - ctg) * T[k];
      if (eTG > 0) eTG = 0;
      let potMelt = 0;
      if (eTG === 0 && T[k] > T_MELT) {
        potMelt = kf * (T[k] - T_MELT);
        if (potMelt > G) potMelt = G;
      }
      const gratio = G < gth ? G / gth : 1;
      const melt = ((1 - MIN_SPEED) * gratio + MIN_SPEED) * potMelt;
      G -= melt;
      sp[k] = G;
      out.pliq[k] += pliq / nL;
      out.psol[k] += psol / nL;
      out.melt[k] += melt / nL;
      out.snowPack[k] += G / nL;
      out.pliqAndMelt[k] += (pliq + melt) / nL;
    }
    layerSnowPack.push(sp);
    gThreshold.push(gth);
    end.g.push(G);
    end.etg.push(eTG);
  }
  return { ...out, layerSnowPack, gThreshold, state: end };
}
