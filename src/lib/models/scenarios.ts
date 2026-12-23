/**
 * Scénarios GR4J (V5.6) : jeux de configuration nommés et figés, que l'on
 * peut enregistrer, dupliquer, recharger, comparer et exporter.
 *
 * Un scénario ne stocke pas de résultat : il est recalculé sur le forçage
 * courant, à condition que ce forçage soit celui avec lequel il a été créé
 * (empreinte identique). Sinon, il est déclaré non recalculable plutôt que
 * rejoué silencieusement sur d'autres données.
 *
 * Les facteurs appliqués à la pluie ou à l'ETP sont des hypothèses de
 * l'utilisateur (« et si la pluie était 10 % plus forte ? ») : ce ne sont ni
 * des projections climatiques ni des probabilités.
 */
import { Forcing } from './forcing';
import { Gr4jParams } from './gr4j';
import { alignSeries, computeMetrics, DatedSeries } from './metrics';
import { Gr4jSimulation, simulateGr4j, SnowConfig } from './simulation';

export const MAX_SCENARIOS = 30;
export const MAX_COMPARED = 4;

export interface Gr4jScenario {
  id: string;
  name: string;
  createdAt: string;
  origin: 'saisi' | 'cale' | 'duplique';
  note: string;
  config: {
    params: Gr4jParams;
    areaKm2: number;
    areaSource: 'mnt' | 'publiee';
    start: string;
    end: string;
    warmupDays: number;
    s0Ratio: number;
    r0Ratio: number;
    /** Module neige CemaNeige (V6.4) ; absent : précipitations supposées liquides */
    snow?: SnowConfig;
  };
  /** Facteurs multiplicatifs appliqués aux entrées (1 = données telles quelles) */
  inputs: { pFactor: number; eFactor: number };
  forcing: { name: string; source: Forcing['source']; fingerprint: string; days: number };
}

export class ScenarioError extends Error {}

/** Empreinte FNV-1a 32 bits des dates et valeurs du forçage (détection d'un changement de données, pas une signature). */
export function forcingFingerprint(f: Pick<Forcing, 'dates' | 'p' | 'e'>): string {
  let h = 0x811c9dc5;
  const add = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  for (let i = 0; i < f.dates.length; i++) add(`${f.dates[i]}|${f.p[i] ?? '-'}|${f.e[i] ?? '-'};`);
  return `${f.dates.length}-${(h >>> 0).toString(16).padStart(8, '0')}`;
}

const checkFactor = (v: number, what: string) => {
  if (!Number.isFinite(v) || v < 0.5 || v > 1.5) throw new ScenarioError(`Facteur ${what} hors de [0,5 ; 1,5] : ${v}.`);
};

export function createScenario(
  f: Forcing,
  s: Omit<Gr4jScenario, 'id' | 'createdAt' | 'forcing'> & { id?: string; createdAt?: string },
  fingerprint = forcingFingerprint(f),
): Gr4jScenario {
  const name = s.name.trim();
  if (!name) throw new ScenarioError('Nom du scénario vide.');
  if (name.length > 80) throw new ScenarioError('Nom du scénario trop long (80 caractères au plus).');
  checkFactor(s.inputs.pFactor, 'pluie');
  checkFactor(s.inputs.eFactor, 'ETP');
  return {
    ...s,
    name,
    id: s.id ?? `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: s.createdAt ?? new Date().toISOString(),
    config: { ...s.config, params: { ...s.config.params } },
    inputs: { ...s.inputs },
    forcing: { name: f.name, source: f.source, fingerprint, days: f.dates.length },
  };
}

/** Copie modifiable d'un scénario (nouvel identifiant, nom suffixé). */
export function duplicateScenario(s: Gr4jScenario, existingNames: string[]): Gr4jScenario {
  let n = 2;
  const base = s.name.replace(/ \(copie(?: \d+)?\)$/, '');
  let name = `${base} (copie)`;
  while (existingNames.includes(name)) name = `${base} (copie ${n++})`;
  return {
    ...s,
    id: `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: new Date().toISOString(),
    origin: 'duplique',
    config: { ...s.config, params: { ...s.config.params } },
    inputs: { ...s.inputs },
  };
}

/** Le scénario peut-il être recalculé sur ce forçage ? */
export function scenarioCompatibility(s: Gr4jScenario, fingerprint: string | null): { ok: true; reason?: undefined } | { ok: false; reason: string } {
  if (!fingerprint) return { ok: false, reason: 'Aucun forçage chargé.' };
  if (s.forcing.fingerprint !== fingerprint) {
    return { ok: false, reason: `Créé avec un autre forçage (« ${s.forcing.name} », ${s.forcing.days} jours) : recharger ce forçage pour le recalculer.` };
  }
  return { ok: true };
}

const scaled = (f: Forcing, k: { pFactor: number; eFactor: number }): Forcing =>
  k.pFactor === 1 && k.eFactor === 1
    ? f
    : { ...f, p: k.pFactor === 1 ? f.p : f.p.map((v) => (v === null ? null : v * k.pFactor)), e: k.eFactor === 1 ? f.e : f.e.map((v) => (v === null ? null : v * k.eFactor)) };

export function runScenario(f: Forcing, s: Gr4jScenario): Gr4jSimulation {
  const c = scenarioCompatibility(s, forcingFingerprint(f));
  if (!c.ok) throw new ScenarioError(c.reason);
  return simulateGr4j(scaled(f, s.inputs), { ...s.config });
}

export interface ScenarioOutcome {
  scenario: Gr4jScenario;
  simulation: Gr4jSimulation | null;
  error: string | null;
  /** Indicateurs contre le débit observé, si fourni et suffisant */
  kge: number | null;
  nse: number | null;
  pbias: number | null;
  metricsReason: string | null;
}

export function compareScenarios(f: Forcing, list: Gr4jScenario[], obs: DatedSeries | null): ScenarioOutcome[] {
  const fp = forcingFingerprint(f);
  return list.map((scenario) => {
    const c = scenarioCompatibility(scenario, fp);
    if (!c.ok) return { scenario, simulation: null, error: c.reason, kge: null, nse: null, pbias: null, metricsReason: null };
    try {
      const simulation = simulateGr4j(scaled(f, scenario.inputs), { ...scenario.config });
      let kge: number | null = null;
      let nse: number | null = null;
      let pbias: number | null = null;
      let metricsReason: string | null = null;
      if (obs) {
        const m = computeMetrics(alignSeries({ dates: simulation.dates, values: simulation.qM3s }, obs));
        if (m.ok) ({ kge, nse, pbias } = m.metrics);
        else metricsReason = m.reason;
      }
      return { scenario, simulation, error: null, kge, nse, pbias, metricsReason };
    } catch (e) {
      return { scenario, simulation: null, error: (e as Error).message, kge: null, nse: null, pbias: null, metricsReason: null };
    }
  });
}

/** Relecture défensive des scénarios stockés (format inconnu ou altéré → ignoré). */
export function sanitizeScenarios(raw: unknown): Gr4jScenario[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  return raw
    .filter(
      (s): s is Gr4jScenario =>
        !!s &&
        typeof s.id === 'string' &&
        typeof s.name === 'string' &&
        !!s.config &&
        !!s.config.params &&
        ['x1', 'x2', 'x3', 'x4'].every((k) => num(s.config.params[k])) &&
        num(s.config.areaKm2) &&
        typeof s.config.start === 'string' &&
        typeof s.config.end === 'string' &&
        (!s.config.snow || (!!s.config.snow.params && num(s.config.snow.params.cnx1) && num(s.config.snow.params.cnx2))) &&
        !!s.inputs &&
        num(s.inputs.pFactor) &&
        num(s.inputs.eFactor) &&
        !!s.forcing &&
        typeof s.forcing.fingerprint === 'string',
    )
    .slice(0, MAX_SCENARIOS);
}
