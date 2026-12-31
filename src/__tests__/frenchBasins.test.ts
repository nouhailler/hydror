/**
 * Contrôle des bassins versants français réels intégrés (public/app/basins/*.tif).
 * Vérifie que chaque extrait GeoTIFF est lisible par la chaîne d'import d'HydroR,
 * que son bassin est entier (edgeContactCells = 0) et cohérent avec Hub'Eau.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRENCH_BASINS, FRENCH_REGIONS, frenchBasinRegion } from '../data/frenchBasins';
import { openDem, readDem } from '../lib/dem/reader';
import { planImport } from '../lib/dem/plan';
import { analyzeDem } from '../lib/hydro';

describe('Catalogue des bassins versants français (Copernicus GLO-90 + Hub’Eau)', () => {
  it('contient des identifiants, fichiers et codes Hub’Eau uniques', () => {
    expect(FRENCH_BASINS.length).toBeGreaterThanOrEqual(130);
    expect(new Set(FRENCH_BASINS.map((b) => b.id)).size).toBe(FRENCH_BASINS.length);
    expect(new Set(FRENCH_BASINS.map((b) => b.file)).size).toBe(FRENCH_BASINS.length);
    expect(new Set(FRENCH_BASINS.map((b) => b.stationCode)).size).toBe(FRENCH_BASINS.length);
  });

  it('couvre au moins 10 bassins dans chacune des 13 régions métropolitaines', () => {
    for (const region of FRENCH_REGIONS) {
      const count = FRENCH_BASINS.filter((b) => frenchBasinRegion(b) === region).length;
      expect(count, `Région ${region}`).toBeGreaterThanOrEqual(10);
    }
  });

  for (const entry of FRENCH_BASINS) {
    it(`lit et analyse ${entry.name} (${entry.stationCode}) sans troncature`, async () => {
      const path = resolve('public/app', entry.file.replace(/^\.\//, ''));
      const buf = readFileSync(path);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const opened = await openDem(ab);
      expect(opened.issues.filter((i) => i.level === 'error')).toEqual([]);
      expect(opened.meta).not.toBeNull();
      expect(opened.meta!.epsg).toBe(4326);
      expect(opened.meta!.width).toBe(entry.gridW);
      expect(opened.meta!.height).toBe(entry.gridH);

      const plan = planImport(opened.meta!, {});
      const read = await readDem(opened, { plan, verticalScale: 1 });
      const terrain = analyzeDem({
        id: entry.id,
        elev: read.elev,
        grid: read.grid,
        georef: read.georef,
        runoffC: entry.defaults.runoffC,
        outlet: entry.outletCell,
        snapRadiusCells: 0,
      });

      expect(terrain.edgeContactCells).toBe(0);
      expect(terrain.stats.areaKm2).toBeCloseTo(entry.delineatedAreaKm2, 0);
      const relErr = Math.abs(terrain.stats.areaKm2 / entry.publishedAreaKm2 - 1);
      expect(relErr).toBeLessThan(0.1);
    });
  }
});
