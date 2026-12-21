/**
 * Calage de GR4J sur un débit observé et contrôle sur une période
 * indépendante (test en deux périodes, Klemeš, 1986).
 *
 * Méthode déterministe et reproductible :
 *  1. criblage d'une grille 3 × 3 × 3 × 3 de jeux de paramètres usuels ;
 *  2. recherche locale de Hooke et Jeeves (exploration par coordonnées et
 *     déplacements de motif, pas divisés par deux en l'absence
 *     d'amélioration) dans un espace transformé (ln X1, X2, ln X3, ln X4)
 *     borné ;
 *  3. affinage par le simplexe de Nelder et Mead, redémarré tant qu'il progresse.
 * Critère maximisé : KGE (défaut) ou NSE, sur les jours appariés de la
 * période de calage, après mise en route. Un optimum local n'est pas
 * garanti global ; plusieurs jeux peuvent donner des scores voisins
 * (équifinalité).
 */
import { Forcing } from './forcing';
import { Gr4jParams, mmPerDayToM3s, runGr4j } from './gr4j';
import { alignSeries, computeMetrics, DatedSeries, Metrics } from './metrics';
import { simulateGr4j, SimulationError } from './simulation';

export type Objective = 'kge' | 'nse';

/** Bornes du calage (plus larges que les intervalles usuels). */
export const CALIBRATION_BOUNDS: Record<keyof Gr4jParams, [number, number]> = {
  x1: [10, 5000],
  x2: [-10, 10],
  x3: [1, 2000],
  x4: [0.5, 20],
};

const KEYS: (keyof Gr4jParams)[] = ['x1', 'x2', 'x3', 'x4'];
const LOG: Record<keyof Gr4jParams, boolean> = { x1: true, x2: false, x3: true, x4: true };
const toT = (k: keyof Gr4jParams, v: number) => (LOG[k] ? Math.log(v) : v);
const fromT = (k: keyof Gr4jParams, t: number) => (LOG[k] ? Math.exp(t) : t);
const clampT = (k: keyof Gr4jParams, t: number) => {
  const [lo, hi] = CALIBRATION_BOUNDS[k];
  return Math.min(toT(k, hi), Math.max(toT(k, lo), t));
};

const GRID: Record<keyof Gr4jParams, number[]> = {
  x1: [120, 350, 1000],
  x2: [-2, 0, 1],
  x3: [30, 90, 270],
  x4: [1.2, 1.7, 3],
};

export interface CalibrationConfig {
  areaKm2: number;
  start: string;
  end: string;
  warmupDays?: number;
  s0Ratio?: number;
  r0Ratio?: number;
  objective?: Objective;
  maxEvaluations?: number;
}

export interface CalibrationResult {
  params: Gr4jParams;
  objective: Objective;
  score: number;
  metrics: Metrics;
  start: string;
  end: string;
  warmupUsed: number;
  pairs: number;
  evaluations: number;
  runtimeMs: number;
  /** Paramètres arrêtés sur une borne du calage */
  atBound: (keyof Gr4jParams)[];
  warnings: string[];
}

/** Prépare l'évaluation rapide d'un jeu de paramètres sur une période. */
export function makeEvaluator(f: Forcing, obs: DatedSeries, cfg: CalibrationConfig) {
  // Contrôles (lacunes, période, mise en route) délégués à la simulation de référence
  const ref = simulateGr4j(f, { params: { x1: 350, x2: 0, x3: 90, x4: 1.7 }, ...cfg });
  const al = alignSeries({ dates: ref.dates, values: ref.qM3s }, obs);
  const check = computeMetrics(al);
  if (!check.ok) throw new SimulationError(`Comparaison impossible sur ${cfg.start} → ${cfg.end} : ${check.reason}`);
  const i0 = f.dates.indexOf(cfg.start);
  const i1 = f.dates.indexOf(cfg.end);
  const w0 = i0 - ref.warmupUsed;
  const p = f.p.slice(w0, i1 + 1) as number[];
  const e = f.e.slice(w0, i1 + 1) as number[];
  const off = ref.warmupUsed;
  const obsByDay = new Map(al.dates.map((d, k) => [d, al.obs[k]]));
  const idx: number[] = [];
  const o: number[] = [];
  for (let k = 0; k < ref.dates.length; k++) {
    const v = obsByDay.get(ref.dates[k]);
    if (v !== undefined) {
      idx.push(off + k);
      o.push(v);
    }
  }
  const objective = cfg.objective ?? 'kge';
  let evaluations = 0;
  const evaluate = (par: Gr4jParams): { score: number; metrics: Metrics | null } => {
    evaluations++;
    const r = runGr4j(par, p, e, { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio });
    const s = idx.map((i) => mmPerDayToM3s(r.q[i], cfg.areaKm2));
    const m = computeMetrics({ obs: o, sim: s }, 1);
    if (!m.ok) return { score: -Infinity, metrics: null };
    return { score: objective === 'kge' ? m.metrics.kge : m.metrics.nse, metrics: m.metrics };
  };
  return { evaluate, warmupUsed: ref.warmupUsed, pairs: o.length, evaluations: () => evaluations, objective };
}

export function calibrateGr4j(f: Forcing, obs: DatedSeries, cfg: CalibrationConfig, now: () => number = () => performance.now()): CalibrationResult {
  const t0 = now();
  const ev = makeEvaluator(f, obs, cfg);
  const maxEval = cfg.maxEvaluations ?? 1500;

  // 1. Criblage
  let best: Gr4jParams = { x1: 350, x2: 0, x3: 90, x4: 1.7 };
  let bestScore = -Infinity;
  for (const x1 of GRID.x1)
    for (const x2 of GRID.x2)
      for (const x3 of GRID.x3)
        for (const x4 of GRID.x4) {
          const s = ev.evaluate({ x1, x2, x3, x4 }).score;
          if (s > bestScore) {
            bestScore = s;
            best = { x1, x2, x3, x4 };
          }
        }

  // 2. Recherche locale de Hooke et Jeeves (1961) : exploration par coordonnées,
  //    puis déplacement « de motif » dans la direction qui a amélioré le critère.
  type T = Record<keyof Gr4jParams, number>;
  const fromVec = (t: T): Gr4jParams => ({ x1: fromT('x1', t.x1), x2: t.x2, x3: fromT('x3', t.x3), x4: fromT('x4', t.x4) });
  const score = (t: T) => ev.evaluate(fromVec(t)).score;
  const step: T = { x1: 0.4, x2: 0.8, x3: 0.4, x4: 0.25 };
  const minStep: T = { x1: 0.001, x2: 0.002, x3: 0.001, x4: 0.001 };
  const explore = (from: T, fromScore: number): [T, number] => {
    const t = { ...from };
    let sc = fromScore;
    for (const k of KEYS) {
      for (const dir of [1, -1]) {
        const old = t[k];
        const nt = clampT(k, old + dir * step[k]);
        if (nt === old) continue;
        t[k] = nt;
        const s2 = score(t);
        if (s2 > sc + 1e-10) {
          sc = s2;
          break;
        }
        t[k] = old;
      }
    }
    return [t, sc];
  };
  let base: T = { x1: toT('x1', best.x1), x2: best.x2, x3: toT('x3', best.x3), x4: toT('x4', best.x4) };
  while (ev.evaluations() < maxEval && KEYS.some((k) => step[k] > minStep[k])) {
    const [x, sx] = explore(base, bestScore);
    if (sx > bestScore + 1e-10) {
      // Déplacements de motif successifs tant qu'ils améliorent
      let prev = base;
      let cur = x;
      bestScore = sx;
      while (ev.evaluations() < maxEval) {
        const pat = {} as T;
        for (const k of KEYS) pat[k] = clampT(k, cur[k] + (cur[k] - prev[k]));
        const [y, sy] = explore(pat, score(pat));
        if (sy > bestScore + 1e-10) {
          prev = cur;
          cur = y;
          bestScore = sy;
        } else break;
      }
      base = cur;
    } else {
      for (const k of KEYS) step[k] /= 2;
    }
  }
  // 3. Affinage par le simplexe de Nelder et Mead (1965), redémarré tant qu'il
  //    progresse : suit les vallées obliques (paramètres corrélés) mieux qu'une
  //    recherche par coordonnées.
  const vec = (t: T) => KEYS.map((k) => t[k]);
  const unvec = (v: number[]): T => ({ x1: clampT('x1', v[0]), x2: clampT('x2', v[1]), x3: clampT('x3', v[2]), x4: clampT('x4', v[3]) });
  const negScore = (v: number[]) => -score(unvec(v));
  for (let restart = 0; restart < 6 && ev.evaluations() < maxEval; restart++) {
    const before = bestScore;
    const x0 = vec(base);
    const size = [0.15, 0.3, 0.15, 0.08];
    let simplex = [x0, ...KEYS.map((_, i) => x0.map((v, j) => (j === i ? v + size[i] : v)))].map((v) => ({ v, f: negScore(v) }));
    for (let it = 0; it < 400 && ev.evaluations() < maxEval; it++) {
      simplex.sort((a, b) => a.f - b.f);
      if (Math.abs(simplex[4].f - simplex[0].f) < 1e-11) break;
      const c = [0, 1, 2, 3].map((j) => simplex.slice(0, 4).reduce((a, p) => a + p.v[j], 0) / 4);
      const w = simplex[4];
      const at = (k: number) => c.map((cj, j) => cj + k * (w.v[j] - cj));
      const r = at(-1);
      const fr = negScore(r);
      if (fr < simplex[0].f) {
        const e = at(-2);
        const fe = negScore(e);
        simplex[4] = fe < fr ? { v: e, f: fe } : { v: r, f: fr };
      } else if (fr < simplex[3].f) {
        simplex[4] = { v: r, f: fr };
      } else {
        const k = fr < w.f ? at(-0.5) : at(0.5);
        const fk = negScore(k);
        if (fk < Math.min(fr, w.f)) simplex[4] = { v: k, f: fk };
        else simplex = simplex.map((p, i) => (i === 0 ? p : { v: p.v.map((x, j) => simplex[0].v[j] + 0.5 * (x - simplex[0].v[j])), f: 0 })).map((p, i) => (i === 0 ? p : { v: p.v, f: negScore(p.v) }));
      }
    }
    simplex.sort((a, b) => a.f - b.f);
    if (-simplex[0].f > bestScore) {
      bestScore = -simplex[0].f;
      base = unvec(simplex[0].v);
    }
    if (bestScore - before < 1e-6) break;
  }
  const params = () => fromVec(base);
  const final = params();
  const rounded: Gr4jParams = {
    x1: Number(final.x1.toPrecision(5)),
    x2: Number(final.x2.toPrecision(4)),
    x3: Number(final.x3.toPrecision(5)),
    x4: Number(final.x4.toPrecision(4)),
  };
  const fin = ev.evaluate(rounded);
  const atBound = KEYS.filter((k) => {
    const [lo, hi] = CALIBRATION_BOUNDS[k];
    const v = rounded[k];
    return Math.abs(toT(k, v) - toT(k, lo)) < 0.01 || Math.abs(toT(k, v) - toT(k, hi)) < 0.01;
  });
  const warnings: string[] = [];
  if (atBound.length) warnings.push(`Paramètre(s) en butée des bornes de calage : ${atBound.map((k) => k.toUpperCase()).join(', ')}. Le modèle compense probablement un défaut des données (pluie, surface) ou de structure.`);
  if (ev.evaluations() >= maxEval) warnings.push(`Calage arrêté après ${maxEval} évaluations, avant convergence.`);
  if (ev.pairs < 3 * 365) warnings.push('Moins de trois ans de couples observés en calage : paramètres peu contraints.');
  return {
    params: rounded,
    objective: ev.objective,
    score: fin.score,
    metrics: fin.metrics!,
    start: cfg.start,
    end: cfg.end,
    warmupUsed: ev.warmupUsed,
    pairs: ev.pairs,
    evaluations: ev.evaluations(),
    runtimeMs: now() - t0,
    atBound,
    warnings,
  };
}

/** Partage d'une période en deux moitiés (calage, contrôle) de même longueur. */
export function splitPeriod(dates: string[], start: string, end: string) {
  const i0 = dates.indexOf(start);
  const i1 = dates.indexOf(end);
  if (i0 < 0 || i1 < 0 || i1 - i0 < 2) return null;
  const mid = i0 + Math.floor((i1 - i0 + 1) / 2);
  return { calibration: { start: dates[i0], end: dates[mid - 1] }, control: { start: dates[mid], end: dates[i1] } };
}
