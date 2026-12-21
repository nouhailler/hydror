/**
 * Scénarios GR4J (V5, étape F) : création, duplication, compatibilité avec
 * le forçage, recalcul, comparaison et exports. Les valeurs attendues sont
 * obtenues par construction (même calcul que simulateGr4j).
 */
import { describe, expect, it } from 'vitest';
import { syntheticForcing } from '../lib/models/forcing';
import { simulateGr4j } from '../lib/models/simulation';
import {
  compareScenarios,
  createScenario,
  duplicateScenario,
  forcingFingerprint,
  MAX_SCENARIOS,
  runScenario,
  sanitizeScenarios,
  scenarioCompatibility,
  ScenarioError,
} from '../lib/models/scenarios';
import { buildScenariosCsv, buildScenariosJson } from '../lib/export';
import { BASINS } from '../data/basins';

const f = syntheticForcing(47, 6, 2018, 9);
const config = { params: { x1: 350, x2: 0, x3: 90, x4: 1.7 }, areaKm2: 300, areaSource: 'mnt' as const, start: '2019-01-01', end: '2023-12-31', warmupDays: 365, s0Ratio: 0.3, r0Ratio: 0.5 };
const make = (name: string, over: Partial<{ pFactor: number; eFactor: number; x2: number; start: string }> = {}) =>
  createScenario(f, {
    name,
    note: '',
    origin: 'saisi',
    config: { ...config, params: { ...config.params, x2: over.x2 ?? 0 }, start: over.start ?? config.start },
    inputs: { pFactor: over.pFactor ?? 1, eFactor: over.eFactor ?? 1 },
  });

describe('Scénarios : création et identité', () => {
  it('empreinte du forçage stable, sensible à une seule valeur modifiée', () => {
    expect(forcingFingerprint(f)).toBe(forcingFingerprint({ ...f }));
    const p = [...f.p];
    p[100] = (p[100] ?? 0) + 0.1;
    expect(forcingFingerprint({ ...f, p })).not.toBe(forcingFingerprint(f));
  });
  it('refus motivés : nom vide, facteur hors de [0,5 ; 1,5]', () => {
    expect(() => make('  ')).toThrow(ScenarioError);
    expect(() => make('a', { pFactor: 2 })).toThrow(/pluie/);
    expect(() => make('a', { eFactor: Number.NaN })).toThrow(/ETP/);
  });
  it('la configuration est copiée (pas de référence partagée)', () => {
    const params = { ...config.params };
    const s = createScenario(f, { name: 'x', note: '', origin: 'saisi', config: { ...config, params }, inputs: { pFactor: 1, eFactor: 1 } });
    params.x1 = 1;
    expect(s.config.params.x1).toBe(350);
    expect(s.forcing).toEqual({ name: f.name, source: 'synthetique', fingerprint: forcingFingerprint(f), days: f.dates.length });
  });
  it('duplication : nouvel identifiant, nom suffixé sans collision', () => {
    const a = make('Base');
    const b = duplicateScenario(a, ['Base']);
    expect(b.id).not.toBe(a.id);
    expect(b.name).toBe('Base (copie)');
    expect(b.origin).toBe('duplique');
    expect(duplicateScenario(b, ['Base', 'Base (copie)']).name).toBe('Base (copie 2)');
    b.config.params.x1 = 1;
    expect(a.config.params.x1).toBe(350);
  });
});

describe('Scénarios : recalcul et comparaison', () => {
  it('facteurs 1 : résultat identique à la simulation directe', () => {
    const s = runScenario(f, make('Base'));
    const d = simulateGr4j(f, config);
    expect(s.qM3s).toEqual(d.qM3s);
  });
  it('facteur pluie : identique à une simulation sur la pluie multipliée', () => {
    const s = runScenario(f, make('P+10', { pFactor: 1.1 }));
    const d = simulateGr4j({ ...f, p: f.p.map((v) => (v === null ? null : v * 1.1)) }, config);
    expect(s.qM3s).toEqual(d.qM3s);
    expect(s.volumeHm3).toBeGreaterThan(runScenario(f, make('Base')).volumeHm3);
  });
  it('forçage différent : non recalculable, motif donné, aucune simulation', () => {
    const other = syntheticForcing(47, 6, 2018, 10);
    const s = make('Base');
    const c = scenarioCompatibility(s, forcingFingerprint(other));
    expect(c.ok).toBe(false);
    expect(() => runScenario(other, s)).toThrow(/autre forçage/);
    const out = compareScenarios(other, [s], null);
    expect(out[0].simulation).toBeNull();
    expect(out[0].error).toMatch(/autre forçage/);
  });
  it('comparaison avec un débit observé : KGE = 1 pour le scénario qui l’a produit', () => {
    const base = make('Base');
    const sim = runScenario(f, base);
    const obs = { dates: sim.dates, values: sim.qM3s };
    const out = compareScenarios(f, [base, make('X2+1', { x2: 1 })], obs);
    expect(out[0].kge).toBeCloseTo(1, 10);
    expect(out[0].pbias).toBeCloseTo(0, 10);
    expect(out[1].kge!).toBeLessThan(1);
    expect(out[1].simulation!.volumeHm3).toBeGreaterThan(out[0].simulation!.volumeHm3);
  });
  it('période trop courte pour les indicateurs : motif, pas de valeur', () => {
    const sh = make('Court', { start: '2023-06-01' });
    const sim = runScenario(f, sh);
    const out = compareScenarios(f, [sh], { dates: sim.dates, values: sim.qM3s });
    expect(out[0].kge).toBeNull();
    expect(out[0].metricsReason).toMatch(/au moins 365/);
  });
});

describe('Scénarios : stockage et exports', () => {
  it('relecture défensive : entrées invalides ignorées, nombre plafonné', () => {
    const good = make('Base');
    const bad = [{ ...good, config: { ...good.config, params: { ...good.config.params, x1: 'a' } } }, null, 3, { id: 'x' }];
    expect(sanitizeScenarios([good, ...bad])).toEqual([good]);
    expect(sanitizeScenarios({})).toEqual([]);
    expect(sanitizeScenarios(new Array(MAX_SCENARIOS + 5).fill(good))).toHaveLength(MAX_SCENARIOS);
  });
  it('CSV : une colonne par scénario calculé, dates réunies, cases vides hors période', () => {
    const a = make('Base');
    const b = make('Court', { start: '2023-01-01', pFactor: 0.9 });
    const out = compareScenarios(f, [a, b], null);
    const csv = buildScenariosCsv(BASINS[0], out).replace('\uFEFF', '');
    const lines = csv.split('\n');
    expect(lines.some((l) => l.startsWith('# scenario_2;') && /hypothèse : pluie × 0.9/.test(l))).toBe(true);
    const header = lines.find((l) => l.startsWith('date;'))!;
    expect(header).toBe('date;scenario_1_m3s;scenario_2_m3s');
    const first = lines[lines.indexOf(header) + 1].split(';');
    expect(first[0]).toBe('2019-01-01');
    expect(first[2]).toBe('');
    expect(lines.length - lines.indexOf(header) - 1).toBe(out[0].simulation!.dates.length);
  });
  it('JSON : statut des entrées (données / hypothèse) et résultats calculés', () => {
    const a = make('Base');
    const b = make('ETP-10', { eFactor: 0.9 });
    const doc = buildScenariosJson(BASINS[0], [a, b], compareScenarios(f, [a, b], null));
    expect(doc.format).toBe('hydror-scenarios-gr4j');
    expect(doc.scenarios.map((s) => s.statutEntrees)).toEqual(['donnees', 'hypothese']);
    expect(doc.compared.map((c) => c.statut)).toEqual(['calculee', 'calculee']);
    expect(doc.compared[1].volumeHm3!).toBeGreaterThan(doc.compared[0].volumeHm3!);
  });
});

describe('Export puis réimport', () => {
  it('le CSV d’une simulation GR4J se relit comme forçage (pluie, ETP) et redonne la même simulation', async () => {
    const { buildGr4jCsv } = await import('../lib/export');
    const { parseForcingCsv } = await import('../lib/models/forcing');
    const sim = simulateGr4j(f, { ...config, warmupDays: 0 });
    const csv = buildGr4jCsv(BASINS[0], sim);
    const g = parseForcingCsv(csv, { name: 'reimport.csv' });
    expect(g.dates).toEqual(sim.dates);
    expect(g.counts.missingP + g.counts.missingE).toBe(0);
    g.p.forEach((v, i) => expect(v!).toBeCloseTo(sim.p[i], 4));
    const again = simulateGr4j(g, { ...config, warmupDays: 0, start: g.dates[0], end: g.dates[g.dates.length - 1] });
    const rel = Math.max(...again.qM3s.map((q, i) => Math.abs(q - sim.qM3s[i]) / Math.max(1e-9, sim.qM3s[i])));
    expect(rel).toBeLessThan(1e-4);
  });
});
