/**
 * Plan d'import : choix de la grille d'analyse (facteurs d'agrégation),
 * estimation mémoire, limites explicites. Rééchantillonnage par moyenne de
 * blocs respectant le NoData.
 */
import { metresPerDegreeLat, metresPerDegreeLon, webMercatorYToLat } from './geodesy';
import type { DemMetadata } from './metadata';

/** Nombre maximal de cellules de la grille d'analyse (≈ 1024 × 1024). */
export const MAX_ANALYSIS_CELLS = 1_048_576;
/** Nombre maximal de pixels source lisibles (lecture par bandes, mémoire bornée). */
export const MAX_SOURCE_CELLS = 400_000_000;
/** Nombre de pixels source lus par bande (≈ 16 Mo en Float32). */
export const BAND_SOURCE_CELLS = 4_000_000;
/**
 * Octets par cellule d'analyse : tableaux du modèle de terrain (altitudes,
 * accumulation, pente, HAND, directions, masques, ordre de tri…) plus les
 * tampons temporaires du comblement et du réseau. Mesure (Node 22, grille
 * 1024², 21/12/2026) : modèle conservé 42 o/cellule, pic de RSS pendant
 * l'analyse ≈ 92 o/cellule. Hors décodage GeoTIFF et rendu : voir
 * reports/v5/IMPORT_MNT.md §6.
 */
export const BYTES_PER_ANALYSIS_CELL = 96;

export interface ImportPlan {
  /** Facteurs d'agrégation (pixels source par cellule d'analyse) */
  fx: number;
  fy: number;
  outW: number;
  outH: number;
  /** Taille réelle des cellules d'analyse (km) */
  dxKm: number;
  dyKm: number;
  cells: number;
  /** Estimation de la mémoire de travail de l'analyse (Mo) */
  analysisMB: number;
  /** Mémoire d'une bande de lecture (Mo) */
  bandMB: number;
  /** Colonnes/lignes source ignorées en bord (blocs incomplets) */
  droppedCols: number;
  droppedRows: number;
  /** Fenêtre source lue [x0, y0, x1, y1) en pixels */
  window: [number, number, number, number];
}

/** Fenêtre de découpage en pixels source, [x0, y0, x1, y1). */
export type PixelWindow = [number, number, number, number];

export interface PlanOptions {
  maxCells?: number;
  /** Taille de maille souhaitée (m) ; agrégation au moins égale */
  targetCellM?: number;
  /** Découpage : seule cette fenêtre (pixels source) est lue */
  window?: PixelWindow;
}

/**
 * Fenêtre de pixels couvrant une emprise exprimée dans le CRS du fichier
 * (degrés pour un MNT géographique), bornée au raster. Null si l'emprise
 * ne recoupe pas le MNT.
 */
export function windowForBounds(
  meta: Pick<DemMetadata, 'width' | 'height' | 'originX' | 'originY' | 'pixelX' | 'pixelY'>,
  b: { minX: number; minY: number; maxX: number; maxY: number },
): PixelWindow | null {
  const x0 = Math.max(0, Math.floor((b.minX - meta.originX) / meta.pixelX));
  const x1 = Math.min(meta.width, Math.ceil((b.maxX - meta.originX) / meta.pixelX));
  const y0 = Math.max(0, Math.floor((meta.originY - b.maxY) / meta.pixelY));
  const y1 = Math.min(meta.height, Math.ceil((meta.originY - b.minY) / meta.pixelY));
  return x1 - x0 >= 4 && y1 - y0 >= 4 ? [x0, y0, x1, y1] : null;
}

/** Taille réelle (m) des pixels d'une fenêtre : recalculée à la latitude centrale de la fenêtre. */
export function windowPixelMetres(meta: DemMetadata, win: PixelWindow) {
  const yTop = meta.originY - win[1] * meta.pixelY;
  const yBot = meta.originY - win[3] * meta.pixelY;
  if (meta.crsKind === 'geographic') {
    const lat = (yTop + yBot) / 2;
    return { pixelXm: meta.pixelX * metresPerDegreeLon(lat), pixelYm: meta.pixelY * metresPerDegreeLat(lat) };
  }
  if (meta.crsKind === 'web-mercator') {
    const k = Math.cos((webMercatorYToLat((yTop + yBot) / 2) * Math.PI) / 180);
    return { pixelXm: meta.pixelX * k, pixelYm: meta.pixelY * k };
  }
  return { pixelXm: meta.pixelXm, pixelYm: meta.pixelYm };
}

/**
 * Choisit des facteurs entiers fx, fy tels que la grille d'analyse respecte
 * la limite de cellules et que les mailles soient aussi carrées que possible
 * (utile pour les MNT en degrés, dont les pixels ne sont pas carrés en mètres).
 */
export function planImport(
  meta: Pick<DemMetadata, 'width' | 'height' | 'pixelXm' | 'pixelYm'> & Partial<DemMetadata>,
  opts: PlanOptions = {},
): ImportPlan {
  const maxCells = opts.maxCells ?? MAX_ANALYSIS_CELLS;
  const window: PixelWindow = opts.window ?? [0, 0, meta.width, meta.height];
  const W = window[2] - window[0];
  const H = window[3] - window[1];
  if (W < 4 || H < 4 || window[0] < 0 || window[1] < 0 || window[2] > meta.width || window[3] > meta.height)
    throw new Error('Fenêtre de découpage invalide ou hors du MNT.');
  const { pixelXm: px, pixelYm: py } =
    opts.window && meta.crsKind && meta.originY !== undefined && meta.pixelY !== undefined
      ? windowPixelMetres(meta as DemMetadata, window)
      : meta;
  const areaM2 = W * px * H * py;
  const c = Math.max(px, py, Math.sqrt(areaM2 / maxCells), opts.targetCellM ?? 0);
  let fx = Math.max(1, Math.round(c / px));
  let fy = Math.max(1, Math.round(c / py));
  const cells = () => Math.floor(W / fx) * Math.floor(H / fy);
  // Arrondis : augmenter le facteur dont la maille est la plus petite jusqu'à respecter la limite
  while (cells() > maxCells) {
    if (fx * px <= fy * py) fx++;
    else fy++;
  }
  const outW = Math.floor(W / fx);
  const outH = Math.floor(H / fy);
  if (outW < 4 || outH < 4) throw new Error(`Grille d’analyse trop petite (${outW} × ${outH}) : MNT trop petit ou maille demandée trop grande.`);
  const bandRows = Math.max(fy, Math.floor(BAND_SOURCE_CELLS / W / fy) * fy);
  return {
    fx,
    fy,
    outW,
    outH,
    dxKm: (fx * px) / 1000,
    dyKm: (fy * py) / 1000,
    cells: outW * outH,
    analysisMB: (outW * outH * BYTES_PER_ANALYSIS_CELL) / 1e6,
    // bande décodée (≤ 4 o/pixel) + bande convertie en Float64
    bandMB: (Math.min(bandRows, H) * W * 12) / 1e6,
    droppedCols: W - outW * fx,
    droppedRows: H - outH * fy,
    window,
  };
}

/**
 * Moyenne par blocs fx × fy d'une bande de lignes source (NaN = NoData).
 * Une cellule de sortie est NoData si moins de la moitié de ses pixels sont valides.
 * `src` : `rows` lignes de largeur `sw` ; écrit les lignes `outRow0…` de `out` (largeur outW).
 */
export function blockMean(
  src: ArrayLike<number>,
  sw: number,
  rows: number,
  fx: number,
  fy: number,
  out: Float64Array,
  outW: number,
  outRow0: number,
) {
  const need = (fx * fy) / 2;
  const outRows = Math.floor(rows / fy);
  for (let oy = 0; oy < outRows; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      let sum = 0;
      let n = 0;
      for (let by = 0; by < fy; by++) {
        const row = (oy * fy + by) * sw + ox * fx;
        for (let bx = 0; bx < fx; bx++) {
          const v = src[row + bx];
          if (v === v) {
            sum += v;
            n++;
          }
        }
      }
      out[(outRow0 + oy) * outW + ox] = n >= need && n > 0 ? sum / n : NaN;
    }
  }
}
