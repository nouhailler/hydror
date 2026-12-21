/**
 * Tests de l'import de MNT GeoTIFF (V5.1) sur des fichiers générés aux
 * métadonnées contrôlées. Valeurs de référence indépendantes du code :
 * longueurs d'un degré sur l'ellipsoïde WGS 84 (tables géodésiques usuelles).
 */
import { describe, expect, it } from 'vitest';
import { GK, writeTiff, type TiffSpec } from './helpers/tiff';
import { DemImportError, openDem, previewDem, readDem } from '../lib/dem/reader';
import { blockMean, MAX_ANALYSIS_CELLS, planImport, windowForBounds } from '../lib/dem/plan';
import { metresPerDegreeLat, metresPerDegreeLon } from '../lib/dem/geodesy';
import { analyzeDem } from '../lib/hydro';

const valley = (w: number, h: number, step: number) => {
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) d[y * w + x] = 300 + 0.08 * Math.abs(x - (w - 1) / 2) * step + 0.02 * (h - 1 - y) * step;
  return d;
};

const lambert93 = (over: Partial<TiffSpec> = {}): TiffSpec => ({
  width: 64,
  height: 48,
  data: valley(64, 48, 25),
  pixelScale: [25, 25],
  tiepoint: [850000, 6400000],
  geoKeys: { [GK.GTModelType]: 1, [GK.GTRasterType]: 1, [GK.ProjectedCSType]: 2154, [GK.ProjLinearUnits]: 9001 },
  ...over,
});

async function importAll(spec: TiffSpec, opts: { targetCellM?: number; verticalScale?: number } = {}) {
  const d = await openDem(writeTiff(spec));
  const plan = planImport(d.meta!, { targetCellM: opts.targetCellM });
  const r = await readDem(d, { plan, verticalScale: opts.verticalScale });
  return { d, plan, r };
}

describe('GeoTIFF projeté (Lambert-93)', () => {
  it('métadonnées : CRS, pas, emprise, compression', async () => {
    const d = await openDem(writeTiff(lambert93({ compression: 'deflate' })));
    expect(d.issues.filter((i) => i.level === 'error')).toHaveLength(0);
    const m = d.meta!;
    expect(m.epsg).toBe(2154);
    expect(m.crsName).toMatch(/Lambert-93/);
    expect(m.crsKind).toBe('projected');
    expect(m.pixelXm).toBe(25);
    expect(m.pixelYm).toBe(25);
    expect(m.bbox).toEqual({ minX: 850000, maxX: 851600, maxY: 6400000, minY: 6398800 });
    expect(m.compression).toBe('Deflate');
    expect(m.dataType).toBe('Float32');
  });

  it('les altitudes lues sont exactement celles du fichier (Deflate = non compressé)', async () => {
    const spec = lambert93();
    const a = await importAll(spec);
    const b = await importAll({ ...spec, compression: 'deflate', rowsPerStrip: 5 });
    expect(a.plan.fx).toBe(1);
    expect(a.r.grid).toEqual({ w: 64, h: 48, dxKm: 0.025, dyKm: 0.025 });
    for (let i = 0; i < a.r.elev.length; i++) {
      expect(a.r.elev[i]).toBe((spec.data as Float32Array)[i]);
      expect(b.r.elev[i]).toBe(a.r.elev[i]);
    }
  });

  it('le moteur hydrologique utilise les altitudes importées', async () => {
    const { r } = await importAll(lambert93());
    const t = analyzeDem({ id: 'imp', elev: r.elev, grid: r.grid, georef: r.georef, runoffC: 0.3 });
    expect(t.outlet % 64).toBe(31); // talweg (x = 31,5 → cellule 31 ou 32)
    expect(Math.floor(t.outlet / 64)).toBe(47);
    expect(t.stats.areaKm2).toBeCloseTo(t.maskCount * 0.000625, 9);
    expect(t.stats.minElevationM).toBeCloseTo(r.stats.min, 3);
    expect(t.georef?.epsg).toBe(2154);
  });

  it('unité verticale en pieds : conversion en mètres', async () => {
    const spec = lambert93({ geoKeys: { ...lambert93().geoKeys, [GK.VerticalUnits]: 9002 } });
    const { r } = await importAll(spec);
    expect(r.elev[0]).toBeCloseTo((spec.data as Float32Array)[0] * 0.3048, 6);
  });

  it('coordonnées en pieds US : pas converti', async () => {
    const d = await openDem(writeTiff(lambert93({ pixelScale: [100, 100], geoKeys: { [GK.GTModelType]: 1, [GK.ProjLinearUnits]: 9003 } })));
    expect(d.meta!.pixelXm).toBeCloseTo(30.48006, 4);
  });

  it('PixelIsPoint : origine ramenée au coin du pixel', async () => {
    const d = await openDem(writeTiff(lambert93({ geoKeys: { ...lambert93().geoKeys, [GK.GTRasterType]: 2 } })));
    expect(d.meta!.originX).toBe(850000 - 12.5);
    expect(d.meta!.originY).toBe(6400000 + 12.5);
  });

  it('ModelTransformation sans rotation accepté', async () => {
    const t = [25, 0, 0, 850000, 0, -25, 0, 6400000, 0, 0, 0, 0, 0, 0, 0, 1];
    const d = await openDem(writeTiff(lambert93({ pixelScale: undefined, tiepoint: undefined, transformation: t })));
    expect(d.meta!.pixelXm).toBe(25);
    expect(d.meta!.originY).toBe(6400000);
  });
});

describe('GeoTIFF géographique (degrés) — pas de distances métriques sur des degrés', () => {
  const geo = (lat0: number): TiffSpec => ({
    width: 120,
    height: 90,
    data: valley(120, 90, 30),
    pixelScale: [1 / 3600, 1 / 3600],
    tiepoint: [5, lat0],
    geoKeys: { [GK.GTModelType]: 2, [GK.GTRasterType]: 1, [GK.GeographicType]: 4326, [GK.GeogAngularUnits]: 9102 },
  });

  it('longueurs d’un degré WGS 84 à 45° conformes aux tables (78 846,8 m et 111 131,7 m)', () => {
    expect(metresPerDegreeLon(45)).toBeCloseTo(78846.8, 0);
    expect(metresPerDegreeLat(45)).toBeCloseTo(111131.7, 0);
    expect(metresPerDegreeLat(0)).toBeCloseTo(110574.3, 0);
    expect(metresPerDegreeLon(0)).toBeCloseTo(111319.5, 0);
  });

  it('pixel d’une seconde converti en mètres à la latitude centrale', async () => {
    const d = await openDem(writeTiff(geo(45 + 45 / 3600)));
    const m = d.meta!;
    expect(m.crsKind).toBe('geographic');
    expect(m.horizontalUnit).toBe('°');
    expect(m.pixelXm).toBeCloseTo(metresPerDegreeLon(45) / 3600, 6);
    expect(m.pixelYm).toBeCloseTo(metresPerDegreeLat(45) / 3600, 6);
    expect(m.bboxLonLat!.west).toBe(5);
  });

  it('mailles d’analyse rendues quasi carrées par agrégation', async () => {
    const { plan, r } = await importAll(geo(45 + 45 / 3600), { targetCellM: 60 });
    expect(plan.fx).toBe(3);
    expect(plan.fy).toBe(2);
    const ratio = r.grid.dxKm / r.grid.dyKm;
    expect(ratio).toBeGreaterThan(0.95);
    expect(ratio).toBeLessThan(1.1);
    expect(r.georef.pixelX).toBeCloseTo(3 / 3600, 12);
  });

  it('emprise étendue en latitude : avertissement de variation d’échelle', async () => {
    const spec: TiffSpec = { ...geo(60), height: 90, pixelScale: [1 / 30, 1 / 30] }; // 3° de latitude
    const d = await openDem(writeTiff(spec));
    expect(d.issues.some((i) => i.code === 'echelle-variable')).toBe(true);
    // Latitudes 57° → 60°, centre 58,5° : 1 − L(60°)/L(58,5°)
    expect(d.meta!.scaleVariation).toBeCloseTo(1 - metresPerDegreeLon(60) / metresPerDegreeLon(58.5), 9);
  });
});

describe('Web Mercator', () => {
  it('pas corrigé du facteur cos(φ) et avertissement', async () => {
    // y = 5 621 521 m ≈ 45° N en Web Mercator
    const d = await openDem(
      writeTiff(lambert93({ pixelScale: [30, 30], tiepoint: [500000, 5621521 + 720], geoKeys: { [GK.GTModelType]: 1, [GK.ProjectedCSType]: 3857 } })),
    );
    expect(d.meta!.crsKind).toBe('web-mercator');
    expect(d.meta!.pixelXm).toBeCloseTo(30 * Math.cos((45 * Math.PI) / 180), 1);
    expect(d.issues.some((i) => i.code === 'web-mercator')).toBe(true);
  });
});

describe('NoData', () => {
  it('valeur déclarée (Int16, -9999) → NaN, exclue de l’analyse', async () => {
    const data = Array.from(valley(64, 48, 25), (v) => Math.round(v));
    for (let y = 0; y < 48; y++) for (let x = 0; x < 8; x++) data[y * 64 + x] = -9999;
    const { r } = await importAll(lambert93({ data, type: 'int16', noData: '-9999' }));
    expect(Number.isNaN(r.elev[0])).toBe(true);
    expect(r.stats.noDataCells).toBe(8 * 48);
    expect(r.stats.min).toBeGreaterThan(0);
    const t = analyzeDem({ id: 'nd', elev: r.elev, grid: r.grid, runoffC: 0.3 });
    for (let y = 0; y < 48; y++) for (let x = 0; x < 8; x++) expect(t.mask[y * 64 + x]).toBe(0);
  });

  it('NoData float32 déclarée -3.4e38 reconnue malgré l’arrondi', async () => {
    const data = valley(64, 48, 25);
    data[100] = -3.4028234663852886e38;
    const { r } = await importAll(lambert93({ data, noData: '-3.4028234663852886e+38' }));
    expect(Number.isNaN(r.elev[100])).toBe(true);
  });

  it('NaN dans un MNT flottant sans NoData déclaré', async () => {
    const data = valley(64, 48, 25);
    data[5] = NaN;
    const { r } = await importAll(lambert93({ data }));
    expect(Number.isNaN(r.elev[5])).toBe(true);
  });

  it('-32768 sans déclaration : traité comme NoData, avec avertissement', async () => {
    const data = Array.from(valley(64, 48, 25), (v) => Math.round(v));
    data[0] = -32768;
    const { r } = await importAll(lambert93({ data, type: 'int16' }));
    expect(Number.isNaN(r.elev[0])).toBe(true);
    expect(r.issues.some((i) => i.code === 'nodata-implicite')).toBe(true);
  });

  it('agrégation : cellule NoData si moins de la moitié des pixels sont valides', () => {
    const src = [1, NaN, 2, 4, NaN, NaN, NaN, 6]; // 2 lignes × 4 colonnes
    const out = new Float64Array(2);
    blockMean(src, 4, 2, 2, 2, out, 2, 0);
    expect(Number.isNaN(out[0])).toBe(true); // 1 valide sur 4
    expect(out[1]).toBe(4); // (2 + 4 + 6) / 3
  });

  it('MNT entièrement NoData : erreur explicite', async () => {
    await expect(importAll(lambert93({ data: new Float32Array(64 * 48).fill(-9999), noData: '-9999' }))).rejects.toThrow(/que des valeurs NoData/);
  });
});

describe('Erreurs détectées', () => {
  const errs = async (spec: TiffSpec) => (await openDem(writeTiff(spec))).issues.filter((i) => i.level === 'error').map((i) => i.code);

  it('fichier non TIFF', async () => {
    await expect(openDem(new TextEncoder().encode('ceci n’est pas un tiff').buffer as ArrayBuffer)).rejects.toBeInstanceOf(DemImportError);
  });

  it('fichier tronqué : erreur de lecture explicite', async () => {
    const buf = writeTiff(lambert93());
    const d = await openDem(buf.slice(0, buf.byteLength - 4000));
    await expect(readDem(d, { plan: planImport(d.meta!) })).rejects.toThrow(DemImportError);
  });

  it('absence de géoréférencement', async () => {
    expect(await errs(lambert93({ pixelScale: undefined, tiepoint: undefined, geoKeys: undefined }))).toContain('georef-absent');
  });

  it('CRS géographique déclaré avec des coordonnées métriques', async () => {
    expect(await errs(lambert93({ geoKeys: { [GK.GTModelType]: 2, [GK.GeographicType]: 4326 } }))).toContain('projection-incoherente');
  });

  it('CRS projeté déclaré avec des coordonnées en degrés', async () => {
    expect(await errs(lambert93({ pixelScale: [0.0003, 0.0003], tiepoint: [5, 45] }))).toContain('projection-incoherente');
  });

  it('rotation dans ModelTransformation', async () => {
    const t = [25, 3, 0, 850000, 3, -25, 0, 6400000, 0, 0, 0, 0, 0, 0, 0, 1];
    expect(await errs(lambert93({ pixelScale: undefined, tiepoint: undefined, transformation: t }))).toContain('rotation');
  });

  it('unité linéaire inconnue', async () => {
    expect(await errs(lambert93({ geoKeys: { [GK.GTModelType]: 1, [GK.ProjLinearUnits]: 9036 } }))).toContain('unite-lineaire');
  });

  it('altitudes en centimètres : rejet, puis import avec l’unité choisie', async () => {
    const data = valley(64, 48, 25).map((v) => v * 100);
    await expect(importAll(lambert93({ data }))).rejects.toThrow(/plage plausible/);
    const { r } = await importAll(lambert93({ data }), { verticalScale: 0.01 });
    expect(r.stats.max).toBeLessThan(1000);
  });

  it('relief nul', async () => {
    await expect(importAll(lambert93({ data: new Float32Array(64 * 48).fill(120) }))).rejects.toThrow(/Relief nul/);
  });

  it('plusieurs bandes : avertissement, première bande lue', async () => {
    const d = await openDem(writeTiff(lambert93({ bands: 2 })));
    expect(d.issues.some((i) => i.code === 'multi-bandes')).toBe(true);
    const r = await readDem(d, { plan: planImport(d.meta!) });
    expect(r.elev[0]).toBe((lambert93().data as Float32Array)[0]);
  });

  it('image 8 bits : avertissement', async () => {
    const data = Array.from({ length: 64 * 48 }, (_, i) => i % 200);
    expect((await openDem(writeTiff(lambert93({ data, type: 'uint8' })))).issues.some((i) => i.code === 'uint8')).toBe(true);
  });
});

describe('Plan d’import et lecture par bandes', () => {
  it('grand MNT : grille d’analyse sous la limite', () => {
    const p = planImport({ width: 20000, height: 15000, pixelXm: 30, pixelYm: 30 });
    expect(p.cells).toBeLessThanOrEqual(MAX_ANALYSIS_CELLS);
    expect(p.fx).toBe(p.fy);
    expect(p.analysisMB).toBeGreaterThan(0);
  });

  it('agrégation par bandes identique à un calcul direct (bandes non multiples, bords ignorés)', async () => {
    const w = 50;
    const h = 100;
    const data = valley(w, h, 25);
    const d = await openDem(writeTiff(lambert93({ width: w, height: h, data, rowsPerStrip: 7 })));
    const plan = planImport(d.meta!, { targetCellM: 75 });
    expect(plan.fx).toBe(3);
    expect(plan.droppedRows).toBe(1);
    expect(plan.droppedCols).toBe(2);
    const r = await readDem(d, { plan });
    const ref = new Float64Array(plan.outW * plan.outH);
    blockMean(data, w, plan.outH * 3, 3, 3, ref, plan.outW, 0);
    for (let i = 0; i < ref.length; i++) expect(r.elev[i]).toBeCloseTo(ref[i], 4);
  });

  it('découpage : fenêtre lue exactement, origine décalée', async () => {
    const spec = lambert93();
    const d = await openDem(writeTiff(spec));
    // Emprise en Lambert-93 → pixels [10, 5, 42, 37)
    const win = windowForBounds(d.meta!, { minX: 850250, maxX: 851050, minY: 6399075, maxY: 6399875 });
    expect(win).toEqual([10, 5, 42, 37]);
    const plan = planImport(d.meta!, { window: win! });
    const r = await readDem(d, { plan });
    expect(r.grid.w).toBe(32);
    expect(r.grid.h).toBe(32);
    expect(r.georef.originX).toBe(850250);
    expect(r.georef.originY).toBe(6399875);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) expect(r.elev[y * 32 + x]).toBe((spec.data as Float32Array)[(y + 5) * 64 + x + 10]);
    expect(windowForBounds(d.meta!, { minX: 0, maxX: 10, minY: 0, maxY: 10 })).toBeNull();
  });

  it('découpage d’un MNT géographique : taille des pixels recalculée à la latitude de la fenêtre', async () => {
    const spec: TiffSpec = {
      width: 100,
      height: 100,
      data: valley(100, 100, 30),
      pixelScale: [0.02, 0.02], // 2° d'emprise
      tiepoint: [5, 46],
      geoKeys: { [GK.GTModelType]: 2, [GK.GeographicType]: 4326 },
    };
    const d = await openDem(writeTiff(spec));
    const plan = planImport(d.meta!, { window: [0, 0, 100, 10] }); // 46° → 45,8°
    expect(plan.dxKm).toBeCloseTo((0.02 * metresPerDegreeLon(45.9)) / 1000, 9);
  });

  it('progression signalée jusqu’à 100 %', async () => {
    const d = await openDem(writeTiff(lambert93()));
    const seen: number[] = [];
    await readDem(d, { plan: planImport(d.meta!), onProgress: (f) => seen.push(f) });
    expect(seen.at(-1)).toBe(1);
  });

  it('aperçu sous-échantillonné avec statistiques', async () => {
    const d = await openDem(writeTiff(lambert93()));
    const p = await previewDem(d, 32);
    expect(p.w).toBe(32);
    expect(p.min).toBeGreaterThan(299);
    expect(p.noDataFraction).toBe(0);
  });
});
