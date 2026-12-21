/**
 * GR4J sur des bassins réels : pluie et température observées (NOAA
 * GHCN-Daily, stations synoptiques Météo-France), débits observés (Hub'Eau).
 * Calage sur 2002–2012, contrôle sur 2013–2023 (test en deux périodes).
 * Réseau requis. N'est pas un test automatisé : résultats consignés dans
 * reports/v5/COMPARAISON_OBSERVATIONS.md et ANALYSE_SENSIBILITE.md.
 *
 *   npx tsx scripts/validation/gr4j-reel.mts [dossier_cache]
 *
 * Préparation des forçages (faite ici, hors de l'application, et décrite en
 * tête de chaque CSV produit) :
 *   - pluie : PRCP (dixièmes de mm), valeurs sans indicateur de qualité ;
 *   - ETP : formule d'Oudin sur (TMAX + TMIN)/2, puis régime interannuel
 *     (moyenne par jour calendaire sur 1999–2023). Les quelques jours sans
 *     température n'interviennent donc pas ; la variabilité interannuelle de
 *     l'ETP est perdue (choix courant avec les modèles GR, Oudin et al., 2005).
 * Le CSV produit est relu par le lecteur de l'application (parseForcingCsv).
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchHubeauDaily, searchHubeau } from '../../src/lib/obs/hubeau';
import { parseForcingCsv } from '../../src/lib/models/forcing';
import { oudinPet, dayOfYear } from '../../src/lib/models/oudin';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { simulateGr4j } from '../../src/lib/models/simulation';
import { alignSeries, annualPeaks, computeMetrics, seasonalBenchmarkNse, volumesAndRegime } from '../../src/lib/models/metrics';
import { sensitivityGr4j, relChange } from '../../src/lib/models/sensitivity';
import { GR4J_MEDIAN_PARAMS } from '../../src/lib/models/gr4j';

const CACHE = process.argv[2] ?? '/tmp/hydror-gr4j-reel';
mkdirSync(CACHE, { recursive: true });

const CASES = [
  { site: 'J7214010', ghcn: 'FR000007130', meteo: 'Rennes-Saint-Jacques' },
  { site: 'J7483010', ghcn: 'FR000007130', meteo: 'Rennes-Saint-Jacques' },
  { site: 'J7353010', ghcn: 'FR000007130', meteo: 'Rennes-Saint-Jacques' },
  { site: 'J3413030', ghcn: 'FRE00104484', meteo: 'Brest-Guipavas' },
  { site: 'K4873120', ghcn: 'FRE00106190', meteo: 'Tours' },
  { site: 'K4920001', ghcn: 'FRE00106190', meteo: 'Tours' },
];
const CAL = { start: '2002-01-01', end: '2012-12-31' };
const CTRL = { start: '2013-01-01', end: '2023-12-31' };

async function ghcn(id: string) {
  const f = join(CACHE, `${id}.csv`);
  if (!existsSync(f)) {
    const r = await fetch(`https://noaa-ghcn-pds.s3.amazonaws.com/csv/by_station/${id}.csv`);
    if (!r.ok) throw new Error(`GHCN ${id} : HTTP ${r.status}`);
    writeFileSync(f, await r.text());
  }
  const el: Record<string, Map<string, number>> = { PRCP: new Map(), TMAX: new Map(), TMIN: new Map() };
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const c = line.split(',');
    if (!el[c[2]] || c[5] !== '' || c[1] < '19990101' || c[1] > '20231231') continue;
    el[c[2]].set(`${c[1].slice(0, 4)}-${c[1].slice(4, 6)}-${c[1].slice(6, 8)}`, Number(c[3]) / 10);
  }
  return el;
}

function forcingCsv(id: string, meteo: string, el: Record<string, Map<string, number>>, lat: number) {
  const dates: string[] = [];
  for (let t = Date.UTC(1999, 0, 1); t <= Date.UTC(2023, 11, 31); t += 86400000) dates.push(new Date(t).toISOString().slice(0, 10));
  const reg = new Map<string, { s: number; n: number }>();
  let tDays = 0;
  for (const d of dates) {
    const tx = el.TMAX.get(d);
    const tn = el.TMIN.get(d);
    if (tx === undefined || tn === undefined) continue;
    tDays++;
    const k = d.slice(5);
    const e = reg.get(k) ?? { s: 0, n: 0 };
    e.s += oudinPet((tx + tn) / 2, lat, dayOfYear(d));
    e.n++;
    reg.set(k, e);
  }
  const etp = (d: string) => {
    const e = reg.get(d.slice(5)) ?? reg.get('02-28')!;
    return e.s / e.n;
  };
  const lines = [
    `# Pluie : NOAA GHCN-Daily ${id} (${meteo}), élément PRCP, valeurs sans indicateur de qualité`,
    `# ETP : Oudin (2005) sur (TMAX+TMIN)/2, latitude ${lat.toFixed(3)}°, régime interannuel 1999–2023 (${tDays} jours de température)`,
    '# Données GHCN-Daily : NOAA NCEI, domaine public ; préparation : scripts/validation/gr4j-reel.mts',
    'date;pluie;etp',
  ];
  for (const d of dates) {
    const p = el.PRCP.get(d);
    lines.push(`${d};${p === undefined ? '' : p.toFixed(1)};${etp(d).toFixed(3)}`);
  }
  return lines.join('\n');
}

const f2 = (v: number) => v.toFixed(2);
const out: string[] = [];
const log = (s: string) => {
  console.log(s);
  out.push(s);
};
log('| Station | Surface (km²) | Météo | Calage KGE / NSE | Contrôle KGE / NSE | Contrôle NSE réf. « régime » | Contrôle PBIAS | Pointes annuelles (contrôle, médiane écart) | Médianes non calées (contrôle) KGE / NSE | X1 / X2 / X3 / X4 |');
log('|---|---|---|---|---|---|---|---|---|---|');
const sens: string[] = [];
for (const c of CASES) {
  const near = await searchHubeau({ west: -5, south: 47, east: 1.5, north: 49 });
  const st = near.stations.find((s) => s.id === c.site);
  if (!st || !st.areaKm2) throw new Error(`Site ${c.site} introuvable ou sans surface`);
  const el = await ghcn(c.ghcn);
  const csv = forcingCsv(c.ghcn, c.meteo, el, st.lat);
  writeFileSync(join(CACHE, `forcage_${c.site}.csv`), csv);
  const f = parseForcingCsv(csv, { name: `forcage_${c.site}.csv` });
  const series = await fetchHubeauDaily(st, '2002-01-01', '2023-12-31');
  const obs = { dates: series.points.map((p) => p.date), values: series.points.map((p) => p.q) };
  writeFileSync(join(CACHE, `debits_${c.site}.json`), JSON.stringify(series));
  const area = st.areaKm2;
  const t0 = performance.now();
  let cal: ReturnType<typeof calibrateGr4j>;
  try {
    cal = calibrateGr4j(f, obs, { areaKm2: area, ...CAL });
  } catch (e) {
    log(`| ${st.id} ${st.name} | ${area} | ${c.meteo} | non calé : ${(e as Error).message} (${series.counts.values} valeurs publiées sur 2002–2023) | | | | | | |`);
    continue;
  }
  const tc = performance.now() - t0;
  const run = (params: typeof cal.params, per: typeof CAL) => {
    const s = simulateGr4j(f, { params, areaKm2: area, ...per });
    const al = alignSeries({ dates: s.dates, values: s.qM3s }, obs);
    const m = computeMetrics(al);
    if (!m.ok) throw new Error(m.reason);
    return { s, al, m: m.metrics };
  };
  const ctrl = run(cal.params, CTRL);
  const med = run(GR4J_MEDIAN_PARAMS, CTRL);
  const bench = seasonalBenchmarkNse(ctrl.al);
  const pk = annualPeaks(ctrl.al);
  const errs = pk.map((p) => p.relErr).sort((a, b) => a - b);
  const medErr = errs.length ? errs[Math.floor(errs.length / 2)] : NaN;
  const vol = volumesAndRegime(ctrl.al);
  log(
    `| ${st.id} ${st.name} | ${area} | ${c.meteo} | ${f2(cal.metrics.kge)} / ${f2(cal.metrics.nse)} | ${f2(ctrl.m.kge)} / ${f2(ctrl.m.nse)} | ${bench === null ? '—' : f2(bench)} | ${ctrl.m.pbias.toFixed(1)} % | ${(medErr * 100).toFixed(0)} % (${pk.length} ans) | ${f2(med.m.kge)} / ${f2(med.m.nse)} | ${cal.params.x1} / ${cal.params.x2} / ${cal.params.x3} / ${cal.params.x4} |`,
  );
  console.log(
    `   calage : ${cal.pairs} couples, ${cal.evaluations} évaluations, ${tc.toFixed(0)} ms ; contrôle : ${ctrl.al.dates.length} couples (couverture ${(ctrl.al.coverage * 100).toFixed(1)} %), r ${f2(ctrl.m.r)} α ${f2(ctrl.m.alpha)} β ${f2(ctrl.m.beta)}, RMSE ${ctrl.m.rmse.toFixed(2)} m³/s, volume sim/obs ${f2(vol.volumeRatio)} ; avertissements : ${cal.warnings.join(' ') || 'aucun'}`,
  );
  // Sensibilité autour du jeu calé, sur la période de contrôle
  const r = sensitivityGr4j(f, { params: cal.params, areaKm2: area, ...CTRL }, obs);
  sens.push(`\n${st.id} ${st.name} (référence : pointe ${r.base.peakM3s.toFixed(1)} m³/s, volume ${r.base.volumeHm3.toFixed(0)} hm³, KGE ${f2(r.base.kge!)})`);
  sens.push('| Facteur | Pointe bas / haut | Volume bas / haut | KGE bas / haut |');
  sens.push('|---|---|---|---|');
  for (const row of r.rows) {
    const pc = (v: number, ref: number) => `${relChange(v, ref) >= 0 ? '+' : ''}${relChange(v, ref).toFixed(1)} %`;
    sens.push(
      `| ${row.label} | ${pc(row.low.peakM3s, r.base.peakM3s)} / ${pc(row.high.peakM3s, r.base.peakM3s)} | ${pc(row.low.volumeHm3, r.base.volumeHm3)} / ${pc(row.high.volumeHm3, r.base.volumeHm3)} | ${f2(row.low.kge!)} / ${f2(row.high.kge!)} |`,
    );
  }
}
console.log('\nSENSIBILITÉ (période de contrôle, autour du jeu calé)');
for (const s of sens) console.log(s);
writeFileSync(join(CACHE, 'resultats.md'), out.join('\n') + '\n\n' + sens.join('\n'));
