/**
 * Simulation pluie–débit GR4J sur un bassin : sépare les données d'entrée
 * (Forcing), les paramètres (Gr4jRunConfig), le moteur (runGr4j) et les
 * résultats (Gr4jSimulation : hydrogramme, pointe, volume, bilan, durée de
 * calcul, hypothèses, limites, provenance).
 */
import { parseDay } from '../obs/daily';
import { CemaNeigeParams, CemaNeigeResult, meanAnnualSolidPrecip, runCemaNeige, SnowLayers, snowLayers, SnowSetup } from './cemaneige';
import { Forcing, forcingGaps } from './forcing';
import { checkGr4jParams, Gr4jBalance, Gr4jParams, mmPerDayToM3s, runGr4j } from './gr4j';

/** Module neige CemaNeige couplé à GR4J : paramètres et découpage en bandes d'altitude. */
export interface SnowConfig extends SnowSetup {
  params: CemaNeigeParams;
}

export interface Gr4jRunConfig {
  params: Gr4jParams;
  /** Surface du bassin (km²) utilisée pour convertir mm/j en m³/s */
  areaKm2: number;
  /** Période restituée (incluse) */
  start: string;
  end: string;
  /** Jours de mise en route demandés avant `start` (défaut 365) */
  warmupDays?: number;
  s0Ratio?: number;
  r0Ratio?: number;
  /** Module neige CemaNeige (absent : précipitations supposées liquides) */
  snow?: SnowConfig;
}

export interface SnowOutput {
  params: CemaNeigeParams;
  nLayers: number;
  /** Altitudes médianes des bandes (m) ; NaN si une seule bande sans altitude */
  zLayers: number[];
  zInputs: number | null;
  /** Précipitation solide annuelle moyenne (mm/an) et seuil de fonte Gseuil (mm) */
  meanAnSolidPrecip: number;
  gThreshold: number;
  /** Moyennes des bandes sur la période restituée */
  snowPack: number[];
  melt: number[];
  psol: number[];
  /** Pluie liquide + fonte, entrée de GR4J (mm/j) */
  pliqAndMelt: number[];
  /** Part solide des précipitations sur la période restituée (−) */
  solidFraction: number;
}

export interface Gr4jSimulation {
  model: 'GR4J' | 'CemaNeige-GR4J';
  config: Required<Omit<Gr4jRunConfig, 'params' | 'snow'>> & { params: Gr4jParams; snow?: SnowConfig };
  /** Jours de mise en route effectivement disponibles */
  warmupUsed: number;
  dates: string[];
  /** Débit simulé (mm/j et m³/s) */
  qMm: number[];
  qM3s: number[];
  /** Pluie et ETP sur la période restituée (mm/j) */
  p: number[];
  e: number[];
  peak: { date: string; qM3s: number; qMm: number };
  /** Résultats du module neige (absent sans neige) */
  snow?: SnowOutput;
  meanQM3s: number;
  /** Volume écoulé sur la période restituée (hm³ = 10⁶ m³) et lame (mm) */
  volumeHm3: number;
  runoffMm: number;
  rainMm: number;
  /** Bilan hydrique sur la période restituée (hors mise en route) */
  balance: Gr4jBalance;
  runtimeMs: number;
  computedAt: string;
  warnings: string[];
  forcing: { name: string; source: Forcing['source']; petMethod: Forcing['petMethod']; latitudeDeg?: number; notes: string[] };
}

export const GR4J_HYPOTHESES = [
  'Modèle global : pluie et ETP uniformes sur le bassin, aucune variabilité spatiale.',
  'Pas de temps journalier : les crues plus rapides qu’un jour sont lissées ; la pointe est un débit moyen journalier, pas un débit instantané.',
  'Sans module neige : précipitations supposées liquides. Avec CemaNeige : neige degré-jour par bandes d’altitude, gradients de pluie et de température fixés (Valéry, 2010), fraction solide selon la seule température moyenne.',
  'Paramètres X1 à X4 non mesurables : sans calage sur des débits observés, les valeurs par défaut (médianes de Perrin et al., 2003) ne représentent pas un bassin particulier.',
  'État initial fixé (S/X1, R/X3), atténué par la période de mise en route.',
];

export const GR4J_LIMITS = [
  'Ne convient ni à une étude réglementaire, ni à l’alerte de crue, ni à une décision de sécurité.',
  'Bassins fortement influencés (barrages, prélèvements, karst, glaciers) : structure du modèle inadaptée. Bassins enneigés : activer le module neige CemaNeige (température journalière requise) ; sans lui, GR4J seul est hors domaine.',
  'Module neige : pas d’hystérésis du manteau, fraction solide selon la température moyenne seule, gradients fixes ; l’altitude des données de pluie et de température est une hypothèse (médiane du bassin par défaut). Aucun glacier n’est représenté.',
  'Hors du domaine de calage, en particulier pour des extrêmes jamais observés, la simulation est une extrapolation.',
  'La qualité de la simulation dépend d’abord de la pluie de bassin fournie : une pluie ponctuelle ou mal répartie biaise le débit.',
];

export class SimulationError extends Error {}

/**
 * Module neige sur les indices [w0, i1] du forçage : bandes d'altitude,
 * précipitation solide annuelle moyenne calculée sur tous les jours complets
 * du forçage (comme airGR sur la série fournie), routine CemaNeige.
 */
export function runSnowOnForcing(f: Forcing, w0: number, i1: number, snow: SnowConfig): { layers: SnowLayers; masp: number; result: CemaNeigeResult } {
  if (!f.t) throw new SimulationError('Module neige : le forçage doit contenir une colonne de température.');
  const t = f.t;
  const dates = f.dates.slice(w0, i1 + 1);
  const layers = snowLayers(dates, f.p.slice(w0, i1 + 1) as number[], t.slice(w0, i1 + 1) as number[], snow);
  const ok: number[] = [];
  for (let i = 0; i < f.dates.length; i++) if (f.p[i] !== null && t[i] !== null) ok.push(i);
  const all = snowLayers(
    ok.map((i) => f.dates[i]),
    ok.map((i) => f.p[i] as number),
    ok.map((i) => t[i] as number),
    snow,
  );
  const masp = meanAnnualSolidPrecip(all);
  return { layers, masp, result: runCemaNeige(snow.params, layers, { meanAnSolidPrecip: masp }) };
}

/** Lance une simulation GR4J sur la période demandée (lacunes refusées). */
export function simulateGr4j(f: Forcing, cfg: Gr4jRunConfig, now: () => number = () => performance.now()): Gr4jSimulation {
  const warnings = checkGr4jParams(cfg.params);
  if (!(cfg.areaKm2 > 0)) throw new SimulationError('Surface du bassin inconnue : la conversion en m³/s est impossible.');
  const i0 = f.dates.indexOf(cfg.start);
  const i1 = f.dates.indexOf(cfg.end);
  if (i0 < 0 || i1 < 0) throw new SimulationError(`Période ${cfg.start} → ${cfg.end} hors des forçages (${f.dates[0]} → ${f.dates[f.dates.length - 1]}).`);
  if (i1 < i0) throw new SimulationError('Date de fin antérieure à la date de début.');
  const wanted = Math.max(0, Math.round(cfg.warmupDays ?? 365));
  let w0 = Math.max(0, i0 - wanted);
  // La mise en route ne peut pas traverser une lacune : on la raccourcit.
  const withT = !!cfg.snow;
  if (withT && !f.t) throw new SimulationError('Module neige : le forçage doit contenir une colonne de température.');
  const warmGaps = forcingGaps(f, w0, i0 - 1, withT);
  if (warmGaps.length) w0 = f.dates.indexOf(warmGaps[warmGaps.length - 1].end) + 1;
  const gaps = forcingGaps(f, i0, i1, withT);
  if (gaps.length) {
    const g = gaps[0];
    throw new SimulationError(
      `Lacune de ${withT ? 'pluie, d’ETP ou de température' : 'pluie ou d’ETP'} du ${g.start} au ${g.end} (${g.days} j)${gaps.length > 1 ? ` et ${gaps.length - 1} autre(s)` : ''} : aucun comblement n’est fait, choisir une période complète.`,
    );
  }
  const warmupUsed = i0 - w0;
  if (warmupUsed < wanted) {
    warnings.push(`Mise en route de ${warmupUsed} j seulement (demandé : ${wanted} j) : les premiers débits dépendent de l’état initial supposé.`);
  }
  if (wanted < 365) warnings.push('Mise en route demandée inférieure à un an.');
  const p = f.p.slice(w0, i1 + 1) as number[];
  const e = f.e.slice(w0, i1 + 1) as number[];
  const t0 = now();
  const sn = cfg.snow ? runSnowOnForcing(f, w0, i1, cfg.snow) : null;
  // Avec neige, GR4J reçoit la pluie liquide et la fonte
  const pIn = sn ? Array.from(sn.result.pliqAndMelt) : p;
  const run = runGr4j(cfg.params, pIn, e, { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio });
  const runtimeMs = now() - t0;

  // Bilan restreint à la période restituée : stock initial = état à la fin de la mise en route
  const n = i1 - i0 + 1;
  const off = warmupUsed;
  const qMm = Array.from(run.q.subarray(off));
  const qM3s = qMm.map((q) => mmPerDayToM3s(q, cfg.areaKm2));
  let k = 0;
  for (let i = 1; i < n; i++) if (qM3s[i] > qM3s[k]) k = i;
  const sum = (a: ArrayLike<number>, from = 0) => {
    let s = 0;
    for (let i = from; i < a.length; i++) s += a[i];
    return s;
  };
  // Bilan de la période restituée = bilan total − bilan de la mise en route
  const warm = off > 0 ? runGr4j(cfg.params, pIn.slice(0, off), e.slice(0, off), { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio }).balance : null;
  const sub = (a: number, b: number | undefined) => a - (b ?? 0);
  // Variation du stock de neige sur la période restituée (moyenne des bandes)
  const snowChange = sn ? sn.result.snowPack[sn.result.snowPack.length - 1] - (off > 0 ? sn.result.snowPack[off - 1] : 0) : 0;
  const balance: Gr4jBalance = {
    precipitation: sum(p, off),
    actualEvapotranspiration: sum(run.ae, off),
    exchange: sum(run.exch, off),
    discharge: sum(run.q, off),
    storageChange: sub(run.balance.storageChange, warm?.storageChange) + snowChange,
    residual: 0,
  };
  balance.residual = balance.precipitation - balance.actualEvapotranspiration + balance.exchange - balance.discharge - balance.storageChange;
  const runoffMm = balance.discharge;
  const years = (parseDay(cfg.end) - parseDay(cfg.start)) / 86400000 / 365.25;
  if (years < 1) warnings.push('Période restituée inférieure à un an : volumes et bilan peu représentatifs.');
  if (f.source === 'synthetique') warnings.push('Forçage synthétique : résultat de démonstration, sans lien avec un bassin réel.');
  let snow: SnowOutput | undefined;
  if (sn && cfg.snow) {
    const psol = Array.from(sn.result.psol.subarray(off));
    const ptot = sum(p, off);
    snow = {
      params: { ...cfg.snow.params },
      nLayers: sn.layers.zLayers.length,
      zLayers: sn.layers.zLayers,
      zInputs: sn.layers.zInputs,
      meanAnSolidPrecip: sn.masp,
      gThreshold: sn.result.gThreshold[0],
      snowPack: Array.from(sn.result.snowPack.subarray(off)),
      melt: Array.from(sn.result.melt.subarray(off)),
      psol,
      pliqAndMelt: pIn.slice(off),
      solidFraction: ptot > 0 ? sum(psol) / ptot : 0,
    };
    if (!cfg.snow.hypso) warnings.push('Module neige sans courbe hypsométrique : une seule bande d’altitude, sans extrapolation de la pluie ni de la température.');
  }

  return {
    model: cfg.snow ? 'CemaNeige-GR4J' : 'GR4J',
    config: {
      params: { ...cfg.params },
      areaKm2: cfg.areaKm2,
      start: cfg.start,
      end: cfg.end,
      warmupDays: wanted,
      s0Ratio: cfg.s0Ratio ?? 0.3,
      r0Ratio: cfg.r0Ratio ?? 0.5,
      ...(cfg.snow ? { snow: { ...cfg.snow, params: { ...cfg.snow.params } } } : {}),
    },
    warmupUsed,
    dates: f.dates.slice(i0, i1 + 1),
    qMm,
    qM3s,
    p: p.slice(off),
    e: e.slice(off),
    peak: { date: f.dates[i0 + k], qM3s: qM3s[k], qMm: qMm[k] },
    snow,
    meanQM3s: sum(qM3s) / n,
    volumeHm3: (runoffMm * cfg.areaKm2) / 1000,
    runoffMm,
    rainMm: balance.precipitation,
    balance,
    runtimeMs,
    computedAt: new Date().toISOString(),
    warnings,
    forcing: { name: f.name, source: f.source, petMethod: f.petMethod, latitudeDeg: f.latitudeDeg, notes: f.notes },
  };
}
