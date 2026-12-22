/**
 * GR4J sur des bassins français avec une pluie multi-stations GHCN (V6.3),
 * repli faute d'accès à la réanalyse SAFRAN (SIM2, data.gouv injoignable).
 *
 * Question posée : sur les mêmes bassins, une pluie moyennée sur plusieurs
 * pluviomètres change-t-elle les résultats par rapport à la pluie de la
 * seule station la plus proche (protocole de la V5) ?
 *
 * Données :
 *   - débits : connecteur Hub'Eau de l'application (fetchHubeauDaily) ;
 *   - sites : référentiel Hub'Eau, type STANDARD, influence générale codée 1,
 *     surface publiée de 10 à 5 000 km², altitude du site < 700 m ;
 *   - pluie et température : NOAA GHCN-Daily, stations françaises (préfixe
 *     FR) dont la pluie couvre au moins 80 % des jours de 2001–2023, valeurs
 *     sans indicateur de qualité ; stations distantes de moins de 2 km
 *     regroupées (même site publié sous deux identifiants).
 *
 * Deux forçages par bassin, même température, même protocole :
 *   - « mono » : station la plus proche de l'exutoire ; les jours où elle
 *     n'a pas de valeur, station suivante dans l'ordre des distances
 *     (substitution comptée) ;
 *   - « multi » : moyenne pondérée par l'inverse du carré de la distance
 *     (distance plancher de 5 km) des stations situées à moins de
 *     R = 15 km + 2·√(S/π) de l'exutoire et ayant une valeur ce jour-là ;
 *     si aucune n'en a, station disponible la plus proche (comptée).
 *   L'exutoire n'est pas le centre du bassin : sans contour, ce rayon est une
 *   approximation, pas une moyenne sur le bassin.
 *   - température : même pondération que « multi », sur les stations ayant
 *     TMAX et TMIN ; jours sans aucune valeur : moyenne du jour calendaire
 *     (comptés). L'ETP est calculée par HydroR (Oudin) à la latitude du site.
 * Sélection : au moins 2 stations dans R, station la plus proche à moins de
 * 40 km. Calage KGE 2002–2012, contrôle 2013–2023 (protocole V5 et V6.2).
 *
 *   npx tsx scripts/validation/gr4j-france-ghcn.mts <dossier de travail>
 * Le dossier reçoit le référentiel, les fichiers GHCN, les forçages et les
 * résultats (resultats.json). Synthèse : gr4j-france-ghcn-synthese.mts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseForcingCsv } from '../../src/lib/models/forcing';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { simulateGr4j } from '../../src/lib/models/simulation';
import { alignSeries, annualPeaks, computeMetrics, seasonalBenchmarkNse } from '../../src/lib/models/metrics';
import { GR4J_MEDIAN_PARAMS, Gr4jParams } from '../../src/lib/models/gr4j';
import { fetchHubeauDaily, HUBEAU_BASE } from '../../src/lib/obs/hubeau';
import type { ObsSeries } from '../../src/lib/obs/types';

const DIR = process.argv[2];
if (!DIR) throw new Error('Usage : npx tsx scripts/validation/gr4j-france-ghcn.mts <dossier de travail>');
const G = join(DIR, 'ghcn');
mkdirSync(G, { recursive: true });
mkdirSync(join(DIR, 'debits'), { recursive: true });
mkdirSync(join(DIR, 'forcages'), { recursive: true });
const NOAA = 'https://noaa-ghcn-pds.s3.amazonaws.com';
const D0 = '2001-01-01';
const D1 = '2023-12-31';
const CAL = { start: '2002-01-01', end: '2012-12-31' };
const CTRL = { start: '2013-01-01', end: '2023-12-31' };

async function cached(file: string, url: string) {
  if (!existsSync(file)) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status} : ${url}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  return readFileSync(file, 'utf8');
}

const km = (la1: number, lo1: number, la2: number, lo2: number) => {
  const r = Math.PI / 180;
  const x = (lo2 - lo1) * r * Math.cos(((la1 + la2) / 2) * r);
  const y = (la2 - la1) * r;
  return 6371 * Math.hypot(x, y);
};

// ---- Jours ----
const days: string[] = [];
for (let t = Date.parse(`${D0}T00:00:00Z`); t <= Date.parse(`${D1}T00:00:00Z`); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
const dayIdx = new Map(days.map((d, i) => [d, i]));
const N = days.length;

// ---- Stations GHCN ----
const inv = await cached(join(DIR, 'ghcnd-inventory.txt'), `${NOAA}/ghcnd-inventory.txt`);
const meta = await cached(join(DIR, 'ghcnd-stations.txt'), `${NOAA}/ghcnd-stations.txt`);
const pos = new Map<string, { lat: number; lon: number; name: string }>();
for (const l of meta.split('\n')) if (l.startsWith('FR')) pos.set(l.slice(0, 11), { lat: Number(l.slice(12, 20)), lon: Number(l.slice(21, 30)), name: l.slice(41, 71).trim() });
const cand = [
  ...new Set(
    inv
      .split('\n')
      .filter((l) => l.startsWith('FR'))
      .map((l) => l.split(/\s+/))
      .filter((c) => c[3] === 'PRCP' && Number(c[4]) <= 2001 && Number(c[5]) >= 2023)
      .map((c) => c[0]),
  ),
];
interface Ghcn {
  id: string;
  lat: number;
  lon: number;
  name: string;
  p: Float64Array;
  t: Float64Array; // (TMAX + TMIN) / 2
  nP: number;
}
const all: Ghcn[] = [];
for (const id of cand) {
  const txt = await cached(join(G, `${id}.csv`), `${NOAA}/csv/by_station/${id}.csv`);
  const p = new Float64Array(N).fill(NaN);
  const tx = new Float64Array(N).fill(NaN);
  const tn = new Float64Array(N).fill(NaN);
  for (const line of txt.split('\n')) {
    const c = line.split(',');
    if (c.length < 6 || c[5] !== '') continue;
    const i = dayIdx.get(`${c[1].slice(0, 4)}-${c[1].slice(4, 6)}-${c[1].slice(6, 8)}`);
    if (i === undefined) continue;
    const v = Number(c[3]) / 10;
    if (c[2] === 'PRCP') p[i] = v;
    else if (c[2] === 'TMAX') tx[i] = v;
    else if (c[2] === 'TMIN') tn[i] = v;
  }
  const t = new Float64Array(N);
  for (let i = 0; i < N; i++) t[i] = (tx[i] + tn[i]) / 2;
  let nP = 0;
  for (let i = 0; i < N; i++) if (Number.isFinite(p[i])) nP++;
  const ps = pos.get(id)!;
  all.push({ id, ...ps, p, t, nP });
}
// Couverture ≥ 80 % ; regroupement des stations à moins de 2 km (on garde la plus complète)
const stations: Ghcn[] = [];
for (const s of all.filter((x) => x.nP >= 0.8 * N).sort((a, b) => b.nP - a.nP)) {
  if (stations.every((k) => km(s.lat, s.lon, k.lat, k.lon) > 2)) stations.push(s);
}
console.log(`GHCN : ${cand.length} stations françaises candidates, ${stations.length} retenues (pluie ≥ 80 %, regroupement à 2 km)`);

// ---- Sites Hub'Eau ----
const ref = JSON.parse(await cached(join(DIR, 'sites.json'), `${HUBEAU_BASE}/referentiel/sites?format=json&size=10000&bbox=-5.5,41.2,10,51.2`));
interface Site {
  code_site: string;
  libelle_site: string;
  longitude_site: number;
  latitude_site: number;
  altitude_site: number | null;
  surface_bv: number | null;
  influence_generale_site: number | null;
  type_site: string;
}
const eligible = (ref.data as Site[]).filter(
  (s) => s.type_site === 'STANDARD' && s.influence_generale_site === 1 && s.surface_bv && s.surface_bv >= 10 && s.surface_bv <= 5000 && s.altitude_site !== null && s.altitude_site < 700,
);

interface Choix {
  site: Site;
  radiusKm: number;
  near: { s: Ghcn; d: number }[];
  inR: { s: Ghcn; d: number }[];
}
const choix: Choix[] = [];
for (const site of eligible) {
  const near = stations.map((s) => ({ s, d: km(site.latitude_site, site.longitude_site, s.lat, s.lon) })).sort((a, b) => a.d - b.d);
  const radiusKm = 15 + 2 * Math.sqrt(site.surface_bv! / Math.PI);
  const inR = near.filter((x) => x.d <= radiusKm);
  if (inR.length >= 2 && near[0].d <= 40) choix.push({ site, radiusKm, near, inR });
}
console.log(`Hub'Eau : ${(ref.data as Site[]).length} sites, ${eligible.length} éligibles, ${choix.length} retenus (≥ 2 stations dans R, la plus proche à moins de 40 km)`);

// ---- Forçages ----
function forcing(c: Choix, mode: 'mono' | 'multi') {
  const p = new Array<number>(N);
  const t = new Array<number>(N);
  let subst = 0;
  let tFill = 0;
  const w = (d: number) => 1 / Math.max(d, 5) ** 2;
  for (let i = 0; i < N; i++) {
    if (mode === 'mono') {
      const k = c.near.findIndex((x) => Number.isFinite(x.s.p[i]));
      p[i] = c.near[k].s.p[i];
      if (k > 0) subst++;
    } else {
      let sw = 0;
      let sv = 0;
      for (const x of c.inR)
        if (Number.isFinite(x.s.p[i])) {
          sw += w(x.d);
          sv += w(x.d) * x.s.p[i];
        }
      if (sw > 0) p[i] = sv / sw;
      else {
        p[i] = c.near.find((x) => Number.isFinite(x.s.p[i]))!.s.p[i];
        subst++;
      }
    }
    let sw = 0;
    let sv = 0;
    const tSrc = c.inR.some((x) => Number.isFinite(x.s.t[i])) ? c.inR : c.near.slice(0, 3);
    for (const x of tSrc)
      if (Number.isFinite(x.s.t[i])) {
        sw += w(x.d);
        sv += w(x.d) * x.s.t[i];
      }
    t[i] = sw > 0 ? sv / sw : NaN;
  }
  // Jours sans température : moyenne du jour calendaire
  const reg = new Map<string, { s: number; n: number }>();
  for (let i = 0; i < N; i++)
    if (Number.isFinite(t[i])) {
      const e = reg.get(days[i].slice(5)) ?? { s: 0, n: 0 };
      e.s += t[i];
      e.n++;
      reg.set(days[i].slice(5), e);
    }
  for (let i = 0; i < N; i++)
    if (!Number.isFinite(t[i])) {
      const e = reg.get(days[i].slice(5)) ?? reg.get('02-28')!;
      t[i] = e.s / e.n;
      tFill++;
    }
  const used = mode === 'mono' ? c.near[0] : null;
  const lines = [
    `# Pluie : NOAA GHCN-Daily, ${mode === 'mono' ? `station la plus proche ${used!.s.id} (${used!.s.name}, ${used!.d.toFixed(1)} km), suivante si lacune` : `moyenne 1/d² de ${c.inR.length} stations à moins de ${c.radiusKm.toFixed(0)} km de l'exutoire (${c.inR.map((x) => `${x.s.id} ${x.d.toFixed(0)} km`).join(', ')})`} ; ${subst} jour(s) substitué(s)`,
    `# Température : moyenne 1/d² de (TMAX+TMIN)/2 ; ${tFill} jour(s) remplacé(s) par la moyenne du jour calendaire ; ETP calculée par HydroR (Oudin)`,
    '# Données GHCN-Daily : NOAA NCEI, domaine public ; préparation : scripts/validation/gr4j-france-ghcn.mts',
    'date;pluie;temperature',
  ];
  for (let i = 0; i < N; i++) lines.push(`${days[i]};${p[i].toFixed(2)};${t[i].toFixed(2)}`);
  return { csv: lines.join('\n'), subst, tFill, pMean: p.reduce((a, b) => a + b, 0) / N };
}

async function debits(site: Site): Promise<ObsSeries> {
  const f = join(DIR, 'debits', `${site.code_site}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  let s: ObsSeries | null = null;
  for (let k = 0; !s; k++) {
    try {
      s = await fetchHubeauDaily({ id: site.code_site, name: site.libelle_site, seriesRef: site.code_site }, D0, D1);
    } catch (e) {
      if (k >= 4) throw e;
      await new Promise((r) => setTimeout(r, 3000 * 2 ** k));
    }
  }
  writeFileSync(f, JSON.stringify(s));
  return s;
}

interface Variante {
  pMean: number;
  subst: number;
  tFill: number;
  statut: 'ok' | 'non calé';
  raison?: string;
  cal?: { kge: number; nse: number; params: Gr4jParams; atBound: string[]; evaluations: number };
  ctrl?: { kge: number; nse: number; r: number; alpha: number; beta: number; pbias: number; bench: number | null; coverage: number; peakMedErr: number | null };
  med?: { kge: number; nse: number };
}
export interface LigneFr {
  id: string;
  name: string;
  lat: number;
  lon: number;
  altitude: number;
  areaKm2: number;
  radiusKm: number;
  nInR: number;
  nearestKm: number;
  valeurs?: number;
  statut: 'ok' | 'non calé';
  raison?: string;
  mono?: Variante;
  multi?: Variante;
}

const out: LigneFr[] = [];
const t00 = performance.now();
for (const c of choix) {
  const s = c.site;
  const L: LigneFr = {
    id: s.code_site,
    name: s.libelle_site,
    lat: s.latitude_site,
    lon: s.longitude_site,
    altitude: s.altitude_site!,
    areaKm2: s.surface_bv!,
    radiusKm: c.radiusKm,
    nInR: c.inR.length,
    nearestKm: c.near[0].d,
    statut: 'non calé',
  };
  out.push(L);
  let series: ObsSeries;
  try {
    series = await debits(s);
  } catch (e) {
    L.raison = `Hub'Eau : ${(e as Error).message}`;
    continue;
  }
  L.valeurs = series.counts.values;
  const obs = { dates: series.points.map((p) => p.date), values: series.points.map((p) => p.q) };
  const area = s.surface_bv!;
  for (const mode of ['mono', 'multi'] as const) {
    const fc = forcing(c, mode);
    writeFileSync(join(DIR, 'forcages', `forcage_${s.code_site}_${mode}.csv`), fc.csv);
    const V: Variante = { pMean: fc.pMean, subst: fc.subst, tFill: fc.tFill, statut: 'non calé' };
    L[mode] = V;
    try {
      const f = parseForcingCsv(fc.csv, { name: `forcage_${s.code_site}_${mode}.csv`, latitudeDeg: s.latitude_site });
      const cal = calibrateGr4j(f, obs, { areaKm2: area, ...CAL });
      const run = (params: Gr4jParams) => {
        const sim = simulateGr4j(f, { params, areaKm2: area, ...CTRL });
        const al = alignSeries({ dates: sim.dates, values: sim.qM3s }, obs);
        const m = computeMetrics(al);
        if (!m.ok) throw new Error(`contrôle : ${m.reason}`);
        return { al, m: m.metrics };
      };
      const ct = run(cal.params);
      const md = run(GR4J_MEDIAN_PARAMS);
      const errs = annualPeaks(ct.al)
        .map((p) => p.relErr)
        .sort((a, b) => a - b);
      V.statut = 'ok';
      V.cal = { kge: cal.metrics.kge, nse: cal.metrics.nse, params: cal.params, atBound: cal.atBound, evaluations: cal.evaluations };
      V.ctrl = {
        kge: ct.m.kge,
        nse: ct.m.nse,
        r: ct.m.r,
        alpha: ct.m.alpha,
        beta: ct.m.beta,
        pbias: ct.m.pbias,
        bench: seasonalBenchmarkNse(ct.al),
        coverage: ct.al.coverage,
        peakMedErr: errs.length ? errs[Math.floor(errs.length / 2)] : null,
      };
      V.med = { kge: md.m.kge, nse: md.m.nse };
    } catch (e) {
      V.raison = (e as Error).message;
    }
  }
  if (L.mono?.statut === 'ok' && L.multi?.statut === 'ok') L.statut = 'ok';
  else L.raison = L.mono?.raison ?? L.multi?.raison;
  console.log(
    `${s.code_site} ${s.libelle_site} (${area} km², ${c.inR.length} st.) : ${L.statut === 'ok' ? `KGE ctrl mono ${L.mono!.ctrl!.kge.toFixed(2)} / multi ${L.multi!.ctrl!.kge.toFixed(2)} ; PBIAS ${L.mono!.ctrl!.pbias.toFixed(0)} % / ${L.multi!.ctrl!.pbias.toFixed(0)} %` : L.raison} (${((performance.now() - t00) / 1000).toFixed(0)} s)`,
  );
}
writeFileSync(join(DIR, 'resultats.json'), JSON.stringify(out, null, 1));
console.log(`${out.filter((l) => l.statut === 'ok').length} bassins calés avec les deux forçages sur ${out.length}`);
