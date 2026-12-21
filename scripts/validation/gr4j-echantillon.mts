/**
 * GR4J sur un échantillon élargi de bassins (V6.2) : les 671 bassins CAMELS
 * (États-Unis, Addor et al., 2017), pluie et température de bassin ERA5-Land
 * (Caravan-MultiMet, voir scripts/validation/caravan-extraction.py), débits
 * journaliers observés USGS lus par le connecteur de l'application
 * (fetchUsgsDaily, Water Data OGC API).
 *
 * Même protocole que l'étape E de la V5 (scripts/validation/gr4j-reel.mts) :
 * calage KGE sur 2002–2012, contrôle sur 2013–2023, mise en route de 365 j,
 * états initiaux par défaut ; jeu médian non calé en référence. L'ETP est
 * calculée par HydroR (Oudin, 2005) depuis la température journalière de
 * bassin, à la latitude de la station, par le lecteur de CSV de l'application.
 *
 * Réseau requis (api.waterdata.usgs.gov). N'est pas un test automatisé :
 * résultats consignés dans reports/v6/ECHANTILLON_ELARGI.md.
 *
 *   npx tsx scripts/validation/gr4j-echantillon.mts <dossier des forçages> [dossier cache]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseForcingCsv } from '../../src/lib/models/forcing';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { simulateGr4j } from '../../src/lib/models/simulation';
import { alignSeries, annualPeaks, computeMetrics, seasonalBenchmarkNse } from '../../src/lib/models/metrics';
import { GR4J_MEDIAN_PARAMS, Gr4jParams } from '../../src/lib/models/gr4j';
import { fetchUsgsDaily, SQMI_TO_KM2, USGS_BASE } from '../../src/lib/obs/usgs';
import type { ObsSeries } from '../../src/lib/obs/types';

const FORC = process.argv[2];
if (!FORC) throw new Error('Usage : npx tsx scripts/validation/gr4j-echantillon.mts <dossier des forçages> [dossier cache]');
const CACHE = process.argv[3] ?? join(FORC, 'usgs');
mkdirSync(CACHE, { recursive: true });
const CAL = { start: '2002-01-01', end: '2012-12-31' };
const CTRL = { start: '2013-01-01', end: '2023-12-31' };

interface Climat {
  pMean: number;
  petPmMean: number;
  aridityPm: number | null;
  snowFraction: number;
  sweMean: number;
  sweMax: number;
  tMean: number;
}
const climat = JSON.parse(readFileSync(join(FORC, 'climat.json'), 'utf8')) as Record<string, Climat>;

async function getJson(url: string, tries = 5): Promise<any> {
  for (let k = 0; ; k++) {
    const r = await fetch(url);
    if (r.ok) return r.json();
    if (k >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`HTTP ${r.status} : ${url}`);
    await new Promise((res) => setTimeout(res, 2000 * 2 ** k));
  }
}

interface Station {
  id: string;
  name: string;
  lat: number;
  lon: number;
  areaKm2: number | null;
  seriesRef: string | null;
}
async function station(sid: string): Promise<Station> {
  const f = join(CACHE, `station_${sid}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  const loc = await getJson(`${USGS_BASE}/monitoring-locations/items/USGS-${sid}?f=json`);
  const ts = await getJson(`${USGS_BASE}/time-series-metadata/items?f=json&monitoring_location_id=USGS-${sid}&parameter_code=00060&statistic_id=00003`);
  const feats = (ts.features ?? []) as { id: string; properties: { primary: string | null } }[];
  const prim = feats.find((x) => x.properties.primary === 'Primary') ?? feats[0];
  const da = loc.properties?.drainage_area;
  const st: Station = {
    id: sid,
    name: loc.properties?.monitoring_location_name ?? sid,
    lon: loc.geometry.coordinates[0],
    lat: loc.geometry.coordinates[1],
    areaKm2: typeof da === 'number' && da > 0 ? da * SQMI_TO_KM2 : null,
    seriesRef: prim?.id ?? null,
  };
  writeFileSync(f, JSON.stringify(st));
  return st;
}
async function debits(st: Station): Promise<ObsSeries> {
  const f = join(CACHE, `debits_${st.id}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  let s: ObsSeries | null = null;
  for (let k = 0; !s; k++) {
    try {
      s = await fetchUsgsDaily({ id: st.id, name: st.name, seriesRef: st.seriesRef! }, '2001-01-01', '2023-12-31');
    } catch (e) {
      if (k >= 4) throw e;
      await new Promise((res) => setTimeout(res, 3000 * 2 ** k));
    }
  }
  writeFileSync(f, JSON.stringify(s));
  return s;
}

export interface Ligne {
  id: string;
  name: string;
  lat: number;
  lon: number;
  areaKm2: number | null;
  climat: Climat;
  statut: 'ok' | 'non calé';
  raison?: string;
  valeurs?: number;
  cal?: { kge: number; nse: number; pairs: number; evaluations: number; ms: number; atBound: string[]; params: Gr4jParams };
  ctrl?: { kge: number; nse: number; r: number; alpha: number; beta: number; pbias: number; coverage: number; pairs: number; bench: number | null; peakMedErr: number | null; peakYears: number };
  med?: { kge: number; nse: number };
  petOudinMean?: number;
}

const ids = Object.keys(climat).sort();
const lignes: Ligne[] = [];
const t00 = performance.now();
// Téléchargements (4 en parallèle), puis modélisation séquentielle
const queue = [...ids];
const stations = new Map<string, Station | Error>();
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let sid = queue.shift(); sid; sid = queue.shift()) {
      try {
        const st = await station(sid);
        if (st.seriesRef) await debits(st);
        stations.set(sid, st);
      } catch (e) {
        stations.set(sid, e as Error);
      }
      if (stations.size % 50 === 0) console.log(`USGS : ${stations.size}/${ids.length} (${((performance.now() - t00) / 1000).toFixed(0)} s)`);
    }
  }),
);
for (const sid of ids) {
  const st = stations.get(sid)!;
  const base = { id: sid, climat: climat[sid] };
  if (st instanceof Error) {
    lignes.push({ ...base, name: sid, lat: NaN, lon: NaN, areaKm2: null, statut: 'non calé', raison: `USGS : ${st.message}` });
    continue;
  }
  const L: Ligne = { ...base, name: st.name, lat: st.lat, lon: st.lon, areaKm2: st.areaKm2, statut: 'non calé' };
  lignes.push(L);
  if (!st.seriesRef) {
    L.raison = 'aucune série de débit journalier USGS';
    continue;
  }
  if (!st.areaKm2) {
    L.raison = 'surface drainée non publiée';
    continue;
  }
  const series = await debits(st);
  L.valeurs = series.counts.values;
  const obs = { dates: series.points.map((p) => p.date), values: series.points.map((p) => p.q) };
  const f = parseForcingCsv(readFileSync(join(FORC, `forcage_${sid}.csv`), 'utf8'), { name: `forcage_${sid}.csv`, latitudeDeg: st.lat });
  const area = st.areaKm2;
  try {
    const t0 = performance.now();
    const cal = calibrateGr4j(f, obs, { areaKm2: area, ...CAL });
    const ms = performance.now() - t0;
    const run = (params: Gr4jParams) => {
      const s = simulateGr4j(f, { params, areaKm2: area, ...CTRL });
      const al = alignSeries({ dates: s.dates, values: s.qM3s }, obs);
      const m = computeMetrics(al);
      if (!m.ok) throw new Error(`contrôle : ${m.reason}`);
      return { al, m: m.metrics };
    };
    const c = run(cal.params);
    const med = run(GR4J_MEDIAN_PARAMS);
    const pk = annualPeaks(c.al);
    const errs = pk.map((p) => p.relErr).sort((a, b) => a - b);
    const i0 = f.dates.indexOf(CAL.start);
    const i1 = f.dates.indexOf(CTRL.end);
    let se = 0;
    for (let i = i0; i <= i1; i++) se += f.e[i] ?? 0;
    L.statut = 'ok';
    L.petOudinMean = se / (i1 - i0 + 1);
    L.cal = { kge: cal.metrics.kge, nse: cal.metrics.nse, pairs: cal.pairs, evaluations: cal.evaluations, ms, atBound: cal.atBound, params: cal.params };
    L.ctrl = {
      kge: c.m.kge,
      nse: c.m.nse,
      r: c.m.r,
      alpha: c.m.alpha,
      beta: c.m.beta,
      pbias: c.m.pbias,
      coverage: c.al.coverage,
      pairs: c.al.dates.length,
      bench: seasonalBenchmarkNse(c.al),
      peakMedErr: errs.length ? errs[Math.floor(errs.length / 2)] : null,
      peakYears: pk.length,
    };
    L.med = { kge: med.m.kge, nse: med.m.nse };
  } catch (e) {
    L.raison = (e as Error).message;
  }
  if (lignes.length % 50 === 0) console.log(`GR4J : ${lignes.length}/${ids.length} (${((performance.now() - t00) / 1000).toFixed(0)} s)`);
}
writeFileSync(join(FORC, 'resultats.json'), JSON.stringify(lignes, null, 1));
console.log(`${lignes.filter((l) => l.statut === 'ok').length} bassins calés sur ${lignes.length} ; durée ${((performance.now() - t00) / 1000).toFixed(0)} s`);
console.log(`Résultats : ${join(FORC, 'resultats.json')} ; synthèse : npx tsx scripts/validation/gr4j-echantillon-synthese.mts ${join(FORC, 'resultats.json')}`);
