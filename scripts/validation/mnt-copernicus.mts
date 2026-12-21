/**
 * Contrôle sur données réelles de l'import MNT (V5.1) : surfaces délimitées
 * par le moteur sur la tuile Copernicus DEM GLO-30 N44E004, comparées aux
 * surfaces de bassin publiées par le référentiel Hub'Eau (`surface_bv`).
 *
 * Ce script n'est pas un test automatisé : il exige une tuile téléchargée
 * (≈ 45 Mo) et ses résultats sont consignés dans reports/v5/IMPORT_MNT.md.
 *
 *   curl -o /tmp/cop.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N44_00_E004_00_DEM/Copernicus_DSM_COG_10_N44_00_E004_00_DEM.tif
 *   npx tsx scripts/validation/mnt-copernicus.mts /tmp/cop.tif full
 *   npx tsx scripts/validation/mnt-copernicus.mts /tmp/cop.tif 30 300 0.6
 *
 * Arguments : fichier, mode (`full` = tuile entière au plan par défaut, ou
 * maille cible en m pour une découpe autour de chaque station), rayon de
 * recalage de l'exutoire en m (défaut 300), demi-largeur de la découpe en
 * degrés de longitude (défaut 0,32 ; la hauteur vaut 0,7 × cette valeur).
 */
import { readFileSync } from 'node:fs';
import { openDem, readDem } from '../../src/lib/dem/reader';
import { planImport, windowForBounds } from '../../src/lib/dem/plan';
import { analyzeDem } from '../../src/lib/hydro';

/** Stations Hub'Eau (code, libellé, lon, lat, surface_bv km²), relevées le 21/12/2026. */
const SITES: [string, string, number, number, number][] = [
  ['V4300001', "L'Ouvèze au Pouzin", 4.7342, 44.7593, 123.0],
  ['V5015210', 'La Volane à Vals-les-Bains', 4.3672, 44.6597, 109.0],
  ['V4145210', 'La Glueyre à Gluiras', 4.5184, 44.8296, 70.9],
  ['V5014030', "L'Ardèche à Ucel", 4.3954, 44.6268, 477.0],
  ['V5014010', "L'Ardèche à Vogüé", 4.4098, 44.5426, 623.0],
  ['V4154010', "L'Eyrieux aux Ollières", 4.6156, 44.8113, 638.0],
];

const buf = readFileSync(process.argv[2]);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
const d = await openDem(ab);
const mode = process.argv[3] ?? 'full';
const SNAP_M = Number(process.argv[4] ?? 300);
const HALF = Number(process.argv[5] ?? 0.32);
const rssMB = () => Math.round(process.memoryUsage().rss / 1e6);

console.log('| Station | Libellé | Officielle (km²) | Délimitée (km²) | Écart | Recalage (m) | Grille | Lecture + analyse | Contact bord |');
console.log('|---|---|---|---|---|---|---|---|---|');
let full: Awaited<ReturnType<typeof readDem>> | null = null;
for (const [code, name, lon, lat, sbv] of SITES) {
  const win = mode === 'full'
    ? undefined
    : windowForBounds(d.meta!, { minX: lon - HALF, maxX: lon + HALF, minY: lat - HALF * 0.7, maxY: lat + HALF * 0.7 })!;
  const plan = planImport(d.meta!, { window: win, targetCellM: mode === 'full' ? undefined : Number(mode) });
  const t0 = performance.now();
  const r = mode === 'full' ? (full ??= await readDem(d, { plan })) : await readDem(d, { plan });
  const t1 = performance.now();
  const x = Math.floor((lon - r.georef.originX) / r.georef.pixelX);
  const y = Math.floor((r.georef.originY - lat) / r.georef.pixelY);
  const snap = Math.max(1, Math.round(SNAP_M / (Math.min(r.grid.dxKm, r.grid.dyKm) * 1000)));
  const t = analyzeDem({ id: code, elev: r.elev, grid: r.grid, georef: r.georef, runoffC: 0.3, outlet: y * r.grid.w + x, snapRadiusCells: snap });
  const t2 = performance.now();
  const sx = t.outlet % r.grid.w, sy = Math.floor(t.outlet / r.grid.w);
  const moved = Math.hypot((sx - x) * r.grid.dxKm, (sy - y) * r.grid.dyKm) * 1000;
  console.log(
    `| ${code} | ${name} | ${sbv} | ${t.stats.areaKm2.toFixed(1)} | ${((t.stats.areaKm2 / sbv - 1) * 100).toFixed(1)} % | ${moved.toFixed(0)} | ` +
      `${plan.outW}×${plan.outH} @ ${(plan.dxKm * 1000).toFixed(1)}×${(plan.dyKm * 1000).toFixed(1)} m | ${Math.round(t1 - t0)} + ${Math.round(t2 - t1)} ms | ${t.edgeContactCells} |`,
  );
}
console.log(`RSS final : ${rssMB()} Mo`);
