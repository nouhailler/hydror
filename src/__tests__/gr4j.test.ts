/**
 * Tests du moteur GR4J et de l'ETP d'Oudin (V5, étape D).
 *
 * Références :
 *  - équations de Perrin, Michel et Andréassian (2003) : premier pas calculé
 *    à la main, ordonnées des hydrogrammes unitaires ;
 *  - invariants : conservation de la masse, régime permanent, tarissement,
 *    continuité de l'état ;
 *  - FAO-56 (Allen et al., 1998), exemple 8 : rayonnement extraterrestre.
 * Ces tests vérifient l'implémentation, pas la capacité du modèle à
 * représenter un bassin réel.
 */
import { describe, expect, it } from 'vitest';
import {
  checkGr4jParams,
  GR4J_MEDIAN_PARAMS,
  gr4jOrdinates,
  Gr4jError,
  Gr4jParams,
  m3sToMmPerDay,
  mmPerDayToM3s,
  runGr4j,
} from '../lib/models/gr4j';
import { dayOfYear, extraterrestrialRadiation, oudinPet, oudinSeries } from '../lib/models/oudin';
import { forcingGaps, parseForcingCsv, syntheticForcing } from '../lib/models/forcing';
import { simulateGr4j } from '../lib/models/simulation';

/** Générateur pseudo-aléatoire reproductible (LCG de Park–Miller). */
function rng(seed: number) {
  let s = seed % 2147483647;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Climat synthétique reproductible : pluies intermittentes, ETP saisonnière. */
function climate(n: number, seed = 7) {
  const r = rng(seed);
  const p = new Float64Array(n);
  const e = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    p[t] = r() < 0.45 ? -8 * Math.log(1 - r() * 0.999) : 0;
    e[t] = Math.max(0, 2.6 - 2.2 * Math.cos((2 * Math.PI * (t - 15)) / 365) + (r() - 0.5) * 0.6);
  }
  p[400] = 180; // épisode intense
  return { p, e };
}

describe('GR4J — hydrogrammes unitaires', () => {
  it('ordonnées pour X4 = 1,7 j (calcul à la main)', () => {
    const { uh1, uh2 } = gr4jOrdinates(1.7);
    expect(uh1).toHaveLength(2);
    expect(uh2).toHaveLength(4);
    expect(uh1[0]).toBeCloseTo(Math.pow(1 / 1.7, 2.5), 12);
    expect(uh2[0]).toBeCloseTo(0.5 * Math.pow(1 / 1.7, 2.5), 12);
    // t = 2 > X4 : SS2(2) = 1 − 0,5·(2 − 2/1,7)^2,5
    expect(uh2[0] + uh2[1]).toBeCloseTo(1 - 0.5 * Math.pow(2 - 2 / 1.7, 2.5), 12);
  });

  it.each([0.5, 1, 1.7, 2.208, 7.3, 19.6])('somme des ordonnées = 1 (X4 = %s)', (x4) => {
    const { uh1, uh2 } = gr4jOrdinates(x4);
    expect(uh1.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(uh2.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(uh1.length).toBe(Math.ceil(x4));
    expect(uh2.length).toBe(Math.ceil(2 * x4));
    for (const v of [...uh1, ...uh2]) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('GR4J — premier pas calculé à la main', () => {
  it('X = (350 ; 0 ; 90 ; 1,7), S0 = 0,3·X1, R0 = 0,5·X3, P = 20, E = 2', () => {
    // Pn = 18 ; Ps = X1(1 − (S/X1)²)tanh(Pn/X1) / (1 + S/X1·tanh(Pn/X1)) = 16,1171288…
    // Perc = S(1 − (1 + (4/9·S/X1)^4)^(−1/4)) = 0,0169361… ; Pr = Pn − Ps + Perc = 1,8998073…
    // Q9 = 0,9·HU1(1)·Pr ; Q1 = 0,1·HU2(1)·Pr ; R ← R + Q9 ; Qr = R(1 − (1 + (R/X3)^4)^(−1/4))
    const r = runGr4j({ x1: 350, x2: 0, x3: 90, x4: 1.7 }, [20], [2]);
    expect(r.s[0]).toBeCloseTo(121.10019273064503, 10);
    expect(r.qr[0]).toBeCloseTo(0.7106294599240317, 10);
    expect(r.qd[0]).toBeCloseTo(0.02520909448361552, 10);
    expect(r.q[0]).toBeCloseTo(0.7358385544076472, 10);
    expect(r.r[0]).toBeCloseTo(44.74313424078105, 10);
    expect(r.ae[0]).toBe(2);
  });

  it('jour sec : ETR = P + évaporation du réservoir, pas de pluie efficace hors percolation', () => {
    const r = runGr4j({ x1: 350, x2: 0, x3: 90, x4: 1.7 }, [1], [4]);
    const S0 = 105;
    const en = 3;
    const tws = Math.tanh(en / 350);
    const es = (S0 * (2 - S0 / 350) * tws) / (1 + (1 - S0 / 350) * tws);
    expect(r.ae[0]).toBeCloseTo(es + 1, 12);
  });
});

describe('GR4J — conservation de la masse', () => {
  const { p, e } = climate(3653);
  const sets: Gr4jParams[] = [
    GR4J_MEDIAN_PARAMS,
    { x1: 257.24, x2: 1.012, x3: 88.23, x4: 2.208 },
    { x1: 1200, x2: -5, x3: 20, x4: 0.5 },
    { x1: 100, x2: 3, x3: 300, x4: 7.3 },
    { x1: 600, x2: -2.5, x3: 50, x4: 19.6 },
  ];
  it.each(sets.map((s) => [JSON.stringify(s), s] as const))('bilan fermé sur 10 ans : %s', (_l, s) => {
    const r = runGr4j(s, p, e);
    const b = r.balance;
    expect(Math.abs(b.residual)).toBeLessThan(1e-8 * b.precipitation);
    for (let t = 0; t < p.length; t++) {
      expect(r.q[t]).toBeGreaterThanOrEqual(0);
      expect(r.s[t]).toBeGreaterThanOrEqual(0);
      expect(r.s[t]).toBeLessThanOrEqual(s.x1);
      expect(r.r[t]).toBeGreaterThanOrEqual(0);
      expect(r.ae[t]).toBeLessThanOrEqual(e[t] + 1e-12);
    }
    // Le signe de l'échange cumulé suit celui de X2
    if (s.x2 > 0) expect(b.exchange).toBeGreaterThan(0);
    if (s.x2 < 0) expect(b.exchange).toBeLessThan(0);
    if (s.x2 === 0) expect(b.exchange).toBe(0);
  });
});

describe('GR4J — comportements analytiques', () => {
  it('régime permanent : P constante, E = 0, X2 = 0 → Q tend vers P', () => {
    const n = 20000;
    const r = runGr4j({ x1: 300, x2: 0, x3: 80, x4: 2 }, new Float64Array(n).fill(3), new Float64Array(n));
    expect(r.q[n - 1]).toBeCloseTo(3, 3);
  });

  it('tarissement : sans pluie, le débit décroît après le passage des hydrogrammes unitaires', () => {
    const r = runGr4j({ x1: 350, x2: 0, x3: 90, x4: 1.7 }, new Float64Array(200), new Float64Array(200).fill(1), {
      s0Ratio: 0.8,
      r0Ratio: 0.8,
    });
    for (let t = 5; t < 200; t++) expect(r.q[t]).toBeLessThanOrEqual(r.q[t - 1] + 1e-12);
    expect(r.q[199]).toBeLessThan(r.q[0]);
  });

  it('continuité de l’état : deux demi-simulations = une simulation', () => {
    const { p, e } = climate(1000, 11);
    const par = { x1: 420, x2: -0.8, x3: 65, x4: 3.4 };
    const full = runGr4j(par, p, e);
    const a = runGr4j(par, p.subarray(0, 487), e.subarray(0, 487));
    const b = runGr4j(par, p.subarray(487), e.subarray(487), { state: a.finalState });
    for (let t = 0; t < 487; t++) expect(a.q[t]).toBe(full.q[t]);
    for (let t = 487; t < 1000; t++) expect(b.q[t - 487]).toBeCloseTo(full.q[t], 12);
  });

  it('une pluie isolée met environ X4 jours à atteindre son maximum de débit direct', () => {
    const n = 30;
    const p = new Float64Array(n);
    p[0] = 50;
    const r = runGr4j({ x1: 350, x2: 0, x3: 90, x4: 4 }, p, new Float64Array(n), { s0Ratio: 0.9 });
    let tmax = 0;
    for (let t = 1; t < n; t++) if (r.qd[t] > r.qd[tmax]) tmax = t;
    // HU2 culmine au voisinage de X4 (indice 3 ou 4 pour X4 = 4)
    expect(tmax).toBeGreaterThanOrEqual(3);
    expect(tmax).toBeLessThanOrEqual(4);
  });
});

describe('GR4J — refus explicites', () => {
  const par = GR4J_MEDIAN_PARAMS;
  it('entrées manquantes, négatives ou de longueurs différentes', () => {
    expect(() => runGr4j(par, [1, NaN], [1, 1])).toThrow(/Pluie manquante/);
    expect(() => runGr4j(par, [1, 1], [1, -1])).toThrow(/ETP manquante ou négative/);
    expect(() => runGr4j(par, [1, 1], [1])).toThrow(/longueurs différentes/);
    expect(() => runGr4j(par, [], [])).toThrow(Gr4jError);
  });
  it('paramètres hors domaine', () => {
    expect(() => checkGr4jParams({ ...par, x1: 0 })).toThrow(/X1/);
    expect(() => checkGr4jParams({ ...par, x3: -1 })).toThrow(/X3/);
    expect(() => checkGr4jParams({ ...par, x4: 0.2 })).toThrow(/X4/);
    expect(() => checkGr4jParams({ ...par, x2: NaN })).toThrow(/X2/);
  });
  it('avertissement hors des intervalles usuels, pas de refus', () => {
    expect(checkGr4jParams(par)).toEqual([]);
    expect(checkGr4jParams({ ...par, x1: 2000 })[0]).toMatch(/X1 = 2000 hors/);
  });
  it('état initial incompatible avec X4', () => {
    const a = runGr4j({ ...par, x4: 1.7 }, [1], [0]);
    expect(() => runGr4j({ ...par, x4: 5 }, [1], [0], { state: a.finalState })).toThrow(/incompatible/);
  });
});

describe('Conversion lame d’eau / débit', () => {
  it('86,4 mm/j sur 1 km² = 1 m³/s', () => {
    expect(mmPerDayToM3s(86.4, 1)).toBeCloseTo(1, 12);
    expect(m3sToMmPerDay(1, 1)).toBeCloseTo(86.4, 12);
    expect(m3sToMmPerDay(mmPerDayToM3s(3.2, 623), 623)).toBeCloseTo(3.2, 12);
  });
});

describe('ETP d’Oudin', () => {
  it('FAO-56 exemple 8 : 3 septembre, 20° S → Ra = 32,2 MJ m⁻² j⁻¹', () => {
    expect(dayOfYear('2025-09-03')).toBe(246);
    expect(extraterrestrialRadiation(-20, 246)).toBeCloseTo(32.2, 1);
  });
  it('formule : ETP = Ra/2,45 · (T + 5)/100, nulle si T ≤ −5 °C', () => {
    const ra = extraterrestrialRadiation(45, 172);
    expect(oudinPet(15, 45, 172)).toBeCloseTo((ra / 2.45) * 0.2, 12);
    expect(oudinPet(-5, 45, 172)).toBe(0);
    expect(oudinPet(-12, 45, 172)).toBe(0);
  });
  it('nuit polaire : Ra = 0, ETP = 0', () => {
    expect(extraterrestrialRadiation(80, 355)).toBe(0);
    expect(oudinPet(10, 80, 355)).toBe(0);
  });
  it('ordre de grandeur en France : ≈ 4 à 5 mm/j l’été, < 1 mm/j l’hiver', () => {
    const e = oudinSeries(['2024-07-15', '2024-01-15'], [22, 4], 44.6);
    expect(e[0]).toBeGreaterThan(4);
    expect(e[0]).toBeLessThan(5.5);
    expect(e[1]).toBeLessThan(1);
    expect(() => oudinSeries(['2024-01-01'], [1], 95)).toThrow(/Latitude/);
  });
  it('année bissextile : 31 décembre = jour 366', () => {
    expect(dayOfYear('2024-12-31')).toBe(366);
  });
});

describe('Forçages CSV', () => {
  const csv = ['# Pluie de bassin SAFRAN (exemple)', 'date;pluie (mm);etp (mm)', '2020-01-01;1,5;0,4', '2020-01-02;0;0,5', '2020-01-04;12;0,3', '2020-01-04;11;0,3', 'xx;1;1', '2020-01-05;;0,2'].join('\n');
  it('lecture, lacunes, doublons, virgule décimale, commentaires', () => {
    const f = parseForcingCsv(csv, { name: 'f.csv' });
    expect(f.dates).toEqual(['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04', '2020-01-05']);
    expect(f.p).toEqual([1.5, 0, null, null, null]);
    expect(f.e).toEqual([0.4, 0.5, null, null, 0.2]);
    expect(f.counts).toMatchObject({ days: 5, missingP: 3, missingE: 2, duplicates: 1, ignoredLines: 1 });
    expect(f.petMethod).toBe('importee');
    expect(f.notes[0]).toMatch(/SAFRAN/);
    expect(forcingGaps(f)).toEqual([{ start: '2020-01-03', end: '2020-01-05', days: 3 }]);
  });
  it('température seule : ETP d’Oudin, latitude obligatoire', () => {
    const t = 'date,precip,tmoy\n2021-07-01,0,20\n01/07/2021,0,20\n2021-07-02,3.2,21';
    expect(() => parseForcingCsv(t, { name: 't' })).toThrow(/latitude/);
    const f = parseForcingCsv(t, { name: 't', latitudeDeg: 45 });
    expect(f.petMethod).toBe('oudin');
    expect(f.counts.duplicates).toBe(1);
    expect(f.e[1]).toBeCloseTo(oudinPet(21, 45, dayOfYear('2021-07-02')), 12);
    expect(f.notes.join(' ')).toMatch(/Oudin/);
  });
  it('refus explicites', () => {
    expect(() => parseForcingCsv('', { name: 'x' })).toThrow(/vide/);
    expect(() => parseForcingCsv('jour;q\n2020-01-01;1', { name: 'x' })).toThrow(/pluie/);
    expect(() => parseForcingCsv('date;pluie\n2020-01-01;1', { name: 'x' })).toThrow(/ETP/);
    expect(() => parseForcingCsv('date;pluie;etp\n2020-01-01;-1;1', { name: 'x' })).toThrow(/négative/);
    expect(() => parseForcingCsv('date;pluie;etp\n2020-01-01;1500;1', { name: 'x' })).toThrow(/mm\/j/);
    expect(() => parseForcingCsv('date;pluie;t\n2020-01-01;1;280', { name: 'x', latitudeDeg: 45 })).toThrow(/°C/);
  });
  it('forçage synthétique : reproductible, sans lacune, marqué synthétique', () => {
    const a = syntheticForcing(45, 2);
    const b = syntheticForcing(45, 2);
    expect(a.p).toEqual(b.p);
    expect(a.source).toBe('synthetique');
    expect(a.counts.days).toBe(730); // 2018 et 2019
    expect(forcingGaps(a)).toEqual([]);
  });
});

describe('Simulation GR4J sur un bassin', () => {
  const f = syntheticForcing(44.6, 6);
  const params = GR4J_MEDIAN_PARAMS;
  it('mise en route, conversion, pointe, volume, bilan fermé', () => {
    const s = simulateGr4j(f, { params, areaKm2: 623, start: '2019-01-01', end: '2023-12-31' });
    expect(s.warmupUsed).toBe(365);
    expect(s.dates[0]).toBe('2019-01-01');
    expect(s.dates).toHaveLength(1826);
    expect(s.qM3s[10]).toBeCloseTo(mmPerDayToM3s(s.qMm[10], 623), 12);
    expect(s.peak.qM3s).toBe(Math.max(...s.qM3s));
    expect(s.volumeHm3).toBeCloseTo((s.qMm.reduce((a, b) => a + b, 0) * 623) / 1000, 6);
    expect(Math.abs(s.balance.residual)).toBeLessThan(1e-8 * s.balance.precipitation);
    // Restitution identique à la simulation complète tronquée
    const full = runGr4j(params, f.p.slice(0, 2191) as number[], f.e.slice(0, 2191) as number[]);
    expect(s.qMm[0]).toBe(full.q[365]);
    expect(s.warnings.join(' ')).toMatch(/synthétique/);
  });
  it('mise en route raccourcie au début des forçages, avertie', () => {
    const s = simulateGr4j(f, { params, areaKm2: 100, start: '2018-03-01', end: '2018-12-31' });
    expect(s.warmupUsed).toBe(59);
    expect(s.warnings.join(' ')).toMatch(/59 j seulement/);
  });
  it('lacune dans la période : refus ; dans la mise en route : raccourcie', () => {
    const g = { ...f, p: [...f.p] };
    g.p[400] = null;
    expect(() => simulateGr4j(g, { params, areaKm2: 100, start: '2019-01-01', end: '2019-12-31' })).toThrow(/Lacune de pluie ou d’ETP du 2019-02-05/);
    const s = simulateGr4j(g, { params, areaKm2: 100, start: '2019-06-01', end: '2019-12-31' });
    expect(s.dates[0]).toBe('2019-06-01');
    expect(s.warmupUsed).toBe(f.dates.indexOf('2019-06-01') - 401);
  });
  it('refus : période hors forçages, surface inconnue', () => {
    expect(() => simulateGr4j(f, { params, areaKm2: 100, start: '2010-01-01', end: '2019-12-31' })).toThrow(/hors des forçages/);
    expect(() => simulateGr4j(f, { params, areaKm2: 0, start: '2019-01-01', end: '2019-12-31' })).toThrow(/Surface/);
  });
});
