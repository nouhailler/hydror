/**
 * Tests de l'optimiseur global SCE-UA (V6.5) et du calage GR4J qui l'utilise.
 * Fonctions d'essai classiques dont le minimum global est connu (Duan et al.,
 * 1992, les utilisent pour la même vérification) ; observations générées par
 * GR4J avec des paramètres connus. Ces tests vérifient l'algorithme, pas la
 * qualité du modèle sur un bassin réel.
 */
import { describe, expect, it } from 'vitest';
import { mulberry32, sceUa } from '../lib/models/sceua';
import { calibrateGr4j, CALIBRATION_BOUNDS, NEAR_OPTIMAL_DELTA, splitPeriod } from '../lib/models/calibration';
import { syntheticForcing } from '../lib/models/forcing';
import { simulateGr4j } from '../lib/models/simulation';

/** Goldstein-Price : minimum global 3 en (0, −1), trois minimums locaux. */
const goldsteinPrice = ([x, y]: number[]) =>
  (1 + (x + y + 1) ** 2 * (19 - 14 * x + 3 * x * x - 14 * y + 6 * x * y + 3 * y * y)) *
  (30 + (2 * x - 3 * y) ** 2 * (18 - 32 * x + 12 * x * x + 48 * y - 36 * x * y + 27 * y * y));

/** Rastrigin (dimension n) : minimum global 0 en l'origine, entouré de minimums locaux réguliers. */
const rastrigin = (x: number[]) => 10 * x.length + x.reduce((s, v) => s + v * v - 10 * Math.cos(2 * Math.PI * v), 0);

/** Hartmann à 6 dimensions : minimum global −3,32237 sur [0, 1]⁶. */
const H6A = [
  [10, 3, 17, 3.5, 1.7, 8],
  [0.05, 10, 17, 0.1, 8, 14],
  [3, 3.5, 1.7, 10, 17, 8],
  [17, 8, 0.05, 10, 0.1, 14],
];
const H6P = [
  [0.1312, 0.1696, 0.5569, 0.0124, 0.8283, 0.5886],
  [0.2329, 0.4135, 0.8307, 0.3736, 0.1004, 0.9991],
  [0.2348, 0.1451, 0.3522, 0.2883, 0.3047, 0.665],
  [0.4047, 0.8828, 0.8732, 0.5743, 0.1091, 0.0381],
];
const H6C = [1, 1.2, 3, 3.2];
const hartmann6 = (x: number[]) => -H6C.reduce((s, c, i) => s + c * Math.exp(-H6A[i].reduce((t, a, j) => t + a * (x[j] - H6P[i][j]) ** 2, 0)), 0);

describe('SCE-UA — fonctions d’essai', () => {
  it('générateur reproductible et uniforme sur [0, 1[', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 10000 }, () => a());
    expect(Array.from({ length: 10000 }, () => b())).toEqual(xs);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    expect(xs.reduce((s, v) => s + v, 0) / xs.length).toBeCloseTo(0.5, 1);
  });

  it('Goldstein-Price : minimum global 3 en (0, −1), quelle que soit la graine', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = sceUa(goldsteinPrice, { lower: [-2, -2], upper: [2, 2], seed });
      expect(r.f).toBeCloseTo(3, 3);
      expect(r.x[0]).toBeCloseTo(0, 2);
      expect(r.x[1]).toBeCloseTo(-1, 2);
      expect(r.stop).not.toBe('evaluations');
    }
  });

  it('Rastrigin en dimension 2 (une centaine de minimums locaux) : minimum global trouvé pour au moins 18 graines sur 20', () => {
    let found = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = sceUa(rastrigin, { lower: [-5.12, -5.12], upper: [5.12, 5.12], complexes: 4, seed });
      if (r.f < 1e-3 && r.x.every((v) => Math.abs(v) < 0.01)) found++;
    }
    expect(found).toBeGreaterThanOrEqual(18);
  });

  it('Hartmann à 6 dimensions : minimum global −3,32237', () => {
    const r = sceUa(hartmann6, { lower: Array(6).fill(0), upper: Array(6).fill(1), seed: 3 });
    expect(r.f).toBeCloseTo(-3.32237, 4);
  });

  it('reproductible avec une graine, différent avec une autre ; bornes et plafond respectés', () => {
    const seen: number[][] = [];
    const fn = (x: number[]) => {
      seen.push(x);
      return rastrigin(x);
    };
    const o = { lower: [-5.12, -1], upper: [5.12, 3] };
    const a = sceUa(fn, { ...o, seed: 11 });
    expect(sceUa(rastrigin, { ...o, seed: 11 })).toEqual(a);
    expect(sceUa(rastrigin, { ...o, seed: 12 }).history).not.toEqual(a.history);
    seen.forEach((x) => {
      expect(x[0]).toBeGreaterThanOrEqual(-5.12);
      expect(x[0]).toBeLessThanOrEqual(5.12);
      expect(x[1]).toBeGreaterThanOrEqual(-1);
      expect(x[1]).toBeLessThanOrEqual(3);
    });
    // Meilleure valeur jamais dégradée d'un brassage à l'autre
    a.history.forEach((h, i) => i > 0 && expect(h).toBeLessThanOrEqual(a.history[i - 1]));
    const capped = sceUa(rastrigin, { ...o, seed: 11, maxEvaluations: 100 });
    expect(capped.evaluations).toBeLessThanOrEqual(100);
    expect(capped.stop).toBe('evaluations');
  });

  it('valeurs non finies classées en dernier ; bornes invalides refusées', () => {
    const r = sceUa((x) => (x[0] < 0 ? NaN : (x[0] - 1) ** 2), { lower: [-3], upper: [3], seed: 2 });
    expect(r.x[0]).toBeCloseTo(1, 3);
    expect(() => sceUa(rastrigin, { lower: [1], upper: [1] })).toThrow(/bornes invalides/);
  });
});

describe('Calage SCE-UA de GR4J (observations générées avec des paramètres connus)', () => {
  const f = syntheticForcing(47, 12, 2010, 3);
  const truth = { x1: 480, x2: -0.7, x3: 65, x4: 2.4 };
  const area = 250;
  const sim = simulateGr4j(f, { params: truth, areaKm2: area, start: '2011-01-01', end: '2021-12-31' });
  const obs = { dates: sim.dates, values: sim.qM3s.map((q, i) => (i % 13 === 5 ? null : q)) };
  const split = splitPeriod(f.dates, '2011-01-01', '2021-12-31')!;
  const c = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration, method: 'sceua' });

  it('retrouve les paramètres sans point de départ, KGE ≈ 1', () => {
    expect(c.method).toBe('sceua');
    expect(c.search).toMatchObject({ seed: 1, complexes: 4 });
    expect(c.search!.loops).toBeGreaterThan(3);
    expect(c.score).toBeGreaterThan(0.999);
    expect(c.params.x1 / truth.x1).toBeGreaterThan(0.97);
    expect(c.params.x1 / truth.x1).toBeLessThan(1.03);
    expect(Math.abs(c.params.x2 - truth.x2)).toBeLessThan(0.05);
    expect(c.params.x3 / truth.x3).toBeGreaterThan(0.97);
    expect(c.params.x3 / truth.x3).toBeLessThan(1.03);
    expect(c.params.x4 / truth.x4).toBeGreaterThan(0.98);
    expect(c.params.x4 / truth.x4).toBeLessThan(1.02);
    expect(c.atBound).toEqual([]);
    expect(c.warnings).toEqual([]);
  });

  it('reproductible à graine égale ; même optimum avec une autre graine', () => {
    expect(calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration, method: 'sceua' }).params).toEqual(c.params);
    const c2 = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration, method: 'sceua', seed: 2 });
    expect(c2.search!.seed).toBe(2);
    expect(Math.abs(c2.score - c.score)).toBeLessThan(1e-3);
    expect(c2.params.x4 / c.params.x4).toBeCloseTo(1, 1);
  });

  it('jeux quasi optimaux : étendues dans les bornes, contenant l’optimum', () => {
    const n = c.nearOptimal;
    expect(n.delta).toBe(NEAR_OPTIMAL_DELTA);
    expect(n.count).toBeGreaterThan(10);
    for (const k of ['x1', 'x2', 'x3', 'x4'] as const) {
      const [lo, hi] = n.ranges[k]!;
      expect(lo).toBeGreaterThanOrEqual(CALIBRATION_BOUNDS[k][0]);
      expect(hi).toBeLessThanOrEqual(CALIBRATION_BOUNDS[k][1]);
      expect(lo).toBeLessThanOrEqual(c.params[k] * 1.0001);
      expect(hi).toBeGreaterThanOrEqual(c.params[k] * 0.9999);
    }
    expect(n.ranges.cnx1).toBeUndefined();
  });

  it('la méthode locale reste la méthode par défaut et renseigne aussi les jeux quasi optimaux', () => {
    const l = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration });
    expect(l.method).toBe('locale');
    expect(l.search).toBeUndefined();
    expect(l.nearOptimal.count).toBeGreaterThan(0);
  });

  it('plafond d’évaluations atteint : avertissement explicite', () => {
    const r = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration, method: 'sceua', maxEvaluations: 200 });
    expect(r.evaluations).toBeLessThanOrEqual(201);
    expect(r.search!.stop).toBe('evaluations');
    expect(r.warnings.join(' ')).toMatch(/avant convergence/);
  });
});
