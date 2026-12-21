/**
 * Lecture d'un MNT GeoTIFF (bibliothèque geotiff, MIT) : ouverture sans
 * chargement complet (lecture par plages d'octets d'un Blob), métadonnées,
 * aperçu sous-échantillonné, lecture par bandes avec agrégation, NoData,
 * conversion d'unités et contrôles de plausibilité.
 */
import { fromArrayBuffer, fromBlob, type GeoTIFF, type GeoTIFFImage } from 'geotiff';
import type { GridSpec } from '../hydro';
import type { DemGeoref } from '../../types';
import { describeDem, type DemIssue, type DemMetadata, type RawTiffInfo } from './metadata';
import { BAND_SOURCE_CELLS, blockMean, MAX_SOURCE_CELLS, type ImportPlan } from './plan';

export interface OpenedDem {
  tiff: GeoTIFF;
  image: GeoTIFFImage;
  raw: RawTiffInfo;
  meta: DemMetadata | null;
  issues: DemIssue[];
}

/** Valeurs NoData usuelles reconnues lorsque le fichier n'en déclare pas. */
const COMMON_NODATA = [-32768, -32767, -9999, -99999];

export class DemImportError extends Error {
  constructor(
    message: string,
    public readonly issues: DemIssue[] = [],
  ) {
    super(message);
    this.name = 'DemImportError';
  }
}

/** Ouvre un GeoTIFF et interprète ses métadonnées. Ne lit pas les pixels. */
export async function openDem(source: Blob | ArrayBuffer, signal?: AbortSignal): Promise<OpenedDem> {
  let tiff: GeoTIFF;
  try {
    tiff = source instanceof ArrayBuffer ? await fromArrayBuffer(source, signal) : await fromBlob(source, signal);
  } catch (e) {
    throw new DemImportError(`Fichier illisible : ce n’est pas un TIFF valide ou il est tronqué (${(e as Error).message}).`);
  }
  let image: GeoTIFFImage;
  let imageCount = 1;
  try {
    imageCount = await tiff.getImageCount();
    image = await tiff.getImage(0);
  } catch (e) {
    throw new DemImportError(`Structure TIFF invalide (${(e as Error).message}).`);
  }
  const fd = image.getFileDirectory();
  const arr = (name: 'ModelPixelScale' | 'ModelTiepoint' | 'ModelTransformation') => {
    const v = fd.hasTag(name) ? fd.getValue(name) : undefined;
    return v ? Array.from(v as ArrayLike<number>) : null;
  };
  let geoKeys: Record<string, unknown> | null = null;
  try {
    geoKeys = (image.getGeoKeys() as Record<string, unknown> | null) ?? null;
  } catch {
    geoKeys = null;
  }
  const raw: RawTiffInfo = {
    width: image.getWidth(),
    height: image.getHeight(),
    samplesPerPixel: image.getSamplesPerPixel(),
    bitsPerSample: image.getBitsPerSample(0),
    sampleFormat: image.getSampleFormat(0) ?? 1,
    compression: (fd.hasTag('Compression') ? Number(fd.getValue('Compression')) : 1) || 1,
    tiled: image.isTiled,
    imageCount,
    pixelScale: arr('ModelPixelScale'),
    tiepoint: arr('ModelTiepoint'),
    transformation: arr('ModelTransformation'),
    geoKeys,
    gdalNoData: image.getGDALNoData(),
    fileBytes: source instanceof ArrayBuffer ? source.byteLength : source.size,
  };
  const { meta, issues } = describeDem(raw);
  if (raw.width * raw.height > MAX_SOURCE_CELLS)
    issues.push({
      level: 'error',
      code: 'trop-grand',
      message: `MNT de ${(raw.width * raw.height / 1e6).toFixed(0)} millions de pixels : limite de ${MAX_SOURCE_CELLS / 1e6} millions dépassée. Découper le MNT sur la zone d’étude avant l’import.`,
    });
  return { tiff, image, raw, meta, issues };
}

/** Prédicat NoData pour le fichier (NaN, valeur déclarée comparée en Float32, valeurs aberrantes). */
function noDataTest(meta: DemMetadata, dataType: string) {
  const nd = meta.noData;
  const ndF = nd === null ? null : dataType === 'Float32' ? Math.fround(nd) : nd;
  const common = nd === null ? new Set(COMMON_NODATA) : null;
  return (v: number) => v !== v || v === ndF || v < -1e30 || v > 1e30 || (common !== null && common.has(v));
}

export interface DemPreview {
  data: Float32Array;
  w: number;
  h: number;
  min: number;
  max: number;
  noDataFraction: number;
}

/** Aperçu sous-échantillonné (plus proche voisin), ≤ maxSide pixels de côté ; NoData en NaN. */
export async function previewDem(d: OpenedDem, maxSide = 256, signal?: AbortSignal): Promise<DemPreview> {
  if (!d.meta) throw new DemImportError('Métadonnées inexploitables', d.issues);
  const k = Math.max(1, Math.max(d.raw.width, d.raw.height) / maxSide);
  const w = Math.max(1, Math.round(d.raw.width / k));
  const h = Math.max(1, Math.round(d.raw.height / k));
  const r = (await d.image.readRasters({ samples: [0], width: w, height: h, resampleMethod: 'nearest', interleave: false, signal })) as unknown as ArrayLike<number>[];
  const src = r[0];
  const isNd = noDataTest(d.meta, d.raw.sampleFormat === 3 ? `Float${d.raw.bitsPerSample}` : '');
  const out = new Float32Array(w * h);
  let min = Infinity;
  let max = -Infinity;
  let nd = 0;
  for (let i = 0; i < w * h; i++) {
    const v = src[i];
    if (isNd(v)) {
      out[i] = NaN;
      nd++;
    } else {
      const z = v * d.meta.verticalToMetre;
      out[i] = z;
      if (z < min) min = z;
      if (z > max) max = z;
    }
  }
  return { data: out, w, h, min, max, noDataFraction: nd / (w * h) };
}

export interface ReadDemOptions {
  plan: ImportPlan;
  /** Facteur appliqué aux altitudes (après conversion d'unité déclarée), p. ex. 0,01 pour des centimètres */
  verticalScale?: number;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface ReadDemResult {
  elev: Float64Array;
  grid: GridSpec;
  georef: DemGeoref;
  stats: { min: number; max: number; validCells: number; noDataCells: number; sourceNoDataPixels: number };
  issues: DemIssue[];
}

/**
 * Lit le MNT par bandes de lignes et l'agrège sur la grille d'analyse.
 * La mémoire utilisée par la lecture est bornée par la taille d'une bande.
 */
export async function readDem(d: OpenedDem, opts: ReadDemOptions): Promise<ReadDemResult> {
  const blocking = d.issues.filter((i) => i.level === 'error');
  if (!d.meta || blocking.length) throw new DemImportError(blocking[0]?.message ?? 'Métadonnées inexploitables', d.issues);
  const meta = d.meta;
  const { plan } = opts;
  const { fx, fy, outW, outH } = plan;
  const [wx0, wy0] = plan.window;
  const W = plan.window[2] - wx0;
  const usedRows = outH * fy;
  const issues: DemIssue[] = [];
  const isNd = noDataTest(meta, d.raw.sampleFormat === 3 ? `Float${d.raw.bitsPerSample}` : '');
  const scale = meta.verticalToMetre * (opts.verticalScale ?? 1);
  const elev = new Float64Array(outW * outH);
  const bandRows = Math.max(fy, Math.floor(BAND_SOURCE_CELLS / W / fy) * fy);
  const commonHits = new Map<number, number>();
  let srcNd = 0;
  for (let y0 = 0; y0 < usedRows; y0 += bandRows) {
    if (opts.signal?.aborted) throw new DemImportError('Import annulé');
    const y1 = Math.min(usedRows, y0 + bandRows);
    let band: ArrayLike<number>;
    try {
      const r = (await d.image.readRasters({
        samples: [0],
        window: [wx0, wy0 + y0, wx0 + W, wy0 + y1],
        interleave: false,
        signal: opts.signal,
      })) as unknown as ArrayLike<number>[];
      band = r[0];
    } catch (e) {
      throw new DemImportError(`Lecture des pixels impossible (lignes ${y0}–${y1}) : ${(e as Error).message}. Fichier tronqué ou compression non prise en charge ?`);
    }
    const rows = y1 - y0;
    const conv = new Float64Array(rows * W);
    for (let i = 0; i < conv.length; i++) {
      const v = band[i];
      if (isNd(v)) {
        conv[i] = NaN;
        srcNd++;
        if (meta.noData === null && v === v && v > -1e30) commonHits.set(v, (commonHits.get(v) ?? 0) + 1);
      } else conv[i] = v * scale;
    }
    blockMean(conv, W, rows, fx, fy, elev, outW, y0 / fy);
    opts.onProgress?.(y1 / usedRows);
  }
  for (const [v, n] of commonHits)
    issues.push({ level: 'warning', code: 'nodata-implicite', message: `Aucune valeur NoData déclarée : ${n} pixels valant ${v} ont été traités comme NoData (valeur conventionnelle).` });

  let min = Infinity;
  let max = -Infinity;
  let valid = 0;
  for (let i = 0; i < elev.length; i++) {
    const z = elev[i];
    if (z !== z) continue;
    valid++;
    if (z < min) min = z;
    if (z > max) max = z;
  }
  const nCells = elev.length;
  if (valid === 0) throw new DemImportError('Le MNT ne contient que des valeurs NoData.');
  if (valid < nCells * 0.5)
    issues.push({ level: 'warning', code: 'nodata-majoritaire', message: `${(((nCells - valid) / nCells) * 100).toFixed(0)} % de la grille est NoData.` });
  else if (valid < nCells)
    issues.push({ level: 'info', code: 'nodata', message: `${nCells - valid} cellules NoData (${(((nCells - valid) / nCells) * 100).toFixed(1)} %) : exclues de l’analyse, traitées comme bord du domaine.` });
  if (max - min < 0.5) throw new DemImportError(`Relief nul (${min.toFixed(2)} → ${max.toFixed(2)} m) : aucun écoulement ne peut être déterminé.`);
  if (max > 9000 || min < -500) {
    throw new DemImportError(
      `Altitudes hors de la plage plausible (${min.toFixed(0)} → ${max.toFixed(0)} m). Les valeurs sont peut-être en centimètres, en décimètres ou ne sont pas des altitudes : choisir l’unité des altitudes avant l’import.`,
    );
  }
  if (fx > 1 || fy > 1)
    issues.push({ level: 'info', code: 'agregation', message: `Agrégation ${fx} × ${fy} pixels par cellule (moyenne des pixels valides ; cellule NoData si moins de la moitié sont valides).` });
  if (plan.droppedCols || plan.droppedRows)
    issues.push({ level: 'info', code: 'bords', message: `${plan.droppedCols} colonne(s) à l’est et ${plan.droppedRows} ligne(s) au sud ignorées (blocs d’agrégation incomplets).` });

  const georef: DemGeoref = {
    epsg: meta.epsg,
    crsName: meta.crsName,
    kind: meta.crsKind,
    horizontalUnit: meta.horizontalUnit,
    originX: meta.originX + wx0 * meta.pixelX,
    originY: meta.originY - wy0 * meta.pixelY,
    pixelX: meta.pixelX * fx,
    pixelY: meta.pixelY * fy,
  };
  return {
    elev,
    grid: { w: outW, h: outH, dxKm: plan.dxKm, dyKm: plan.dyKm },
    georef,
    stats: { min, max, validCells: valid, noDataCells: nCells - valid, sourceNoDataPixels: srcNd },
    issues,
  };
}
