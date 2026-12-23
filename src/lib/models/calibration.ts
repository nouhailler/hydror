/**
 * Calage de GR4J sur un débit observé et contrôle sur une période
 * indépendante (test en deux périodes, Klemeš, 1986).
 *
 * Deux méthodes, toutes deux reproductibles :
 *
 * Méthode locale (défaut, `method: 'locale'`), déterministe :
 *  1. criblage d'une grille 3 × 3 × 3 × 3 de jeux de paramètres usuels ;
 *  2. recherche locale de Hooke et Jeeves (exploration par coordonnées et
 *     déplacements de motif, pas divisés par deux en l'absence
 *     d'amélioration) dans un espace transformé (ln X1, X2, ln X3, ln X4)
 *     borné ;
 *  3. affinage par le simplexe de Nelder et Mead, redémarré tant qu'il progresse.
 *
 * Méthode globale (`method: 'sceua'`) : SCE-UA (Duan et al., 1992, 1994),
 * population tirée dans tout le domaine borné du même espace transformé,
 * générateur pseudo-aléatoire à graine fixe (voir sceua.ts).
 *
 * Critère maximisé : KGE (défaut) ou NSE, sur les jours appariés de la
 * période de calage, après mise en route. Un optimum local n'est pas
 * garanti global ; plusieurs jeux peuvent donner des scores voisins
 * (équifinalité).
 */
import { CEMANEIGE_DEFAULT_PARAMS, CEMANEIGE_START_GRID, CemaNeigeGr4jParams, CemaNeigeParams, runCemaNeige } from './cemaneige';
import { Forcing } from './forcing';
import { Gr4jParams, mmPerDayToM3s, runGr4j } from './gr4j';
import { alignSeries, computeMetrics, DatedSeries, Metrics } from './metrics';
import { sceUa, SceUaStop } from './sceua';
import { runSnowOnForcing, simulateGr4j, SimulationError, SnowConfig } from './simulation';

export type Objective = 'kge' | 'nse';
export type CalibrationMethod = 'locale' | 'sceua';

/** Écart au meilleur score en deçà duquel un jeu évalué est dit « quasi optimal » */
export const NEAR_OPTIMAL_DELTA = 0.01;

type Key = keyof CemaNeigeGr4jParams;

/**
 * Bornes du calage (plus larges que les intervalles usuels). CNX1 couvre tout
 * son domaine ; CNX2 est borné à [0,1 ; 30] mm/°C/j, plus étroit qu'airGR
 * (≈ 0 à 110), pour écarter des fontes physiquement invraisemblables.
 */
export const CALIBRATION_BOUNDS: Record<Key, [number, number]> = {
  x1: [10, 5000],
  x2: [-10, 10],
  x3: [1, 2000],
  x4: [0.5, 20],
  cnx1: [0, 1],
  cnx2: [0.1, 30],
};

const GR4J_KEYS: Key[] = ['x1', 'x2', 'x3', 'x4'];
const SNOW_KEYS: Key[] = ['cnx1', 'cnx2'];
const LOG: Record<Key, boolean> = { x1: true, x2: false, x3: true, x4: true, cnx1: false, cnx2: true };
const toT = (k: Key, v: number) => (LOG[k] ? Math.log(v) : v);
const fromT = (k: Key, t: number) => (LOG[k] ? Math.exp(t) : t);
const clampT = (k: Key, t: number) => {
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
  /** Méthode de recherche (défaut : locale) */
  method?: CalibrationMethod;
  /** Défaut : 1 500 évaluations (GR4J), 2 500 avec le module neige ; SCE-UA : 10 000 et 20 000 */
  maxEvaluations?: number;
  /** SCE-UA : graine du générateur (défaut : 1) */
  seed?: number;
  /** SCE-UA : nombre de complexes (défaut : nombre de paramètres) */
  complexes?: number;
  /** Module neige : CNX1 et CNX2 sont calés avec X1 à X4 (les paramètres fournis ne servent pas) */
  snow?: SnowConfig;
}

export interface CalibrationResult {
  params: Gr4jParams;
  /** Paramètres CemaNeige calés (si module neige) */
  snowParams?: CemaNeigeParams;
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
  atBound: Key[];
  warnings: string[];
  method: CalibrationMethod;
  /** SCE-UA : graine, complexes, brassages et motif d'arrêt */
  search?: { seed: number; complexes: number; loops: number; stop: SceUaStop };
  /**
   * Jeux quasi optimaux parmi ceux que la recherche a évalués (score à moins de
   * `delta` du meilleur) : nombre et étendue de chaque paramètre. Indicateur
   * d'équifinalité, pas un échantillonnage de l'incertitude : les jeux évalués
   * se concentrent là où l'algorithme a cherché.
   */
  nearOptimal: NearOptimal;
}

export interface NearOptimal {
  delta: number;
  count: number;
  ranges: Partial<Record<Key, [number, number]>>;
}

/** Prépare l'évaluation rapide d'un jeu de paramètres sur une période. */
export function makeEvaluator(f: Forcing, obs: DatedSeries, cfg: CalibrationConfig) {
  // Contrôles (lacunes, période, mise en route) délégués à la simulation de référence
  const ref = simulateGr4j(f, { params: { x1: 350, x2: 0, x3: 90, x4: 1.7 }, ...cfg, snow: cfg.snow ? { ...cfg.snow, params: CEMANEIGE_DEFAULT_PARAMS } : undefined });
  const al = alignSeries({ dates: ref.dates, values: ref.qM3s }, obs);
  const check = computeMetrics(al);
  if (!check.ok) throw new SimulationError(`Comparaison impossible sur ${cfg.start} → ${cfg.end} : ${check.reason}`);
  const i0 = f.dates.indexOf(cfg.start);
  const i1 = f.dates.indexOf(cfg.end);
  const w0 = i0 - ref.warmupUsed;
  const p = f.p.slice(w0, i1 + 1) as number[];
  const e = f.e.slice(w0, i1 + 1) as number[];
  const off = ref.warmupUsed;
  // Module neige : bandes et seuil de fonte préparés une fois, seule la routine est relancée
  const sn = cfg.snow ? runSnowOnForcing(f, w0, i1, { ...cfg.snow, params: CEMANEIGE_DEFAULT_PARAMS }) : null;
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
  const evaluate = (par: Gr4jParams, snowPar?: CemaNeigeParams): { score: number; metrics: Metrics | null } => {
    evaluations++;
    const pIn = sn ? runCemaNeige(snowPar ?? CEMANEIGE_DEFAULT_PARAMS, sn.layers, { meanAnSolidPrecip: sn.masp }).pliqAndMelt : p;
    const r = runGr4j(par, pIn, e, { s0Ratio: cfg.s0Ratio, r0Ratio: cfg.r0Ratio });
    const s = idx.map((i) => mmPerDayToM3s(r.q[i], cfg.areaKm2));
    const m = computeMetrics({ obs: o, sim: s }, 1);
    if (!m.ok) return { score: -Infinity, metrics: null };
    return { score: objective === 'kge' ? m.metrics.kge : m.metrics.nse, metrics: m.metrics };
  };
  return { evaluate, warmupUsed: ref.warmupUsed, pairs: o.length, evaluations: () => evaluations, objective, snow: !!sn };
}

export function calibrateGr4j(f: Forcing, obs: DatedSeries, cfg: CalibrationConfig, now: () => number = () => performance.now()): CalibrationResult {
  const t0 = now();
  const ev0 = makeEvaluator(f, obs, cfg);
  const method: CalibrationMethod = cfg.method ?? 'locale';
  const maxEval = cfg.maxEvaluations ?? (method === 'sceua' ? (ev0.snow ? 20000 : 10000) : ev0.snow ? 2500 : 1500);
  const KEYS: Key[] = ev0.snow ? [...GR4J_KEYS, ...SNOW_KEYS] : GR4J_KEYS;
  const nK = KEYS.length;
  // Chaque jeu évalué est conservé (score fini) pour l'indicateur d'équifinalité
  const tried: { v: number[]; s: number }[] = [];
  const ev = {
    ...ev0,
    evaluate: (par: Gr4jParams, snowPar?: CemaNeigeParams) => {
      const r = ev0.evaluate(par, snowPar);
      if (Number.isFinite(r.score)) {
        const all = { ...par, ...(snowPar ?? {}) } as CemaNeigeGr4jParams;
        tried.push({ v: KEYS.map((k) => all[k]), s: r.score });
      }
      return r;
    },
  };
  type T = Record<Key, number>;
  const fromVec = (t: T): Gr4jParams => ({ x1: fromT('x1', t.x1), x2: t.x2, x3: fromT('x3', t.x3), x4: fromT('x4', t.x4) });
  const snowVec = (t: T): CemaNeigeParams | undefined => (ev.snow ? { cnx1: t.cnx1, cnx2: fromT('cnx2', t.cnx2) } : undefined);
  const score = (t: T) => ev.evaluate(fromVec(t), snowVec(t)).score;
  const vec = (t: T) => KEYS.map((k) => t[k]);
  const unvec = (v: number[]): T => {
    const t = {} as T;
    KEYS.forEach((k, i) => (t[k] = clampT(k, v[i])));
    return t;
  };
  let base: T;
  let search: CalibrationResult['search'];
  if (method === 'sceua') {
    const seed = cfg.seed ?? 1;
    const complexes = cfg.complexes ?? nK;
    const r = sceUa((v) => -score(unvec(v)), {
      lower: KEYS.map((k) => toT(k, CALIBRATION_BOUNDS[k][0])),
      upper: KEYS.map((k) => toT(k, CALIBRATION_BOUNDS[k][1])),
      complexes,
      seed,
      maxEvaluations: maxEval,
    });
    base = unvec(r.x);
    search = { seed, complexes, loops: r.loops, stop: r.stop };
  } else base = localSearch();

  function localSearch(): T {
    // 1. Criblage (GR4J), neige au jeu de départ ; puis jeux de départ d'airGR pour CNX1 × CNX2
    let best: Gr4jParams = { x1: 350, x2: 0, x3: 90, x4: 1.7 };
    let bestSnow: CemaNeigeParams = { ...CEMANEIGE_DEFAULT_PARAMS };
    let bestScore = -Infinity;
    for (const x1 of GRID.x1)
      for (const x2 of GRID.x2)
        for (const x3 of GRID.x3)
          for (const x4 of GRID.x4) {
            const s = ev.evaluate({ x1, x2, x3, x4 }, ev.snow ? bestSnow : undefined).score;
            if (s > bestScore) {
              bestScore = s;
              best = { x1, x2, x3, x4 };
            }
          }
    if (ev.snow)
      for (const cnx1 of CEMANEIGE_START_GRID.cnx1)
        for (const cnx2 of CEMANEIGE_START_GRID.cnx2) {
          const s = ev.evaluate(best, { cnx1, cnx2 }).score;
          if (s > bestScore) {
            bestScore = s;
            bestSnow = { cnx1, cnx2 };
          }
        }

    // 2. Recherche locale de Hooke et Jeeves (1961) : exploration par coordonnées,
    //    puis déplacement « de motif » dans la direction qui a amélioré le critère.
    const step = { x1: 0.4, x2: 0.8, x3: 0.4, x4: 0.25, cnx1: 0.2, cnx2: 0.4 } as T;
    const minStep = { x1: 0.001, x2: 0.002, x3: 0.001, x4: 0.001, cnx1: 0.0005, cnx2: 0.001 } as T;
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
    let base = { x1: toT('x1', best.x1), x2: best.x2, x3: toT('x3', best.x3), x4: toT('x4', best.x4) } as T;
    if (ev.snow) {
      base.cnx1 = bestSnow.cnx1;
      base.cnx2 = toT('cnx2', bestSnow.cnx2);
    }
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
    const negScore = (v: number[]) => -score(unvec(v));
    const SIZE: Record<Key, number> = { x1: 0.15, x2: 0.3, x3: 0.15, x4: 0.08, cnx1: 0.1, cnx2: 0.3 };
    for (let restart = 0; restart < 6 && ev.evaluations() < maxEval; restart++) {
      const before = bestScore;
      const x0 = vec(base);
      const size = KEYS.map((k) => SIZE[k]);
      // CNX1 sur sa borne haute (1) : sommet décalé vers l'intérieur (GR4J : inchangé)
      const shift = (k: Key, v: number, d: number) => (k === 'cnx1' && v + d > CALIBRATION_BOUNDS.cnx1[1] ? v - d : v + d);
      let simplex = [x0, ...KEYS.map((k, i) => x0.map((v, j) => (j === i ? shift(k, v, size[i]) : v)))].map((v) => ({ v, f: negScore(v) }));
      for (let it = 0; it < 400 && ev.evaluations() < maxEval; it++) {
        simplex.sort((a, b) => a.f - b.f);
        if (Math.abs(simplex[nK].f - simplex[0].f) < 1e-11) break;
        const c = KEYS.map((_, j) => simplex.slice(0, nK).reduce((a, p) => a + p.v[j], 0) / nK);
        const w = simplex[nK];
        const at = (k: number) => c.map((cj, j) => cj + k * (w.v[j] - cj));
        const r = at(-1);
        const fr = negScore(r);
        if (fr < simplex[0].f) {
          const e = at(-2);
          const fe = negScore(e);
          simplex[nK] = fe < fr ? { v: e, f: fe } : { v: r, f: fr };
        } else if (fr < simplex[nK - 1].f) {
          simplex[nK] = { v: r, f: fr };
        } else {
          const k = fr < w.f ? at(-0.5) : at(0.5);
          const fk = negScore(k);
          if (fk < Math.min(fr, w.f)) simplex[nK] = { v: k, f: fk };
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
    return base;
  }
  const final = fromVec(base);
  const rounded: Gr4jParams = {
    x1: Number(final.x1.toPrecision(5)),
    x2: Number(final.x2.toPrecision(4)),
    x3: Number(final.x3.toPrecision(5)),
    x4: Number(final.x4.toPrecision(4)),
  };
  const sv = snowVec(base);
  const roundedSnow = sv ? { cnx1: Number(sv.cnx1.toPrecision(4)), cnx2: Number(sv.cnx2.toPrecision(4)) } : undefined;
  const fin = ev.evaluate(rounded, roundedSnow);
  const all = { ...rounded, ...(roundedSnow ?? {}) } as CemaNeigeGr4jParams;
  const atBound = KEYS.filter((k) => {
    const [lo, hi] = CALIBRATION_BOUNDS[k];
    const v = all[k];
    // CNX1 (échelle linéaire) : butée à 0,01 près
    return Math.abs(toT(k, v) - toT(k, lo)) < 0.01 || Math.abs(toT(k, v) - toT(k, hi)) < 0.01;
  });
  const warnings: string[] = [];
  if (atBound.length) warnings.push(`Paramètre(s) en butée des bornes de calage : ${atBound.map((k) => k.toUpperCase()).join(', ')}. Le modèle compense probablement un défaut des données (pluie, surface) ou de structure.`);
  if (method === 'sceua' ? search?.stop === 'evaluations' : ev.evaluations() >= maxEval) warnings.push(`Calage arrêté après ${maxEval} évaluations, avant convergence.`);
  if (ev.pairs < 3 * 365) warnings.push('Moins de trois ans de couples observés en calage : paramètres peu contraints.');
  return {
    params: rounded,
    ...(roundedSnow ? { snowParams: roundedSnow } : {}),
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
    method,
    ...(search ? { search } : {}),
    nearOptimal: nearOptimal(tried, KEYS, fin.score),
  };
}

/** Jeux évalués à moins de NEAR_OPTIMAL_DELTA du meilleur score, et étendue de leurs paramètres. */
function nearOptimal(tried: { v: number[]; s: number }[], keys: Key[], bestScore: number): NearOptimal {
  let top = bestScore;
  for (const t of tried) if (t.s > top) top = t.s;
  const near = tried.filter((t) => t.s >= top - NEAR_OPTIMAL_DELTA);
  const ranges: NearOptimal['ranges'] = {};
  keys.forEach((k, i) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const t of near) {
      if (t.v[i] < lo) lo = t.v[i];
      if (t.v[i] > hi) hi = t.v[i];
    }
    if (near.length) ranges[k] = [lo, hi];
  });
  return { delta: NEAR_OPTIMAL_DELTA, count: near.length, ranges };
}

/** Partage d'une période en deux moitiés (calage, contrôle) de même longueur. */
export function splitPeriod(dates: string[], start: string, end: string) {
  const i0 = dates.indexOf(start);
  const i1 = dates.indexOf(end);
  if (i0 < 0 || i1 < 0 || i1 - i0 < 2) return null;
  const mid = i0 + Math.floor((i1 - i0 + 1) / 2);
  return { calibration: { start: dates[i0], end: dates[mid - 1] }, control: { start: dates[mid], end: dates[i1] } };
}
