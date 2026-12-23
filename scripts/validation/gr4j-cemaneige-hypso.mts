/**
 * Courbes hypsométriques des bassins CAMELS enneigés (V6.4), pour CemaNeige
 * par bandes d'altitude : le bassin est délimité par le moteur de terrain
 * d'HydroR (analyzeDem) sur le MNT Copernicus GLO-90, autour de la station
 * USGS, puis les altitudes des cellules du bassin donnent les 101 quantiles.
 *
 *   - Tuiles Copernicus DEM GLO-90 (1° × 1°, 3″) lues sur le bucket public
 *     copernicus-dem-90m (AWS), assemblées sur une fenêtre autour de la
 *     station (au moins ±0,3°, ±1,5·√S autour de la station), rééchantillonnées
 *     au plus proche voisin pour tenir dans 1 048 576 cellules (le plafond de
 *     l'application).
 *   - Exutoire recalé dans un rayon de 1,5 km sur la cellule dont la surface
 *     drainée est la plus proche de la surface publiée (option de
 *     l'application) : la surface délimitée n'est donc pas une vérification
 *     indépendante, mais un écart fort signale un échec de délimitation.
 *   - Fenêtre agrandie (× 1,6, deux fois au plus) si le bassin touche son bord.
 *   - Bassin retenu si la surface délimitée est à ±20 % de la surface publiée
 *     et ne touche pas le bord de la fenêtre.
 *
 *   npx tsx scripts/validation/gr4j-cemaneige-hypso.mts <dossier CAMELS> <hypso.json> [part nivale minimale, défaut 0,15] [dossier des tuiles]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromArrayBuffer } from 'geotiff';
import { hypsoFromElevations } from '../../src/lib/models/cemaneige';
import { analyzeDem } from '../../src/lib/hydro';
import type { Ligne } from './gr4j-echantillon.mts';

const [DIR, OUT, seuilArg, tilesArg] = process.argv.slice(2);
if (!DIR || !OUT) throw new Error('Usage : npx tsx scripts/validation/gr4j-cemaneige-hypso.mts <dossier CAMELS> <hypso.json> [part nivale minimale] [dossier des tuiles]');
const SEUIL = Number(seuilArg ?? 0.15);
const TILES = tilesArg ?? join(DIR, 'glo90');
mkdirSync(TILES, { recursive: true });
const BASE = 'https://copernicus-dem-90m.s3.amazonaws.com';
const MAX_CELLS = 1_048_576;

interface Tile {
  lon0: number;
  lat1: number;
  dLon: number;
  dLat: number;
  w: number;
  h: number;
  z: Float32Array | null;
}
const tiles = new Map<string, Tile | null>();
const tileName = (lat: number, lon: number) => {
  const ns = lat >= 0 ? `N${String(lat).padStart(2, '0')}` : `S${String(-lat).padStart(2, '0')}`;
  const ew = lon >= 0 ? `E${String(lon).padStart(3, '0')}` : `W${String(-lon).padStart(3, '0')}`;
  return `Copernicus_DSM_COG_30_${ns}_00_${ew}_00_DEM`;
};
async function tile(lat: number, lon: number): Promise<Tile | null> {
  const name = tileName(lat, lon);
  if (tiles.has(name)) return tiles.get(name)!;
  const f = join(TILES, `${name}.tif`);
  const none = join(TILES, `${name}.absent`);
  let t: Tile | null = null;
  if (!existsSync(f) && !existsSync(none)) {
    const r = await fetch(`${BASE}/${name}/${name}.tif`);
    if (r.status === 404 || r.status === 403) writeFileSync(none, '');
    else if (!r.ok) throw new Error(`HTTP ${r.status} : ${name}`);
    else writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  if (existsSync(f)) {
    const buf = readFileSync(f);
    const tif = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    const img = await tif.getImage();
    const [ox, oy] = img.getOrigin();
    const [rx, ry] = img.getResolution();
    const z = (await img.readRasters({ interleave: true })) as unknown as Float32Array;
    t = { lon0: ox, lat1: oy, dLon: rx, dLat: -ry, w: img.getWidth(), h: img.getHeight(), z };
  }
  tiles.set(name, t);
  return t;
}
async function sample(lat: number, lon: number): Promise<number> {
  const t = await tile(Math.floor(lat), Math.floor(lon));
  if (!t || !t.z) return NaN; // tuile absente : mer
  const c = Math.min(t.w - 1, Math.max(0, Math.floor((lon - t.lon0) / t.dLon)));
  const r = Math.min(t.h - 1, Math.max(0, Math.floor((t.lat1 - lat) / t.dLat)));
  const v = t.z[r * t.w + c];
  return Number.isFinite(v) && v > -1000 ? v : NaN;
}

const v62 = JSON.parse(readFileSync(join(DIR, 'resultats.json'), 'utf8')) as Ligne[];
const sel = v62.filter((l) => l.statut === 'ok' && l.climat.snowFraction >= SEUIL);
const out: Record<string, unknown> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
console.log(`${sel.length} bassins (part nivale ≥ ${SEUIL})`);
const t00 = performance.now();
for (const l of sel) {
  if (out[l.id]) continue;
  const A = l.areaKm2!;
  const cos = Math.cos((l.lat * Math.PI) / 180);
  let grow = 1;
  let res: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 3; attempt++, grow *= 1.6) {
    const hy = Math.max(0.3, (1.5 * Math.sqrt(A)) / 111) * grow;
    const hx = hy / cos;
    const s = Math.max(1 / 1200, Math.sqrt((4 * hx * hy) / MAX_CELLS)); // pas en degrés (même pas en latitude et longitude)
    const w = Math.floor((2 * hx) / s);
    const h = Math.floor((2 * hy) / s);
    const lonW = l.lon - (w * s) / 2;
    const latN = l.lat + (h * s) / 2;
    const elev = new Float64Array(w * h);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) elev[r * w + c] = await sample(latN - (r + 0.5) * s, lonW + (c + 0.5) * s);
    const grid = { w, h, dxKm: s * 111.32 * cos, dyKm: s * 110.57 };
    const x = Math.floor((l.lon - lonW) / s);
    const y = Math.floor((latN - l.lat) / s);
    const cellKm = Math.min(grid.dxKm, grid.dyKm);
    const t = analyzeDem({ id: l.id, elev, grid, runoffC: 0.3, outlet: y * w + x, snapRadiusCells: Math.max(2, Math.round(1.5 / cellKm)), snapTargetAreaKm2: A });
    const z: number[] = [];
    for (let i = 0; i < t.mask.length; i++) if (t.mask[i] && Number.isFinite(elev[i])) z.push(elev[i]);
    res = {
      areaPub: A,
      areaDelin: t.stats.areaKm2,
      ratio: t.stats.areaKm2 / A,
      edge: t.edgeContactCells,
      cellM: Math.round(cellKm * 1000),
      grid: `${w}×${h}`,
      hypso: z.length > 1 ? hypsoFromElevations(z).map((v) => Math.round(v * 10) / 10) : null,
    };
    if (t.edgeContactCells === 0) break;
  }
  const ok = res.hypso !== null && (res.edge as number) === 0 && Math.abs(Math.log(res.ratio as number)) <= Math.log(1.2);
  out[l.id] = { ...res, retenu: ok };
  writeFileSync(OUT, JSON.stringify(out));
  const hyp = res.hypso as number[] | null;
  console.log(
    `${l.id} ${A.toFixed(0)} km² : délimité ${(res.areaDelin as number).toFixed(0)} km² (${(((res.ratio as number) - 1) * 100).toFixed(1)} %), bord ${res.edge}, maille ${res.cellM} m, altitudes ${hyp ? `${hyp[0]}–${hyp[50]}–${hyp[100]} m` : '—'} ${ok ? '' : 'ÉCARTÉ'} (${((performance.now() - t00) / 1000).toFixed(0)} s)`,
  );
  // Libère les tuiles lues (mémoire) : elles restent en cache disque
  if (tiles.size > 24) tiles.clear();
}
const all = Object.values(out) as { retenu: boolean }[];
console.log(`${all.filter((x) => x.retenu).length} bassins retenus sur ${all.length}`);
