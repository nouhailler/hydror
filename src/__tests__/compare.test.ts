/**
 * Tests de la comparaison observé / simulé, du calage et de la sensibilité
 * (V5, étape E). Valeurs attendues calculées à la main ou par construction
 * (observations générées par GR4J avec des paramètres connus). Ces tests
 * vérifient les calculs, pas la qualité du modèle sur un bassin réel.
 */
import { describe, expect, it } from 'vitest';
import { alignSeries, annualPeaks, computeMetrics, MIN_PAIRS, seasonalBenchmarkNse, volumesAndRegime } from '../lib/models/metrics';
import { calibrateGr4j, splitPeriod } from '../lib/models/calibration';
import { sensitivityGr4j } from '../lib/models/sensitivity';
import { syntheticForcing } from '../lib/models/forcing';
import { simulateGr4j } from '../lib/models/simulation';

const ok = (r: ReturnType<typeof computeMetrics>) => {
  if (!r.ok) throw new Error(r.reason);
  return r.metrics;
};

describe('Indicateurs', () => {
  it('exemple calculé à la main : obs (1, 2, 3, 4), sim (2, 2, 4, 4)', () => {
    const m = ok(computeMetrics({ obs: [1, 2, 3, 4], sim: [2, 2, 4, 4] }, 1));
    // Σ(s−o)² = 2 ; Σ(o−ō)² = 5
    expect(m.nse).toBeCloseTo(0.6, 12);
    expect(m.rmse).toBeCloseTo(Math.sqrt(0.5), 12);
    expect(m.mae).toBeCloseTo(0.5, 12);
    expect(m.bias).toBeCloseTo(0.5, 12);
    expect(m.pbias).toBeCloseTo(20, 12);
    // r = cov/(σo σs) : σo = √1,25, σs = 1, cov = 1 → r = 0,894427 ; α = 0,894427 ; β = 1,2
    expect(m.r).toBeCloseTo(1 / Math.sqrt(1.25), 12);
    expect(m.alpha).toBeCloseTo(1 / Math.sqrt(1.25), 12);
    expect(m.beta).toBeCloseTo(1.2, 12);
    const r = 1 / Math.sqrt(1.25);
    expect(m.kge).toBeCloseTo(1 - Math.sqrt((r - 1) ** 2 + (r - 1) ** 2 + 0.04), 12);
  });

  it('simulation parfaite : NSE = KGE = 1, erreurs nulles', () => {
    const o = Array.from({ length: 400 }, (_, i) => 5 + Math.sin(i / 20));
    const m = ok(computeMetrics({ obs: o, sim: [...o] }));
    expect(m.nse).toBe(1);
    expect(m.kge).toBeCloseTo(1, 12);
    expect(m.rmse).toBe(0);
    expect(m.pbias).toBe(0);
  });

  it('moyenne observée prédite : NSE = 0 ; débit × 1,1 : KGE = 1 − √0,02, PBIAS = +10 %', () => {
    const o = Array.from({ length: 400 }, (_, i) => 5 + Math.sin(i / 20));
    const mean = o.reduce((a, b) => a + b, 0) / o.length;
    expect(ok(computeMetrics({ obs: o, sim: o.map(() => mean) })).nse).toBeCloseTo(0, 12);
    const m = ok(computeMetrics({ obs: o, sim: o.map((v) => v * 1.1) }));
    expect(m.kge).toBeCloseTo(1 - Math.sqrt(0.02), 10);
    expect(m.pbias).toBeCloseTo(10, 10);
  });

  it('conditions minimales : refus motivés', () => {
    const r1 = computeMetrics({ obs: [1, 2], sim: [1, 2] });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.reason).toMatch(new RegExp(`au moins ${MIN_PAIRS}`));
    const o = Array.from({ length: 400 }, (_, i) => 1 + (i % 7));
    const r2 = computeMetrics({ obs: o, sim: o, coverage: 0.5 });
    expect(!r2.ok && r2.reason).toMatch(/50 %/);
    const r3 = computeMetrics({ obs: new Array(400).fill(3), sim: new Array(400).fill(3) });
    expect(!r3.ok && r3.reason).toMatch(/constant/);
  });
});

describe('Alignement et compléments', () => {
  it('appariement par date, lacunes exclues, aucune interpolation', () => {
    const a = alignSeries(
      { dates: ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04'], values: [1, 2, null, 4] },
      { dates: ['2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05'], values: [20, 30, null, 50] },
    );
    expect(a.dates).toEqual(['2020-01-02']);
    expect(a.obs).toEqual([20]);
    expect(a.sim).toEqual([2]);
    expect(a.days).toBe(4);
    expect(a.missingObs).toBe(3);
    expect(a.coverage).toBe(0.25);
  });

  it('référence « régime moyen » : années identiques → NSE = 1', () => {
    const dates: string[] = [];
    const obs: number[] = [];
    for (const y of [2019, 2021]) {
      for (let d = 0; d < 365; d++) {
        dates.push(new Date(Date.UTC(y, 0, 1 + d)).toISOString().slice(0, 10));
        obs.push(10 + 5 * Math.sin((2 * Math.PI * d) / 365));
      }
    }
    expect(seasonalBenchmarkNse({ dates, obs })).toBeCloseTo(1, 12);
  });

  it('pointes annuelles : écart relatif et décalage', () => {
    const dates = Array.from({ length: 365 }, (_, d) => new Date(Date.UTC(2021, 0, 1 + d)).toISOString().slice(0, 10));
    const obs = dates.map(() => 1);
    const sim = dates.map(() => 1);
    obs[40] = 10;
    sim[42] = 8;
    const pk = annualPeaks({ dates, obs, sim });
    expect(pk).toHaveLength(1);
    expect(pk[0].relErr).toBeCloseTo(-0.2, 12);
    expect(pk[0].lagDays).toBe(2);
    expect(annualPeaks({ dates: dates.slice(0, 100), obs, sim })).toHaveLength(0);
  });

  it('volumes : 1 m³/s pendant un jour = 0,0864 hm³ ; régime mensuel', () => {
    const v = volumesAndRegime({ dates: ['2020-01-01', '2020-02-01'], obs: [1, 3], sim: [2, 3] });
    expect(v.volumeObsHm3).toBeCloseTo(0.3456, 12);
    expect(v.volumeRatio).toBeCloseTo(5 / 4, 12);
    expect(v.monthly[0]).toEqual({ month: 1, obs: 1, sim: 2, days: 1 });
    expect(v.monthly[2].obs).toBeNull();
  });
});

describe('Calage (observations générées avec des paramètres connus)', () => {
  const f = syntheticForcing(47, 12, 2010, 3);
  const truth = { x1: 480, x2: -0.7, x3: 65, x4: 2.4 };
  const area = 250;
  const sim = simulateGr4j(f, { params: truth, areaKm2: area, start: '2011-01-01', end: '2021-12-31' });
  const obs = { dates: sim.dates, values: sim.qM3s.map((q, i) => (i % 13 === 5 ? null : q)) };
  const split = splitPeriod(f.dates, '2011-01-01', '2021-12-31')!;

  it('découpage en deux périodes de même longueur', () => {
    expect(split.calibration.start).toBe('2011-01-01');
    expect(split.control.end).toBe('2021-12-31');
    const n1 = f.dates.indexOf(split.calibration.end) - f.dates.indexOf(split.calibration.start) + 1;
    const n2 = f.dates.indexOf(split.control.end) - f.dates.indexOf(split.control.start) + 1;
    expect(Math.abs(n1 - n2)).toBeLessThanOrEqual(1);
  });

  it('retrouve les paramètres et un KGE ≈ 1 en calage comme en contrôle', () => {
    const c = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration });
    expect(c.score).toBeGreaterThan(0.995);
    expect(c.params.x1 / truth.x1).toBeGreaterThan(0.9);
    expect(c.params.x1 / truth.x1).toBeLessThan(1.1);
    expect(Math.abs(c.params.x2 - truth.x2)).toBeLessThan(0.15);
    expect(c.params.x3 / truth.x3).toBeGreaterThan(0.9);
    expect(c.params.x3 / truth.x3).toBeLessThan(1.1);
    expect(c.params.x4 / truth.x4).toBeGreaterThan(0.95);
    expect(c.params.x4 / truth.x4).toBeLessThan(1.05);
    expect(c.atBound).toEqual([]);
    // Contrôle sur la seconde moitié, avec les paramètres calés
    const s2 = simulateGr4j(f, { params: c.params, areaKm2: area, ...split.control });
    const m2 = computeMetrics(alignSeries({ dates: s2.dates, values: s2.qM3s }, obs));
    expect(m2.ok && m2.metrics.kge).toBeGreaterThan(0.99);
    // Reproductible
    expect(calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration }).params).toEqual(c.params);
  });

  it('critère NSE disponible', () => {
    const c = calibrateGr4j(f, obs, { areaKm2: area, ...split.calibration, objective: 'nse' });
    expect(c.objective).toBe('nse');
    expect(c.metrics.nse).toBeGreaterThan(0.99);
  });

  it('refus : observations insuffisantes', () => {
    const few = { dates: obs.dates.slice(0, 100), values: obs.values.slice(0, 100) };
    expect(() => calibrateGr4j(f, few, { areaKm2: area, ...split.calibration })).toThrow(/Comparaison impossible/);
  });
});

describe('Sensibilité locale', () => {
  const f = syntheticForcing(47, 6, 2018, 9);
  const cfg = { params: { x1: 350, x2: 0, x3: 90, x4: 1.7 }, areaKm2: 300, start: '2019-01-01', end: '2023-12-31' };
  it('ligne de référence, sept facteurs, sens de variation attendus', () => {
    const r = sensitivityGr4j(f, cfg, null);
    const ref = simulateGr4j(f, cfg);
    expect(r.base.peakM3s).toBe(ref.peak.qM3s);
    expect(r.rows.map((x) => x.id)).toEqual(['x1', 'x3', 'x4', 'x2', 'init', 'p', 'e']);
    expect(r.evaluations).toBe(15);
    const row = (id: string) => r.rows.find((x) => x.id === id)!;
    // Plus de pluie → plus de volume ; plus d'ETP → moins ; X2 > 0 (apport) → plus ; X1 plus grand → moins
    expect(row('p').high.volumeHm3).toBeGreaterThan(r.base.volumeHm3);
    expect(row('e').high.volumeHm3).toBeLessThan(r.base.volumeHm3);
    expect(row('x2').high.volumeHm3).toBeGreaterThan(r.base.volumeHm3);
    expect(row('x1').high.volumeHm3).toBeLessThan(r.base.volumeHm3);
    // X4 plus grand → pointe journalière atténuée
    expect(row('x4').high.peakM3s).toBeLessThan(r.base.peakM3s);
    expect(r.base.kge).toBeNull();
  });
  it('conditions initiales : effet atténué par la mise en route', () => {
    const withWarm = sensitivityGr4j(f, cfg, null).rows.find((x) => x.id === 'init')!;
    const noWarm = sensitivityGr4j(f, { ...cfg, warmupDays: 0 }, null).rows.find((x) => x.id === 'init')!;
    const spread = (r: typeof withWarm) => Math.abs(r.high.volumeHm3 - r.low.volumeHm3);
    expect(spread(noWarm)).toBeGreaterThan(5 * spread(withWarm));
  });
  it('avec un débit observé : KGE et NSE de chaque variante', () => {
    const s = simulateGr4j(f, cfg);
    const r = sensitivityGr4j(f, cfg, { dates: s.dates, values: s.qM3s });
    expect(r.base.kge).toBeCloseTo(1, 10);
    expect(r.rows[0].low.kge).toBeLessThan(1);
  });
});
