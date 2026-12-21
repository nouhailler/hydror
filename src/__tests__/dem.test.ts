/**
 * Tests de l'analyse de MNT quelconques (V5, étape B1) : grilles non carrées,
 * mailles rectangulaires (dx ≠ dy), NoData, choix de l'exutoire, cohérence
 * avec le moteur synthétique V4. Les MNT sont analytiques (plans, vallée en V,
 * cuvette) : les résultats attendus se calculent à la main.
 * Ces tests vérifient la cohérence numérique, pas une validation sur données réelles.
 */
import { describe, expect, it } from 'vitest';
import { analyzeDem, buildTerrain, cellInfo, downstream, pickOutlet, TerrainModel } from '../lib/hydro';
import { BASINS } from '../data/basins';

/** MNT à partir d'une fonction z(x, y) (x vers l'est, y vers le sud, en cellules). */
function dem(w: number, h: number, z: (x: number, y: number) => number) {
  const e = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) e[y * w + x] = z(x, y);
  return e;
}

/** Vallée en V descendant vers le sud : talweg en x = xc. */
const valley = (w: number, h: number, dxM: number, dyM: number) =>
  dem(w, h, (x, y) => 500 + 0.08 * Math.abs(x - (w - 1) / 2) * dxM + 0.02 * (h - 1 - y) * dyM);

function checkDescending(t: TerrainModel) {
  // Le long de chaque chemin d'écoulement du bassin, l'altitude comblée décroît strictement.
  const filled = t.elev;
  for (let i = 0; i < t.mask.length; i++) {
    if (!t.mask[i]) continue;
    const d = downstream(i, t.dir, t.grid.w);
    if (d >= 0) expect(filled[d]).toBeLessThan(filled[i]);
  }
}

describe('analyzeDem — grille non carrée, mailles rectangulaires', () => {
  const w = 41;
  const h = 25;
  const grid = { w, h, dxKm: 0.05, dyKm: 0.1 };
  const t = analyzeDem({ id: 'v', elev: valley(w, h, 50, 100), grid, runoffC: 0.3 });

  it('exutoire sur le talweg au bord aval, tout le bassin y converge', () => {
    expect(t.outlet % w).toBe(20);
    expect(Math.floor(t.outlet / w)).toBe(h - 1);
    expect(t.accOutlet).toBe(t.maskCount);
    expect(t.source).toBe('imported');
    expect(t.hasLandCover).toBe(false);
  });

  it('surface = cellules × dx × dy', () => {
    expect(t.cellAreaKm2).toBeCloseTo(0.005, 12);
    expect(t.stats.areaKm2).toBeCloseTo(t.maskCount * 0.005, 9);
  });

  it('écoulement strictement descendant et sans cycle', () => checkDescending(t));

  it('bassin couvrant toute la grille : contact avec le bord signalé (troncature possible)', () => {
    expect(t.edgeContactCells).toBeGreaterThan(0);
  });

  it('le coefficient C est celui fourni (aucune occupation du sol inventée)', () => {
    expect(t.stats.compositeC).toBe(0.3);
    expect(t.landCover.every((v) => v === 255)).toBe(true);
    expect(t.stations).toHaveLength(0);
    expect(t.pois).toHaveLength(0);
  });

  it('doubler dx double la surface, à altitudes de cellules identiques', () => {
    const t2 = analyzeDem({ id: 'v2', elev: valley(w, h, 50, 100), grid: { ...grid, dxKm: 0.1 }, runoffC: 0.3 });
    expect(t2.maskCount).toBe(t.maskCount);
    expect(t2.stats.areaKm2).toBeCloseTo(2 * t.stats.areaKm2, 9);
  });
});

describe('analyzeDem — pente d’un plan incliné (Horn, dx ≠ dy)', () => {
  it('plan de pente 10 % vers le sud : pente moyenne ≈ atan(0,1)', () => {
    const w = 30;
    const h = 20;
    const dyM = 80;
    const t = analyzeDem({
      id: 'p',
      elev: dem(w, h, (x, y) => 100 + 0.1 * (h - 1 - y) * dyM + 1e-6 * x),
      grid: { w, h, dxKm: 0.04, dyKm: dyM / 1000 },
      runoffC: 0.5,
    });
    const expected = (Math.atan(0.1) * 180) / Math.PI;
    expect(t.stats.meanSlopeDeg).toBeGreaterThan(expected - 0.3);
    expect(t.stats.meanSlopeDeg).toBeLessThan(expected + 0.3);
  });
});

describe('analyzeDem — dépression fermée', () => {
  it('une cuvette est comblée et drainée vers l’exutoire', () => {
    const w = 31;
    const h = 31;
    const base = valley(w, h, 30, 30);
    // Cuvette de 20 m de profondeur au milieu du talweg
    for (let y = 12; y <= 16; y++) for (let x = 13; x <= 17; x++) base[y * w + x] -= 20;
    const t = analyzeDem({ id: 'c', elev: base, grid: { w, h, dxKm: 0.03, dyKm: 0.03 }, runoffC: 0.3 });
    checkDescending(t);
    // La cuvette appartient au bassin de l'exutoire aval
    expect(t.mask[14 * w + 15]).toBe(1);
    expect(Math.floor(t.outlet / w)).toBe(h - 1);
  });
});

describe('analyzeDem — NoData', () => {
  const w = 41;
  const h = 25;
  const elev = valley(w, h, 50, 50);
  // Bande NoData à l'ouest et trou au milieu du versant est
  for (let y = 0; y < h; y++) for (let x = 0; x < 6; x++) elev[y * w + x] = NaN;
  for (let y = 5; y < 9; y++) for (let x = 30; x < 34; x++) elev[y * w + x] = NaN;
  const t = analyzeDem({ id: 'n', elev, grid: { w, h, dxKm: 0.05, dyKm: 0.05 }, runoffC: 0.3 });

  it('aucune cellule NoData dans le bassin ; masque de validité conservé', () => {
    expect(t.valid).not.toBeNull();
    for (let i = 0; i < elev.length; i++) if (Number.isNaN(elev[i])) expect(t.mask[i]).toBe(0);
  });

  it('les altitudes NoData restent NaN (rien n’est inventé)', () => {
    expect(Number.isNaN(t.elev[0])).toBe(true);
    expect(Number.isNaN(t.elev[6 * w + 31])).toBe(true);
  });

  it('identification de cellule : null sur NoData', () => {
    expect(cellInfo(t, 2.5, 10.5)).toBeNull();
    expect(cellInfo(t, 20.5, 10.5)).not.toBeNull();
  });

  it('statistiques finies malgré les NoData', () => {
    expect(Number.isFinite(t.stats.meanSlopeDeg)).toBe(true);
    expect(Number.isFinite(t.stats.hypsometricIntegral)).toBe(true);
    expect(Number.isFinite(t.stats.perimeterKm)).toBe(true);
    checkDescending(t);
  });
});

describe('analyzeDem — exutoire demandé', () => {
  const w = 41;
  const h = 25;
  const elev = valley(w, h, 50, 50);
  it('recalé sur la cellule la plus drainante à ±3 cellules', () => {
    const t = analyzeDem({ id: 'o', elev, grid: { w, h, dxKm: 0.05, dyKm: 0.05 }, runoffC: 0.3, outlet: 18 * w + 22 });
    expect(t.outlet % w).toBe(20);
    expect(t.accOutlet).toBe(t.maskCount);
    // Bassin partiel : plus petit que le bassin complet
    const full = analyzeDem({ id: 'o2', elev, grid: { w, h, dxKm: 0.05, dyKm: 0.05 }, runoffC: 0.3 });
    expect(t.maskCount).toBeLessThan(full.maskCount);
  });

  it('bassin intérieur : aucun contact avec le bord', () => {
    // Cône inversé (cuvette drainée par une gorge vers le sud) entouré d'une crête
    const W = 41;
    const H = 41;
    const e = dem(W, H, (x, y) => {
      const r = Math.hypot(x - 20, y - 20);
      return r < 12 ? 100 + 5 * r : 160 - 2 * (r - 12);
    });
    for (let y = 20; y < H; y++) e[y * W + 20] = 99 - 0.5 * (y - 20); // gorge
    const t = analyzeDem({ id: 'in', elev: e, grid: { w: W, h: H, dxKm: 0.05, dyKm: 0.05 }, runoffC: 0.3, outlet: 30 * W + 20, snapRadiusCells: 0 });
    expect(t.outlet).toBe(30 * W + 20);
    expect(t.maskCount).toBeGreaterThan(300);
    expect(t.edgeContactCells).toBe(0);
  });
});

describe('pickOutlet — recalage sur une station (affluent près d’une rivière principale)', () => {
  // Grille 9 × 9 : rivière principale en x = 6 (acc 5000), affluent en x = 3 (acc 120),
  // station demandée sur l'affluent en (3, 4). Les autres cellules drainent peu.
  const w = 9;
  const h = 9;
  const g = { w, h };
  const acc = new Float64Array(w * h).fill(2);
  for (let y = 0; y < h; y++) {
    acc[y * w + 6] = 5000 + y;
    acc[y * w + 3] = 100 + 5 * y;
  }
  const dir = new Int8Array(w * h);
  const station = 4 * w + 3;

  it('sans surface publiée : la plus drainante dans le rayon (rivière voisine)', () => {
    expect(pickOutlet(acc, dir, g, null, station, 3)).toBe(7 * w + 6);
  });

  it('avec surface publiée : la cellule de surface la plus proche (affluent)', () => {
    // Cible 120 cellules : acc 120 en (3, 4)
    expect(pickOutlet(acc, dir, g, null, station, 3, 120)).toBe(station);
    // Cible 131 : (3, 6) vaut 130, plus proche que (3, 7) = 135
    expect(pickOutlet(acc, dir, g, null, station, 3, 131)).toBe(6 * w + 3);
    // Cible proche de la rivière principale : la rivière est retenue
    expect(pickOutlet(acc, dir, g, null, station, 3, 5003)).toBe(3 * w + 6);
  });

  it('égalité de rapport : la cellule la plus proche de la station', () => {
    const flat = new Float64Array(w * h).fill(50);
    expect(pickOutlet(flat, dir, g, null, station, 3, 50)).toBe(station);
  });

  it('cellules invalides ignorées', () => {
    const valid = new Uint8Array(w * h).fill(1);
    valid[station] = 0;
    const r = pickOutlet(acc, dir, g, valid, station, 3, 120);
    expect(r).not.toBe(station);
    expect(r % w).toBe(3);
  });
});

describe('analyzeDem — erreurs explicites', () => {
  it('taille incohérente', () => {
    expect(() => analyzeDem({ id: 'e', elev: new Float64Array(10), grid: { w: 4, h: 4, dxKm: 1, dyKm: 1 }, runoffC: 0.3 })).toThrow(
      /incohérente/,
    );
  });
  it('pas de grille nul', () => {
    expect(() => analyzeDem({ id: 'e', elev: new Float64Array(16), grid: { w: 4, h: 4, dxKm: 0, dyKm: 1 }, runoffC: 0.3 })).toThrow(
      /invalide/,
    );
  });
  it('MNT presque entièrement NoData', () => {
    expect(() =>
      analyzeDem({ id: 'e', elev: new Float64Array(100).fill(NaN), grid: { w: 10, h: 10, dxKm: 1, dyKm: 1 }, runoffC: 0.3 }),
    ).toThrow(/assez de cellules/);
  });
});

describe('analyzeDem — cohérence avec le moteur V4', () => {
  it('réanalyser le MNT synthétique depuis son exutoire redonne le même bassin', () => {
    const def = BASINS[0];
    const s = buildTerrain(def);
    const t = analyzeDem({ id: def.id, elev: s.elev, grid: s.grid, runoffC: s.stats.compositeC, outlet: s.outlet });
    expect(t.outlet).toBe(s.outlet);
    expect(t.maskCount).toBe(s.maskCount);
    expect(t.stats.areaKm2).toBeCloseTo(s.stats.areaKm2, 6);
    expect(t.stats.mainChannelLengthKm).toBeCloseTo(s.stats.mainChannelLengthKm, 6);
  });
});
