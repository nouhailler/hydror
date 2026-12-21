/**
 * Contrôle de l'unité de `drainage_area` (USGS, supposée en milles carrés) :
 * surfaces délimitées sur la tuile Copernicus GLO-30 N46W116 comparées aux
 * surfaces publiées converties, pour les bassins qui ne touchent pas le bord.
 *
 *   curl -o /tmp/n46w116.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N46_00_W116_00_DEM/Copernicus_DSM_COG_10_N46_00_W116_00_DEM.tif
 *   npx tsx scripts/validation/usgs-surfaces.mts /tmp/n46w116.tif [accumulation|surface]
 */
import { readFileSync } from 'node:fs';
import { openDem, readDem } from '../../src/lib/dem/reader';
import { planImport } from '../../src/lib/dem/plan';
import { analyzeDem } from '../../src/lib/hydro';
import { lonLatToCell, gridBoundsLonLat } from '../../src/lib/dem/georef';
import { searchUsgs } from '../../src/lib/obs/usgs';

const buf = readFileSync(process.argv[2]);
const mode = process.argv[3] === 'surface' ? 'surface' : 'accumulation';
console.log(`Mode de recalage : ${mode}`);
const d = await openDem(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
const r = await readDem(d, { plan: planImport(d.meta!) });
const bbox = gridBoundsLonLat(r.georef, r.grid)!;
const { stations } = await searchUsgs(bbox);
const snap = Math.max(1, Math.round(300 / (Math.min(r.grid.dxKm, r.grid.dyKm) * 1000)));
console.log(`grille ${r.grid.w}×${r.grid.h} @ ${(r.grid.dxKm * 1000).toFixed(1)}×${(r.grid.dyKm * 1000).toFixed(1)} m ; ${stations.length} points USGS`);
console.log('| Station | Nom | Publiée (mi²) | Publiée (km²) | Délimitée (km²) | Écart | Contact bord |');
console.log('|---|---|---|---|---|---|---|');
for (const s of stations) {
  if (!s.areaKm2) continue;
  const c = lonLatToCell(r.georef, r.grid, s.lon, s.lat);
  if (!c) continue;
  const t = analyzeDem({ id: s.id, elev: r.elev, grid: r.grid, georef: r.georef, runoffC: 0.3, outlet: c.row * r.grid.w + c.col, snapRadiusCells: snap, snapTargetAreaKm2: mode === 'surface' && s.areaKm2 ? s.areaKm2 : undefined });
  const mi2 = s.areaKm2 / 2.589988110336;
  console.log(`| ${s.id} | ${s.name} | ${mi2.toFixed(1)} | ${s.areaKm2.toFixed(1)} | ${t.stats.areaKm2.toFixed(1)} | ${((t.stats.areaKm2 / s.areaKm2 - 1) * 100).toFixed(1)} % | ${t.edgeContactCells} |`);
}
