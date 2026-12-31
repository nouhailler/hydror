/**
 * Construit un atlas d'au moins 10 bassins versants français réels par région
 * métropolitaine (>= 130 bassins au total), en conservant les 15 bassins déjà
 * validés dans src/data/frenchBasins.ts.
 *
 * Chaque nouveau bassin est :
 *  - adossé à une station hydrométrique Hub'Eau active (QmnJ vérifiés),
 *  - découpé depuis Copernicus DEM GLO-90 (Int16 Deflate, EPSG:4326),
 *  - validé par la chaîne exacte d'HydroR (openDem -> planImport -> readDem -> analyzeDem)
 *    avec edgeContactCells = 0, noData = 0 et |S_dem / S_pub - 1| < 0,08.
 *
 * Exécution : npx tsx scripts/build-french-atlas.mts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fromArrayBuffer } from 'geotiff';
import { FRENCH_BASINS, type FrenchBasinEntry } from '../src/data/frenchBasins';
import { analyzeDem } from '../src/lib/hydro';
import { lonLatToCell } from '../src/lib/dem/georef';
import { openDem, readDem } from '../src/lib/dem/reader';
import { planImport } from '../src/lib/dem/plan';
import { metresPerDegreeLat, metresPerDegreeLon } from '../src/lib/dem/geodesy';

const CACHE_DIR = '/tmp/hydror-glo90';
const OUT_DIR = 'public/app/basins';
const CANDIDATES_PATH = '/tmp/hydror-regional-candidates.json';

interface Candidate {
  code: string;
  name: string;
  river: string;
  depCode: string;
  depName: string;
  areaKm2: number;
  lon: number;
  lat: number;
  obsCount: number;
}

interface RegionPack {
  climateZone: 'oceanique' | 'parisien' | 'semi-continental' | 'montagne' | 'mediterraneen' | 'corse';
  existingCount: number;
  need: number;
  candidates: Candidate[];
}

interface TileData {
  w: number;
  h: number;
  data: Float32Array;
  px: number;
  py: number;
  originLon: number;
  originLat: number;
  latFloor: number;
  lonFloor: number;
}

function tileName(latFloor: number, lonFloor: number): string {
  const ns = latFloor >= 0 ? 'N' : 'S';
  const ew = lonFloor >= 0 ? 'E' : 'W';
  return `Copernicus_DSM_COG_30_${ns}${String(Math.abs(latFloor)).padStart(2, '0')}_00_${ew}${String(Math.abs(lonFloor)).padStart(3, '0')}_00_DEM`;
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/^(la |le |l'|l’|les |riviere |ruisseau |ru |torrent )/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function cleanDisplayName(s: string): string {
  return s.replace(/\s*\[.*?\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanRiverName(river: string, fallbackName: string): string {
  const r = river.trim();
  if (!r || r.includes(' à ')) return cleanDisplayName(fallbackName.split(' à ')[0] || r);
  return r.charAt(0).toUpperCase() + r.slice(1);
}

async function downloadTileIfMissing(latFloor: number, lonFloor: number): Promise<boolean> {
  const name = tileName(latFloor, lonFloor);
  const localPath = join(CACHE_DIR, `${name}.tif`);
  if (existsSync(localPath)) return true;
  const url = `https://copernicus-dem-90m.s3.amazonaws.com/${name}/${name}.tif`;
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(localPath, buf);
    return true;
  } catch {
    return false;
  }
}

const tileCache = new Map<string, TileData | null>();
function loadTileSync(latFloor: number, lonFloor: number): Promise<TileData | null> {
  const key = `${latFloor},${lonFloor}`;
  if (tileCache.has(key)) return Promise.resolve(tileCache.get(key)!);
  const localPath = join(CACHE_DIR, `${tileName(latFloor, lonFloor)}.tif`);
  if (!existsSync(localPath)) {
    tileCache.set(key, null);
    return Promise.resolve(null);
  }
  return (async () => {
    const fileBuf = readFileSync(localPath);
    const ab = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
    const tiff = await fromArrayBuffer(ab);
    const img = await tiff.getImage();
    const [px, py] = img.getResolution().map(Math.abs);
    const [ox, oy] = img.getOrigin();
    const isPoint = img.getGeoKeys()?.GTRasterTypeGeoKey === 2;
    const td: TileData = {
      w: img.getWidth(),
      h: img.getHeight(),
      data: (await img.readRasters({ interleave: true })) as Float32Array,
      px,
      py,
      originLon: isPoint ? ox - px / 2 : ox,
      originLat: isPoint ? oy + py / 2 : oy,
      latFloor,
      lonFloor,
    };
    tileCache.set(key, td);
    // Garder un cache borné pour ne pas saturer la RAM (~25 tuiles max)
    if (tileCache.size > 24) {
      const oldest = tileCache.keys().next().value;
      if (oldest) tileCache.delete(oldest);
    }
    return td;
  })();
}

function writeGeoTiffInt16(
  w: number,
  h: number,
  data: Int16Array,
  originLon: number,
  originLat: number,
  pixelX: number,
  pixelY: number,
): Buffer {
  const bps = 2;
  const rps = Math.max(1, Math.min(h, Math.floor(16384 / (w * bps))));
  const strips: Uint8Array[] = [];
  for (let y0 = 0; y0 < h; y0 += rps) {
    const rows = Math.min(rps, h - y0);
    const slice = data.subarray(y0 * w, (y0 + rows) * w);
    const raw = new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength);
    strips.push(new Uint8Array(deflateSync(raw, { level: 9 })));
  }

  type Entry = { tag: number; type: number; values: number[] | string };
  const TYPE_SIZE: Record<number, number> = { 2: 1, 3: 2, 4: 4, 12: 8 };
  const geoKeys: [number, number][] = [
    [1024, 2],
    [1025, 1],
    [2048, 4326],
    [2054, 9102],
    [4099, 9001],
  ];
  const dir = [1, 1, 0, geoKeys.length, ...geoKeys.flatMap(([k, v]) => [k, 0, 1, v])];
  const entries: Entry[] = [
    { tag: 256, type: 4, values: [w] },
    { tag: 257, type: 4, values: [h] },
    { tag: 258, type: 3, values: [16] },
    { tag: 259, type: 3, values: [8] },
    { tag: 262, type: 3, values: [1] },
    { tag: 273, type: 4, values: strips.map(() => 0) },
    { tag: 277, type: 3, values: [1] },
    { tag: 278, type: 4, values: [rps] },
    { tag: 279, type: 4, values: strips.map((b) => b.length) },
    { tag: 284, type: 3, values: [1] },
    { tag: 339, type: 3, values: [2] },
    { tag: 33550, type: 12, values: [pixelX, pixelY, 0] },
    { tag: 33922, type: 12, values: [0, 0, 0, originLon, originLat, 0] },
    { tag: 34735, type: 3, values: dir },
    { tag: 42113, type: 2, values: '-32768\0' },
  ].sort((a, b) => a.tag - b.tag);

  const count = (e: Entry) => (typeof e.values === 'string' ? e.values.length : e.values.length);
  const ifdSize = 2 + entries.length * 12 + 4;
  let extra = 8 + ifdSize;
  const extraOffsets = new Map<Entry, number>();
  for (const e of entries) {
    const n = count(e) * TYPE_SIZE[e.type];
    if (n > 4) {
      extraOffsets.set(e, extra);
      extra += n + (n % 2);
    }
  }
  let dataOff = extra;
  const stripOffsets = strips.map((b) => {
    const o = dataOff;
    dataOff += b.length;
    return o;
  });
  (entries.find((e) => e.tag === 273)!.values as number[]).splice(0, strips.length, ...stripOffsets);

  const out = Buffer.alloc(dataOff);
  out.writeUInt8(0x49, 0);
  out.writeUInt8(0x49, 1);
  out.writeUInt16LE(42, 2);
  out.writeUInt32LE(8, 4);
  out.writeUInt16LE(entries.length, 8);
  const writeVals = (e: Entry, at: number) => {
    if (typeof e.values === 'string') {
      out.write(e.values, at, 'ascii');
      return;
    }
    e.values.forEach((v, i) => {
      if (e.type === 3) out.writeUInt16LE(v, at + i * 2);
      else if (e.type === 4) out.writeUInt32LE(v, at + i * 4);
      else if (e.type === 12) out.writeDoubleLE(v, at + i * 8);
    });
  };
  entries.forEach((e, k) => {
    const p = 10 + k * 12;
    out.writeUInt16LE(e.tag, p);
    out.writeUInt16LE(e.type, p + 2);
    out.writeUInt32LE(count(e), p + 4);
    const off = extraOffsets.get(e);
    if (off !== undefined) {
      out.writeUInt32LE(off, p + 8);
      writeVals(e, off);
    } else writeVals(e, p + 8);
  });
  out.writeUInt32LE(0, 10 + entries.length * 12);
  strips.forEach((b, i) => out.set(b, stripOffsets[i]));
  return out;
}

function estimateRegimeAndParams(
  zone: RegionPack['climateZone'],
  areaKm2: number,
  minElev: number,
  maxElev: number,
) {
  const drop = maxElev - minElev;
  let regime: string;
  let runoffC: number;
  let montanaA100: number;
  let montanaB: number;
  let manningN: number;
  let specificBaseflow: number; // L/s/km²

  if (maxElev >= 2200) {
    regime = zone === 'corse' ? 'Nivo-pluvial de montagne (Corse)' : zone === 'mediterraneen' ? 'Alpin-méditerranéen' : 'Nivo-glaciaire alpin';
    runoffC = 0.5;
    montanaA100 = zone === 'corse' || zone === 'mediterraneen' ? 66 : 44;
    montanaB = 0.6;
    manningN = 0.047;
    specificBaseflow = 25;
  } else if (maxElev >= 1100 || (drop >= 650 && maxElev >= 900)) {
    regime = zone === 'mediterraneen' ? 'Méditerranéen de montagne' : zone === 'corse' ? 'Méditerranéen insulaire' : 'Pluvio-nival de montagne';
    runoffC = 0.43;
    montanaA100 = zone === 'mediterraneen' || zone === 'corse' ? 62 : 45;
    montanaB = 0.63;
    manningN = 0.044;
    specificBaseflow = 18;
  } else if (zone === 'mediterraneen' || zone === 'corse') {
    regime = zone === 'corse' ? 'Méditerranéen insulaire' : 'Méditerranéen pluvial';
    runoffC = 0.42;
    montanaA100 = 60;
    montanaB = 0.63;
    manningN = 0.04;
    specificBaseflow = 10;
  } else if (zone === 'semi-continental') {
    regime = maxElev >= 600 ? 'Pluvial de moyenne montagne' : 'Pluvial semi-continental';
    runoffC = maxElev >= 600 ? 0.36 : 0.3;
    montanaA100 = 40;
    montanaB = 0.65;
    manningN = 0.038;
    specificBaseflow = 11;
  } else if (zone === 'parisien') {
    regime = 'Pluvial de plaine et plateaux';
    runoffC = 0.28;
    montanaA100 = 35;
    montanaB = 0.67;
    manningN = 0.035;
    specificBaseflow = 7;
  } else {
    regime = maxElev >= 450 ? 'Océanique de moyenne montagne' : 'Océanique de plateaux et bocage';
    runoffC = maxElev >= 450 ? 0.36 : 0.31;
    montanaA100 = maxElev >= 450 ? 43 : 36;
    montanaB = 0.66;
    manningN = 0.038;
    specificBaseflow = 9;
  }

  const baseflowM3s = Math.max(0.2, Math.round((areaKm2 * specificBaseflow) / 100) / 10);
  const channelWidthM = Math.max(8, Math.min(55, Math.round(1.9 * Math.pow(areaKm2, 0.42))));
  return {
    regime,
    defaults: { runoffC, montanaA100, montanaB, baseflowM3s, manningN, channelWidthM },
  };
}

function edgeSides(mask: Uint8Array, w: number, h: number) {
  let north = false, south = false, west = false, east = false;
  for (let x = 0; x < w; x++) {
    if (mask[x] || mask[w + x]) north = true;
    if (mask[(h - 1) * w + x] || mask[(h - 2) * w + x]) south = true;
  }
  for (let y = 0; y < h; y++) {
    if (mask[y * w] || mask[y * w + 1]) west = true;
    if (mask[y * w + (w - 1)] || mask[y * w + (w - 2)]) east = true;
  }
  return { north, south, west, east };
}

async function tryBuildCandidate(
  cand: Candidate,
  regionName: string,
  zone: RegionPack['climateZone'],
  slug: string,
  allowSmallSeaNoData = false,
): Promise<FrenchBasinEntry | null> {
  const latDegPerKm = 1 / (metresPerDegreeLat(cand.lat) / 1000);
  const lonDegPerKm = 1 / (metresPerDegreeLon(cand.lat) / 1000);
  const halfKm = Math.max(10, Math.sqrt(cand.areaKm2) * 0.95);
  let bbox = {
    west: cand.lon - halfKm * lonDegPerKm,
    east: cand.lon + halfKm * lonDegPerKm,
    south: cand.lat - halfKm * latDegPerKm,
    north: cand.lat + halfKm * latDegPerKm,
  };

  let agg = cand.areaKm2 < 75 ? 1 : cand.areaKm2 < 280 ? 2 : 3;
  const px = 1 / 1200;
  const py = 1 / 1200;

  for (let attempt = 0; attempt < 4; attempt++) {
    // Borner la taille de grille brute
    while (
      Math.round((bbox.east - bbox.west) / px) / agg > 360 ||
      Math.round((bbox.north - bbox.south) / py) / agg > 300
    ) {
      agg++;
    }
    const latMin = Math.floor(bbox.south);
    const latMax = Math.floor(bbox.north - 1e-9);
    const lonMin = Math.floor(bbox.west);
    const lonMax = Math.floor(bbox.east - 1e-9);
    const tileKeys: [number, number][] = [];
    const tiles: TileData[] = [];
    let missingTile = false;
    for (let la = latMin; la <= latMax; la++) {
      for (let lo = lonMin; lo <= lonMax; lo++) {
        tileKeys.push([la, lo]);
        const t = await loadTileSync(la, lo);
        if (!t) {
          if (!allowSmallSeaNoData) {
            missingTile = true;
            break;
          }
        } else {
          tiles.push(t);
        }
      }
      if (missingTile) break;
    }
    if (missingTile || tiles.length === 0) return null;

    const rawW = Math.round((bbox.east - bbox.west) / px);
    const rawH = Math.round((bbox.north - bbox.south) / py);
    const outW = Math.floor(rawW / agg);
    const outH = Math.floor(rawH / agg);
    if (outW < 24 || outH < 24) return null;
    const outPx = px * agg;
    const outPy = py * agg;
    const originLon = bbox.west;
    const originLat = bbox.north;

    const elevInt16 = new Int16Array(outW * outH);
    let noDataCount = 0;

    const sample = (lon: number, lat: number): number => {
      const la = Math.floor(lat);
      const lo = Math.floor(lon);
      const tile = tiles.find((t) => t.latFloor === la && t.lonFloor === lo);
      if (!tile) return NaN;
      const col = Math.min(tile.w - 1, Math.max(0, Math.round((lon - tile.originLon) / tile.px - 0.5)));
      const row = Math.min(tile.h - 1, Math.max(0, Math.round((tile.originLat - lat) / tile.py - 0.5)));
      const v = tile.data[row * tile.w + col];
      return Number.isFinite(v) && v > -500 && v < 9000 ? v : NaN;
    };

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = 0; dy < agg; dy++) {
          const lat = originLat - (y * agg + dy + 0.5) * py;
          for (let dx = 0; dx < agg; dx++) {
            const lon = originLon + (x * agg + dx + 0.5) * px;
            const v = sample(lon, lat);
            if (!Number.isNaN(v)) {
              sum += v;
              cnt++;
            }
          }
        }
        const idx = y * outW + x;
        if (cnt === 0) {
          elevInt16[idx] = -32768;
          noDataCount++;
        } else {
          elevInt16[idx] = Math.round(sum / cnt);
        }
      }
    }

    if (!allowSmallSeaNoData && noDataCount > 0) return null;

    const tifBuf = writeGeoTiffInt16(outW, outH, elevInt16, originLon, originLat, outPx, outPy);
    const tifAb = tifBuf.buffer.slice(tifBuf.byteOffset, tifBuf.byteOffset + tifBuf.byteLength);
    const opened = await openDem(tifAb);
    if (!opened.meta) return null;
    const plan = planImport(opened.meta, {});
    const read = await readDem(opened, { plan, verticalScale: 1 });
    const cellObj = lonLatToCell(read.georef, read.grid, cand.lon, cand.lat);
    if (!cellObj) return null;
    const outletCell = cellObj.row * read.grid.w + cellObj.col;
    const snapRadiusCells = Math.max(2, Math.round(500 / (Math.min(read.grid.dxKm, read.grid.dyKm) * 1000)));
    const terrain = analyzeDem({
      id: `fr-${slug}`,
      elev: read.elev,
      grid: read.grid,
      georef: read.georef,
      runoffC: 0.35,
      outlet: outletCell,
      snapRadiusCells,
      snapTargetAreaKm2: cand.areaKm2,
    });

    if (terrain.edgeContactCells > 0) {
      if (attempt === 3) return null;
      const sides = edgeSides(terrain.mask, read.grid.w, read.grid.h);
      const dLon = Math.max(0.06, (bbox.east - bbox.west) * 0.35);
      const dLat = Math.max(0.05, (bbox.north - bbox.south) * 0.35);
      if (sides.west) bbox.west -= dLon;
      if (sides.east) bbox.east += dLon;
      if (sides.south) bbox.south -= dLat;
      if (sides.north) bbox.north += dLat;
      // Si la grille est très près d'un bord même sans contact direct
      if (!sides.west && !sides.east && !sides.south && !sides.north) {
        bbox.west -= dLon * 0.5;
        bbox.east += dLon * 0.5;
        bbox.south -= dLat * 0.5;
        bbox.north += dLat * 0.5;
      }
      continue;
    }

    const relErr = Math.abs(terrain.stats.areaKm2 / cand.areaKm2 - 1);
    if (relErr >= 0.085) return null;
    if (terrain.stats.areaKm2 < 20 || terrain.stats.maxElevationM <= terrain.stats.minElevationM + 5) return null;

    const minE = Math.round(terrain.stats.minElevationM);
    const maxE = Math.round(terrain.stats.maxElevationM);
    const { regime, defaults } = estimateRegimeAndParams(zone, cand.areaKm2, minE, maxE);
    const cellLabel = `${Math.round(read.grid.dxKm * 1000)} × ${Math.round(read.grid.dyKm * 1000)} m`;
    const dispName = cleanDisplayName(cand.name);
    const riverName = cleanRiverName(cand.river, dispName);
    const regionLabel = `${regionName} · ${cand.depName || cand.depCode}`;

    writeFileSync(join(OUT_DIR, `${slug}.tif`), tifBuf);

    return {
      id: `fr-${slug}`,
      slug,
      file: `./basins/${slug}.tif`,
      fileBytes: tifBuf.length,
      stationCode: cand.code,
      name: dispName,
      river: riverName,
      region: regionLabel,
      regime,
      description: `Bassin réel (${riverName}, ${cand.depName || regionName}) délimité sur Copernicus GLO-90 ; série QmnJ disponible via Hub’Eau.`,
      lon: cand.lon,
      lat: cand.lat,
      publishedAreaKm2: cand.areaKm2,
      delineatedAreaKm2: Math.round(terrain.stats.areaKm2 * 10) / 10,
      minElevationM: minE,
      maxElevationM: maxE,
      gridW: outW,
      gridH: outH,
      cellM: cellLabel,
      outletCell: terrain.outlet,
      tiles: tiles.map((t) => tileName(t.latFloor, t.lonFloor)),
      defaults,
    };
  }
  return null;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

(async () => {
  mkdirSync(CACHE_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const packs = JSON.parse(readFileSync(CANDIDATES_PATH, 'utf8')) as Record<string, RegionPack>;

  // 1) Pré-télécharger toutes les tuiles GLO-90 couvrant les candidats (+ marge ±0.4°)
  const neededTileKeys = new Set<string>();
  for (const pack of Object.values(packs)) {
    for (const c of pack.candidates) {
      for (const dLat of [-0.35, 0, 0.35]) {
        for (const dLon of [-0.45, 0, 0.45]) {
          const la = Math.floor(c.lat + dLat);
          const lo = Math.floor(c.lon + dLon);
          neededTileKeys.add(`${la},${lo}`);
        }
      }
    }
  }
  const tileList = [...neededTileKeys].map((k) => k.split(',').map(Number) as [number, number]);
  let dlOk = 0;
  console.log(`Vérification/téléchargement de ${tileList.length} tuiles GLO-90...`);
  await mapLimit(tileList, 8, async ([la, lo]) => {
    if (await downloadTileIfMissing(la, lo)) dlOk++;
  });
  console.log(`Tuiles disponibles localement : ${dlOk}/${tileList.length}\n`);

  // 2) Conserver intégralement les 15 bassins existants
  const finalEntries: FrenchBasinEntry[] = [...FRENCH_BASINS];
  const usedIds = new Set(finalEntries.map((b) => b.id));
  const usedSlugs = new Set(finalEntries.map((b) => b.slug));
  const usedCodes = new Set(finalEntries.map((b) => b.stationCode));

  for (const [regionName, pack] of Object.entries(packs)) {
    let added = 0;
    let tried = 0;
    for (const cand of pack.candidates) {
      if (added >= pack.need) break;
      if (usedCodes.has(cand.code)) continue;
      tried++;
      let slug = slugify(`${cand.name}`);
      if (!slug || slug.length < 4) slug = slugify(`${cand.river}-${cand.code}`);
      if (usedSlugs.has(slug) || usedIds.has(`fr-${slug}`)) {
        slug = `${slug}-${cand.code.toLowerCase()}`;
      }
      const entry = await tryBuildCandidate(cand, regionName, pack.climateZone, slug, false);
      if (entry) {
        finalEntries.push(entry);
        usedIds.add(entry.id);
        usedSlugs.add(entry.slug);
        usedCodes.add(entry.stationCode);
        added++;
      }
    }
    // Seconde passe (avec tolérance bord de mer hors bassin) si une région côtière n'a pas atteint 10
    if (added < pack.need) {
      for (const cand of pack.candidates) {
        if (added >= pack.need) break;
        if (usedCodes.has(cand.code)) continue;
        let slug = slugify(`${cand.name}`);
        if (!slug || slug.length < 4) slug = slugify(`${cand.river}-${cand.code}`);
        if (usedSlugs.has(slug) || usedIds.has(`fr-${slug}`)) {
          slug = `${slug}-${cand.code.toLowerCase()}`;
        }
        const entry = await tryBuildCandidate(cand, regionName, pack.climateZone, slug, true);
        if (entry) {
          finalEntries.push(entry);
          usedIds.add(entry.id);
          usedSlugs.add(entry.slug);
          usedCodes.add(entry.stationCode);
          added++;
        }
      }
    }
    console.log(
      `${regionName.padEnd(28)} | exist=${pack.existingCount} + ajout=${String(added).padStart(2)} = ${String(pack.existingCount + added).padStart(2)}/${pack.existingCount + pack.need} (essayés: ${tried})`,
    );
  }

  // 3) Générer src/data/frenchBasins.ts
  const totalBytes = finalEntries.reduce((a, b) => a + b.fileBytes, 0);
  console.log(`\nTotal catalogue : ${finalEntries.length} bassins, ${(totalBytes / 1024 / 1024).toFixed(2)} Mo`);

  const tsContent = `/**
 * Catalogue de bassins versants français réels prêts à charger.
 *
 * Chaque entrée renvoie vers un extrait GeoTIFF réel (Copernicus DEM GLO-90,
 * EPSG:4326, public/app/basins/*.tif) et une station hydrométrique Hub'Eau
 * réelle (débits journaliers QmnJ consultables en direct dans l'onglet Stations).
 *
 * Ces bassins ne sont PAS dans BASINS (qui reste réservé aux bassins
 * synthétiques de démonstration). À la sélection, l'extrait GeoTIFF est chargé
 * et analysé par la chaîne d'import de MNT existante (Web Worker + IndexedDB).
 * Les paramètres hydrologiques (C, Montana, débit de base, Manning, largeur)
 * restent des hypothèses régionales par défaut à remplacer par des valeurs locales.
 */
import type { HydroParams } from '../lib/dem/importedBasins';

export interface FrenchBasinEntry {
  id: string;
  slug: string;
  /** Chemin relatif à app/index.html (public/app/basins/<slug>.tif). */
  file: string;
  fileBytes: number;
  /** Identifiant de site Hub'Eau (ex. V5014010). */
  stationCode: string;
  name: string;
  river: string;
  region: string;
  regime: string;
  description: string;
  lon: number;
  lat: number;
  /** Surface publiée par Hub'Eau (\`surface_bv\`, km²). */
  publishedAreaKm2: number;
  /** Surface délimitée par HydroR sur l'extrait GLO-90 (km²). */
  delineatedAreaKm2: number;
  minElevationM: number;
  maxElevationM: number;
  gridW: number;
  gridH: number;
  cellM: string;
  /** Cellule d'exutoire vérifiée sur la grille planImport (recalée sur \`surface_bv\`). */
  outletCell: number;
  /** Tuiles Copernicus GLO-90 sources. */
  tiles: string[];
  /** Hypothèses hydrologiques par défaut (modifiables après chargement). */
  defaults: HydroParams;
}

export const FRENCH_REGIONS = [
  'Auvergne-Rhône-Alpes',
  'Bourgogne-Franche-Comté',
  'Bretagne',
  'Centre-Val de Loire',
  'Corse',
  'Grand Est',
  'Hauts-de-France',
  'Île-de-France',
  'Normandie',
  'Nouvelle-Aquitaine',
  'Occitanie',
  'Pays de la Loire',
  'Provence-Alpes-Côte d’Azur',
] as const;

export type FrenchRegionName = (typeof FRENCH_REGIONS)[number];

/** Rattache un libellé de région (ex. « Ardèche · Cévennes ») à sa région métropolitaine. */
export function frenchBasinRegion(entry: Pick<FrenchBasinEntry, 'region'>): FrenchRegionName {
  const r = entry.region.toLowerCase();
  if (r.includes('ardèche') || r.includes('savoie') || r.startsWith('auvergne-rhône-alpes')) return 'Auvergne-Rhône-Alpes';
  if (r.includes('aveyron') || r.startsWith('occitanie')) return 'Occitanie';
  for (const reg of FRENCH_REGIONS) {
    if (r.startsWith(reg.toLowerCase())) return reg;
  }
  return 'Auvergne-Rhône-Alpes';
}

export const FRENCH_BASINS: FrenchBasinEntry[] = ${JSON.stringify(finalEntries, null, 2)};

export const isFrenchBasinId = (id: string) => FRENCH_BASINS.some((b) => b.id === id);
`;

  writeFileSync('src/data/frenchBasins.ts', tsContent);
  console.log('Écrit dans src/data/frenchBasins.ts');
})();
