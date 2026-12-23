/**
 * Module neige CemaNeige (V6.4) : bandes d'altitude, extrapolation, routine
 * de neige, couplage à GR4J dans la simulation et le calage. Le recoupement
 * numérique avec airGR est dans cemaneigeAirgr.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { calibrateGr4j } from '../lib/models/calibration';
import {
  CEMANEIGE_DEFAULT_PARAMS,
  CemaNeigeError,
  GRAD_T_MEAN,
  hypsoFromElevations,
  layerElevations,
  leapDayIndex,
  meanAnnualSolidPrecip,
  runCemaNeige,
  snowLayers,
} from '../lib/models/cemaneige';
import { syntheticForcing } from '../lib/models/forcing';
import { simulateGr4j, SimulationError } from '../lib/models/simulation';

const HYPSO = Array.from({ length: 101 }, (_, k) => 1000 + 20 * k); // 1 000 à 3 000 m, linéaire (synthétique)
const PARAMS = { x1: 350, x2: 0, x3: 90, x4: 1.7 };

describe('CemaNeige — bandes d’altitude', () => {
  it('courbe hypsométrique : 101 quantiles (minimum, centiles, maximum)', () => {
    const z = Array.from({ length: 1001 }, (_, i) => i); // 0 à 1 000 m
    const h = hypsoFromElevations(z);
    expect(h.length).toBe(101);
    expect(h[0]).toBe(0);
    expect(h[50]).toBe(500);
    expect(h[100]).toBe(1000);
    expect(() => hypsoFromElevations([NaN, 3])).toThrow(CemaNeigeError);
  });

  it('altitudes des bandes selon l’algorithme d’airGR (5, 3, 1 et 10 bandes)', () => {
    // 5 bandes de 20 centiles : 11e, 31e, 51e, 71e, 91e valeurs (indices R)
    expect(layerElevations(HYPSO, 5)).toEqual([1200, 1600, 2000, 2400, 2800]);
    // 3 bandes de 34, 33, 33 centiles : 18e, 51e, 84e valeurs
    expect(layerElevations(HYPSO, 3)).toEqual([1340, 2000, 2660]);
    expect(layerElevations(HYPSO, 1)).toEqual([2000]);
    expect(layerElevations(HYPSO, 10)[0]).toBe(1100);
    expect(() => layerElevations(HYPSO.slice(1), 5)).toThrow(CemaNeigeError);
    expect(() => layerElevations(HYPSO, 0)).toThrow(CemaNeigeError);
  });

  it('pluie : moyenne des bandes = pluie d’entrée ; température : gradient de Valéry', () => {
    const dates = ['2001-01-01', '2001-07-15', '2004-02-29'];
    const L = snowLayers(dates, [10, 0, 4], [0, 15, -2], { hypso: HYPSO, nLayers: 5 });
    for (let i = 0; i < 3; i++) {
      const m = L.p.reduce((a, p) => a + p[i], 0) / 5;
      expect(m).toBeCloseTo([10, 0, 4][i], 12);
    }
    // Plus haut : plus de pluie, plus froid
    expect(L.p[4][0]).toBeGreaterThan(L.p[0][0]);
    expect(L.t[0][0]).toBeCloseTo(0 + ((2000 - 1200) * GRAD_T_MEAN[0]) / 100, 12);
    expect(L.t[4][1]).toBeCloseTo(15 + ((2000 - 2800) * GRAD_T_MEAN[leapDayIndex('2001-07-15')]) / 100, 12);
    expect(leapDayIndex('2004-02-29')).toBe(59);
    expect(leapDayIndex('2001-03-01')).toBe(60);
    expect(leapDayIndex('2001-12-31')).toBe(365);
    expect(GRAD_T_MEAN.length).toBe(366);
  });

  it('fraction solide USACE : 1 sous −1 °C, 0 au-dessus de 3 °C, linéaire entre', () => {
    const L = snowLayers(['2001-01-01', '2001-01-02', '2001-01-03', '2001-01-04'], [1, 1, 1, 1], [-5, 1, 3, 10], { hypso: null });
    expect(Array.from(L.fracSolid[0])).toEqual([1, 0.5, 0, 0]);
  });

  it('refus : température ou pluie manquante', () => {
    expect(() => snowLayers(['2001-01-01'], [1], [NaN], { hypso: null })).toThrow(/Température manquante/);
    expect(() => snowLayers(['2001-01-01'], [-1], [0], { hypso: null })).toThrow(/Pluie/);
  });
});

describe('CemaNeige — routine de neige', () => {
  it('climat chaud (T > 3 °C) : aucune neige, GR4J reçoit la pluie inchangée', () => {
    const f = syntheticForcing(45, 3);
    const warm = { ...f, t: f.t!.map((t) => Math.max(t as number, 5) + 10) };
    const a = simulateGr4j(warm, { params: PARAMS, areaKm2: 100, start: '2019-01-01', end: '2020-12-31' });
    const b = simulateGr4j(warm, { params: PARAMS, areaKm2: 100, start: '2019-01-01', end: '2020-12-31', snow: { params: CEMANEIGE_DEFAULT_PARAMS, hypso: null } });
    expect(b.model).toBe('CemaNeige-GR4J');
    expect(b.snow!.solidFraction).toBe(0);
    expect(Math.max(...b.snow!.snowPack)).toBe(0);
    expect(b.qMm).toEqual(a.qMm);
  });

  it('accumulation puis fonte : la neige retarde l’écoulement, la masse est conservée', () => {
    // 30 j de neige à −10 °C puis 60 j de redoux à +5 °C sans pluie
    const n = 90;
    const dates = Array.from({ length: n }, (_, i) => new Date(Date.UTC(2001, 0, 1 + i)).toISOString().slice(0, 10));
    const p = dates.map((_, i) => (i < 30 ? 5 : 0));
    const t = dates.map((_, i) => (i < 30 ? -10 : 5));
    const L = snowLayers(dates, p, t, { hypso: null });
    const r = runCemaNeige({ cnx1: 0.5, cnx2: 3 }, L);
    expect(r.snowPack[29]).toBeCloseTo(150, 9);
    expect(r.melt.slice(0, 30).every((m) => m === 0)).toBe(true);
    const melted = r.melt.reduce((a, b) => a + b, 0);
    expect(melted + r.snowPack[n - 1]).toBeCloseTo(150, 9);
    // Fonte ralentie sous le seuil (vitesse minimale 10 %) : il reste un peu de neige, en baisse continue
    expect(r.snowPack[n - 1]).toBeLessThan(0.05 * 150);
    for (let i = 31; i < n; i++) expect(r.snowPack[i]).toBeLessThanOrEqual(r.snowPack[i - 1]);
    // Seuil de fonte : 0,9 × précipitation solide annuelle moyenne
    expect(r.gThreshold[0]).toBeCloseTo(0.9 * meanAnnualSolidPrecip(L), 12);
  });

  it('CNX1 = 1 : état thermique figé à 0, fonte dès que T > 0', () => {
    const L = snowLayers(['2001-01-01', '2001-01-02'], [10, 0], [-5, 2], { hypso: null });
    const r = runCemaNeige({ cnx1: 1, cnx2: 2 }, L, { meanAnSolidPrecip: 100 });
    // G = 10 ; Gseuil = 90 ; fonte potentielle 4 ; fonte = (0,9·10/90 + 0,1)·4 = 0,8
    expect(r.melt[1]).toBeCloseTo(0.8, 12);
    expect(r.state.etg[0]).toBe(0);
    expect(() => runCemaNeige({ cnx1: 1.5, cnx2: 2 }, L)).toThrow(CemaNeigeError);
  });
});

describe('CemaNeige-GR4J — simulation et calage', () => {
  const cold = (() => {
    const f = syntheticForcing(45, 8, 2012);
    return { ...f, t: f.t!.map((t) => (t as number) - 8) };
  })();
  const snow = { params: { cnx1: 0.3, cnx2: 4 }, hypso: HYPSO, nLayers: 5 };

  it('bilan fermé avec le stock de neige, part solide et sorties de neige restituées', () => {
    const s = simulateGr4j(cold, { params: PARAMS, areaKm2: 250, start: '2014-01-01', end: '2019-12-31', snow });
    expect(Math.abs(s.balance.residual)).toBeLessThan(1e-8);
    expect(s.snow!.nLayers).toBe(5);
    expect(s.snow!.zLayers).toEqual([1200, 1600, 2000, 2400, 2800]);
    expect(s.snow!.solidFraction).toBeGreaterThan(0.2);
    expect(s.snow!.snowPack.length).toBe(s.dates.length);
    expect(s.config.snow!.params).toEqual(snow.params);
    // Sans courbe hypsométrique : avertissement explicite
    const one = simulateGr4j(cold, { params: PARAMS, areaKm2: 250, start: '2014-01-01', end: '2019-12-31', snow: { params: snow.params, hypso: null } });
    expect(one.warnings.join(' ')).toMatch(/une seule bande/);
  });

  it('refus : module neige sans température, ou température lacunaire dans la période', () => {
    const noT = { ...cold, t: undefined };
    expect(() => simulateGr4j(noT, { params: PARAMS, areaKm2: 250, start: '2014-01-01', end: '2015-12-31', snow })).toThrow(SimulationError);
    const gap = { ...cold, t: [...cold.t!] };
    gap.t[cold.dates.indexOf('2015-02-10')] = null;
    expect(() => simulateGr4j(gap, { params: PARAMS, areaKm2: 250, start: '2014-01-01', end: '2015-12-31', snow })).toThrow(/ou de température du 2015-02-10/);
  });

  it('calage à 6 paramètres : retrouve un débit produit par des paramètres connus', () => {
    const truth = { x1: 420, x2: -0.8, x3: 110, x4: 2.1 };
    const truthSnow = { cnx1: 0.35, cnx2: 5.5 };
    const full = simulateGr4j(cold, { params: truth, areaKm2: 250, start: '2013-01-01', end: '2019-12-31', snow: { ...snow, params: truthSnow } });
    const obs = { dates: full.dates, values: full.qM3s };
    const cal = calibrateGr4j(cold, obs, { areaKm2: 250, start: '2013-01-01', end: '2019-12-31', snow: { ...snow, params: CEMANEIGE_DEFAULT_PARAMS } });
    expect(cal.score).toBeGreaterThan(0.995);
    expect(cal.snowParams).toBeDefined();
    expect(cal.snowParams!.cnx2).toBeGreaterThan(3);
    expect(cal.snowParams!.cnx2).toBeLessThan(9);
  });
});

describe('CemaNeige-GR4J — sensibilité, scénarios et export', () => {
  const cold = (() => {
    const f = syntheticForcing(45, 8, 2012);
    return { ...f, t: f.t!.map((t) => (t as number) - 8) };
  })();
  const snow = { params: { cnx1: 0.3, cnx2: 4 }, hypso: HYPSO, nLayers: 5 };
  const cfg = { params: PARAMS, areaKm2: 250, start: '2014-01-01', end: '2016-12-31', snow };

  it('sensibilité : lignes CNX1, CNX2 et température ± 1 °C ; absentes sans neige', async () => {
    const { sensitivityGr4j } = await import('../lib/models/sensitivity');
    const r = sensitivityGr4j(cold, cfg, null);
    const ids = r.rows.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['cnx1', 'cnx2', 't']));
    const t = r.rows.find((x) => x.id === 't')!;
    // Plus chaud : moins de neige stockée en fin de période, et un volume écoulé différent
    expect(t.high.volumeHm3).not.toBe(t.low.volumeHm3);
    const g = sensitivityGr4j(cold, { ...cfg, snow: undefined }, null);
    expect(g.rows.map((x) => x.id)).not.toContain('cnx1');
    expect(g.rows.map((x) => x.id)).not.toContain('t');
  });

  it('scénario avec neige : configuration conservée, recalcul identique, validation au relecture', async () => {
    const { createScenario, runScenario, sanitizeScenarios } = await import('../lib/models/scenarios');
    const sc = createScenario(cold, { name: 'neige', note: '', origin: 'saisi', config: { ...cfg, areaSource: 'mnt', warmupDays: 365, s0Ratio: 0.3, r0Ratio: 0.5 }, inputs: { pFactor: 1, eFactor: 1 } });
    const a = runScenario(cold, sc);
    const b = simulateGr4j(cold, { ...cfg, warmupDays: 365, s0Ratio: 0.3, r0Ratio: 0.5 });
    expect(a.model).toBe('CemaNeige-GR4J');
    expect(a.qM3s).toEqual(b.qM3s);
    expect(sanitizeScenarios([sc]).length).toBe(1);
    const broken = { ...sc, config: { ...sc.config, snow: { ...sc.config.snow!, params: { cnx1: 'x' } } } };
    expect(sanitizeScenarios([broken]).length).toBe(0);
  });

  it('export CSV : en-tête du modèle neige et colonnes neige ; sans neige, colonnes inchangées', async () => {
    const { buildGr4jCsv } = await import('../lib/export');
    const { BASINS } = await import('../data/basins');
    const s = simulateGr4j(cold, cfg);
    const csv = buildGr4jCsv(BASINS[0], s);
    expect(csv).toMatch(/CemaNeige \(Valéry et al\., 2014\) \+ GR4J/);
    expect(csv).toMatch(/CNX1=0\.3 ; CNX2=4 mm\/°C\/j ; 5 bande\(s\) à 1200, 1600, 2000, 2400, 2800 m/);
    expect(csv).toMatch(/date[;,]precipitation_mm[;,]etp_mm[;,]debit_simule_mm[;,]debit_simule_m3s[;,]neige_tombee_mm[;,]fonte_mm[;,]stock_neige_mm/);
    const plain = buildGr4jCsv(BASINS[0], simulateGr4j(cold, { ...cfg, snow: undefined }));
    expect(plain).toMatch(/date[;,]pluie_mm[;,]etp_mm[;,]debit_simule_mm[;,]debit_simule_m3s\r?\n/);
    expect(plain).not.toMatch(/neige/);
  });
});
