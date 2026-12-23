/**
 * Sensibilité locale « un facteur à la fois » d'une simulation GR4J.
 *
 * Elle mesure l'effet d'une variation contrôlée d'un paramètre, de l'état
 * initial ou d'une donnée d'entrée sur la pointe, le volume et, si un débit
 * observé est fourni, les indicateurs. Ce n'est PAS une analyse
 * d'incertitude : aucune loi de probabilité n'est supposée, les variations
 * sont des choix de l'utilisateur et les interactions entre facteurs ne
 * sont pas explorées.
 */
import { Forcing } from './forcing';
import { Gr4jParams } from './gr4j';
import { alignSeries, computeMetrics, DatedSeries } from './metrics';
import { Gr4jRunConfig, simulateGr4j } from './simulation';

export type SensitivityGroup = 'parametre' | 'etat-initial' | 'entree';

export interface SensitivityOutcome {
  label: string;
  peakM3s: number;
  volumeHm3: number;
  kge: number | null;
  nse: number | null;
}

export interface SensitivityRow {
  id: string;
  group: SensitivityGroup;
  label: string;
  low: SensitivityOutcome;
  high: SensitivityOutcome;
}

export interface SensitivityResult {
  base: SensitivityOutcome;
  rows: SensitivityRow[];
  /** Variation relative (%) appliquée aux paramètres multiplicatifs et aux entrées */
  relStep: number;
  /** Variation absolue (mm/j) appliquée à X2 */
  x2Step: number;
  evaluations: number;
}

export const SENSITIVITY_GROUP_LABEL: Record<SensitivityGroup, string> = {
  parametre: 'Paramètres du modèle',
  'etat-initial': 'Conditions initiales',
  entree: 'Données d’entrée',
};

export function sensitivityGr4j(f: Forcing, cfg: Gr4jRunConfig, obs: DatedSeries | null, relStep = 0.2, x2Step = 1): SensitivityResult {
  let evaluations = 0;
  const run = (label: string, c: Gr4jRunConfig, forcing: Forcing = f): SensitivityOutcome => {
    evaluations++;
    const s = simulateGr4j(forcing, c);
    let kge: number | null = null;
    let nse: number | null = null;
    if (obs) {
      const m = computeMetrics(alignSeries({ dates: s.dates, values: s.qM3s }, obs));
      if (m.ok) {
        kge = m.metrics.kge;
        nse = m.metrics.nse;
      }
    }
    return { label, peakM3s: s.peak.qM3s, volumeHm3: s.volumeHm3, kge, nse };
  };
  const base = run('Référence', cfg);
  const pct = Math.round(relStep * 100);
  const withP = (k: keyof Gr4jParams, v: number): Gr4jRunConfig => ({ ...cfg, params: { ...cfg.params, [k]: v } });
  const rows: SensitivityRow[] = [];
  for (const k of ['x1', 'x3', 'x4'] as const) {
    const v = cfg.params[k];
    const lo = k === 'x4' ? Math.max(0.5, v * (1 - relStep)) : v * (1 - relStep);
    rows.push({
      id: k,
      group: 'parametre',
      label: `${k.toUpperCase()} ± ${pct} %`,
      low: run(`${k.toUpperCase()} = ${lo.toPrecision(3)}`, withP(k, lo)),
      high: run(`${k.toUpperCase()} = ${(v * (1 + relStep)).toPrecision(3)}`, withP(k, v * (1 + relStep))),
    });
  }
  rows.push({
    id: 'x2',
    group: 'parametre',
    label: `X2 ± ${x2Step} mm/j`,
    low: run(`X2 = ${cfg.params.x2 - x2Step}`, withP('x2', cfg.params.x2 - x2Step)),
    high: run(`X2 = ${cfg.params.x2 + x2Step}`, withP('x2', cfg.params.x2 + x2Step)),
  });
  if (cfg.snow) {
    // Module neige : CNX1 (borné à [0, 1]) et CNX2, même variation relative
    const sn = cfg.snow;
    const withS = (k: 'cnx1' | 'cnx2', v: number): Gr4jRunConfig => ({ ...cfg, snow: { ...sn, params: { ...sn.params, [k]: v } } });
    for (const k of ['cnx1', 'cnx2'] as const) {
      const v = sn.params[k];
      const hi = k === 'cnx1' ? Math.min(1, v * (1 + relStep)) : v * (1 + relStep);
      rows.push({
        id: k,
        group: 'parametre',
        label: `${k.toUpperCase()} ± ${pct} %${k === 'cnx1' ? ' (borné à 1)' : ''}`,
        low: run(`${k.toUpperCase()} = ${(v * (1 - relStep)).toPrecision(3)}`, withS(k, v * (1 - relStep))),
        high: run(`${k.toUpperCase()} = ${hi.toPrecision(3)}`, withS(k, hi)),
      });
    }
  }
  rows.push({
    id: 'init',
    group: 'etat-initial',
    label: `Réservoirs initialement presque vides / pleins (mise en route ${cfg.warmupDays ?? 365} j)`,
    low: run('S/X1 = R/X3 = 0,1', { ...cfg, s0Ratio: 0.1, r0Ratio: 0.1 }),
    high: run('S/X1 = R/X3 = 0,9', { ...cfg, s0Ratio: 0.9, r0Ratio: 0.9 }),
  });
  const scale = (key: 'p' | 'e', k: number): Forcing => ({ ...f, [key]: f[key].map((v) => (v === null ? null : v * k)) });
  rows.push({
    id: 'p',
    group: 'entree',
    label: `Pluie ± ${Math.round(relStep * 50)} %`,
    low: run(`Pluie × ${1 - relStep / 2}`, cfg, scale('p', 1 - relStep / 2)),
    high: run(`Pluie × ${1 + relStep / 2}`, cfg, scale('p', 1 + relStep / 2)),
  });
  rows.push({
    id: 'e',
    group: 'entree',
    label: `ETP ± ${Math.round(relStep * 50)} %`,
    low: run(`ETP × ${1 - relStep / 2}`, cfg, scale('e', 1 - relStep / 2)),
    high: run(`ETP × ${1 + relStep / 2}`, cfg, scale('e', 1 + relStep / 2)),
  });
  if (cfg.snow && f.t) {
    // Température décalée de ± 1 °C pour le seul module neige (l'ETP reste celle du forçage)
    const shiftT = (d: number): Forcing => ({ ...f, t: f.t!.map((v) => (v === null ? null : v + d)) });
    rows.push({
      id: 't',
      group: 'entree',
      label: 'Température ± 1 °C (module neige seul, ETP inchangée)',
      low: run('Température − 1 °C', cfg, shiftT(-1)),
      high: run('Température + 1 °C', cfg, shiftT(1)),
    });
  }
  return { base, rows, relStep, x2Step, evaluations };
}

/** Écart relatif (%) d'une grandeur par rapport à la référence. */
export const relChange = (v: number, ref: number) => (ref !== 0 ? (v / ref - 1) * 100 : NaN);
