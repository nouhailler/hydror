/**
 * Connecteur USGS — Water Data OGC API v1 (https://api.waterdata.usgs.gov).
 * Le service historique « WaterServices » (waterservices.usgs.gov) sera arrêté
 * le 22/02/2027 : il n'est pas utilisé.
 *
 * Collections utilisées, vérifiées le 21/12/2026 :
 *   - `time-series-metadata` : séries de débit journalier moyen
 *     (parameter_code 00060, statistic_id 00003) d'une emprise, avec période ;
 *   - `monitoring-locations` : nom et surface drainée (en milles carrés) ;
 *   - `daily` : valeurs, transmises en chaînes, en ft³/s, avec
 *     `approval_status` (Approved / Provisional) et `qualifier` (tableau,
 *     par exemple ["ESTIMATED", "ICE"]).
 * Une clé api.data.gov est facultative (limites plus hautes) ; sans clé, le
 * service répond HTTP 429 au-delà de son quota.
 */
import { buildDaily } from './daily';
import { getJson, ObsError, withQuery, type HttpOptions } from './http';
import type { LonLatBox, ObsPoint, ObsSeries, ObsStation } from './types';

export const USGS_BASE = 'https://api.waterdata.usgs.gov/ogcapi/v1/collections';
export const USGS_SOURCE = 'USGS — Water Data OGC API v1, collection daily (00060, statistique 00003)';
export const USGS_LICENCE = 'Données du gouvernement fédéral des États-Unis, domaine public pour l’essentiel (USGS)';
export const FT3S_TO_M3S = 0.028316846592;
export const SQMI_TO_KM2 = 2.589988110336;
const MAX_PAGES = 40;

interface Feature<P> {
  id: string;
  geometry: { type: 'Point'; coordinates: [number, number] } | null;
  properties: P;
}
interface FC<P> {
  features: Feature<P>[];
  links?: { rel: string; href: string }[];
}

export interface UsgsSeriesMeta {
  monitoring_location_id: string;
  begin: string | null;
  end: string | null;
  primary: string | null;
  unit_of_measure: string | null;
}
export interface UsgsLocation {
  monitoring_location_name: string | null;
  drainage_area: number | null;
  site_type_code?: string | null;
}
export interface UsgsDaily {
  time: string;
  value: string | number | null;
  unit_of_measure?: string | null;
  approval_status?: string | null;
  qualifier?: string[] | string | null;
}

const bboxParam = (b: LonLatBox) => [b.west, b.south, b.east, b.north].map((v) => v.toFixed(5)).join(',');

export const usgsSeriesUrl = (b: LonLatBox) =>
  withQuery(`${USGS_BASE}/time-series-metadata/items`, { f: 'json', bbox: bboxParam(b), parameter_code: '00060', statistic_id: '00003', limit: 10000 });
export const usgsLocationsUrl = (b: LonLatBox) =>
  withQuery(`${USGS_BASE}/monitoring-locations/items`, {
    f: 'json',
    bbox: bboxParam(b),
    site_type_code: 'ST',
    limit: 10000,
    properties: 'monitoring_location_name,drainage_area,site_type_code',
  });
export const usgsDailyUrl = (seriesId: string, start: string, end: string) =>
  withQuery(`${USGS_BASE}/daily/items`, {
    f: 'json',
    time_series_id: seriesId,
    time: `${start}/${end}`,
    limit: 50000,
    properties: 'time,value,unit_of_measure,approval_status,qualifier',
    skipGeometry: 'true',
  });

const day = (s: string | null) => (s ? s.slice(0, 10) : null);

/** Une station par point de mesure : la série « Primary » si elle existe, sinon la plus récente. */
export function parseUsgsStations(series: Feature<UsgsSeriesMeta>[], locations: Feature<UsgsLocation>[]): ObsStation[] {
  const loc = new Map(locations.map((f) => [f.id, f]));
  const best = new Map<string, Feature<UsgsSeriesMeta>>();
  const counts = new Map<string, number>();
  for (const s of series) {
    const id = s.properties?.monitoring_location_id;
    if (!id || !s.geometry) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
    const cur = best.get(id);
    const rank = (x: Feature<UsgsSeriesMeta>) => [x.properties.primary === 'Primary' ? 1 : 0, Date.parse(x.properties.end ?? '') || 0];
    if (!cur) best.set(id, s);
    else {
      const [a1, a2] = rank(s), [b1, b2] = rank(cur);
      if (a1 > b1 || (a1 === b1 && a2 > b2)) best.set(id, s);
    }
  }
  const out: ObsStation[] = [];
  for (const [id, s] of best) {
    const l = loc.get(id)?.properties;
    const [lon, lat] = s.geometry!.coordinates;
    const area = typeof l?.drainage_area === 'number' && l.drainage_area > 0 ? l.drainage_area * SQMI_TO_KM2 : null;
    const notes: string[] = [];
    const n = counts.get(id) ?? 1;
    if (n > 1) notes.push(`${n} séries de débit journalier : série ${s.properties.primary === 'Primary' ? 'principale (Primary)' : 'la plus récente'} retenue`);
    if (!l) notes.push('Fiche du point de mesure absente de la réponse (type de site différent de « Stream » ?)');
    const end = day(s.properties.end);
    out.push({
      provider: 'usgs',
      id,
      name: l?.monitoring_location_name ?? id,
      river: null,
      lon,
      lat,
      areaKm2: area,
      areaNote: area !== null ? `drainage_area USGS ${l!.drainage_area} mi² converti (× 2,59)` : null,
      // Série active si sa dernière valeur date de moins de 60 jours.
      active: end ? Date.now() - Date.parse(end) < 60 * 86400000 : null,
      period: s.properties.begin ? { begin: day(s.properties.begin)!, end } : null,
      seriesRef: s.id,
      notes,
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export function usgsPoints(rows: UsgsDaily[]): ObsPoint[] {
  return rows.map((r) => {
    const v = typeof r.value === 'number' ? r.value : r.value != null && r.value !== '' ? Number(r.value) : NaN;
    const qual = Array.isArray(r.qualifier) ? r.qualifier : r.qualifier ? [r.qualifier] : [];
    const up = qual.map((x) => String(x).toUpperCase());
    const unit = (r.unit_of_measure ?? 'ft^3/s').replace(/\s/g, '');
    if (unit !== 'ft^3/s' && unit !== 'ft3/s') throw new ObsError('format', `Unité USGS inattendue : ${r.unit_of_measure}.`);
    return {
      date: String(r.time).slice(0, 10),
      q: Number.isFinite(v) ? v * FT3S_TO_M3S : null,
      status: up.some((x) => x === 'ESTIMATED' || x === 'E') ? 'reconstituee' : 'reelle',
      validation: r.approval_status === 'Approved' ? 'validee' : r.approval_status === 'Provisional' ? 'provisoire' : 'brute',
      quality: [r.approval_status, ...qual].filter(Boolean).join(' · ') || null,
    };
  });
}

async function fetchFeatures<P>(url: string, opt: HttpOptions, requests: string[], keepProperties?: string): Promise<Feature<P>[]> {
  const out: Feature<P>[] = [];
  let next: string | null = url;
  for (let page = 0; next; page++) {
    if (page >= MAX_PAGES) throw new ObsError('volume', 'Réponse USGS trop volumineuse : réduisez la période ou l’emprise.');
    requests.push(next);
    const fc: FC<P> = await getJson<FC<P>>(next, opt);
    if (!fc || !Array.isArray(fc.features)) throw new ObsError('format', 'Réponse USGS inattendue (features absent).');
    out.push(...fc.features);
    let n: string | null = fc.links?.find((l) => l.rel === 'next')?.href ?? null;
    // Le lien `next` des curseurs USGS perd le paramètre `properties` : on le remet.
    if (n && keepProperties && !/[?&]properties=/.test(n)) n += `&properties=${keepProperties}`;
    next = fc.features.length ? n : null;
  }
  return out;
}

export async function searchUsgs(b: LonLatBox, opt: HttpOptions = {}): Promise<{ stations: ObsStation[]; requests: string[] }> {
  const requests: string[] = [];
  const [series, locations] = await Promise.all([
    fetchFeatures<UsgsSeriesMeta>(usgsSeriesUrl(b), opt, requests),
    fetchFeatures<UsgsLocation>(usgsLocationsUrl(b), opt, requests, 'monitoring_location_name,drainage_area,site_type_code'),
  ]);
  return { stations: parseUsgsStations(series, locations), requests };
}

export async function fetchUsgsDaily(st: Pick<ObsStation, 'id' | 'name' | 'seriesRef'>, start: string, end: string, opt: HttpOptions = {}): Promise<ObsSeries> {
  const requests: string[] = [];
  const feats = await fetchFeatures<UsgsDaily>(usgsDailyUrl(st.seriesRef, start, end), opt, requests);
  const d = buildDaily(usgsPoints(feats.map((f) => f.properties)), start, end);
  const processing = [
    `Série ${st.seriesRef} (time_series_id) seule, pour ne pas mêler plusieurs séries du même point.`,
    'Débits convertis de ft³/s en m³/s (× 0,0283168).',
    'Valeurs qualifiées ESTIMATED marquées « reconstituées ».',
    'Jours sans valeur publiée conservés comme lacunes (aucun comblement par HydroR).',
  ];
  if (d.conflicts.length) processing.push(`${d.conflicts.length} date(s) publiée(s) deux fois avec des valeurs différentes : première valeur gardée.`);
  return {
    provider: 'usgs',
    stationId: st.id,
    stationName: st.name,
    variable: 'QmnJ',
    label: 'Débit moyen journalier',
    unit: 'm³/s',
    start,
    end,
    points: d.points,
    counts: d.counts,
    provenance: { source: USGS_SOURCE, licence: USGS_LICENCE, requests, retrievedAt: new Date().toISOString(), sourceUnit: 'ft³/s', toM3s: FT3S_TO_M3S, processing },
  };
}
