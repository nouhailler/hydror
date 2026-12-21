/**
 * Cache local (IndexedDB, magasin `obs`) des recherches de stations et des
 * chroniques téléchargées : consultation hors ligne et actualisation à la
 * demande. Chaque entrée garde sa date de récupération ; rien n'expire
 * automatiquement, l'utilisateur décide d'actualiser.
 */
import { idbAvailable, run } from '../dem/store';
import type { LonLatBox, ObsProvider, ObsSeries, ObsStation } from './types';

export interface CachedSearch {
  key: string;
  kind: 'search';
  provider: ObsProvider;
  bbox: LonLatBox;
  stations: ObsStation[];
  requests: string[];
  retrievedAt: string;
}

export interface CachedSeries {
  key: string;
  kind: 'series';
  series: ObsSeries;
}

const r4 = (v: number) => v.toFixed(4);
export const searchKey = (p: ObsProvider, b: LonLatBox) => `search|${p}|${r4(b.west)},${r4(b.south)},${r4(b.east)},${r4(b.north)}`;
export const seriesKey = (p: ObsProvider, id: string) => `series|${p}|${id}`;

async function get<T>(key: string): Promise<T | undefined> {
  if (!idbAvailable()) return undefined;
  try {
    return await run<T>(['obs'], 'readonly', (t) => t.objectStore('obs').get(key) as IDBRequest<T>);
  } catch {
    return undefined;
  }
}

async function put(v: CachedSearch | CachedSeries) {
  if (!idbAvailable()) return false;
  try {
    await run(['obs'], 'readwrite', (t) => {
      t.objectStore('obs').put(v);
    });
    return true;
  } catch {
    return false;
  }
}

export const loadSearch = (p: ObsProvider, b: LonLatBox) => get<CachedSearch>(searchKey(p, b));
export const saveSearch = (s: Omit<CachedSearch, 'key' | 'kind'>) => put({ ...s, key: searchKey(s.provider, s.bbox), kind: 'search' });

/** Dernière chronique téléchargée pour une station (une seule période conservée). */
export const loadSeries = async (p: ObsProvider, id: string) => (await get<CachedSeries>(seriesKey(p, id)))?.series;
export const saveSeries = (s: ObsSeries) => put({ key: seriesKey(s.provider, s.stationId), kind: 'series', series: s });
