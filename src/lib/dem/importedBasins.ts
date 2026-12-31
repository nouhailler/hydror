/**
 * Cycle de vie des bassins importés : création après import, persistance
 * (IndexedDB), rechargement et analyse (Worker), exutoire choisi par
 * l'utilisateur, paramètres hydrologiques (hypothèses), suppression.
 */
import { IMPORTED_DEFAULTS, listImportedBasins, registerImportedBasin, unregisterImportedBasin } from '../../data/basins';
import { dropTerrain, peekTerrain, setImportedTerrain } from '../reportData';
import type { TerrainModel } from '../hydro';
import type { BasinDefinition, DemGeoref, ImportedDemInfo } from '../../types';
import { analyzeInWorker, type Progress } from './client';
import type { ImportResult } from './protocol';
import { deleteDem, idbAvailable, listStoredDefs, loadDem, saveDef, saveDem } from './store';

/** Lit les fiches des bassins importés enregistrés (sans les grilles). */
export async function loadImportedRegistry() {
  if (!idbAvailable()) return [];
  try {
    const defs = await listStoredDefs();
    defs.forEach(registerImportedBasin);
    return defs;
  } catch {
    return [];
  }
}

export interface HydroParams {
  runoffC: number;
  montanaA100: number;
  montanaB: number;
  baseflowM3s: number;
  manningN: number;
  channelWidthM: number;
}

export interface NewImportOptions {
  /** Identifiant imposé (ex. bassin français du catalogue) ; généré sinon. */
  id?: string;
  /** Code court affiché dans le sélecteur (ex. V5014010). */
  code?: string;
  region?: string;
  description?: string;
  name: string;
  fileName: string;
  fileBytes: number;
  declaredSource: string;
  declaredLicence: string;
  verticalScale: number;
  params: HydroParams;
  outlet?: number | null;
  outletMode?: 'auto' | 'user';
  outletStation?: ImportedDemInfo['outletStation'];
}

/** Crée la fiche d'un bassin importé à partir du résultat du Worker, l'enregistre et la met en cache. */
export interface SourceSummary {
  crsName: string;
  epsg: number | null;
  crsKind: DemGeoref['kind'];
  width: number;
  height: number;
  pixelLabel: string;
  compression: string;
  dataType: string;
  verticalUnit: string;
  noData: number | null;
}

export async function createImportedBasin(res: ImportResult, meta: SourceSummary, opts: NewImportOptions) {
  const { read, plan, terrain } = res;
  const id = opts.id ?? `dem-${Date.now().toString(36)}`;
  const def: BasinDefinition = {
    id,
    source: 'imported',
    code: opts.code ?? `MNT-${id.slice(-4).toUpperCase()}`,
    name: opts.name.trim() || opts.fileName,
    region: opts.region ?? `MNT importé · ${meta.crsName}`,
    description: opts.description ?? `MNT importé depuis « ${opts.fileName} ». Altitudes issues du fichier ; paramètres hydrologiques saisis comme hypothèses.`,
    seed: 0,
    minElevationM: Math.round(read.stats.min),
    maxElevationM: Math.round(read.stats.max),
    targetAreaKm2: terrain.stats.areaKm2,
    hypsoGamma: 1,
    shape: { elongation: 1, rotation: 0, irregularity: 0, outletX: 0.5 },
    urbanization: 0,
    agriculture: 0,
    montanaA100: opts.params.montanaA100,
    montanaB: opts.params.montanaB,
    baseflowM3s: opts.params.baseflowM3s,
    manningN: opts.params.manningN,
    channelWidthM: opts.params.channelWidthM,
    stations: [],
    zones: [],
    imported: {
      fileName: opts.fileName,
      fileBytes: opts.fileBytes,
      importedAt: new Date().toISOString(),
      declaredSource: opts.declaredSource.trim(),
      declaredLicence: opts.declaredLicence.trim(),
      crsName: meta.crsName,
      epsg: meta.epsg,
      crsKind: meta.crsKind,
      sourceWidth: meta.width,
      sourceHeight: meta.height,
      sourcePixel: meta.pixelLabel,
      compression: meta.compression,
      dataType: meta.dataType,
      window: plan.window,
      fx: plan.fx,
      fy: plan.fy,
      verticalUnit: meta.verticalUnit,
      verticalScale: opts.verticalScale,
      noData: meta.noData,
      noDataCells: read.stats.noDataCells,
      issues: read.issues.map(({ level, code, message }) => ({ level, code, message })),
      outlet: opts.outlet ?? null,
      outletMode: opts.outletMode ?? (opts.outlet != null ? 'user' : 'auto'),
      ...(opts.outletStation ? { outletStation: opts.outletStation } : {}),
      runoffC: opts.params.runoffC,
    },
  };
  const t = { ...terrain, basinId: id };
  let persisted = false;
  if (idbAvailable()) {
    try {
      await saveDem({ id, def, elev: read.elev, grid: read.grid, georef: read.georef });
      persisted = true;
    } catch {
      persisted = false;
    }
  }
  registerImportedBasin(def);
  setImportedTerrain(def, t);
  return { def, terrain: t, persisted };
}

/** Charge et analyse (Worker) le MNT d'un bassin importé si nécessaire. */
export async function ensureImportedTerrain(def: BasinDefinition, progress?: Progress): Promise<TerrainModel> {
  const cached = peekTerrain(def.id);
  if (cached) return cached;
  const stored = await loadDem(def.id);
  if (!stored) throw new Error(`MNT « ${def.name} » introuvable dans le stockage local`);
  const info = def.imported!;
  const t = await analyzeInWorker(
    {
      id: def.id,
      elev: stored.elev,
      grid: stored.grid,
      georef: stored.georef,
      runoffC: info.runoffC,
      outlet: info.outlet ?? undefined,
      // L'exutoire enregistré est déjà recalé : pas de second recalage
      snapRadiusCells: 0,
    },
    progress,
  );
  setImportedTerrain(def, t);
  return t;
}

/**
 * Nouvel exutoire : cellule du réseau choisie sur la carte (aucun recalage
 * supplémentaire, `snapRadiusCells` = 0), ou null pour l'exutoire automatique.
 */
export async function setImportedOutlet(
  def: BasinDefinition,
  cell: number | null,
  progress?: Progress,
  snapRadiusCells = 0,
  station?: NonNullable<ImportedDemInfo['outletStation']>,
) {
  const stored = await loadDem(def.id);
  if (!stored) throw new Error('MNT introuvable dans le stockage local');
  const t = await analyzeInWorker(
    {
      id: def.id,
      elev: stored.elev,
      grid: stored.grid,
      georef: stored.georef,
      runoffC: def.imported!.runoffC,
      outlet: cell ?? undefined,
      snapRadiusCells,
      snapTargetAreaKm2: station?.snap === 'surface' && station.areaKm2 ? station.areaKm2 : undefined,
    },
    progress,
  );
  const next: BasinDefinition = {
    ...def,
    targetAreaKm2: t.stats.areaKm2,
    imported: { ...def.imported!, outlet: cell === null ? null : t.outlet, outletMode: cell === null ? 'auto' : 'user', outletStation: cell === null ? undefined : station },
  };
  await saveDef(next);
  registerImportedBasin(next);
  setImportedTerrain(next, t);
  return { def: next, terrain: t };
}

/** Paramètres hydrologiques (hypothèses) : C ne modifie que la statistique de ruissellement. */
export async function updateImportedParams(def: BasinDefinition, p: HydroParams) {
  const next: BasinDefinition = {
    ...def,
    montanaA100: p.montanaA100,
    montanaB: p.montanaB,
    baseflowM3s: p.baseflowM3s,
    manningN: p.manningN,
    channelWidthM: p.channelWidthM,
    imported: { ...def.imported!, runoffC: p.runoffC },
  };
  await saveDef(next);
  registerImportedBasin(next);
  const t = peekTerrain(def.id);
  if (t) setImportedTerrain(next, { ...t, stats: { ...t.stats, compositeC: p.runoffC } });
  return next;
}

export async function removeImportedBasin(id: string) {
  await deleteDem(id);
  unregisterImportedBasin(id);
  dropTerrain(id);
}

export const importedParams = (def: BasinDefinition): HydroParams => ({
  runoffC: def.imported?.runoffC ?? IMPORTED_DEFAULTS.runoffC,
  montanaA100: def.montanaA100,
  montanaB: def.montanaB,
  baseflowM3s: def.baseflowM3s,
  manningN: def.manningN,
  channelWidthM: def.channelWidthM,
});

export { listImportedBasins };
