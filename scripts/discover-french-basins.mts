/**
 * Découvre et vérifie des stations hydrométriques Hub'Eau représentatives
 * dans chacune des 13 régions métropolitaines françaises (en excluant les
 * 15 stations déjà intégrées). Enregistre les candidats vérifiés (QmnJ >= 3500
 * sur 2018-2023) dans /tmp/hydror-regional-candidates.json.
 *
 * Exécution : npx tsx scripts/discover-french-basins.mts
 */
import { writeFileSync } from 'node:fs';
import { FRENCH_BASINS } from '../src/data/frenchBasins';

export interface RegionDef {
  name: string;
  deps: string[];
  targetTotal: number;
  climateZone: 'oceanique' | 'parisien' | 'semi-continental' | 'montagne' | 'mediterraneen' | 'corse';
}

export const REGIONS: RegionDef[] = [
  { name: 'Auvergne-Rhône-Alpes', deps: ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'], targetTotal: 10, climateZone: 'montagne' },
  { name: 'Bourgogne-Franche-Comté', deps: ['21', '25', '39', '58', '70', '71', '89', '90'], targetTotal: 10, climateZone: 'semi-continental' },
  { name: 'Bretagne', deps: ['22', '29', '35', '56'], targetTotal: 10, climateZone: 'oceanique' },
  { name: 'Centre-Val de Loire', deps: ['18', '28', '36', '37', '41', '45'], targetTotal: 10, climateZone: 'parisien' },
  { name: 'Corse', deps: ['2A', '2B'], targetTotal: 10, climateZone: 'corse' },
  { name: 'Grand Est', deps: ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'], targetTotal: 10, climateZone: 'semi-continental' },
  { name: 'Hauts-de-France', deps: ['02', '59', '60', '62', '80'], targetTotal: 10, climateZone: 'parisien' },
  { name: 'Île-de-France', deps: ['77', '78', '91', '92', '93', '94', '95'], targetTotal: 10, climateZone: 'parisien' },
  { name: 'Normandie', deps: ['14', '27', '50', '61', '76'], targetTotal: 10, climateZone: 'oceanique' },
  { name: 'Nouvelle-Aquitaine', deps: ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'], targetTotal: 10, climateZone: 'oceanique' },
  { name: 'Occitanie', deps: ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'], targetTotal: 10, climateZone: 'mediterraneen' },
  { name: 'Pays de la Loire', deps: ['44', '49', '53', '72', '85'], targetTotal: 10, climateZone: 'oceanique' },
  { name: 'Provence-Alpes-Côte d’Azur', deps: ['04', '05', '06', '13', '83', '84'], targetTotal: 10, climateZone: 'mediterraneen' },
];

interface HubeauSite {
  code_site: string;
  libelle_site: string;
  libelle_cours_eau?: string | null;
  code_departement?: string | null;
  libelle_departement?: string | null;
  surface_bv?: number | null;
  longitude_site?: number | null;
  latitude_site?: number | null;
}

const existingCodes = new Set(FRENCH_BASINS.map((b) => b.stationCode));

function existingCountForRegion(regionName: string): number {
  const norm = regionName.toLowerCase();
  return FRENCH_BASINS.filter((b) => {
    const r = b.region.toLowerCase();
    if (norm === 'auvergne-rhône-alpes') return r.includes('ardèche') || r.includes('savoie');
    if (norm === 'occitanie') return r.includes('aveyron') || r.includes('occitanie');
    return r.startsWith(norm);
  }).length;
}

function normRiver(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(la |le |l'|l’|les |riviere |ruisseau |ru |torrent |gave d'|gave de |gave )/i, '')
    .replace(/[^a-z0-9]/g, '');
}

async function fetchSitesForDeps(deps: string[], minArea: number, maxArea: number): Promise<HubeauSite[]> {
  const all: HubeauSite[] = [];
  for (const dep of deps) {
    let url: string | null =
      `https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/sites?code_departement=${dep}&size=200`;
    while (url) {
      const res = await fetch(url);
      if (!res.ok) break;
      const j = (await res.json()) as { data?: HubeauSite[]; next?: string | null };
      for (const s of j.data ?? []) {
        if (
          s.code_site &&
          !existingCodes.has(s.code_site) &&
          typeof s.surface_bv === 'number' &&
          s.surface_bv >= minArea &&
          s.surface_bv <= maxArea &&
          typeof s.longitude_site === 'number' &&
          typeof s.latitude_site === 'number' &&
          s.libelle_site &&
          !/barrage|canal|bief|dérivation|derivation|usine|écluse|ecluse|restitu|rejet|station|prise|bassin|retenue|lac|étang|etang/i.test(s.libelle_site)
        ) {
          all.push(s);
        }
      }
      url = j.next ?? null;
      if (all.length > 500) break;
    }
  }
  return all;
}

async function checkQmnJCount(codeSite: string): Promise<number> {
  try {
    const url =
      `https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?code_entite=${codeSite}` +
      `&grandeur_hydro_elab=QmnJ&date_debut_obs_elab=2018-01-01&date_fin_obs_elab=2023-12-31&size=1`;
    const res = await fetch(url);
    if (!res.ok) return 0;
    const j = (await res.json()) as { count?: number };
    return j.count ?? 0;
  } catch {
    return 0;
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

function pickDiversePool(sites: HubeauSite[], maxPool: number): HubeauSite[] {
  // Trier d'abord par proximité d'une taille idéale (~180 km²), tout en diversifiant départements et cours d'eau
  const sorted = [...sites].sort((a, b) => {
    const da = Math.abs(Math.log((a.surface_bv ?? 180) / 180));
    const db = Math.abs(Math.log((b.surface_bv ?? 180) / 180));
    return da - db;
  });
  const byDep = new Map<string, HubeauSite[]>();
  for (const s of sorted) {
    const d = s.code_departement ?? '00';
    if (!byDep.has(d)) byDep.set(d, []);
    byDep.get(d)!.push(s);
  }
  const picked: HubeauSite[] = [];
  const usedRivers = new Set<string>();
  const usedCodes = new Set<string>();
  // Round-robin par département, rivière unique en priorité
  for (let pass = 0; pass < 2 && picked.length < maxPool; pass++) {
    let added = true;
    while (added && picked.length < maxPool) {
      added = false;
      for (const list of byDep.values()) {
        const idx = list.findIndex((s) => {
          if (usedCodes.has(s.code_site)) return false;
          if (pass === 0) {
            const rv = normRiver(s.libelle_cours_eau ?? s.libelle_site);
            return rv.length > 0 && !usedRivers.has(rv);
          }
          return true;
        });
        if (idx >= 0) {
          const s = list[idx];
          usedCodes.add(s.code_site);
          usedRivers.add(normRiver(s.libelle_cours_eau ?? s.libelle_site));
          picked.push(s);
          added = true;
          if (picked.length >= maxPool) break;
        }
      }
    }
  }
  return picked;
}

(async () => {
  const result: Record<string, any> = {};
  for (const reg of REGIONS) {
    const have = existingCountForRegion(reg.name);
    const need = Math.max(0, reg.targetTotal - have);
    // Corse et Île-de-France ont moins de stations : fenêtre élargie
    const isSmallReg = reg.name === 'Corse' || reg.name === 'Île-de-France';
    const minArea = isSmallReg ? 25 : 45;
    const maxArea = isSmallReg ? 600 : 480;
    const sites = await fetchSitesForDeps(reg.deps, minArea, maxArea);
    const pool = pickDiversePool(sites, Math.max(38, need * 4));
    const counts = await mapLimit(pool, 10, (s) => checkQmnJCount(s.code_site));
    const minObs = isSmallReg ? 1800 : 3500;
    let verified = pool
      .map((s, idx) => ({ ...s, obsCount: counts[idx] }))
      .filter((s) => s.obsCount >= minObs);
    // Si Corse/IDF encore juste, essayer tout le reste des sites avec un seuil >= 1000
    if (verified.length < need * 2 && sites.length > pool.length) {
      const seen = new Set(pool.map((p) => p.code_site));
      const extra = pickDiversePool(sites.filter((s) => !seen.has(s.code_site)), 40);
      const ec = await mapLimit(extra, 10, (s) => checkQmnJCount(s.code_site));
      verified = [
        ...verified,
        ...extra.map((s, idx) => ({ ...s, obsCount: ec[idx] })).filter((s) => s.obsCount >= 1000),
      ];
    }
    console.log(
      `${reg.name.padEnd(28)} | exist=${have} need=${need} | sites=${String(sites.length).padStart(3)} | pool=${String(pool.length).padStart(2)} | verified=${String(verified.length).padStart(2)}`,
    );
    result[reg.name] = {
      climateZone: reg.climateZone,
      existingCount: have,
      need,
      candidates: verified.map((s) => ({
        code: s.code_site,
        name: s.libelle_site,
        river: s.libelle_cours_eau ?? s.libelle_site,
        depCode: s.code_departement ?? '',
        depName: s.libelle_departement ?? '',
        areaKm2: s.surface_bv,
        lon: s.longitude_site,
        lat: s.latitude_site,
        obsCount: s.obsCount,
      })),
    };
  }
  writeFileSync('/tmp/hydror-regional-candidates.json', JSON.stringify(result, null, 2));
  console.log('\nÉcrit dans /tmp/hydror-regional-candidates.json');
})();
