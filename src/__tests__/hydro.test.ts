/**
 * Tests du moteur hydrologique (hydro.ts) : algorithmes élémentaires sur des
 * MNT construits à la main, puis invariants sur les trois bassins de démonstration.
 * Ces tests vérifient la cohérence NUMÉRIQUE, pas la validité physique
 * vis-à-vis d'observations (il n'y en a pas : les bassins sont synthétiques).
 */
import { describe, expect, it } from 'vitest';
import {
  GRID,
  GRID_SIZE,
  buildTerrain,
  computeNetwork,
  downstream,
  flowAccumulation,
  flowDirections,
  priorityFlood,
  TerrainModel,
} from '../lib/hydro';
import { BASINS, LAND_COVER_CLASSES } from '../data/basins';

const N = GRID;
const idx = (x: number, y: number) => y * N + x;

/** Ordre de parcours amont → aval (altitude décroissante). */
const orderDesc = (z: Float64Array) => {
  const o = new Int32Array(GRID_SIZE);
  for (let i = 0; i < GRID_SIZE; i++) o[i] = i;
  return o.sort((a, b) => z[b] - z[a]);
};

/** Suit le chemin d'écoulement ; renvoie le nombre de pas ou -1 en cas de boucle. */
const pathLength = (i: number, dir: Int8Array) => {
  let c = i;
  for (let s = 0; s <= GRID_SIZE; s++) {
    const d = downstream(c, dir);
    if (d < 0) return s;
    c = d;
  }
  return -1;
};

describe('Priority-Flood (comblement des dépressions)', () => {
  // Plan incliné vers y = 0 avec une cuvette de 20 m au centre.
  const dem = new Float64Array(GRID_SIZE);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) dem[idx(x, y)] = 100 + y;
  const pit = idx(72, 72);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dem[idx(72 + dx, 72 + dy)] -= 20;
  const { filled, dir } = priorityFlood(dem);

  it('ne creuse jamais le MNT (comblé ≥ original)', () => {
    for (let i = 0; i < GRID_SIZE; i++) expect(filled[i]).toBeGreaterThanOrEqual(dem[i]);
  });

  it('relève le fond de la cuvette au niveau de son seuil de débordement', () => {
    // Le seuil aval de la cuvette est à 100 + 69 = 169 m (ligne y = 69).
    expect(filled[pit]).toBeGreaterThan(169);
    expect(filled[pit]).toBeLessThan(169.01);
  });

  it("chaque cellule intérieure s'écoule vers le bord sans boucle, en descente stricte", () => {
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = idx(x, y);
        expect(pathLength(i, dir)).toBeGreaterThan(0);
        expect(filled[downstream(i, dir)]).toBeLessThan(filled[i]);
      }
    }
  });
});

describe('D8 et accumulation', () => {
  it('D8 sur un plan incliné vers +x : toutes les directions pointent vers +x', () => {
    const dem = new Float64Array(GRID_SIZE);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) dem[idx(x, y)] = 1000 - 2 * x;
    const dir = flowDirections(dem);
    expect(dir[idx(10, 10)]).toBe(0); // k = 0 ⇔ (dx, dy) = (1, 0)
    expect(dir[idx(100, 50)]).toBe(0);
    expect(dir[idx(0, 10)]).toBe(-1); // bord : sortie de grille
  });

  it("l'accumulation conserve la masse : somme des débits sortants = nombre de cellules", () => {
    const dem = new Float64Array(GRID_SIZE);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) dem[idx(x, y)] = 50 * Math.sin(x / 9) * Math.cos(y / 13) + 0.3 * y;
    const { filled, dir } = priorityFlood(dem);
    const acc = flowAccumulation(dir, orderDesc(filled));
    let out = 0;
    for (let i = 0; i < GRID_SIZE; i++) if (dir[i] < 0) out += acc[i];
    expect(out).toBe(GRID_SIZE);
  });
});

describe('Ordre de Strahler (réseau construit à la main)', () => {
  // Tronc vertical x = 20 (y 25 → 60, exutoire en (20, 60)), affluent gauche
  // horizontal y = 30 (x 10 → 19) qui rejoint la tête du tronc, affluent droit
  // y = 45 (x 30 → 21) qui rejoint le tronc d'ordre 2.
  const dir = new Int8Array(GRID_SIZE).fill(-1);
  const mask = new Uint8Array(GRID_SIZE);
  const set = (x: number, y: number, k: number) => {
    dir[idx(x, y)] = k;
    mask[idx(x, y)] = 1;
  };
  for (let y = 25; y < 60; y++) set(20, y, 2); // vers le bas
  set(20, 60, -1);
  for (let x = 10; x <= 19; x++) set(x, 30, 0); // vers la droite
  for (let x = 21; x <= 30; x++) set(x, 45, 4); // vers la gauche
  // « Altitude » = distance à l'exutoire, pour obtenir un ordre topologique.
  const z = new Float64Array(GRID_SIZE).fill(-1);
  for (let i = 0; i < GRID_SIZE; i++) if (mask[i]) z[i] = pathLength(i, dir);
  const od = orderDesc(z);
  const acc = flowAccumulation(dir, od);
  const t = { dir, mask, acc, orderDesc: od, cellKm: 1, grid: { w: 144, h: 144, dxKm: 1, dyKm: 1 }, stats: { areaKm2: 100 } } as unknown as TerrainModel;
  const net = computeNetwork(t, 1);

  it('deux tronçons d’ordre 1 donnent un ordre 2 ; un affluent d’ordre 1 ne l’élève pas', () => {
    expect(net.maxOrder).toBe(2);
    expect(net.countByOrder[1]).toBe(3);
    expect(net.countByOrder[2]).toBe(1);
    expect(net.bifurcationRatio).toBe(3);
    expect(net.order[idx(20, 29)]).toBe(1);
    expect(net.order[idx(20, 30)]).toBe(2);
    expect(net.order[idx(20, 60)]).toBe(2);
  });

  it("l'accumulation à l'exutoire compte toutes les cellules du réseau", () => {
    let n = 0;
    for (let i = 0; i < GRID_SIZE; i++) n += mask[i];
    expect(acc[idx(20, 60)]).toBe(n);
  });

  it('la longueur totale suit les pas D8 (cellKm = 1)', () => {
    let n = 0;
    for (let i = 0; i < GRID_SIZE; i++) n += mask[i];
    expect(net.totalLengthKm).toBeCloseTo(n, 6); // tous les pas sont orthogonaux (+1 pour l'exutoire)
    expect(net.drainageDensity).toBeCloseTo(n / 100, 6);
  });
});

describe.each(BASINS.map((b) => [b.id, b] as const))('Invariants du bassin %s', (_id, def) => {
  const t = buildTerrain(def);
  const s = t.stats;

  it('est reproductible (même graine ⇒ même modèle)', () => {
    const t2 = buildTerrain(def);
    expect(t2.outlet).toBe(t.outlet);
    expect(t2.maskCount).toBe(t.maskCount);
    expect(t2.stats.concentrationTimeH).toBe(s.concentrationTimeH);
  });

  it('a des valeurs finies et des altitudes dans la plage annoncée', () => {
    for (let i = 0; i < GRID_SIZE; i++) {
      expect(Number.isFinite(t.elev[i])).toBe(true);
      if (t.mask[i]) {
        // Tolérance de 1 cm : le comblement final ajoute des incréments epsilon
        // (≈ 2 mm observés au sommet), sans portée physique.
        expect(t.elev[i]).toBeGreaterThanOrEqual(def.minElevationM - 0.01);
        expect(t.elev[i]).toBeLessThanOrEqual(def.maxElevationM + 0.01);
        expect(t.slopeDeg[i]).toBeGreaterThanOrEqual(0);
        expect(t.hand[i]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("conserve la masse : accumulation à l'exutoire = nombre de cellules du bassin", () => {
    expect(t.accOutlet).toBe(t.maskCount);
  });

  it('écoulement en descente stricte, sans boucle, jusqu’à l’exutoire', () => {
    for (let i = 0; i < GRID_SIZE; i++) {
      if (!t.mask[i] || i === t.outlet) continue;
      const d = downstream(i, t.dir);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(t.mask[d]).toBe(1);
      expect(t.elev[d]).toBeLessThan(t.elev[i]);
    }
  });

  it('la surface est le paramètre imposé (et non un résultat de calcul)', () => {
    expect(s.areaKm2).toBeCloseTo(def.targetAreaKm2, 6);
    expect(t.cellAreaKm2 * t.maskCount).toBeCloseTo(def.targetAreaKm2, 6);
  });

  it('indices morphométriques dans leurs bornes mathématiques', () => {
    expect(s.graveliusKc).toBeGreaterThanOrEqual(1);
    expect(s.hypsometricIntegral).toBeGreaterThan(0);
    expect(s.hypsometricIntegral).toBeLessThan(1);
    expect(s.meanElevationM).toBeGreaterThan(s.minElevationM);
    expect(s.meanElevationM).toBeLessThan(s.maxElevationM);
    expect(s.concentrationTimeH).toBeGreaterThan(0);
    expect(s.mainChannelSlope).toBeGreaterThan(0);
    const pct = s.landCoverPercent.reduce((a, b) => a + b, 0);
    expect(pct).toBeCloseTo(100, 6);
  });

  it('Giandotti recalculé à partir des statistiques', () => {
    const tc = (4 * Math.sqrt(s.areaKm2) + 1.5 * s.mainChannelLengthKm) / (0.8 * Math.sqrt(s.meanElevationM - s.minElevationM));
    expect(s.concentrationTimeH).toBeCloseTo(tc, 6);
  });

  it('C composite = moyenne pondérée des coefficients de la table des classes', () => {
    const c = s.landCoverPercent.reduce((sum, p, k) => sum + (p / 100) * LAND_COVER_CLASSES[k].runoffCoefficient, 0);
    expect(s.compositeC).toBeCloseTo(c, 6);
  });

  it('le réseau dépend du seuil de manière monotone', () => {
    const fine = computeNetwork(t, 10);
    const coarse = computeNetwork(t, 100);
    expect(fine.totalLengthKm).toBeGreaterThan(coarse.totalLengthKm);
    expect(fine.maxOrder).toBeGreaterThanOrEqual(coarse.maxOrder);
  });
});
