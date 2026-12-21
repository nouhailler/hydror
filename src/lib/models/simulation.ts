/**
 * Simulation pluie–débit GR4J sur un bassin : sépare les données d'entrée
 * (Forcing), les paramètres (Gr4jRunConfig), le moteur (runGr4j) et les
 * résultats (Gr4jSimulation : hydrogramme, pointe, volume, bilan, durée de
 * calcul, hypothèses, limites, provenance).
 */
import { parseDay } from '../obs/daily';
import { Forcing, forcingGaps } from './forcing';
import { checkGr4jParams, Gr4jBalance, Gr4jParams, mmPerDayToM3s, runGr4j } from './gr4j';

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
}

export interface Gr4jSimulation {
  model: 'GR4J';
  config: Required<Omit<Gr4jRunConfig, 'params'>> & { params: Gr4jParams };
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
  'Pas de module neige : précipitations supposées liquides.',
  'Paramètres X1 à X4 non mesurables : sans calage sur des débits observés, les valeurs par défaut (médianes de Perrin et al., 2003) ne représentent pas un bassin particulier.',
  'État initial fixé (S/X1, R/X3), atténué par la période de mise en route.',
];

export const GR4J_LIMITS = [
  'Ne convient ni à une étude réglementaire, ni à l’alerte de crue, ni à une décision de sécurité.',
  'Bassins fortement influencés (barrages, prélèvements, karst, neige, glaciers) : structure du modèle inadaptée.',
  'Hors du domaine de calage, en particulier pour des extrêmes jamais observés, la simulation est une extrapolation.',
  'La qualité de la simulation dépend d’abord de la pluie de bassin fournie : une pluie ponctuelle ou mal répartie biaise le débit.',
];

export class SimulationError extends Error {}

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
  const warmGaps = forcingGaps(f, w0, i0 - 1);
  if (warmGaps.length) w0 = f.dates.indexOf(warmGaps[warmGaps.length - 1].end) + 1;
  const gaps = forcingGaps(f, i0, i1);
  if (gaps.length) {
    const g = gaps[0];
    throw new SimulationError(
      `Lacune de pluie ou d’ETP du ${g.start} au ${g.end} (${g.days} j)${gaps.length > 1 ? ` et ${gaps.length - 1} autre(s)` : ''} : aucun comblement n’est fait, choisir une période complète.`,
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
  const run = runGr4j(cfg.params, p, e, { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio });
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
  const warm = off > 0 ? runGr4j(cfg.params, p.slice(0, off), e.slice(0, off), { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio }).balance : null;
  const sub = (a: number, b: number | undefined) => a - (b ?? 0);
  const balance: Gr4jBalance = {
    precipitation: sum(p, off),
    actualEvapotranspiration: sum(run.ae, off),
    exchange: sum(run.exch, off),
    discharge: sum(run.q, off),
    storageChange: sub(run.balance.storageChange, warm?.storageChange),
    residual: 0,
  };
  balance.residual = balance.precipitation - balance.actualEvapotranspiration + balance.exchange - balance.discharge - balance.storageChange;
  const runoffMm = balance.discharge;
  const years = (parseDay(cfg.end) - parseDay(cfg.start)) / 86400000 / 365.25;
  if (years < 1) warnings.push('Période restituée inférieure à un an : volumes et bilan peu représentatifs.');
  if (f.source === 'synthetique') warnings.push('Forçage synthétique : résultat de démonstration, sans lien avec un bassin réel.');

  return {
    model: 'GR4J',
    config: {
      params: { ...cfg.params },
      areaKm2: cfg.areaKm2,
      start: cfg.start,
      end: cfg.end,
      warmupDays: wanted,
      s0Ratio: cfg.s0Ratio ?? 0.3,
      r0Ratio: cfg.r0Ratio ?? 0.5,
    },
    warmupUsed,
    dates: f.dates.slice(i0, i1 + 1),
    qMm,
    qM3s,
    p: p.slice(off),
    e: e.slice(off),
    peak: { date: f.dates[i0 + k], qM3s: qM3s[k], qMm: qMm[k] },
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
