/**
 * Connecteur Hub'Eau — API Hydrométrie v2 (https://hubeau.eaufrance.fr).
 * Opérations utilisées, vérifiées le 21/12/2026 : `referentiel/sites`,
 * `referentiel/stations`, `obs_elab` (grandeur QmnJ, débit moyen journalier).
 *
 * Faits documentés par le producteur et contrôlés sur des réponses réelles :
 *   - débits en l/s (÷ 1000 pour des m³/s), dates en UTC ;
 *   - licence Ouverte Etalab : citer l'auteur des données ;
 *   - interrogé avec un code de SITE, `obs_elab` renvoie la série du site
 *     (`code_station` nul) ET celles de chacune de ses stations, aux mêmes
 *     dates et parfois avec des valeurs très différentes : une seule série
 *     doit être retenue ;
 *   - pagination par curseur (`next`), lien `next` présent même sur la
 *     dernière page : l'arrêt se fait sur le nombre total (`count`).
 */
import { buildDaily } from './daily';
import { getJson, ObsError, withQuery, type HttpOptions } from './http';
import type { LonLatBox, ObsPoint, ObsPointStatus, ObsSeries, ObsStation, ObsValidation } from './types';

export const HUBEAU_BASE = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie';
export const HUBEAU_SOURCE = "Hub'Eau — API Hydrométrie v2 (SCHAPI / Hydroportail), opération obs_elab";
export const HUBEAU_LICENCE = 'Licence Ouverte Etalab (citer l’auteur : Hub’Eau / Hydroportail)';
const LS_TO_M3S = 0.001;
const MAX_ROWS = 200000;

interface HubPage<T> {
  count: number;
  next: string | null;
  data: T[];
}

export interface HubSite {
  code_site: string;
  libelle_site: string | null;
  type_site: string | null;
  surface_bv: number | null;
  longitude_site: number | null;
  latitude_site: number | null;
  libelle_cours_eau: string | null;
  grandeur_hydro?: string | null;
}

export interface HubStation {
  code_station: string;
  code_site: string;
  en_service: boolean | null;
  date_ouverture_station?: string | null;
  date_fermeture_station?: string | null;
}

export interface HubObsElab {
  code_site: string;
  code_station: string | null;
  date_obs_elab: string;
  resultat_obs_elab: number | null;
  code_statut?: number | null;
  libelle_statut?: string | null;
  libelle_qualification?: string | null;
  libelle_methode?: string | null;
  grandeur_hydro_elab?: string;
}

const bboxParam = (b: LonLatBox) => [b.west, b.south, b.east, b.north].map((v) => v.toFixed(5)).join(',');

export const hubeauSitesUrl = (b: LonLatBox) => withQuery(`${HUBEAU_BASE}/referentiel/sites`, { bbox: bboxParam(b), format: 'json', size: 10000 });
export const hubeauStationsUrl = (b: LonLatBox) => withQuery(`${HUBEAU_BASE}/referentiel/stations`, { bbox: bboxParam(b), format: 'json', size: 10000 });
export const hubeauObsElabUrl = (site: string, start: string, end: string) =>
  withQuery(`${HUBEAU_BASE}/obs_elab`, { code_entite: site, grandeur_hydro_elab: 'QmnJ', date_debut_obs_elab: start, date_fin_obs_elab: end, size: 20000 });

/** Sites de mesure de débit de l'emprise, avec l'état de service de leurs stations. */
export function parseHubeauSites(sites: HubSite[], stations: HubStation[]): ObsStation[] {
  const bySite = new Map<string, HubStation[]>();
  for (const s of stations) {
    if (!s?.code_site) continue;
    const l = bySite.get(s.code_site) ?? [];
    l.push(s);
    bySite.set(s.code_site, l);
  }
  const out: ObsStation[] = [];
  for (const s of sites) {
    if (!s?.code_site || s.longitude_site == null || s.latitude_site == null) continue;
    // Sites de jaugeages ponctuels : pas de série continue de débits.
    if (s.type_site === 'PONCTUEL') continue;
    const st = bySite.get(s.code_site) ?? [];
    const notes: string[] = [];
    if (s.type_site && s.type_site !== 'STANDARD') notes.push(`Type de site : ${s.type_site}`);
    if (st.length === 0) notes.push('Aucune station rattachée dans l’emprise');
    out.push({
      provider: 'hubeau',
      id: s.code_site,
      name: s.libelle_site ?? s.code_site,
      river: s.libelle_cours_eau ?? null,
      lon: s.longitude_site,
      lat: s.latitude_site,
      areaKm2: typeof s.surface_bv === 'number' && s.surface_bv > 0 ? s.surface_bv : null,
      areaNote: typeof s.surface_bv === 'number' && s.surface_bv > 0 ? 'surface_bv publiée par Hub’Eau (km²)' : null,
      active: st.length ? st.some((x) => x.en_service === true) : null,
      period: null,
      seriesRef: s.code_site,
      notes,
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function hubeauStatus(r: HubObsElab): ObsPointStatus {
  const m = norm(r.libelle_methode);
  if (m.includes('reconstitu') || m.includes('interpol')) return 'reconstituee';
  if (m.includes('calcul')) return 'calculee';
  return 'reelle';
}

export function hubeauValidation(r: HubObsElab): ObsValidation {
  const c = r.code_statut;
  if (c === 16) return 'validee';
  if (c === 12 || c === 8) return 'provisoire';
  if (c === 4 || c === 0) return 'brute';
  const l = norm(r.libelle_statut);
  if (l.includes('pre-valid') || l.includes('corrig')) return 'provisoire';
  if (l.includes('valid')) return 'validee';
  return 'brute';
}

/**
 * Choix de la série : celle du site (code_station nul) si elle existe, sinon
 * la station `fallbackStation` ou, à défaut, la station la plus fournie.
 */
export function selectHubeauSeries(rows: HubObsElab[], fallbackStation?: string): { rows: HubObsElab[]; note: string } {
  const qm = rows.filter((r) => !r.grandeur_hydro_elab || r.grandeur_hydro_elab === 'QmnJ');
  const site = qm.filter((r) => r.code_station == null);
  const others = new Map<string, number>();
  for (const r of qm) if (r.code_station != null) others.set(r.code_station, (others.get(r.code_station) ?? 0) + 1);
  if (site.length) {
    const ignored = [...others.keys()];
    return { rows: site, note: ignored.length ? `Série du site retenue ; séries des stations ${ignored.join(', ')} écartées (dates communes, valeurs non cumulables).` : 'Série du site.' };
  }
  if (others.size === 0) return { rows: [], note: 'Aucune valeur publiée.' };
  const pick = fallbackStation && others.has(fallbackStation) ? fallbackStation : [...others.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const ignored = [...others.keys()].filter((k) => k !== pick);
  return {
    rows: qm.filter((r) => r.code_station === pick),
    note: `Pas de série au niveau du site : série de la station ${pick} retenue${ignored.length ? ` ; stations ${ignored.join(', ')} écartées` : ''}.`,
  };
}

export function hubeauPoints(rows: HubObsElab[]): ObsPoint[] {
  return rows.map((r) => ({
    date: String(r.date_obs_elab).slice(0, 10),
    q: typeof r.resultat_obs_elab === 'number' && Number.isFinite(r.resultat_obs_elab) ? r.resultat_obs_elab * LS_TO_M3S : null,
    status: hubeauStatus(r),
    validation: hubeauValidation(r),
    quality: [r.libelle_statut, r.libelle_qualification, r.libelle_methode].filter(Boolean).join(' · ') || null,
  }));
}

/** Suit la pagination par curseur jusqu'au nombre annoncé. */
async function fetchAll<T>(url: string, opt: HttpOptions, requests: string[]): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = url;
  let count = Infinity;
  for (let page = 0; next && out.length < count; page++) {
    if (page > 50 || out.length > MAX_ROWS) throw new ObsError('volume', 'Réponse trop volumineuse : réduisez la période ou l’emprise.');
    requests.push(next);
    const p: HubPage<T> = await getJson<HubPage<T>>(next, opt);
    if (!p || !Array.isArray(p.data)) throw new ObsError('format', 'Réponse Hub’Eau inattendue (champ data absent).');
    count = typeof p.count === 'number' ? p.count : out.length + p.data.length;
    if (p.data.length === 0) break;
    out.push(...p.data);
    next = p.next ?? null;
  }
  return out;
}

export async function searchHubeau(b: LonLatBox, opt: HttpOptions = {}): Promise<{ stations: ObsStation[]; requests: string[] }> {
  const requests: string[] = [];
  const [sites, stations] = await Promise.all([fetchAll<HubSite>(hubeauSitesUrl(b), opt, requests), fetchAll<HubStation>(hubeauStationsUrl(b), opt, requests)]);
  return { stations: parseHubeauSites(sites, stations), requests };
}

export async function fetchHubeauDaily(st: Pick<ObsStation, 'id' | 'name' | 'seriesRef'>, start: string, end: string, opt: HttpOptions = {}): Promise<ObsSeries> {
  const requests: string[] = [];
  const rows = await fetchAll<HubObsElab>(hubeauObsElabUrl(st.seriesRef, start, end), opt, requests);
  const sel = selectHubeauSeries(rows);
  const d = buildDaily(hubeauPoints(sel.rows), start, end);
  const processing = [sel.note, 'Débits convertis de l/s en m³/s (÷ 1000).', 'Jours sans valeur publiée conservés comme lacunes (aucun comblement par HydroR).'];
  if (d.conflicts.length) processing.push(`${d.conflicts.length} date(s) publiée(s) deux fois avec des valeurs différentes dans la série retenue : première valeur gardée.`);
  return {
    provider: 'hubeau',
    stationId: st.id,
    stationName: st.name,
    variable: 'QmnJ',
    label: 'Débit moyen journalier',
    unit: 'm³/s',
    start,
    end,
    points: d.points,
    counts: d.counts,
    provenance: { source: HUBEAU_SOURCE, licence: HUBEAU_LICENCE, requests, retrievedAt: new Date().toISOString(), sourceUnit: 'l/s', toM3s: LS_TO_M3S, processing },
  };
}
