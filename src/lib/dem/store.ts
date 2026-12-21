/**
 * Stockage local des MNT importés (IndexedDB, navigateur uniquement) : la
 * grille d'analyse (altitudes Float64), son géoréférencement et la fiche du
 * bassin. Aucun serveur. `localStorage` (≈ 5 Mo) ne suffit pas pour un MNT.
 * Magasins : `defs` (fiches légères, listées au démarrage), `grids`
 * (grilles, lues à la demande) et, depuis la version 2, `obs` (cache des
 * stations et chroniques hydrométriques, voir lib/obs/cache.ts) et, depuis
 * la version 3, `models` (forçages et configuration GR4J par bassin, voir
 * state/ModelState.tsx).
 */
import type { GridSpec } from '../hydro';
import type { BasinDefinition, DemGeoref } from '../../types';

export interface StoredDem {
  id: string;
  def: BasinDefinition;
  elev: Float64Array;
  grid: GridSpec;
  georef: DemGeoref;
}

const DB = 'hydrosphere';
const VERSION = 3;

export const idbAvailable = () => typeof indexedDB !== 'undefined';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('defs')) db.createObjectStore('defs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('grids')) db.createObjectStore('grids', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('obs')) db.createObjectStore('obs', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('models')) db.createObjectStore('models', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB indisponible'));
    req.onblocked = () => reject(new Error('IndexedDB bloquée par un autre onglet'));
  });
}

export async function run<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const req = fn(t);
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error ?? new Error('Erreur IndexedDB'));
      t.onabort = () => reject(t.error ?? new Error('Écriture annulée (quota de stockage dépassé ?)'));
    });
  } finally {
    db.close();
  }
}

export async function saveDem(d: StoredDem) {
  await run(['defs', 'grids'], 'readwrite', (t) => {
    t.objectStore('defs').put({ id: d.id, def: d.def });
    t.objectStore('grids').put({ id: d.id, elev: d.elev, grid: d.grid, georef: d.georef });
  });
}

/** Met à jour la seule fiche (exutoire, paramètres) sans réécrire la grille. */
export async function saveDef(def: BasinDefinition) {
  await run(['defs'], 'readwrite', (t) => {
    t.objectStore('defs').put({ id: def.id, def });
  });
}

export async function loadDem(id: string): Promise<StoredDem | undefined> {
  const [d, g] = await Promise.all([
    run<{ def: BasinDefinition }>(['defs'], 'readonly', (t) => t.objectStore('defs').get(id)),
    run<Omit<StoredDem, 'def'>>(['grids'], 'readonly', (t) => t.objectStore('grids').get(id)),
  ]);
  return d && g ? { id, def: d.def, elev: g.elev, grid: g.grid, georef: g.georef } : undefined;
}

export async function deleteDem(id: string) {
  await run(['defs', 'grids', 'models'], 'readwrite', (t) => {
    t.objectStore('defs').delete(id);
    t.objectStore('grids').delete(id);
    t.objectStore('models').delete(`model|${id}`);
  });
}

export async function listStoredDefs(): Promise<BasinDefinition[]> {
  if (!idbAvailable()) return [];
  const all = (await run<{ def: BasinDefinition }[]>(['defs'], 'readonly', (t) => t.objectStore('defs').getAll())) ?? [];
  return all.map((d) => d.def).filter((d) => d && d.source === 'imported');
}
