/**
 * Projections : comparaison aux exemples numériques publiés
 * (EPSG Guidance Note 7-2 ; Snyder 1987, USGS PP 1395) et allers-retours.
 */
import { describe, expect, it } from 'vitest';
import { albersEqualArea, lambertConformal2SP, projectionForEpsg, transverseMercator } from '../lib/dem/projections';
import { cellToLonLat, crsTransform, gridBoundsLonLat, lonLatToCell } from '../lib/dem/georef';
import type { DemGeoref } from '../types';

const CLARKE1866 = { a: 6378206.4, f: 1 / 294.9786982 };
const AIRY = { a: 6377563.396, f: 1 / 299.3249646 };
const usft = 1200 / 3937;

describe('projections — exemples publiés', () => {
  it('Lambert conique conforme 2SP : exemple GN 7-2 (NAD27 / Texas South Central)', () => {
    const p = lambertConformal2SP(CLARKE1866, { latOrigin: 27 + 50 / 60, lonOrigin: -99, lat1: 28 + 23 / 60, lat2: 30 + 17 / 60, falseE: 2000000 * usft, falseN: 0 });
    const [e, n] = p.forward(-96, 28.5);
    expect(e / usft).toBeCloseTo(2963503.91, 1);
    expect(n / usft).toBeCloseTo(254759.8, 1);
    const [lon, lat] = p.inverse(e, n);
    expect(lon).toBeCloseTo(-96, 9);
    expect(lat).toBeCloseTo(28.5, 9);
  });

  it('Mercator transverse : exemple GN 7-2 (OSGB 1936 / British National Grid)', () => {
    const p = transverseMercator(AIRY, { latOrigin: 49, lonOrigin: -2, k0: 0.9996012717, falseE: 400000, falseN: -100000 });
    const [e, n] = p.forward(0.5, 50.5);
    expect(e).toBeCloseTo(577274.99, 1);
    expect(n).toBeCloseTo(69740.5, 1);
    const [lon, lat] = p.inverse(e, n);
    expect(lon).toBeCloseTo(0.5, 9);
    expect(lat).toBeCloseTo(50.5, 9);
  });

  it('Albers équivalente : exemple Snyder p. 292 (Clarke 1866)', () => {
    const p = albersEqualArea(CLARKE1866, { latOrigin: 23, lonOrigin: -96, lat1: 29.5, lat2: 45.5, falseE: 0, falseN: 0 });
    const [x, y] = p.forward(-75, 35);
    expect(x).toBeCloseTo(1885472.7, 0);
    expect(y).toBeCloseTo(1535925.0, 0);
    const [lon, lat] = p.inverse(x, y);
    expect(lon).toBeCloseTo(-75, 9);
    expect(lat).toBeCloseTo(35, 9);
  });

  it('Lambert-93 : le point d’origine (3° E, 46,5° N) donne (700 000, 6 600 000)', () => {
    const [x, y] = projectionForEpsg(2154)!.forward(3, 46.5);
    expect(x).toBeCloseTo(700000, 3);
    expect(y).toBeCloseTo(6600000, 3);
  });

  it('UTM : méridien central sur l’équateur → (500 000, 0) ; hémisphère sud → fausse origine 10 000 km', () => {
    const [x, y] = projectionForEpsg(32631)!.forward(3, 0);
    expect(x).toBeCloseTo(500000, 3);
    expect(y).toBeCloseTo(0, 3);
    const [, ys] = projectionForEpsg(32731)!.forward(3, -10);
    expect(ys).toBeLessThan(10000000);
    expect(ys).toBeGreaterThan(8800000);
  });

  it('allers-retours à moins de 1 mm sur une grille de points, pour chaque CRS reconnu', () => {
    const cases: [number, number, number][] = [
      [2154, -4.5, 42.5], [2154, 8.5, 51], [3945, 4, 45.2], [3950, 2, 50.1],
      [32631, 1.2, 44.3], [32617, -82, 35], [32733, 15, -20], [25832, 9, 48], [26915, -93, 45], [5070, -120, 40], [5070, -70, 44],
    ];
    for (const [epsg, lon, lat] of cases) {
      const p = projectionForEpsg(epsg)!;
      const [x, y] = p.forward(lon, lat);
      const [lon2, lat2] = p.inverse(x, y);
      const [x2, y2] = p.forward(lon2, lat2);
      expect(Math.hypot(x2 - x, y2 - y), `EPSG:${epsg}`).toBeLessThan(1e-3);
      expect(lon2).toBeCloseTo(lon, 8);
      expect(lat2).toBeCloseTo(lat, 8);
    }
  });

  it('CRS non pris en charge : null (pas d’approximation silencieuse)', () => {
    expect(projectionForEpsg(27572)).toBeNull(); // NTF Lambert II : datum ≠ WGS 84
    expect(projectionForEpsg(3035)).toBeNull(); // LAEA : méthode non implémentée
    expect(projectionForEpsg(2056)).toBeNull();
  });
});

describe('géoréférencement des grilles', () => {
  const l93: DemGeoref = { epsg: 2154, crsName: 'Lambert-93', kind: 'projected', horizontalUnit: 'm', originX: 800000, originY: 6400000, pixelX: 100, pixelY: 100 };

  it('point WGS 84 → cellule d’un MNT Lambert-93, et retour au centre de la cellule', () => {
    const p = projectionForEpsg(2154)!;
    const [lon, lat] = p.inverse(800000 + 12.5 * 100, 6400000 - 30.5 * 100);
    const c = lonLatToCell(l93, { w: 100, h: 80 }, lon, lat)!;
    expect(c.col).toBe(12);
    expect(c.row).toBe(30);
    const [lon2, lat2] = cellToLonLat(l93, 12, 30)!;
    expect(lon2).toBeCloseTo(lon, 9);
    expect(lat2).toBeCloseTo(lat, 9);
  });

  it('point hors de la grille → null', () => {
    expect(lonLatToCell(l93, { w: 100, h: 80 }, 2, 48)).toBeNull();
  });

  it('emprise WGS 84 d’un MNT projeté : contient les quatre coins', () => {
    const b = gridBoundsLonLat(l93, { w: 100, h: 80 })!;
    const t = crsTransform(l93)!;
    for (const [x, y] of [[800000, 6400000], [810000, 6400000], [800000, 6392000], [810000, 6392000]]) {
      const [lon, lat] = t.toLonLat(x, y);
      expect(lon).toBeGreaterThanOrEqual(b.west - 1e-12);
      expect(lon).toBeLessThanOrEqual(b.east + 1e-12);
      expect(lat).toBeGreaterThanOrEqual(b.south - 1e-12);
      expect(lat).toBeLessThanOrEqual(b.north + 1e-12);
    }
  });

  it('MNT géographique et Web Mercator : cellules attendues', () => {
    const geo: DemGeoref = { epsg: 4326, crsName: 'WGS 84', kind: 'geographic', horizontalUnit: '°', originX: 4, originY: 45, pixelX: 0.01, pixelY: 0.01 };
    expect(lonLatToCell(geo, { w: 100, h: 100 }, 4.255, 44.705)).toMatchObject({ col: 25, row: 29 });
    const wm: DemGeoref = { epsg: 3857, crsName: 'WM', kind: 'web-mercator', horizontalUnit: 'm', originX: 445277.96, originY: 5621521.49, pixelX: 100, pixelY: 100 };
    const [lon, lat] = cellToLonLat(wm, 3, 7)!;
    expect(lonLatToCell(wm, { w: 10, h: 10 }, lon, lat)).toMatchObject({ col: 3, row: 7 });
  });

  it('CRS en pieds US : conversion des unités', () => {
    const ft: DemGeoref = { ...l93, horizontalUnit: 'ftUS', originX: 800000 / usft, originY: 6400000 / usft, pixelX: 100 / usft, pixelY: 100 / usft };
    const [lon, lat] = projectionForEpsg(2154)!.inverse(800000 + 5.5 * 100, 6400000 - 6.5 * 100);
    expect(lonLatToCell(ft, { w: 10, h: 10 }, lon, lat)).toMatchObject({ col: 5, row: 6 });
  });

  it('projeté sans EPSG reconnu → pas de transformation', () => {
    expect(crsTransform({ ...l93, epsg: 27572 })).toBeNull();
    expect(lonLatToCell({ ...l93, epsg: null }, { w: 10, h: 10 }, 3, 46)).toBeNull();
  });
});
