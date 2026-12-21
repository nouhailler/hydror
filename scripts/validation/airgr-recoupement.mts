/**
 * Recoupement de GR4J HydroR avec airGR (INRAE), version 1.7.9.
 *
 * Étape 1 (R, hors application) : scripts/validation/airgr-reference.R exécute
 * RunModel_GR4J (Outputs_Sim = "all") sur le jeu d'exemple L0123001 d'airGR et
 * sur les forçages GHCN de l'étape E, puis écrit pour chaque cas le forçage
 * complet, les sorties journalières et les métadonnées (paramètres, périodes,
 * taux de remplissage initiaux) ; il cale aussi GR4J avec Calibration_Michel.
 *
 * Étape 2 (ce script) : rejoue chaque cas avec runGr4j dans les mêmes
 * conditions (même début de mise en route, mêmes états initiaux) et mesure
 * les écarts sur la période restituée ; compare ensuite les calages.
 *   npx tsx scripts/validation/airgr-recoupement.mts <dossier des sorties R>
 * Résultats consignés dans reports/v6/RECOUPEMENT_AIRGR.md.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runGr4j, Gr4jParams } from '../../src/lib/models/gr4j';
import { computeMetrics } from '../../src/lib/models/metrics';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { Forcing } from '../../src/lib/models/forcing';

const dir = process.argv[2];
if (!dir) throw new Error('Usage : npx tsx scripts/validation/airgr-recoupement.mts <dossier>');

interface Meta {
  name: string;
  x1: number;
  x2: number;
  x3: number;
  x4: number;
  warmupStart: number;
  warmupEnd: number;
  runStart: number;
  runEnd: number;
  s0: number;
  r0: number;
}

function readTable(file: string) {
  const lines = readFileSync(file, 'utf8').trim().split('\n');
  const head = lines[0].split(';');
  const cols: Record<string, string[]> = Object.fromEntries(head.map((h) => [h, [] as string[]]));
  for (const l of lines.slice(1)) l.split(';').forEach((v, k) => cols[head[k]].push(v));
  return cols;
}
const num = (a: string[]) => a.map((v) => (v === 'NA' ? NaN : Number(v)));

// Correspondance sorties airGR → sorties HydroR
const VARS: [string, 'q' | 'qr' | 'qd' | 's' | 'r' | 'ae' | 'exch', string][] = [
  ['Qsim', 'q', 'Débit Q'],
  ['QR', 'qr', 'Débit du routage QR'],
  ['QD', 'qd', 'Écoulement direct QD'],
  ['Prod', 's', 'Réservoir de production S'],
  ['Rout', 'r', 'Réservoir de routage R'],
  ['AE', 'ae', 'ETR'],
  ['AExch', 'exch', 'Échange effectif'],
];

const rows: string[] = [
  '| Cas | X1 / X2 / X3 / X4 | S0/X1, R0/X3 | Jours comparés | max abs. Q (mm/j) | max rel. Q (Q > 0,01) | max abs. S, R (mm) | max abs. ETR, échange | Écart cumul Q | Résidu de bilan HydroR |',
  '|---|---|---|---|---|---|---|---|---|---|',
];
let worstQ = 0;
const cases = readdirSync(dir)
  .filter((f) => f.endsWith('.json') && !f.startsWith('calage'))
  .map((f) => f.replace(/\.json$/, ''))
  .sort();
for (const name of cases) {
  const meta = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Meta;
  const forc = readTable(join(dir, `${name}_forcing.csv`));
  const ref = readTable(join(dir, `${name}.csv`));
  const P = num(forc.P);
  const E = num(forc.E);
  // airGR : indices 1-based ; IndPeriod_WarmUp = 0 → pas de mise en route
  const from = (meta.warmupStart > 0 ? meta.warmupStart : meta.runStart) - 1;
  const to = meta.runEnd - 1;
  const params: Gr4jParams = { x1: meta.x1, x2: meta.x2, x3: meta.x3, x4: meta.x4 };
  const out = runGr4j(params, P.slice(from, to + 1), E.slice(from, to + 1), { s0Ratio: meta.s0, r0Ratio: meta.r0 });
  const off = meta.runStart - 1 - from;
  const n = ref.Qsim.length;
  if (ref.date[0] !== forc.date[meta.runStart - 1]) throw new Error(`${name} : dates non alignées`);
  const maxAbs: Record<string, number> = {};
  let maxRelQ = 0;
  let sumA = 0;
  let sumH = 0;
  for (const [col, key] of VARS) {
    const a = num(ref[col]);
    let m = 0;
    for (let t = 0; t < n; t++) {
      const h = out[key][off + t];
      const d = Math.abs(h - a[t]);
      if (!(d <= m)) m = d; // NaN propagé volontairement
      if (key === 'q') {
        sumA += a[t];
        sumH += h;
        if (a[t] > 0.01) maxRelQ = Math.max(maxRelQ, d / a[t]);
      }
    }
    maxAbs[key] = m;
  }
  worstQ = Math.max(worstQ, maxAbs.q);
  const e = (v: number) => v.toExponential(1);
  rows.push(
    `| ${name} | ${meta.x1} / ${meta.x2} / ${meta.x3} / ${meta.x4} | ${meta.s0}, ${meta.r0} | ${n} | ${e(maxAbs.q)} | ${e(maxRelQ)} | ${e(maxAbs.s)}, ${e(maxAbs.r)} | ${e(maxAbs.ae)}, ${e(maxAbs.exch)} | ${e(Math.abs(sumH - sumA) / sumA)} | ${e(out.balance.residual)} mm |`,
  );
}
console.log(rows.join('\n'));
console.log(`\nÉcart absolu maximal sur Q, tous cas confondus : ${worstQ.toExponential(2)} mm/j`);

// ---- Calages : airGR (Calibration_Michel) et HydroR (criblage + Hooke-Jeeves) ----
const forc = readTable(join(dir, 'L0123001_ex_airgr_forcing.csv'));
const obsT = readTable(join(dir, 'L0123001_obs.csv'));
const meta = JSON.parse(readFileSync(join(dir, 'L0123001_ex_airgr.json'), 'utf8')) as Meta;
const P = num(forc.P);
const E = num(forc.E);
const qObs = num(obsT.Qmm);
const f: Forcing = {
  name: 'L0123001',
  source: 'importee',
  createdAt: new Date().toISOString(),
  dates: forc.date,
  p: P,
  e: E,
  petMethod: 'importee',
  notes: [],
  counts: { days: P.length, missingP: 0, missingE: 0, duplicates: 0, ignoredLines: 0 },
};
// surface 86,4 km² : 1 mm/j ≡ 1 m³/s, les indicateurs sont alors calculés en mm/j
const AREA = 86.4;
const obs = { dates: forc.date, values: qObs.map((v) => (Number.isFinite(v) ? v : null)) };
const start = forc.date[meta.runStart - 1];
const end = forc.date[meta.runEnd - 1];
const warmupDays = meta.warmupEnd - meta.warmupStart + 1;
const scoreOf = (par: Gr4jParams) => {
  const from = meta.warmupStart - 1;
  const r = runGr4j(par, P.slice(from, meta.runEnd), E.slice(from, meta.runEnd), { s0Ratio: 0.3, r0Ratio: 0.5 });
  const o: number[] = [];
  const s: number[] = [];
  for (let t = meta.runStart - 1; t < meta.runEnd; t++) {
    if (Number.isFinite(qObs[t])) {
      o.push(qObs[t]);
      s.push(r.q[t - from]);
    }
  }
  const m = computeMetrics({ obs: o, sim: s });
  if (!m.ok) throw new Error(m.reason);
  return m.metrics;
};
console.log('\n| Critère | Outil | X1 / X2 / X3 / X4 | Critère (outil) | KGE (HydroR) | NSE (HydroR) | Simulations | Durée |');
console.log('|---|---|---|---|---|---|---|---|');
for (const crit of ['KGE', 'NSE'] as const) {
  const a = JSON.parse(readFileSync(join(dir, `calage_L0123001_${crit}.json`), 'utf8'));
  const pa = { x1: a.x1, x2: a.x2, x3: a.x3, x4: a.x4 };
  const ma = scoreOf(pa);
  const fmt = (p: Gr4jParams) => [p.x1, p.x2, p.x3, p.x4].map((v) => Number(v.toPrecision(4))).join(' / ');
  console.log(`| ${crit} | airGR Calibration_Michel | ${fmt(pa)} | ${a.value.toFixed(4)} | ${ma.kge.toFixed(4)} | ${ma.nse.toFixed(4)} | ${a.nRuns} | ${a.seconds.toFixed(2)} s (R) |`);
  const c = calibrateGr4j(f, obs, { areaKm2: AREA, start, end, warmupDays, s0Ratio: 0.3, r0Ratio: 0.5, objective: crit === 'KGE' ? 'kge' : 'nse' });
  const mh = scoreOf(c.params);
  console.log(
    `| ${crit} | HydroR calibrateGr4j | ${fmt(c.params)} | ${c.score.toFixed(4)} | ${mh.kge.toFixed(4)} | ${mh.nse.toFixed(4)} | ${c.evaluations} | ${(c.runtimeMs / 1000).toFixed(2)} s (Node) |`,
  );
}
console.log(`\nPériode de calage : ${start} → ${end}, mise en route ${warmupDays} j, observations manquantes ignorées.`);
