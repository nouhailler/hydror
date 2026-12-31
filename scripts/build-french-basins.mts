/**
 * Construit les extraits GeoTIFF (Copernicus DEM GLO-90, EPSG:4326) de bassins
 * versants français réels dans public/app/basins/, et vérifie chaque bassin
 * avec la chaîne hydrologique d'HydroR (analyzeDem) contre Hub'Eau (surface_bv).
 *
 * Exécution : npx tsx scripts/build-french-basins.mts
 * Cache tuiles GLO-90 : /tmp/hydror-glo90 (non versionné)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fromArrayBuffer } from 'geotiff';
import { analyzeDem } from '../src/lib/hydro';
import { lonLatToCell } from '../src/lib/dem/georef';
import { openDem, readDem } from '../src/lib/dem/reader';
import { planImport } from '../src/lib/dem/plan';

const CACHE_DIR = '/tmp/hydror-glo90';
const OUT_DIR = 'public/app/basins';

interface Candidate {
  slug: string;
  code: string; // Hub'Eau code_site
  regionLabel: string;
  regime: string;
  description: string;
  /** Emprise WGS 84 englobant tout le bassin avec marge (degrés) */
  bbox: { west: number; south: number; east: number; north: number };
  /** Facteur d'agrégation entier (1 = ~90 m, 2 = ~180 m, 3 = ~270 m) */
  agg: number;
  /** Paramètres hydrologiques illustratifs (hypothèses par défaut, modifiables) */
  defaults: {
    runoffC: number;
    montanaA100: number;
    montanaB: number;
    baseflowM3s: number;
    manningN: number;
    channelWidthM: number;
  };
}

const CANDIDATES: Candidate[] = [
  {
    slug: 'ardeche-vogue',
    code: 'V5014010',
    regionLabel: 'Ardèche · Cévennes',
    regime: 'Méditerranéen cévenol',
    description: 'Bassin cévenol emblématique à relief marqué, crues rapides et fortes pentes granitiques et volcaniques.',
    bbox: { west: 3.86, south: 44.46, east: 4.52, north: 44.88 },
    agg: 2,
    defaults: { runoffC: 0.45, montanaA100: 68, montanaB: 0.62, baseflowM3s: 12, manningN: 0.042, channelWidthM: 45 },
  },
  {
    slug: 'volane-vals',
    code: 'V5015210',
    regionLabel: 'Ardèche · Vivarais',
    regime: 'Cévenol montagnard',
    description: 'Affluent amont de l’Ardèche sur le socle cristallin et basaltique du Tanargue / Vivarais.',
    bbox: { west: 4.18, south: 44.62, east: 4.46, north: 44.83 },
    agg: 1,
    defaults: { runoffC: 0.42, montanaA100: 65, montanaB: 0.62, baseflowM3s: 2.8, manningN: 0.045, channelWidthM: 22 },
  },
  {
    slug: 'flume-pace',
    code: 'J7214010',
    regionLabel: 'Bretagne · Ille-et-Vilaine',
    regime: 'Océanique de plaine',
    description: 'Petit bassin bocager breton de faible altitude au nord-ouest de Rennes, déjà confronté aux débits Hub’Eau (V5).',
    bbox: { west: -1.995, south: 48.14, east: -1.72, north: 48.35 },
    agg: 1,
    defaults: { runoffC: 0.30, montanaA100: 36, montanaB: 0.66, baseflowM3s: 0.4, manningN: 0.038, channelWidthM: 10 },
  },
  {
    slug: 'dourbie-nant',
    code: 'O3364021',
    regionLabel: 'Aveyron · Causses & Cévennes',
    regime: 'Pluvial cévenol & karstique',
    description: 'Bassin du sud-est aveyronnais entaillant les plateaux calcaires des Causses depuis le mont Aigoual.',
    bbox: { west: 3.22, south: 43.88, east: 3.72, north: 44.24 },
    agg: 2,
    defaults: { runoffC: 0.40, montanaA100: 62, montanaB: 0.64, baseflowM3s: 4.5, manningN: 0.040, channelWidthM: 25 },
  },
  {
    slug: 'ill-altkirch',
    code: 'A1050030',
    regionLabel: 'Grand Est · Haut-Rhin (Sundgau)',
    regime: 'Pluvial semi-continental',
    description: 'Cours supérieur de l’Ill dans les collines du Sundgau et le Jura alsacien (validation V6.3).',
    bbox: { west: 7.05, south: 47.40, east: 7.46, north: 47.68 },
    agg: 2,
    defaults: { runoffC: 0.32, montanaA100: 38, montanaB: 0.66, baseflowM3s: 2.2, manningN: 0.036, channelWidthM: 18 },
  },
  {
    slug: 'arc-lanslebourg',
    code: 'W1014010',
    regionLabel: 'Savoie · Haute-Maurienne',
    regime: 'Nivo-glaciaire alpin',
    description: 'Bassin de haute montagne des Alpes grées, fortement marqué par l’enneigement et la fonte estivale (module CemaNeige).',
    bbox: { west: 6.76, south: 45.18, east: 7.26, north: 45.55 },
    agg: 2,
    defaults: { runoffC: 0.50, montanaA100: 42, montanaB: 0.60, baseflowM3s: 9.0, manningN: 0.048, channelWidthM: 28 },
  },
  // --- 9 bassins complémentaires pour couvrir les 13 régions métropolitaines ---
  {
    slug: 'brenne-villedomer',
    code: 'K4873120',
    regionLabel: 'Centre-Val de Loire · Indre-et-Loire',
    regime: 'Pluvial océanique (plateaux)',
    description: 'Affluent de la Cisse sur les plateaux calcaires et argileux de Touraine, confronté aux débits Hub’Eau (V5).',
    bbox: { west: 0.72, south: 47.42, east: 1.38, north: 47.92 },
    agg: 2,
    defaults: { runoffC: 0.28, montanaA100: 36, montanaB: 0.66, baseflowM3s: 1.1, manningN: 0.036, channelWidthM: 14 },
  },
  {
    slug: 'remarde-saint-cyr',
    code: 'F4620001',
    regionLabel: 'Île-de-France · Essonne',
    regime: 'Pluvial du Bassin parisien (Hurepoix)',
    description: 'Bassin francilien de la forêt de Rambouillet et du Hurepoix (plateaux agricoles et vallons périurbains du sud-ouest parisien).',
    bbox: { west: 1.70, south: 48.46, east: 2.12, north: 48.72 },
    agg: 1,
    defaults: { runoffC: 0.34, montanaA100: 37, montanaB: 0.67, baseflowM3s: 0.9, manningN: 0.036, channelWidthM: 12 },
  },
  {
    slug: 'ternoise-hesdin',
    code: 'E5406510',
    regionLabel: 'Hauts-de-France · Pas-de-Calais',
    regime: 'Océanique à inertie de nappe (craie)',
    description: 'Affluent de la Canche dans les collines de l’Artois, soutenu par la nappe de la craie (étiages amortis).',
    bbox: { west: 1.94, south: 50.28, east: 2.58, north: 50.68 },
    agg: 2,
    defaults: { runoffC: 0.22, montanaA100: 32, montanaB: 0.68, baseflowM3s: 2.9, manningN: 0.035, channelWidthM: 16 },
  },
  {
    slug: 'touques-saint-martin',
    code: 'I1031010',
    regionLabel: 'Normandie · Calvados (Pays d’Auge)',
    regime: 'Océanique de plateaux et bocage',
    description: 'Cours supérieur de la Touques dans le bocage et les vallées verdoyantes du Pays d’Auge.',
    bbox: { west: 0.02, south: 48.66, east: 0.58, north: 49.18 },
    agg: 2,
    defaults: { runoffC: 0.28, montanaA100: 34, montanaB: 0.67, baseflowM3s: 2.5, manningN: 0.036, channelWidthM: 16 },
  },
  {
    slug: 'evre-beaupreau',
    code: 'M6013030',
    regionLabel: 'Pays de la Loire · Maine-et-Loire',
    regime: 'Océanique ligérien (socle armoricain)',
    description: 'Rivière des Mauges sur le massif armoricain, marquée par des crues hivernales rapides et des étiages estivaux prononcés.',
    bbox: { west: -1.16, south: 46.92, east: -0.52, north: 47.30 },
    agg: 2,
    defaults: { runoffC: 0.34, montanaA100: 38, montanaB: 0.65, baseflowM3s: 0.8, manningN: 0.038, channelWidthM: 16 },
  },
  {
    slug: 'doubs-labergement',
    code: 'U2012010',
    regionLabel: 'Bourgogne-Franche-Comté · Doubs',
    regime: 'Pluvio-nival jurassien',
    description: 'Haut-Doubs en amont du lac de Saint-Point (relief plissé jurassien, combes d’altitude et composante nivale hivernale).',
    bbox: { west: 6.00, south: 46.54, east: 6.42, north: 46.84 },
    agg: 2,
    defaults: { runoffC: 0.40, montanaA100: 44, montanaB: 0.63, baseflowM3s: 3.5, manningN: 0.042, channelWidthM: 20 },
  },
  {
    slug: 'correze-correze',
    code: 'P3352520',
    regionLabel: 'Nouvelle-Aquitaine · Corrèze',
    regime: 'Océanique de moyenne montagne',
    description: 'Tête de bassin issue du plateau de Millevaches (socle granitique arrosé, forêts et tourbières d’altitude).',
    bbox: { west: 1.80, south: 45.32, east: 2.18, north: 45.64 },
    agg: 2,
    defaults: { runoffC: 0.38, montanaA100: 46, montanaB: 0.64, baseflowM3s: 3.5, manningN: 0.042, channelWidthM: 20 },
  },
  {
    slug: 'var-villeneuve',
    code: 'Y6002030',
    regionLabel: 'Provence-Alpes-Côte d’Azur · Alpes-Maritimes',
    regime: 'Alpin-méditerranéen torrentiel',
    description: 'Haut-Var en bordure du Mercantour, gorges profondes et fortes pentes soumises aux orages d’automne et à la fonte.',
    bbox: { west: 6.66, south: 44.08, east: 6.96, north: 44.36 },
    agg: 1,
    defaults: { runoffC: 0.52, montanaA100: 66, montanaB: 0.6, baseflowM3s: 3.8, manningN: 0.046, channelWidthM: 22 },
  },
  {
    slug: 'golo-omessa',
    code: 'Y7020002',
    regionLabel: 'Corse · Haute-Corse (Niolu)',
    regime: 'Méditerranéen insulaire de montagne',
    description: 'Plus long fleuve de Corse à sa sortie du massif du Monte Cinto : dénivelé remarquable et régime torrentiel nivo-pluvial.',
    bbox: { west: 8.80, south: 42.18, east: 9.26, north: 42.54 },
    agg: 2,
    defaults: { runoffC: 0.5, montanaA100: 70, montanaB: 0.6, baseflowM3s: 5.5, manningN: 0.048, channelWidthM: 28 },
  },
];

function tileName(latFloor: number, lonFloor: number): string {
  const ns = latFloor >= 0 ? 'N' : 'S';
  const ew = lonFloor >= 0 ? 'E' : 'W';
  const latStr = String(Math.abs(latFloor)).padStart(2, '0');
  const lonStr = String(Math.abs(lonFloor)).padStart(3, '0');
  return `Copernicus_DSM_COG_30_${ns}${latStr}_00_${ew}${lonStr}_00_DEM`;
}

async function getTileData(latFloor: number, lonFloor: number) {
  const name = tileName(latFloor, lonFloor);
  const localPath = join(CACHE_DIR, `${name}.tif`);
  if (!existsSync(localPath)) {
    const url = `https://copernicus-dem-90m.s3.amazonaws.com/${name}/${name}.tif`;
    console.log(`Téléchargement ${name}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} pour ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(localPath, buf);
  }
  const fileBuf = readFileSync(localPath);
  const ab = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
  const tiff = await fromArrayBuffer(ab);
  const img = await tiff.getImage();
  const w = img.getWidth();
  const h = img.getHeight();
  const rasters = await img.readRasters({ interleave: true });
  const data = rasters as Float32Array;
  // GLO-90 est PixelIsPoint : tiepoint au centre du pixel haut-gauche
  const [px, py] = img.getResolution().map(Math.abs);
  const [ox, oy] = img.getOrigin();
  const fd = img.getFileDirectory();
  const rasterType = img.getGeoKeys()?.GTRasterTypeGeoKey;
  const isPoint = rasterType === 2;
  const originLon = isPoint ? ox - px / 2 : ox;
  const originLat = isPoint ? oy + py / 2 : oy;
  void fd;
  return { w, h, data, px, py, originLon, originLat, latFloor, lonFloor };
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
    [1024, 2], // GTModelType = Geographic
    [1025, 1], // GTRasterType = PixelIsArea
    [2048, 4326], // GeographicType = WGS 84
    [2054, 9102], // AngularUnits = degree
    [4099, 9001], // VerticalUnits = metre
  ];
  const dir = [1, 1, 0, geoKeys.length, ...geoKeys.flatMap(([k, v]) => [k, 0, 1, v])];
  const entries: Entry[] = [
    { tag: 256, type: 4, values: [w] },
    { tag: 257, type: 4, values: [h] },
    { tag: 258, type: 3, values: [16] },
    { tag: 259, type: 3, values: [8] }, // Deflate
    { tag: 262, type: 3, values: [1] }, // MinIsBlack
    { tag: 273, type: 4, values: strips.map(() => 0) },
    { tag: 277, type: 3, values: [1] },
    { tag: 278, type: 4, values: [rps] },
    { tag: 279, type: 4, values: strips.map((b) => b.length) },
    { tag: 284, type: 3, values: [1] },
    { tag: 339, type: 3, values: [2] }, // signed int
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

async function fetchHubeauMeta(codes: string[]) {
  const url = `https://hubeau.eaufrance.fr/api/v2/hydrometrie/referentiel/sites?code_site=${codes.join(',')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Hub'Eau HTTP ${res.status}`);
  const j = (await res.json()) as { data: any[] };
  return new Map(j.data.map((d) => [d.code_site, d]));
}

(async () => {
  mkdirSync(CACHE_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const siteMeta = await fetchHubeauMeta(CANDIDATES.map((c) => c.code));
  const tileCache = new Map<string, Awaited<ReturnType<typeof getTileData>>>();
  const loadTile = async (lat: number, lon: number) => {
    const key = `${lat},${lon}`;
    if (!tileCache.has(key)) tileCache.set(key, await getTileData(lat, lon));
    return tileCache.get(key)!;
  };

  const manifest: any[] = [];

  for (const c of CANDIDATES) {
    const st = siteMeta.get(c.code);
    if (!st) throw new Error(`Site Hub'Eau introuvable : ${c.code}`);
    const latMin = Math.floor(c.bbox.south);
    const latMax = Math.floor(c.bbox.north - 1e-9);
    const lonMin = Math.floor(c.bbox.west);
    const lonMax = Math.floor(c.bbox.east - 1e-9);

    const tiles: Awaited<ReturnType<typeof getTileData>>[] = [];
    for (let la = latMin; la <= latMax; la++) {
      for (let lo = lonMin; lo <= lonMax; lo++) {
        tiles.push(await loadTile(la, lo));
      }
    }

    const px = 1 / 1200; // GLO-90 = 3 arcsec exact
    const py = 1 / 1200;
    const rawW = Math.round((c.bbox.east - c.bbox.west) / px);
    const rawH = Math.round((c.bbox.north - c.bbox.south) / py);
    const outW = Math.floor(rawW / c.agg);
    const outH = Math.floor(rawH / c.agg);
    const outPx = px * c.agg;
    const outPy = py * c.agg;
    const originLon = c.bbox.west;
    const originLat = c.bbox.north;

    const elevInt16 = new Int16Array(outW * outH);
    const elevF32 = new Float32Array(outW * outH);
    let minE = Infinity;
    let maxE = -Infinity;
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
        for (let dy = 0; dy < c.agg; dy++) {
          const lat = originLat - (y * c.agg + dy + 0.5) * py;
          for (let dx = 0; dx < c.agg; dx++) {
            const lon = originLon + (x * c.agg + dx + 0.5) * px;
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
          elevF32[idx] = NaN;
          noDataCount++;
        } else {
          const mean = sum / cnt;
          const rounded = Math.round(mean);
          elevInt16[idx] = rounded;
          elevF32[idx] = rounded;
          if (rounded < minE) minE = rounded;
          if (rounded > maxE) maxE = rounded;
        }
      }
    }

    const tifBuf = writeGeoTiffInt16(outW, outH, elevInt16, originLon, originLat, outPx, outPy);
    const outPath = join(OUT_DIR, `${c.slug}.tif`);
    writeFileSync(outPath, tifBuf);

    // Vérification avec la chaîne exacte d'HydroR (openDem -> planImport -> readDem -> analyzeDem)
    const tifAb = tifBuf.buffer.slice(tifBuf.byteOffset, tifBuf.byteOffset + tifBuf.byteLength);
    const opened = await openDem(tifAb);
    if (!opened.meta) throw new Error(`GeoTIFF illisible : ${c.slug}`);
    const plan = planImport(opened.meta, {});
    const read = await readDem(opened, { plan, verticalScale: 1 });
    const cellObj = lonLatToCell(read.georef, read.grid, st.longitude_site, st.latitude_site);
    if (!cellObj) throw new Error(`Station ${c.code} hors emprise !`);
    const outletCell = cellObj.row * read.grid.w + cellObj.col;
    const snapRadiusCells = Math.max(2, Math.round(500 / (Math.min(read.grid.dxKm, read.grid.dyKm) * 1000)));
    const terrain = analyzeDem({
      id: `fr-${c.slug}`,
      elev: read.elev,
      grid: read.grid,
      georef: read.georef,
      runoffC: c.defaults.runoffC,
      outlet: outletCell,
      snapRadiusCells,
      snapTargetAreaKm2: st.surface_bv,
    });

    const errPct = ((terrain.stats.areaKm2 / st.surface_bv - 1) * 100).toFixed(1);
    const cellLabel = `${Math.round(read.grid.dxKm * 1000)} × ${Math.round(read.grid.dyKm * 1000)} m`;
    console.log(
      `${c.slug.padEnd(20)} | tif=${outW}×${outH} plan=${read.grid.w}×${read.grid.h} (${cellLabel}) | ${(tifBuf.length / 1024).toFixed(1)} KB | ` +
        `S_pub=${st.surface_bv} S_dem=${terrain.stats.areaKm2.toFixed(1)} (${Number(errPct) >= 0 ? '+' : ''}${errPct}%) | ` +
        `edge=${terrain.edgeContactCells} | alt=${Math.round(terrain.stats.minElevationM)}–${Math.round(terrain.stats.maxElevationM)}m | ` +
        `noData=${noDataCount} | outlet=${terrain.outlet}`,
    );

    manifest.push({
      id: `fr-${c.slug}`,
      slug: c.slug,
      file: `./basins/${c.slug}.tif`,
      fileBytes: tifBuf.length,
      stationCode: c.code,
      name: st.libelle_site,
      river: st.libelle_cours_eau ?? st.libelle_site,
      region: c.regionLabel,
      regime: c.regime,
      description: c.description,
      lon: st.longitude_site,
      lat: st.latitude_site,
      publishedAreaKm2: st.surface_bv,
      delineatedAreaKm2: Math.round(terrain.stats.areaKm2 * 10) / 10,
      minElevationM: Math.round(terrain.stats.minElevationM),
      maxElevationM: Math.round(terrain.stats.maxElevationM),
      edgeContactCells: terrain.edgeContactCells,
      gridW: outW,
      gridH: outH,
      cellM: cellLabel,
      outletCell: terrain.outlet,
      defaults: c.defaults,
      tiles: tiles.map((t) => tileName(t.latFloor, t.lonFloor)),
    });
  }

  writeFileSync('scripts/french-basins-manifest.json', JSON.stringify(manifest, null, 2));
  const totalKb = manifest.reduce((a, b) => a + b.fileBytes, 0) / 1024;
  console.log(`\nTotal : ${manifest.length} bassins, ${totalKb.toFixed(1)} KB`);
})();
