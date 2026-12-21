/**
 * Moteur d'analyse hydrologique sur grille raster.
 *
 * Chaîne de traitement :
 *  1. Génération procédurale du MNT (bruit de Perlin, crêtes, vallée principale)
 *  2. Comblement des dépressions — Priority-Flood + epsilon (Barnes et al., 2014)
 *  3. Directions d'écoulement D8 (plus grande pente)
 *  4. Accumulation de flux
 *  5. Délimitation du bassin versant à partir de l'exutoire
 *  6. Hauteur au-dessus du drainage (HAND) et aplanissement des plaines alluviales
 *  7. Pentes (méthode de Horn), hypsométrie, morphométrie
 *  8. Occupation du sol, zonages, stations et enjeux
 */
import { createPerlin, fbm, ridged, smoothstep, clamp, mulberry32 } from './noise';
import { BasinDefinition, DemGeoref, StationRole } from '../types';
import { LAND_COVER_CLASSES } from '../data/basins';

/** Côté de la grille des bassins synthétiques (V4). Les MNT importés ont leurs propres dimensions. */
export const GRID = 144;
const N = GRID;
const SIZE = N * N;

/**
 * Description d'une grille d'analyse : dimensions (cellules) et pas réels (km)
 * en x (colonnes) et en y (lignes). Les pas peuvent différer (MNT en degrés).
 */
export interface GridSpec {
  w: number;
  h: number;
  dxKm: number;
  dyKm: number;
}

/** Dimensions seules, pour les algorithmes qui ne dépendent pas des distances. */
export type GridDims = Pick<GridSpec, 'w' | 'h'>;
const SYN: GridDims = { w: N, h: N };

export const D8_DX = [1, 1, 0, -1, -1, -1, 0, 1];
export const D8_DY = [0, 1, 1, 1, 0, -1, -1, -1];
const D8_DIST = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];

/** Longueurs réelles (km) des 8 pas D8 pour des pas dx, dy. */
export function d8LengthsKm(dxKm: number, dyKm: number) {
  const diag = Math.hypot(dxKm, dyKm);
  return [dxKm, diag, dyKm, diag, dxKm, diag, dyKm, diag];
}

const idx = (x: number, y: number) => y * N + x;

// ---------------------------------------------------------------------------
// File de priorité (tas binaire min)
// ---------------------------------------------------------------------------
class MinHeap {
  private keys: Float64Array;
  private vals: Int32Array;
  size = 0;
  constructor(capacity: number) {
    this.keys = new Float64Array(capacity);
    this.vals = new Int32Array(capacity);
  }
  push(key: number, val: number) {
    let i = this.size++;
    this.keys[i] = key;
    this.vals[i] = val;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.vals[0];
    this.size--;
    if (this.size > 0) {
      this.keys[0] = this.keys[this.size];
      this.vals[0] = this.vals[this.size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.size && this.keys[l] < this.keys[m]) m = l;
        if (r < this.size && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number) {
    const k = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = k;
    const v = this.vals[a];
    this.vals[a] = this.vals[b];
    this.vals[b] = v;
  }
}

// ---------------------------------------------------------------------------
// Algorithmes hydrologiques élémentaires
// ---------------------------------------------------------------------------

/**
 * Comblement des dépressions par Priority-Flood + epsilon (Barnes et al., 2014).
 * Les directions d'écoulement sont issues de l'arbre de propagation : dans les
 * zones comblées, elles suivent le front d'inondation depuis le point de
 * débordement, ce qui évite les écoulements parallèles artificiels.
 *
 * `valid` (facultatif) : 1 pour une cellule renseignée, 0 pour NoData. Les
 * cellules NoData sont traitées comme l'extérieur de la grille : les cellules
 * valides qui les bordent sont des exutoires possibles (direction -1), et les
 * cellules NoData reçoivent l'altitude NaN.
 */
export function priorityFlood(
  dem: Float64Array,
  eps = 1e-5,
  g: GridDims = SYN,
  valid?: Uint8Array,
): { filled: Float64Array; dir: Int8Array } {
  const { w, h } = g;
  const size = w * h;
  const out = Float64Array.from(dem);
  const dir = new Int8Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heap = new MinHeap(size);
  for (let i = 0; i < size; i++) {
    if (valid && !valid[i]) {
      closed[i] = 1;
      out[i] = NaN;
      continue;
    }
    const x = i % w;
    const y = (i / w) | 0;
    let border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
    if (!border && valid) {
      for (let k = 0; k < 8; k++) {
        if (!valid[(y + D8_DY[k]) * w + x + D8_DX[k]]) {
          border = true;
          break;
        }
      }
    }
    if (border) {
      closed[i] = 1;
      heap.push(out[i], i);
    }
  }
  while (heap.size > 0) {
    const c = heap.pop();
    const cx = c % w;
    const cy = (c / w) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = cx + D8_DX[k];
      const ny = cy + D8_DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (closed[n]) continue;
      closed[n] = 1;
      if (out[n] <= out[c]) out[n] = out[c] + eps * D8_DIST[k];
      dir[n] = (k + 4) % 8; // n s'écoule vers c
      heap.push(out[n], n);
    }
  }
  return { filled: out, dir };
}

export function fillDepressions(dem: Float64Array, eps = 1e-5, g: GridDims = SYN, valid?: Uint8Array): Float64Array {
  return priorityFlood(dem, eps, g, valid).filled;
}

/**
 * Directions D8 : indice 0-7 du voisin de plus grande pente, -1 si sortie de
 * grille. Les pentes utilisent les longueurs réelles des pas (dx, dy).
 */
export function flowDirections(dem: Float64Array, g: GridSpec = { ...SYN, dxKm: 1, dyKm: 1 }): Int8Array {
  const { w, h } = g;
  const dist = d8LengthsKm(g.dxKm, g.dyKm);
  const dir = new Int8Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
      const i = y * w + x;
      let best = -1;
      let bestSlope = 0;
      for (let k = 0; k < 8; k++) {
        const n = (y + D8_DY[k]) * w + x + D8_DX[k];
        const s = (dem[i] - dem[n]) / dist[k];
        if (s > bestSlope) {
          bestSlope = s;
          best = k;
        }
      }
      dir[i] = best;
    }
  }
  return dir;
}

/** Cellule aval de i (ou -1). `w` : largeur de la grille (144 par défaut). */
export const downstream = (i: number, dir: Int8Array, w = N) => {
  const k = dir[i];
  if (k < 0) return -1;
  return ((i / w) | 0) * w + D8_DY[k] * w + (i % w) + D8_DX[k];
};

/** Indices triés par altitude décroissante (ordre topologique amont → aval sur un MNT comblé). NaN en dernier. */
export function sortDescending(dem: Float64Array): Int32Array {
  const size = dem.length;
  const order = new Int32Array(size);
  for (let i = 0; i < size; i++) order[i] = i;
  const key = (i: number) => (Number.isNaN(dem[i]) ? -Infinity : dem[i]);
  order.sort((a, b) => key(b) - key(a));
  return order;
}

/** Accumulation de flux (nombre de cellules drainées, cellule incluse). */
export function flowAccumulation(dir: Int8Array, orderDesc: Int32Array, w = N): Float64Array {
  const size = dir.length;
  const acc = new Float64Array(size).fill(1);
  for (let o = 0; o < size; o++) {
    const i = orderDesc[o];
    const d = downstream(i, dir, w);
    if (d >= 0) acc[d] += acc[i];
  }
  return acc;
}

/** Voisins amont directs d'une cellule. */
function upstreamNeighbors(cell: number, dir: Int8Array, g: GridDims): number[] {
  const res: number[] = [];
  const cx = cell % g.w;
  const cy = (cell / g.w) | 0;
  for (let k = 0; k < 8; k++) {
    const nx = cx + D8_DX[k];
    const ny = cy + D8_DY[k];
    if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
    const n = ny * g.w + nx;
    if (downstream(n, dir, g.w) === cell) res.push(n);
  }
  return res;
}

/** Cellules amont d'un exutoire (délimitation du bassin versant). */
export function upstreamMask(outlet: number, dir: Int8Array, g: GridDims = SYN): Uint8Array {
  const mask = new Uint8Array(g.w * g.h);
  const stack = [outlet];
  mask[outlet] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    for (const n of upstreamNeighbors(c, dir, g)) {
      if (mask[n]) continue;
      mask[n] = 1;
      stack.push(n);
    }
  }
  return mask;
}

/** Height Above Nearest Drainage : dénivelé jusqu'au premier cours d'eau rencontré à l'aval. */
function computeHand(dem: Float64Array, dir: Int8Array, isDrain: Uint8Array, orderDesc: Int32Array, w = N) {
  const size = dem.length;
  const hand = new Float64Array(size);
  const drain = new Int32Array(size).fill(-1);
  // Parcours de l'aval vers l'amont : la cellule aval est toujours résolue avant.
  for (let o = size - 1; o >= 0; o--) {
    const i = orderDesc[o];
    if (isDrain[i]) {
      drain[i] = i;
      hand[i] = 0;
      continue;
    }
    const d = downstream(i, dir, w);
    if (d < 0 || drain[d] < 0) continue;
    drain[i] = drain[d];
    hand[i] = dem[i] - dem[drain[d]];
  }
  return { hand, drain };
}

// ---------------------------------------------------------------------------
// Génération du MNT
// ---------------------------------------------------------------------------
function generateRawDem(def: BasinDefinition): Float64Array {
  const noise = createPerlin(def.seed);
  const noise2 = createPerlin(def.seed * 7 + 13);
  const noise3 = createPerlin(def.seed * 31 + 5);
  const dem = new Float64Array(SIZE);
  const { elongation, rotation, irregularity, outletX } = def.shape;
  const cx = 0.5;
  const cy = 0.46;
  const ox = outletX;
  const oy = 1.0;
  const cosR = Math.cos(rotation);
  const sinR = Math.sin(rotation);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1);
      const v = y / (N - 1);
      // Forme irrégulière du bassin (rayon fonction de l'angle)
      const dx = u - cx;
      const dy = v - cy;
      const rx = (dx * cosR - dy * sinR) / elongation;
      const ry = (dx * sinR + dy * cosR) * elongation;
      const theta = Math.atan2(ry, rx);
      const wobble = fbm(noise3, Math.cos(theta) * 1.6 + 3.1, Math.sin(theta) * 1.6 + 7.7, 3);
      const radius = 0.31 * (1 + irregularity * wobble);
      const s = Math.hypot(rx, ry) / radius;

      const dOut = Math.hypot(u - ox, (v - oy) * 1.05);
      // Distance au talweg principal (segment exutoire → centre)
      const segX = cx - ox;
      const segY = cy - oy;
      const tSeg = clamp(((u - ox) * segX + (v - oy) * segY) / (segX * segX + segY * segY), 0, 1);
      const dTal = Math.hypot(u - (ox + tSeg * segX), v - (oy + tSeg * segY));

      // Surface interne : pente générale vers l'exutoire + reliefs montagneux
      const mountain = smoothstep(0.08, 0.7, dOut);
      let h = 0.45 * Math.pow(dOut / 0.85, 1.5);
      h += 0.42 * ridged(noise, u * 4.2 + 11, v * 4.2 + 3, 6) * mountain;
      h += 0.06 * fbm(noise2, u * 10, v * 10, 4) * (0.5 + mountain);
      h += 0.22 * ridged(noise2, u * 9 + 5, v * 9 + 9, 4) * mountain;
      h -= 0.08 * Math.exp(-((dTal / 0.06) ** 2));

      // Ligne de partage des eaux, ouverte en direction de l'exutoire
      const ang = Math.atan2(v - cy, u - cx) - Math.atan2(oy - cy, ox - cx);
      const angDiff = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      const gap = smoothstep(0.12, 0.42, angDiff);
      h += 0.3 * smoothstep(0.72, 1.0, s) * gap;
      // Au-delà de la crête : versants des bassins voisins
      h -= 1.1 * smoothstep(1.04, 1.55, s) * gap;
      dem[idx(x, y)] = h;
    }
  }
  return dem;
}

// ---------------------------------------------------------------------------
// Modèle de terrain complet
// ---------------------------------------------------------------------------
export interface StationPlacement {
  role: StationRole;
  cell: number;
  x: number;
  y: number;
  accRatio: number;
}

export interface Poi {
  id: string;
  name: string;
  kind: 'bourg' | 'pont' | 'step' | 'camping' | 'za';
  cell: number;
  x: number;
  y: number;
  /** Pour un pont : tirant d'air (m) avant submersion du tablier */
  clearanceM?: number;
}

export interface TerrainModel {
  basinId: string;
  /** Origine du relief : généré (bassins de démonstration V4) ou importé (MNT réel) */
  source: 'synthetic' | 'imported';
  /** Grille d'analyse : dimensions et pas réels */
  grid: GridSpec;
  /** Cellules renseignées (1) / NoData (0) ; null si toutes sont valides */
  valid: Uint8Array | null;
  /** Géoréférencement (MNT importé seulement) */
  georef: DemGeoref | null;
  elev: Float64Array; // m (NaN pour NoData)
  dir: Int8Array;
  acc: Float64Array; // cellules
  mask: Uint8Array;
  orderDesc: Int32Array;
  slopeDeg: Float32Array;
  hand: Float64Array;
  drain: Int32Array;
  /** Classe d'occupation du sol (0-5), 255 si indisponible (MNT importé) */
  landCover: Uint8Array;
  /** L'occupation du sol, les zonages, les stations et les enjeux existent-ils ? (synthétique seulement) */
  hasLandCover: boolean;
  urbanGrowthOrder: Int32Array; // cellules candidates à l'urbanisation, par proximité
  zones: { natura2000: Uint8Array; znieff: Uint8Array; trameBleue: Uint8Array };
  outlet: number;
  accOutlet: number;
  /** Pas moyen (km) = √(dx·dy) */
  cellKm: number;
  cellAreaKm2: number;
  maskCount: number;
  /**
   * Cellules du bassin contiguës au bord de la grille ou à du NoData (hors
   * voisinage de l'exutoire) : si > 0, le bassin réel peut être tronqué par
   * l'emprise du MNT.
   */
  edgeContactCells: number;
  mainStem: Int32Array;
  stations: StationPlacement[];
  pois: Poi[];
  stats: TerrainStats;
}

export interface TerrainStats {
  areaKm2: number;
  perimeterKm: number;
  graveliusKc: number;
  minElevationM: number;
  maxElevationM: number;
  meanElevationM: number;
  medianElevationM: number;
  reliefM: number;
  meanSlopeDeg: number;
  meanSlopePercent: number;
  hypsometricIntegral: number;
  hypsometricCurve: { aRel: number; hRel: number; altM: number }[];
  elevationHistogram: { fromM: number; toM: number; areaKm2: number }[];
  mainChannelLengthKm: number;
  mainChannelSlope: number;
  equivalentRectangle: { lengthKm: number; widthKm: number } | null;
  concentrationTimeH: number;
  landCoverKm2: number[];
  landCoverPercent: number[];
  compositeC: number;
  zonesKm2: { natura2000: number; znieff: number; trameBleue: number; union: number };
  zonesPercent: number;
}

const FLOOD_DRAIN_ACC = 22; // seuil (cellules) du réseau servant à modeler les plaines alluviales
const HAND_DRAIN_ACC = 70; // seuil (cellules) du réseau de référence pour le calcul HAND final (bassins synthétiques)

/** Partie commune du modèle de terrain, indépendante de l'origine du relief. */
type TerrainCore = Omit<TerrainModel, 'landCover' | 'hasLandCover' | 'urbanGrowthOrder' | 'zones' | 'stations' | 'pois' | 'stats'> & {
  stats: Omit<TerrainStats, 'landCoverKm2' | 'landCoverPercent' | 'compositeC' | 'zonesKm2' | 'zonesPercent'>;
};

interface FinishInput {
  basinId: string;
  source: TerrainModel['source'];
  grid: GridSpec;
  valid: Uint8Array | null;
  georef: DemGeoref | null;
  filled: Float64Array;
  dir: Int8Array;
  orderDesc: Int32Array;
  acc: Float64Array;
  outlet: number;
  mask: Uint8Array;
  /** Seuil (cellules) du réseau de référence HAND */
  handDrainCells: number;
  /** Largeur des classes de l'histogramme altimétrique (m) */
  binM: number;
}

/**
 * Analyse commune à tout MNT conditionné (comblé, directions et accumulation
 * calculées) : HAND, pentes de Horn, talweg principal, statistiques
 * morphométriques. Les distances utilisent les pas réels dx, dy de la grille.
 */
function finishTerrain(f: FinishInput): TerrainCore {
  const { grid, filled, dir, orderDesc, acc, outlet, mask } = f;
  const { w, h } = grid;
  const size = w * h;
  const at = (x: number, y: number) => y * w + x;
  const accOutlet = acc[outlet];
  let maskCount = 0;
  for (let i = 0; i < size; i++) maskCount += mask[i];
  const ox = outlet % w;
  const oy = (outlet / w) | 0;
  let edgeContactCells = 0;
  for (let i = 0; i < size; i++) {
    if (!mask[i]) continue;
    const x = i % w;
    const y = (i / w) | 0;
    if (Math.max(Math.abs(x - ox), Math.abs(y - oy)) <= 2) continue;
    // Voisin hors grille, NoData, ou cellule de bord du domaine (sortie sans direction)
    let touches = false;
    for (let k = 0; k < 8 && !touches; k++) {
      const nx = x + D8_DX[k];
      const ny = y + D8_DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) touches = true;
      else {
        const n = at(nx, ny);
        if ((f.valid && !f.valid[n]) || (dir[n] === -1 && n !== outlet)) touches = true;
      }
    }
    if (touches) edgeContactCells++;
  }
  const cellAreaKm2 = grid.dxKm * grid.dyKm;
  const cellKm = Math.sqrt(cellAreaKm2);
  const dxM = grid.dxKm * 1000;
  const dyM = grid.dyKm * 1000;
  const stepKm = d8LengthsKm(grid.dxKm, grid.dyKm);

  const isDrain = new Uint8Array(size);
  for (let i = 0; i < size; i++) isDrain[i] = acc[i] >= f.handDrainCells ? 1 : 0;
  const { hand, drain } = computeHand(filled, dir, isDrain, orderDesc, w);

  // 7. Pentes (Horn) ; une cellule voisine NoData est remplacée par la cellule centrale
  const slopeDeg = new Float32Array(size);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c0 = filled[at(x, y)];
      if (Number.isNaN(c0)) continue;
      const z = (xx: number, yy: number) => {
        const v = filled[at(clamp(xx, 0, w - 1), clamp(yy, 0, h - 1))];
        return Number.isNaN(v) ? c0 : v;
      };
      const dzdx =
        (z(x + 1, y - 1) + 2 * z(x + 1, y) + z(x + 1, y + 1) - (z(x - 1, y - 1) + 2 * z(x - 1, y) + z(x - 1, y + 1))) /
        (8 * dxM);
      const dzdy =
        (z(x - 1, y + 1) + 2 * z(x, y + 1) + z(x + 1, y + 1) - (z(x - 1, y - 1) + 2 * z(x, y - 1) + z(x + 1, y - 1))) /
        (8 * dyM);
      slopeDeg[at(x, y)] = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI;
    }
  }

  // Talweg principal : remontée depuis l'exutoire selon l'accumulation maximale
  const mainStemList: number[] = [];
  {
    let c = outlet;
    while (c >= 0) {
      mainStemList.push(c);
      const ups = upstreamNeighbors(c, dir, grid);
      if (!ups.length) break;
      c = ups.reduce((a, b) => (acc[a] >= acc[b] ? a : b));
    }
  }
  const mainStem = Int32Array.from(mainStemList);
  let mainChannelLengthKm = 0;
  for (let k = 1; k < mainStem.length; k++) mainChannelLengthKm += stepKm[dir[mainStem[k]]];
  // Pente moyenne du talweg sur 10 %-85 % de la longueur (méthode classique)
  const i10 = mainStem[Math.floor(mainStem.length * 0.1)];
  const i85 = mainStem[Math.floor(mainStem.length * 0.85)];
  const mainChannelSlope = Math.max(0.0008, (filled[i85] - filled[i10]) / Math.max(1e-9, mainChannelLengthKm * 750));

  // Statistiques altimétriques ; périmètre = arêtes de cellules en bordure du masque
  const elevs: number[] = [];
  let slopeSum = 0;
  let slopePctSum = 0;
  let perimeterKmRaw = 0;
  for (let i = 0; i < size; i++) {
    if (!mask[i]) continue;
    elevs.push(filled[i]);
    slopeSum += slopeDeg[i];
    slopePctSum += Math.tan((slopeDeg[i] * Math.PI) / 180) * 100;
    const x = i % w;
    const y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      // une arête verticale (voisin en x) mesure dy, une arête horizontale mesure dx
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[at(nx, ny)]) perimeterKmRaw += dx !== 0 ? grid.dyKm : grid.dxKm;
    }
  }
  elevs.sort((a, b) => a - b);
  const minE = elevs[0];
  const maxE = elevs[elevs.length - 1];
  const meanE = elevs.reduce((s, e) => s + e, 0) / elevs.length;
  const medianE = elevs[Math.floor(elevs.length / 2)];
  const areaKm2 = maskCount * cellAreaKm2;
  // Correction de l'effet « escalier » du contour raster (facteur π/4)
  const perimeterKm = perimeterKmRaw * (Math.PI / 4);
  const graveliusKc = (0.282 * perimeterKm) / Math.sqrt(areaKm2);
  const hypsometricCurve: TerrainStats['hypsometricCurve'] = [];
  for (let k = 0; k <= 40; k++) {
    const hRel = 1 - k / 40;
    const alt = minE + hRel * (maxE - minE);
    // proportion de surface au-dessus de alt
    let lo = 0;
    let hi = elevs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (elevs[mid] < alt) lo = mid + 1;
      else hi = mid;
    }
    hypsometricCurve.push({ aRel: (elevs.length - lo) / elevs.length, hRel, altM: alt });
  }
  const histogram: TerrainStats['elevationHistogram'] = [];
  const binM = f.binM;
  for (let from = Math.floor(minE / binM) * binM; from < maxE; from += binM) {
    const count = elevs.filter((e) => e >= from && e < from + binM).length;
    histogram.push({ fromM: from, toM: from + binM, areaKm2: count * cellAreaKm2 });
  }
  // Rectangle équivalent
  const disc = 1 - Math.pow(1.128 / graveliusKc, 2);
  const equivalentRectangle =
    graveliusKc > 1.128
      ? {
          lengthKm: ((graveliusKc * Math.sqrt(areaKm2)) / 1.128) * (1 + Math.sqrt(disc)),
          widthKm: ((graveliusKc * Math.sqrt(areaKm2)) / 1.128) * (1 - Math.sqrt(disc)),
        }
      : null;
  // Temps de concentration de Giandotti (h)
  const concentrationTimeH =
    (4 * Math.sqrt(areaKm2) + 1.5 * mainChannelLengthKm) / (0.8 * Math.sqrt(Math.max(1, meanE - minE)));

  return {
    basinId: f.basinId,
    source: f.source,
    grid,
    valid: f.valid,
    georef: f.georef,
    elev: filled,
    dir,
    acc,
    mask,
    orderDesc,
    slopeDeg,
    hand,
    drain,
    outlet,
    accOutlet,
    cellKm,
    cellAreaKm2,
    maskCount,
    edgeContactCells,
    mainStem,
    stats: {
      areaKm2,
      perimeterKm,
      graveliusKc,
      minElevationM: minE,
      maxElevationM: maxE,
      meanElevationM: meanE,
      medianElevationM: medianE,
      reliefM: maxE - minE,
      meanSlopeDeg: slopeSum / maskCount,
      meanSlopePercent: slopePctSum / maskCount,
      hypsometricIntegral: (meanE - minE) / (maxE - minE),
      hypsometricCurve,
      elevationHistogram: histogram,
      mainChannelLengthKm,
      mainChannelSlope,
      equivalentRectangle,
      concentrationTimeH,
    },
  };
}

export function buildTerrain(def: BasinDefinition): TerrainModel {
  // 1-4. MNT brut, comblement, D8, accumulation
  let dem = generateRawDem(def);
  let { filled, dir } = priorityFlood(dem);
  let orderDesc = sortDescending(filled);
  let acc = flowAccumulation(dir, orderDesc);
  // Incision fluviale (loi de puissance de l'écoulement simplifiée) : creuse
  // des vallées le long des chemins d'écoulement pour un réseau dendritique.
  for (let iter = 0; iter < 4; iter++) {
    const carve = new Float64Array(SIZE);
    for (let i = 0; i < SIZE; i++) carve[i] = Math.sqrt(acc[i]) - 1;
    const blurred = new Float64Array(SIZE);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let sum = 0;
        let w = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
            const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            sum += carve[idx(nx, ny)] * wt;
            w += wt;
          }
        }
        blurred[idx(x, y)] = sum / w;
      }
    }
    dem = new Float64Array(SIZE);
    for (let i = 0; i < SIZE; i++) dem[i] = filled[i] - 0.0024 * Math.min(blurred[i], 90);
    ({ filled, dir } = priorityFlood(dem));
    orderDesc = sortDescending(filled);
    acc = flowAccumulation(dir, orderDesc);
  }

  // 5. Exutoire : cellule du bord inférieur drainant la plus grande surface
  const findOutlet = () => {
    let best = -1;
    let bestAcc = -1;
    for (let x = Math.floor(N * 0.2); x < Math.ceil(N * 0.85); x++) {
      const i = idx(x, N - 1);
      if (acc[i] > bestAcc) {
        bestAcc = acc[i];
        best = i;
      }
    }
    return best;
  };
  let outlet = findOutlet();
  let mask = upstreamMask(outlet, dir);

  // Mise à l'échelle des altitudes sur l'emprise du bassin
  let zmin = Infinity;
  let zmax = -Infinity;
  for (let i = 0; i < SIZE; i++) {
    if (!mask[i]) continue;
    if (filled[i] < zmin) zmin = filled[i];
    if (filled[i] > zmax) zmax = filled[i];
  }
  const range = def.maxElevationM - def.minElevationM;
  const elev = new Float64Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const t = Math.max(0, (filled[i] - zmin) / (zmax - zmin));
    elev[i] = def.minElevationM + range * Math.pow(t, def.hypsoGamma) + (filled[i] - zmin) * 1e-3;
  }

  // 6. HAND puis aplanissement des plaines alluviales des grands cours d'eau
  const isDrain0 = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) isDrain0[i] = acc[i] >= FLOOD_DRAIN_ACC ? 1 : 0;
  const h0 = computeHand(elev, dir, isDrain0, orderDesc);
  const accOut0 = acc[outlet];
  const flattened = Float64Array.from(elev);
  for (let i = 0; i < SIZE; i++) {
    const d = h0.drain[i];
    if (d < 0) continue;
    const ratio = acc[d] / accOut0;
    if (ratio < 0.02) continue;
    const plainDepth = 35 + 140 * Math.sqrt(ratio);
    const hd = h0.hand[i];
    if (hd < plainDepth) {
      const t = hd / plainDepth;
      // Profil en U : fond plat puis raccord progressif au versant
      flattened[i] = elev[d] + 0.3 + plainDepth * (0.03 * t + 0.97 * Math.pow(t, 5));
    }
  }
  ({ filled, dir } = priorityFlood(flattened, 1e-4));
  orderDesc = sortDescending(filled);
  acc = flowAccumulation(dir, orderDesc);
  outlet = findOutlet();
  mask = upstreamMask(outlet, dir);
  const accOutlet = acc[outlet];

  let maskCount = 0;
  for (let i = 0; i < SIZE; i++) maskCount += mask[i];
  const cellKm = Math.sqrt(def.targetAreaKm2 / maskCount);
  const cellAreaKm2 = cellKm * cellKm;

  const core = finishTerrain({
    basinId: def.id,
    source: 'synthetic',
    grid: { w: N, h: N, dxKm: cellKm, dyKm: cellKm },
    valid: null,
    georef: null,
    filled,
    dir,
    orderDesc,
    acc,
    outlet,
    mask,
    handDrainCells: HAND_DRAIN_ACC,
    binM: range > 2000 ? 200 : 150,
  });
  const { hand, drain, slopeDeg, mainStem } = core;
  const mainStemList = Array.from(mainStem);
  const { minElevationM: minE, maxElevationM: maxE } = core.stats;

  // 8. Occupation du sol
  const lcNoise = createPerlin(def.seed * 3 + 101);
  const landCover = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const x = i % N;
    const y = (i / N) | 0;
    const rel = (filled[i] - minE) / (maxE - minE);
    const n = fbm(lcNoise, x / 18, y / 18, 4);
    const n2 = fbm(lcNoise, x / 6 + 40, y / 6 + 40, 3);
    const s = slopeDeg[i];
    const ratio = acc[i] / accOutlet;
    let c = 2;
    if (ratio > 0.08 && hand[i] < 0.5) c = 5;
    else if (rel > 0.8 + 0.08 * n || (rel > 0.68 && s > 34 + 6 * n2)) c = 4;
    else if (rel > 0.6 + 0.1 * n) c = 3;
    else if (
      rel < 0.1 + 0.14 * def.urbanization + 0.05 * n &&
      hand[i] < 70 + 90 * def.urbanization &&
      s < 14 &&
      n2 > 0.08 - 0.3 * def.urbanization
    )
      c = 0;
    else if (rel < 0.32 + 0.18 * def.agriculture + 0.1 * n && s < 12 + 10 * def.agriculture && n > -0.35)
      c = 1;
    else if (n2 > 0.55 && rel > 0.35) c = 3;
    landCover[i] = c;
  }
  // Ordre de conversion urbaine : distance (BFS) aux cellules artificialisées
  const dist = new Int32Array(SIZE).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < SIZE; i++) {
    if (mask[i] && landCover[i] === 0) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  if (!queue.length) {
    dist[outlet] = 0;
    queue.push(outlet);
  }
  const growth: number[] = [];
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const cx = c % N;
    const cy = (c / N) | 0;
    if ((landCover[c] === 1 || landCover[c] === 2 || landCover[c] === 3) && slopeDeg[c] < 25) growth.push(c);
    for (let k = 0; k < 8; k += 2) {
      const nx = cx + D8_DX[k];
      const ny = cy + D8_DY[k];
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const n = idx(nx, ny);
      if (!mask[n] || dist[n] >= 0) continue;
      dist[n] = dist[c] + 1;
      queue.push(n);
    }
  }
  const urbanGrowthOrder = Int32Array.from(growth);

  const landCoverCount = new Array(6).fill(0);
  for (let i = 0; i < SIZE; i++) if (mask[i]) landCoverCount[landCover[i]]++;
  const landCoverKm2 = landCoverCount.map((c) => c * cellAreaKm2);
  const landCoverPercent = landCoverCount.map((c) => (c / maskCount) * 100);

  // Zonages environnementaux
  const zoneNoise = createPerlin(def.seed * 5 + 77);
  const natura2000 = new Uint8Array(SIZE);
  const znieff = new Uint8Array(SIZE);
  const trameBleue = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    if (!mask[i]) continue;
    const x = i % N;
    const y = (i / N) | 0;
    const rel = (filled[i] - minE) / (maxE - minE);
    const zn = fbm(zoneNoise, x / 26, y / 26, 3);
    if (rel > 0.5 && zn > 0.02 && (landCover[i] === 2 || landCover[i] === 3 || landCover[i] === 4)) natura2000[i] = 1;
    const zn2 = fbm(zoneNoise, x / 11 + 90, y / 11 + 90, 3);
    if (rel > 0.3 && rel < 0.85 && hand[i] < 12 && zn2 > 0.12 && drain[i] >= 0 && acc[drain[i]] < accOutlet * 0.08)
      znieff[i] = 1;
  }
  // Trame bleue : tampon de 2 cellules autour des cours d'eau d'ordre important
  for (let i = 0; i < SIZE; i++) {
    if (!mask[i] || acc[i] < accOutlet * 0.03) continue;
    const x = i % N;
    const y = (i / N) | 0;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy > 5) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const n = idx(nx, ny);
        if (mask[n]) trameBleue[n] = 1;
      }
    }
  }
  let nNat = 0;
  let nZn = 0;
  let nTb = 0;
  let nUnion = 0;
  for (let i = 0; i < SIZE; i++) {
    nNat += natura2000[i];
    nZn += znieff[i];
    nTb += trameBleue[i];
    if (natura2000[i] || znieff[i] || trameBleue[i]) nUnion++;
  }

  const compositeC =
    landCoverCount.reduce((s, c, k) => s + c * LC_C[k], 0) / Math.max(1, maskCount);

  // Stations de mesure
  const mainStemSet = new Set(mainStemList);
  const stations: StationPlacement[] = [];
  const place = (role: StationRole, cell: number) =>
    stations.push({ role, cell, x: cell % N, y: (cell / N) | 0, accRatio: acc[cell] / accOutlet });
  place('outlet', mainStem[Math.min(4, mainStem.length - 1)]);
  {
    let best = -1;
    let bestAcc = 0;
    for (let i = 0; i < SIZE; i++) {
      if (!mask[i] || mainStemSet.has(i)) continue;
      const r = acc[i] / accOutlet;
      if (r > 0.12 && r < 0.4 && acc[i] > bestAcc) {
        // éviter la confluence immédiate : descendre de quelques cellules en amont
        bestAcc = acc[i];
        best = i;
      }
    }
    if (best >= 0) {
      // remonter de 6 cellules sur l'affluent pour s'éloigner de la confluence
      let c = best;
      for (let s = 0; s < 6; s++) {
        let up = -1;
        let upAcc = 0;
        const cx = c % N;
        const cy = (c / N) | 0;
        for (let k = 0; k < 8; k++) {
          const n = idx(cx + D8_DX[k], cy + D8_DY[k]);
          if (downstream(n, dir) === c && acc[n] > upAcc) {
            upAcc = acc[n];
            up = n;
          }
        }
        if (up < 0 || upAcc < accOutlet * 0.05) break;
        c = up;
      }
      place('tributary', c);
    }
  }
  {
    let best = -1;
    let bestE = -Infinity;
    for (let i = 0; i < SIZE; i++) {
      if (!mask[i] || acc[i] < 12 || acc[i] > 60) continue;
      const rel = (filled[i] - minE) / (maxE - minE);
      if (rel > 0.88) continue;
      if (filled[i] > bestE) {
        bestE = filled[i];
        best = i;
      }
    }
    if (best >= 0) place('headwater', best);
  }

  // Enjeux exposés (bourgs, ponts, équipements) : échantillonnage dispersé
  const rand = mulberry32(def.seed * 11 + 3);
  const pois: Poi[] = [];
  const urbanCells: number[] = [];
  for (let i = 0; i < SIZE; i++) if (mask[i] && landCover[i] === 0) urbanCells.push(i);
  urbanCells.sort((a, b) => hand[a] - hand[b]);
  const farEnough = (c: number, min: number) =>
    pois.every((p) => Math.hypot(p.x - (c % N), p.y - ((c / N) | 0)) >= min);
  const urbanNames: [Poi['kind'], string][] = [
    ['bourg', 'Bourg aval'],
    ['za', 'Zone d’activités du Confluent'],
    ['bourg', 'Hameau des Prés'],
    ['step', 'Station d’épuration'],
    ['camping', 'Camping riverain'],
    ['bourg', 'Village des Gorges'],
  ];
  for (const c of urbanCells) {
    if (pois.length >= urbanNames.length) break;
    if (!farEnough(c, 9)) continue;
    const [kind, name] = urbanNames[pois.length];
    pois.push({ id: `poi-${pois.length}`, kind, name, cell: c, x: c % N, y: (c / N) | 0 });
  }
  const bridgeAt = [0.08, 0.3, 0.52];
  bridgeAt.forEach((f, k) => {
    const c = mainStem[Math.floor(mainStem.length * f)];
    if (c === undefined) return;
    pois.push({
      id: `pont-${k}`,
      kind: 'pont',
      name: `Pont RD ${12 + k * 7}`,
      cell: c,
      x: c % N,
      y: (c / N) | 0,
      clearanceM: Number((1.5 + rand() * 1.5).toFixed(1)),
    });
  });

  return {
    ...core,
    landCover,
    hasLandCover: true,
    urbanGrowthOrder,
    zones: { natura2000, znieff, trameBleue },
    stations,
    pois,
    stats: {
      ...core.stats,
      landCoverKm2,
      landCoverPercent,
      compositeC,
      zonesKm2: {
        natura2000: nNat * cellAreaKm2,
        znieff: nZn * cellAreaKm2,
        trameBleue: nTb * cellAreaKm2,
        union: nUnion * cellAreaKm2,
      },
      zonesPercent: (nUnion / maskCount) * 100,
    },
  };
}

// ---------------------------------------------------------------------------
// Analyse d'un MNT importé (aucune modification du relief)
// ---------------------------------------------------------------------------
export interface DemAnalysisInput {
  id: string;
  /** Altitudes (m), ligne par ligne depuis le haut ; NaN = NoData */
  elev: Float64Array;
  grid: GridSpec;
  georef?: DemGeoref | null;
  /** Exutoire (indice de cellule) ; recalé sur l'accumulation maximale à ±snapRadiusCells cellules. Défaut : sortie la plus drainante. */
  outlet?: number;
  /** Coefficient de ruissellement retenu (hypothèse de l'utilisateur : pas d'occupation du sol réelle) */
  runoffC: number;
  /** Surface drainée (km²) définissant le réseau de référence de la HAND (défaut 10 km²) */
  handDrainKm2?: number;
  /** Rayon de recalage de l'exutoire demandé, en cellules (défaut 3) */
  snapRadiusCells?: number;
  /**
   * Surface publiée (km²) à l'exutoire demandé : le recalage retient alors,
   * dans le rayon, la cellule dont la surface drainée en est la plus proche
   * (rapport logarithmique) au lieu de la plus drainante. Évite de basculer
   * d'un affluent sur la rivière voisine ; la surface délimitée n'est plus
   * alors une vérification indépendante de la surface publiée.
   */
  snapTargetAreaKm2?: number;
}

/** Pas « ronds » pour l'histogramme altimétrique. */
function niceBin(range: number) {
  const raw = range / 12;
  for (const b of [5, 10, 20, 25, 50, 100, 150, 200, 250, 500]) if (b >= raw) return b;
  return 1000;
}

/** Choix ou recalage de l'exutoire d'un MNT importé. */
export function pickOutlet(acc: Float64Array, dir: Int8Array, g: GridDims, valid: Uint8Array | null, requested?: number, radius = 3, targetCells?: number) {
  if (requested !== undefined && requested >= 0) {
    const rx = requested % g.w;
    const ry = (requested / g.w) | 0;
    const byArea = targetCells !== undefined && targetCells > 0;
    let best = -1;
    let bestScore = Infinity;
    let bestD = Infinity;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        const i = y * g.w + x;
        if (valid && !valid[i]) continue;
        const d = dx * dx + dy * dy;
        // Surface publiée connue : rapport de surfaces le plus proche de 1 ; sinon accumulation maximale.
        const score = byArea ? Math.abs(Math.log(acc[i] / targetCells!)) : -acc[i];
        // Égalité : la plus proche en mode surface ; la première rencontrée sinon (comportement antérieur).
        if (best < 0 || (byArea ? score < bestScore - 1e-12 || (Math.abs(score - bestScore) <= 1e-12 && d < bestD) : score < bestScore)) {
          best = i;
          bestScore = score;
          bestD = d;
        }
      }
    }
    if (best >= 0) return best;
  }
  let best = -1;
  for (let i = 0; i < acc.length; i++) {
    if (dir[i] !== -1 || (valid && !valid[i])) continue;
    if (best < 0 || acc[i] > acc[best]) best = i;
  }
  return best;
}

/**
 * Analyse hydrologique d'un MNT réel : comblement (Priority-Flood), D8,
 * accumulation, délimitation depuis l'exutoire, HAND, pentes, morphométrie.
 * Le relief n'est ni incisé, ni lissé, ni remis à l'échelle. Aucune
 * occupation du sol, aucun zonage ni enjeu n'est inventé.
 */
export function analyzeDem(input: DemAnalysisInput): TerrainModel {
  const { grid } = input;
  const size = grid.w * grid.h;
  if (input.elev.length !== size) throw new Error(`Taille de grille incohérente : ${input.elev.length} valeurs pour ${grid.w} × ${grid.h}`);
  if (!(grid.dxKm > 0) || !(grid.dyKm > 0)) throw new Error('Pas de grille invalide');
  const valid = new Uint8Array(size);
  let nValid = 0;
  for (let i = 0; i < size; i++) {
    if (Number.isFinite(input.elev[i])) {
      valid[i] = 1;
      nValid++;
    }
  }
  if (nValid < 16) throw new Error('Le MNT ne contient pas assez de cellules renseignées');
  const { filled, dir } = priorityFlood(input.elev, 1e-5, grid, nValid === size ? undefined : valid);
  const orderDesc = sortDescending(filled);
  const acc = flowAccumulation(dir, orderDesc, grid.w);
  const validOrNull = nValid === size ? null : valid;
  const outlet = pickOutlet(
    acc,
    dir,
    grid,
    validOrNull,
    input.outlet,
    input.snapRadiusCells ?? 3,
    input.snapTargetAreaKm2 ? input.snapTargetAreaKm2 / (grid.dxKm * grid.dyKm) : undefined,
  );
  if (outlet < 0) throw new Error('Aucun exutoire trouvé');
  const mask = upstreamMask(outlet, dir, grid);
  const cellAreaKm2 = grid.dxKm * grid.dyKm;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < size; i++) {
    if (!mask[i]) continue;
    if (filled[i] < lo) lo = filled[i];
    if (filled[i] > hi) hi = filled[i];
  }
  const core = finishTerrain({
    basinId: input.id,
    source: 'imported',
    grid,
    valid: validOrNull,
    georef: input.georef ?? null,
    filled,
    dir,
    orderDesc,
    acc,
    outlet,
    mask,
    handDrainCells: Math.max(4, Math.round((input.handDrainKm2 ?? 10) / cellAreaKm2)),
    binM: niceBin(Math.max(1, hi - lo)),
  });
  const empty = () => new Uint8Array(size);
  return {
    ...core,
    landCover: new Uint8Array(size).fill(255),
    hasLandCover: false,
    urbanGrowthOrder: new Int32Array(0),
    zones: { natura2000: empty(), znieff: empty(), trameBleue: empty() },
    stations: [],
    pois: [],
    stats: {
      ...core.stats,
      landCoverKm2: new Array(6).fill(0),
      landCoverPercent: new Array(6).fill(0),
      compositeC: input.runoffC,
      zonesKm2: { natura2000: 0, znieff: 0, trameBleue: 0, union: 0 },
      zonesPercent: 0,
    },
  };
}

/** Coefficients de ruissellement par classe : source unique = LAND_COVER_CLASSES. */
const LC_C = LAND_COVER_CLASSES.map((c) => c.runoffCoefficient);

// ---------------------------------------------------------------------------
// Réseau hydrographique (dépend du seuil d'initiation choisi par l'utilisateur)
// ---------------------------------------------------------------------------
export interface StreamChain {
  order: number;
  points: [number, number][];
}

export interface StreamNetwork {
  thresholdCells: number;
  order: Uint8Array;
  maxOrder: number;
  chains: StreamChain[];
  countByOrder: number[];
  lengthByOrderKm: number[];
  totalLengthKm: number;
  drainageDensity: number;
  bifurcationRatio: number;
}

export function computeNetwork(t: TerrainModel, thresholdCells: number): StreamNetwork {
  const { w } = t.grid;
  const SIZE = t.mask.length;
  const stepKm = d8LengthsKm(t.grid.dxKm, t.grid.dyKm);
  const isStream = new Uint8Array(SIZE);
  for (let i = 0; i < SIZE; i++) isStream[i] = t.mask[i] && t.acc[i] >= thresholdCells ? 1 : 0;
  const order = new Uint8Array(SIZE);
  const maxIn = new Uint8Array(SIZE);
  const countMax = new Uint8Array(SIZE);
  const inCount = new Uint8Array(SIZE);
  let maxOrder = 0;
  const lengthByOrder: number[] = [];
  const countByOrder: number[] = [];

  for (let o = 0; o < SIZE; o++) {
    const i = t.orderDesc[o];
    if (!isStream[i]) continue;
    let ord: number;
    if (inCount[i] === 0) ord = 1;
    else ord = maxIn[i] + (countMax[i] >= 2 ? 1 : 0);
    order[i] = ord;
    if (ord > maxOrder) maxOrder = ord;
    // début d'un tronçon d'ordre `ord` si aucun affluent n'a cet ordre
    if (inCount[i] === 0 || maxIn[i] < ord) countByOrder[ord] = (countByOrder[ord] ?? 0) + 1;
    const d = downstream(i, t.dir, w);
    const k = t.dir[i];
    lengthByOrder[ord] = (lengthByOrder[ord] ?? 0) + (k >= 0 ? stepKm[k] : t.cellKm);
    if (d >= 0 && isStream[d]) {
      inCount[d]++;
      if (ord > maxIn[d]) {
        maxIn[d] = ord;
        countMax[d] = 1;
      } else if (ord === maxIn[d]) countMax[d]++;
    }
  }

  // Chaînage des tronçons en polylignes (amont → aval)
  const visited = new Uint8Array(SIZE);
  const chains: StreamChain[] = [];
  for (let o = 0; o < SIZE; o++) {
    const start = t.orderDesc[o];
    if (!isStream[start] || visited[start]) continue;
    const ord = order[start];
    const pts: [number, number][] = [];
    let c = start;
    for (;;) {
      visited[c] = 1;
      pts.push([(c % w) + 0.5, ((c / w) | 0) + 0.5]);
      const d = downstream(c, t.dir, w);
      if (d < 0 || !isStream[d]) break;
      if (visited[d] || order[d] !== ord) {
        pts.push([(d % w) + 0.5, ((d / w) | 0) + 0.5]);
        break;
      }
      c = d;
    }
    if (pts.length >= 2) chains.push({ order: ord, points: chaikin(chaikin(pts)) });
  }
  chains.sort((a, b) => a.order - b.order);

  const totalLengthKm = lengthByOrder.reduce((s, v) => s + (v ?? 0), 0);
  const ratios: number[] = [];
  for (let k = 1; k < maxOrder; k++) {
    if (countByOrder[k] && countByOrder[k + 1]) ratios.push(countByOrder[k] / countByOrder[k + 1]);
  }
  return {
    thresholdCells,
    order,
    maxOrder,
    chains,
    countByOrder: Array.from({ length: maxOrder + 1 }, (_, k) => countByOrder[k] ?? 0),
    lengthByOrderKm: Array.from({ length: maxOrder + 1 }, (_, k) => lengthByOrder[k] ?? 0),
    totalLengthKm,
    drainageDensity: totalLengthKm / t.stats.areaKm2,
    bifurcationRatio: ratios.length ? ratios.reduce((s, v) => s + v, 0) / ratios.length : 0,
  };
}

/** Lissage de polyligne (algorithme de Chaikin), extrémités conservées. */
function chaikin(pts: [number, number][]): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1]);
    out.push([0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// Occupation du sol simulée (urbanisation)
// ---------------------------------------------------------------------------
export function simulateLandCover(t: TerrainModel, urbanDeltaPoints: number): Uint8Array {
  const out = new Uint8Array(t.landCover);
  if (!t.hasLandCover) return out;
  if (urbanDeltaPoints > 0) {
    const cells = Math.round((urbanDeltaPoints / 100) * t.maskCount);
    for (let k = 0; k < Math.min(cells, t.urbanGrowthOrder.length); k++) out[t.urbanGrowthOrder[k]] = 0;
  } else if (urbanDeltaPoints < 0) {
    // Désimperméabilisation : renaturation des cellules urbaines les plus périphériques
    const urban: number[] = [];
    for (let i = 0; i < t.mask.length; i++) if (t.mask[i] && out[i] === 0) urban.push(i);
    urban.sort((a, b) => t.hand[b] - t.hand[a]);
    const cells = Math.min(urban.length, Math.round((-urbanDeltaPoints / 100) * t.maskCount));
    for (let k = 0; k < cells; k++) out[urban[k]] = k % 3 === 0 ? 1 : 2;
  }
  return out;
}

export function landCoverStats(t: TerrainModel, lc: Uint8Array) {
  const count = new Array(6).fill(0);
  if (!t.hasLandCover) {
    return { percent: count.slice(), km2: count.slice(), compositeC: t.stats.compositeC };
  }
  for (let i = 0; i < lc.length; i++) if (t.mask[i]) count[lc[i]]++;
  const percent = count.map((c) => (c / t.maskCount) * 100);
  const km2 = count.map((c) => c * t.cellAreaKm2);
  const compositeC = count.reduce((s, c, k) => s + c * LC_C[k], 0) / t.maskCount;
  return { percent, km2, compositeC };
}

// ---------------------------------------------------------------------------
// Identification d'une cellule (outil « Identifier »)
// ---------------------------------------------------------------------------
export function cellInfo(t: TerrainModel, x: number, y: number) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= t.grid.w || cy >= t.grid.h) return null;
  const i = cy * t.grid.w + cx;
  if (t.valid && !t.valid[i]) return null;
  return {
    i,
    inside: !!t.mask[i],
    elevation: t.elev[i],
    slope: t.slopeDeg[i],
    drainedKm2: t.acc[i] * t.cellAreaKm2,
    hand: t.hand[i],
    landCover: t.landCover[i],
    direction: t.dir[i],
  };
}

export const gridIndex = idx;
/** Nombre de cellules de la grille synthétique 144 × 144 (V4). Pour un modèle donné, utiliser `t.mask.length`. */
export const GRID_SIZE = SIZE;
