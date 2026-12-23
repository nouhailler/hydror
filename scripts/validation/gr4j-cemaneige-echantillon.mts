/**
 * CemaNeige-GR4J sur les bassins enneigés de l'échantillon CAMELS (V6.4),
 * comparé bassin par bassin à GR4J seul (V6.2).
 *
 * Reprend les données de la V6.2 sans réseau : forçages ERA5-Land
 * (scripts/validation/caravan-extraction.py), débits USGS en cache et
 * resultats.json de scripts/validation/gr4j-echantillon.mts (coordonnées,
 * surfaces, résultats GR4J). Même protocole : calage KGE 2002–2012,
 * contrôle 2013–2023, mise en route de 365 j. Les six paramètres (X1 à X4,
 * CNX1, CNX2) sont calés ensemble par calibrateGr4j.
 *
 * Bandes d'altitude : sans fichier de courbes hypsométriques, une seule
 * bande, sans extrapolation (la pluie et la température ERA5-Land sont déjà
 * des moyennes de bassin). Avec un fichier JSON { "<id>": { "hypso": [101
 * altitudes] } } (gr4j-cemaneige-hypso.mts), 5 bandes ; l'altitude des
 * données d'entrée est supposée égale à l'altitude médiane du bassin.
 *
 *   npx tsx scripts/validation/gr4j-cemaneige-echantillon.mts <dossier CAMELS> <sortie.json> [part nivale minimale, défaut 0,15] [hypso.json]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { CEMANEIGE_DEFAULT_PARAMS, CemaNeigeParams } from '../../src/lib/models/cemaneige';
import { parseForcingCsv } from '../../src/lib/models/forcing';
import { Gr4jParams } from '../../src/lib/models/gr4j';
import { alignSeries, annualPeaks, computeMetrics, seasonalBenchmarkNse } from '../../src/lib/models/metrics';
import { simulateGr4j, SnowConfig } from '../../src/lib/models/simulation';
import type { Ligne } from './gr4j-echantillon.mts';

const [DIR, OUT, seuilArg, hypsoFile] = process.argv.slice(2);
if (!DIR || !OUT) throw new Error('Usage : npx tsx scripts/validation/gr4j-cemaneige-echantillon.mts <dossier CAMELS> <sortie.json> [part nivale minimale] [hypso.json]');
const SEUIL = Number(seuilArg ?? 0.15);
const CAL = { start: '2002-01-01', end: '2012-12-31' };
const CTRL = { start: '2013-01-01', end: '2023-12-31' };
const v62 = JSON.parse(readFileSync(join(DIR, 'resultats.json'), 'utf8')) as Ligne[];
// Courbes de gr4j-cemaneige-hypso.mts : seules celles dont la délimitation est retenue (surface à ±20 %, sans contact avec le bord)
const hypsos = hypsoFile
  ? Object.fromEntries(
      Object.entries(JSON.parse(readFileSync(hypsoFile, 'utf8')) as Record<string, { hypso: number[] | null; retenu?: boolean }>).filter(
        ([, h]) => h.hypso && h.retenu !== false,
      ),
    ) as Record<string, { hypso: number[] }>
  : null;

export interface LigneNeige {
  id: string;
  name: string;
  areaKm2: number;
  snowFraction: number;
  aridityPm: number | null;
  nLayers: number;
  statut: 'ok' | 'non calé';
  raison?: string;
  gr4j?: { kgeCal: number; kgeCtrl: number; nseCtrl: number; pbias: number; beta: number; r: number; alpha: number; bench: number | null; atBound: string[]; x4: number };
  cn?: {
    kgeCal: number;
    kgeCtrl: number;
    nseCtrl: number;
    pbias: number;
    beta: number;
    r: number;
    alpha: number;
    bench: number | null;
    atBound: string[];
    params: Gr4jParams;
    snowParams: CemaNeigeParams;
    evaluations: number;
    ms: number;
    solidFraction: number;
    peakMedErr: number | null;
  };
}

const sel = v62.filter((l) => l.statut === 'ok' && l.climat.snowFraction >= SEUIL && (!hypsos || hypsos[l.id]));
console.log(`${sel.length} bassins calés en V6.2 avec une part nivale ≥ ${SEUIL}${hypsos ? ' et une courbe hypsométrique' : ''}`);
const out: LigneNeige[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const done = new Set(out.map((l) => l.id));
const t00 = performance.now();
for (const l of sel) {
  if (done.has(l.id)) continue;
  const L: LigneNeige = {
    id: l.id,
    name: l.name,
    areaKm2: l.areaKm2!,
    snowFraction: l.climat.snowFraction,
    aridityPm: l.climat.aridityPm,
    nLayers: hypsos ? 5 : 1,
    statut: 'non calé',
    gr4j: {
      kgeCal: l.cal!.kge,
      kgeCtrl: l.ctrl!.kge,
      nseCtrl: l.ctrl!.nse,
      pbias: l.ctrl!.pbias,
      beta: l.ctrl!.beta,
      r: l.ctrl!.r,
      alpha: l.ctrl!.alpha,
      bench: l.ctrl!.bench,
      atBound: l.cal!.atBound,
      x4: l.cal!.params.x4,
    },
  };
  try {
    const f = parseForcingCsv(readFileSync(join(DIR, `forcage_${l.id}.csv`), 'utf8'), { name: l.id, latitudeDeg: l.lat });
    const u = JSON.parse(readFileSync(join(DIR, 'usgs', `debits_${l.id}.json`), 'utf8'));
    const obs = { dates: u.points.map((p: { date: string }) => p.date), values: u.points.map((p: { q: number | null }) => p.q) };
    const setup: Omit<SnowConfig, 'params'> = hypsos ? { hypso: hypsos[l.id].hypso, nLayers: 5 } : { hypso: null };
    const cal = calibrateGr4j(f, obs, { areaKm2: l.areaKm2!, ...CAL, snow: { ...setup, params: CEMANEIGE_DEFAULT_PARAMS } });
    const sim = simulateGr4j(f, { params: cal.params, areaKm2: l.areaKm2!, ...CTRL, snow: { ...setup, params: cal.snowParams! } });
    const al = alignSeries({ dates: sim.dates, values: sim.qM3s }, obs);
    const m = computeMetrics(al);
    if (!m.ok) throw new Error(`contrôle : ${m.reason}`);
    const errs = annualPeaks(al)
      .map((p) => p.relErr)
      .sort((a, b) => a - b);
    L.statut = 'ok';
    L.cn = {
      kgeCal: cal.metrics.kge,
      kgeCtrl: m.metrics.kge,
      nseCtrl: m.metrics.nse,
      pbias: m.metrics.pbias,
      beta: m.metrics.beta,
      r: m.metrics.r,
      alpha: m.metrics.alpha,
      bench: seasonalBenchmarkNse(al),
      atBound: cal.atBound,
      params: cal.params,
      snowParams: cal.snowParams!,
      evaluations: cal.evaluations,
      ms: cal.runtimeMs,
      solidFraction: sim.snow!.solidFraction,
      peakMedErr: errs.length ? errs[Math.floor(errs.length / 2)] : null,
    };
  } catch (e) {
    L.raison = (e as Error).message;
  }
  out.push(L);
  writeFileSync(OUT, JSON.stringify(out));
  console.log(
    `${l.id} (neige ${(l.climat.snowFraction * 100).toFixed(0)} %) : ${L.statut === 'ok' ? `KGE ctrl GR4J ${L.gr4j!.kgeCtrl.toFixed(2)} → CemaNeige ${L.cn!.kgeCtrl.toFixed(2)} ; X4 ${L.gr4j!.x4} → ${L.cn!.params.x4}` : L.raison} (${out.length}/${sel.length}, ${((performance.now() - t00) / 1000).toFixed(0)} s)`,
  );
}
console.log(`${out.filter((l) => l.statut === 'ok').length} bassins calés avec CemaNeige sur ${out.length}`);
