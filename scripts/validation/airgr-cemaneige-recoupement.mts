/**
 * Recoupement de CemaNeige-GR4J HydroR avec airGR 1.7.9 (V6.4).
 * Rejoue les cas produits par scripts/validation/airgr-cemaneige-reference.R
 * avec le chemin de l'application (simulateGr4j : mise en route, bandes,
 * seuil de fonte calculé sur tout le forçage) et compare jour par jour le
 * débit, le stock de neige et la lame « pluie liquide + fonte ». Compare
 * aussi le calage KGE d'HydroR (calibrateGr4j) à Calibration_Michel.
 *
 *   npx tsx scripts/validation/airgr-cemaneige-recoupement.mts <dossier de sortie du script R>
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { Forcing } from '../../src/lib/models/forcing';
import { simulateGr4j } from '../../src/lib/models/simulation';

const DIR = process.argv[2];
if (!DIR) throw new Error('Usage : npx tsx scripts/validation/airgr-cemaneige-recoupement.mts <dossier>');
const csv = (f: string) => {
  const [h, ...rows] = readFileSync(f, 'utf8').trim().split('\n');
  const cols = h.split(';');
  return Object.fromEntries(cols.map((c, j) => [c, rows.map((r) => (j === 0 ? r.split(';')[j] : Number(r.split(';')[j])))])) as Record<string, (string | number)[]>;
};

const lignes: string[] = [];
let maxQ = 0;
let maxG = 0;
let totalDays = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.json') && !x.startsWith('calage'))) {
  const name = f.replace(/\.json$/, '');
  const meta = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  const fo = csv(join(DIR, `${name}_forcing.csv`));
  const out = csv(join(DIR, `${name}.csv`));
  const dates = fo.date as string[];
  const forcing: Forcing = {
    name,
    source: 'importee',
    createdAt: new Date().toISOString(),
    dates,
    p: fo.P as number[],
    e: fo.E as number[],
    t: fo.T as number[],
    petMethod: 'importee',
    notes: [],
    counts: { days: dates.length, missingP: 0, missingE: 0, duplicates: 0, ignoredLines: 0 },
  };
  const [x1, x2, x3, x4, cnx1, cnx2] = meta.params as number[];
  const start = dates[meta.runStart - 1];
  const sim = simulateGr4j(forcing, {
    params: { x1, x2, x3, x4 },
    areaKm2: 100,
    start,
    end: dates[meta.runEnd - 1],
    warmupDays: meta.warmupStart ? meta.runStart - meta.warmupStart : 0,
    snow: { params: { cnx1, cnx2 }, hypso: meta.hypso, zInputs: meta.zInputs, nLayers: meta.nLayers },
  });
  const cmp = (h: number[], a: number[]) => {
    let abs = 0;
    let rel = 0;
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(h[i] - a[i]);
      abs = Math.max(abs, d);
      if (Math.abs(a[i]) > 0.01) rel = Math.max(rel, d / Math.abs(a[i]));
    }
    return { abs, rel };
  };
  const q = cmp(sim.qMm, out.Qsim as number[]);
  const g = cmp(sim.snow!.snowPack, out.SnowPack as number[]);
  const pm = cmp(sim.snow!.pliqAndMelt, out.PliqAndMelt as number[]);
  const gth = Math.abs(sim.snow!.meanAnSolidPrecip - (Array.isArray(meta.meanAnSolidPrecip) ? meta.meanAnSolidPrecip[0] : meta.meanAnSolidPrecip));
  maxQ = Math.max(maxQ, q.abs);
  maxG = Math.max(maxG, g.abs);
  totalDays += sim.qMm.length;
  lignes.push(
    `| ${name} | ${meta.nLayers} | ${meta.zInputs ?? '—'} | ${sim.qMm.length} | ${(sim.snow!.solidFraction * 100).toFixed(0)} % | ${q.abs.toExponential(1)} | ${q.rel.toExponential(1)} | ${g.abs.toExponential(1)} | ${pm.abs.toExponential(1)} | ${gth.toExponential(1)} | ${Math.abs(sim.balance.residual).toExponential(1)} |`,
  );
}
console.log('| Cas | Bandes | Z entrée (m) | Jours | Part solide | Débit : écart max (mm/j) | relatif | Stock de neige : écart max (mm) | Pluie liquide + fonte : écart max (mm/j) | Préc. solide annuelle : écart (mm/an) | Résidu du bilan HydroR (mm) |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const l of lignes.sort()) console.log(l);
console.log(`\n${lignes.length} cas, ${totalDays} jours restitués ; écart max débit ${maxQ.toExponential(2)} mm/j, stock de neige ${maxG.toExponential(2)} mm`);

// Calage KGE sur L0123002, 5 bandes, comparé à Calibration_Michel
const calR = JSON.parse(readFileSync(join(DIR, 'calage_L0123002_KGE.json'), 'utf8'));
const meta = JSON.parse(readFileSync(join(DIR, 'L0123002_ex_5bandes.json'), 'utf8'));
const fo = csv(join(DIR, 'L0123002_ex_5bandes_forcing.csv'));
const obs = csv(join(DIR, 'L0123002_obs.csv'));
const dates = fo.date as string[];
const forcing: Forcing = {
  name: 'L0123002',
  source: 'importee',
  createdAt: new Date().toISOString(),
  dates,
  p: fo.P as number[],
  e: fo.E as number[],
  t: fo.T as number[],
  petMethod: 'importee',
  notes: [],
  counts: { days: dates.length, missingP: 0, missingE: 0, duplicates: 0, ignoredLines: 0 },
};
// Débit observé en mm/j converti en m³/s sur une surface fictive de 86,4 km² (1 mm/j = 1 m³/s) : le KGE est invariant
const ob = { dates: [] as string[], values: [] as number[] };
(obs.Qmm as number[]).forEach((v, i) => {
  if (Number.isFinite(v)) {
    ob.dates.push(obs.date[i] as string);
    ob.values.push(v);
  }
});
const cfg = { areaKm2: 86.4, start: dates[meta.runStart - 1], end: dates[meta.runEnd - 1], warmupDays: 365, objective: 'kge' as const };
const snowSetup = { hypso: meta.hypso, zInputs: meta.zInputs, nLayers: 5 };
const cal = calibrateGr4j(forcing, ob, { ...cfg, snow: { ...snowSetup, params: { cnx1: 0.5, cnx2: 4 } } });
const calLong = calibrateGr4j(forcing, ob, { ...cfg, maxEvaluations: 10000, snow: { ...snowSetup, params: { cnx1: 0.5, cnx2: 4 } } });
const [x1, x2, x3, x4, cnx1, cnx2] = calR.params as number[];
const simR = simulateGr4j(forcing, { ...cfg, params: { x1, x2, x3, x4 }, snow: { ...snowSetup, params: { cnx1, cnx2 } } });
const { alignSeries, computeMetrics } = await import('../../src/lib/models/metrics');
const m = computeMetrics(alignSeries({ dates: simR.dates, values: simR.qM3s }, ob));
console.log(
  `\nCalage KGE L0123002 (5 bandes) : HydroR KGE ${cal.score.toFixed(6)} (${cal.evaluations} évaluations, ${(cal.runtimeMs / 1000).toFixed(1)} s) ; paramètres ${Object.values(cal.params).map((v) => v.toPrecision(4)).join(' / ')} ; CNX1 ${cal.snowParams!.cnx1} ; CNX2 ${cal.snowParams!.cnx2}`,
);
console.log(
  `HydroR, plafond porté à 10 000 évaluations : KGE ${calLong.score.toFixed(6)} (${calLong.evaluations} évaluations, ${(calLong.runtimeMs / 1000).toFixed(1)} s) ; paramètres ${Object.values(calLong.params).map((v) => v.toPrecision(4)).join(' / ')} ; CNX1 ${calLong.snowParams!.cnx1} ; CNX2 ${calLong.snowParams!.cnx2} ; butées : ${calLong.atBound.join(', ') || 'aucune'}`,
);
console.log(
  `airGR Calibration_Michel : KGE ${calR.value.toFixed(6)} (${calR.nRuns} évaluations, ${calR.seconds} s) ; paramètres ${(calR.params as number[]).map((v) => v.toPrecision(4)).join(' / ')} ; KGE des paramètres airGR recalculé par HydroR ${m.ok ? m.metrics.kge.toFixed(6) : m.reason}`,
);
