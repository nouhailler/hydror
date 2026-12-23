/**
 * Calage global SCE-UA et équifinalité sur l'échantillon CAMELS (V6.5).
 *
 * Pour chaque bassin calé en V6.2, compare la méthode locale de
 * l'application (criblage, Hooke–Jeeves, Nelder–Mead) au calage global
 * SCE-UA (Duan et al., 1994) lancé avec plusieurs graines. Même protocole
 * que la V6.2 : calage KGE 2002–2012, contrôle 2013–2023, mise en route de
 * 365 j. Aucune donnée n'est téléchargée : forçages ERA5-Land
 * (caravan-extraction.py), débits USGS en cache et resultats.json de
 * gr4j-echantillon.mts.
 *
 * Mode « gr4j » : GR4J seul, tous les bassins calés en V6.2, 5 graines.
 * Mode « neige » : CemaNeige-GR4J (une bande d'altitude, comme la V6.4 à une
 * bande), bassins à part nivale ≥ 15 %, 3 graines.
 *
 * Partage en lots pour le calcul parallèle : le lot k sur N traite les
 * bassins de rang ≡ k (mod N). Reprise possible : les bassins déjà présents
 * dans le fichier de sortie sont sautés.
 *
 *   npx tsx scripts/validation/gr4j-sceua-echantillon.mts <dossier CAMELS> <gr4j|neige> <sortie.json> [lot k] [nombre de lots N]
 *
 * Synthèse : gr4j-sceua-synthese.mts. N'est pas un test automatisé :
 * résultats consignés dans reports/v6/CALAGE_GLOBAL.md.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calibrateGr4j, CalibrationConfig, CalibrationResult } from '../../src/lib/models/calibration';
import { CEMANEIGE_DEFAULT_PARAMS } from '../../src/lib/models/cemaneige';
import { parseForcingCsv } from '../../src/lib/models/forcing';
import { alignSeries, computeMetrics } from '../../src/lib/models/metrics';
import { simulateGr4j } from '../../src/lib/models/simulation';
import type { Ligne } from './gr4j-echantillon.mts';

const [DIR, MODE, OUT, kArg, nArg] = process.argv.slice(2);
if (!DIR || !OUT || (MODE !== 'gr4j' && MODE !== 'neige'))
  throw new Error('Usage : npx tsx scripts/validation/gr4j-sceua-echantillon.mts <dossier CAMELS> <gr4j|neige> <sortie.json> [lot k] [nombre de lots N]');
const K = Number(kArg ?? 0);
const N = Number(nArg ?? 1);
const SNOW = MODE === 'neige';
const SEEDS = SNOW ? [1, 2, 3] : [1, 2, 3, 4, 5];
const SEUIL_NEIGE = 0.15;
const CAL = { start: '2002-01-01', end: '2012-12-31' };
const CTRL = { start: '2013-01-01', end: '2023-12-31' };

export interface Essai {
  method: 'locale' | 'sceua';
  seed?: number;
  kgeCal: number;
  kgeCtrl: number | null;
  pbiasCtrl: number | null;
  /** X1, X2, X3, X4 (puis CNX1, CNX2) */
  params: number[];
  atBound: string[];
  evaluations: number;
  ms: number;
  stop?: string;
  loops?: number;
  /** Jeux évalués à moins de 0,01 du meilleur KGE : nombre et étendues */
  near: { count: number; ranges: Record<string, [number, number]> };
}
export interface LigneSce {
  id: string;
  name: string;
  areaKm2: number;
  snowFraction: number;
  aridityPm: number | null;
  mode: 'gr4j' | 'neige';
  statut: 'ok' | 'non calé';
  raison?: string;
  essais?: Essai[];
}

const v62 = JSON.parse(readFileSync(join(DIR, 'resultats.json'), 'utf8')) as Ligne[];
const sel = v62.filter((l) => l.statut === 'ok' && (!SNOW || l.climat.snowFraction >= SEUIL_NEIGE)).filter((_, i) => i % N === K);
const out: LigneSce[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const done = new Set(out.map((l) => l.id));
console.log(`Mode ${MODE}, lot ${K}/${N} : ${sel.length} bassins (${done.size} déjà traités)`);
const t00 = performance.now();
for (const l of sel) {
  if (done.has(l.id)) continue;
  const L: LigneSce = { id: l.id, name: l.name, areaKm2: l.areaKm2!, snowFraction: l.climat.snowFraction, aridityPm: l.climat.aridityPm, mode: MODE, statut: 'non calé' };
  try {
    const f = parseForcingCsv(readFileSync(join(DIR, `forcage_${l.id}.csv`), 'utf8'), { name: l.id, latitudeDeg: l.lat });
    const u = JSON.parse(readFileSync(join(DIR, 'usgs', `debits_${l.id}.json`), 'utf8'));
    const obs = { dates: u.points.map((p: { date: string }) => p.date), values: u.points.map((p: { q: number | null }) => p.q) };
    const snowCfg = SNOW ? { hypso: null, params: CEMANEIGE_DEFAULT_PARAMS } : undefined;
    const base: CalibrationConfig = { areaKm2: l.areaKm2!, ...CAL, snow: snowCfg };
    const essai = (c: CalibrationResult): Essai => {
      const sim = simulateGr4j(f, { params: c.params, areaKm2: l.areaKm2!, ...CTRL, snow: SNOW ? { hypso: null, params: c.snowParams! } : undefined });
      const m = computeMetrics(alignSeries({ dates: sim.dates, values: sim.qM3s }, obs));
      const p = [c.params.x1, c.params.x2, c.params.x3, c.params.x4, ...(c.snowParams ? [c.snowParams.cnx1, c.snowParams.cnx2] : [])];
      return {
        method: c.method,
        ...(c.search ? { seed: c.search.seed, stop: c.search.stop, loops: c.search.loops } : {}),
        kgeCal: c.metrics.kge,
        kgeCtrl: m.ok ? m.metrics.kge : null,
        pbiasCtrl: m.ok ? m.metrics.pbias : null,
        params: p,
        atBound: c.atBound,
        evaluations: c.evaluations,
        ms: Math.round(c.runtimeMs),
        near: { count: c.nearOptimal.count, ranges: c.nearOptimal.ranges as Record<string, [number, number]> },
      };
    };
    L.essais = [essai(calibrateGr4j(f, obs, base))];
    for (const seed of SEEDS) L.essais.push(essai(calibrateGr4j(f, obs, { ...base, method: 'sceua', seed })));
    L.statut = 'ok';
  } catch (e) {
    L.raison = (e as Error).message;
  }
  out.push(L);
  writeFileSync(OUT, JSON.stringify(out));
  if (L.essais) {
    const [loc, ...sce] = L.essais;
    const best = Math.max(...sce.map((s) => s.kgeCal));
    console.log(
      `${l.id} : KGE cal locale ${loc.kgeCal.toFixed(4)} / SCE max ${best.toFixed(4)} (écart graines ${(best - Math.min(...sce.map((s) => s.kgeCal))).toFixed(4)}) ; ` +
        `${sce.map((s) => s.evaluations).join(',')} évaluations (${out.length}/${sel.length}, ${((performance.now() - t00) / 1000).toFixed(0)} s)`,
    );
  } else console.log(`${l.id} : ${L.raison}`);
}
console.log(`${out.filter((l) => l.statut === 'ok').length} bassins traités sur ${out.length}`);
