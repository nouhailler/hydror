/**
 * Interprétation des métadonnées d'un GeoTIFF de MNT : géoréférencement,
 * système de coordonnées, unités, NoData, cohérence. Fonctions pures,
 * indépendantes de la bibliothèque de lecture (testables sans fichier).
 */
import { metresPerDegreeLat, metresPerDegreeLon, webMercatorYToLat } from './geodesy';

/** Informations brutes extraites des étiquettes TIFF / GeoTIFF. */
export interface RawTiffInfo {
  width: number;
  height: number;
  samplesPerPixel: number;
  bitsPerSample: number;
  /** 1 entier non signé, 2 entier signé, 3 flottant */
  sampleFormat: number;
  compression: number;
  tiled: boolean;
  imageCount: number;
  pixelScale: number[] | null;
  tiepoint: number[] | null;
  transformation: number[] | null;
  geoKeys: Record<string, unknown> | null;
  gdalNoData: number | null;
  fileBytes: number;
}

export type IssueLevel = 'error' | 'warning' | 'info';
export interface DemIssue {
  level: IssueLevel;
  code: string;
  message: string;
}

export type CrsKind = 'projected' | 'geographic' | 'web-mercator';

export interface DemMetadata {
  width: number;
  height: number;
  bands: number;
  dataType: string;
  compression: string;
  layout: string;
  fileBytes: number;
  epsg: number | null;
  crsName: string;
  crsKind: CrsKind;
  /** Unité des coordonnées horizontales du fichier */
  horizontalUnit: 'm' | '°' | 'ft' | 'ftUS';
  /** Facteur unité horizontale → mètre (1 pour °, traité à part) */
  horizontalToMetre: number;
  verticalUnit: 'm' | 'ft' | 'ftUS' | 'non déclarée';
  /** Facteur altitude du fichier → mètre */
  verticalToMetre: number;
  /** Coin haut-gauche (unités du CRS) et pas de pixel (positifs) */
  originX: number;
  originY: number;
  pixelX: number;
  pixelY: number;
  pixelIsPoint: boolean;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
  /** Emprise en lon/lat si déterminable sans bibliothèque de projection */
  bboxLonLat: { west: number; south: number; east: number; north: number } | null;
  /** Taille réelle d'un pixel source (m) au centre de l'emprise */
  pixelXm: number;
  pixelYm: number;
  /** Variation relative max de la largeur des pixels sur l'emprise (CRS géographique ou Web Mercator) */
  scaleVariation: number;
  noData: number | null;
}

const COMPRESSION: Record<number, string> = {
  1: 'aucune',
  5: 'LZW',
  7: 'JPEG',
  8: 'Deflate',
  32773: 'PackBits',
  32946: 'Deflate',
  34887: 'LERC',
  50000: 'ZSTD',
  50001: 'WebP',
};

/** Noms des CRS les plus courants pour les MNT (le reste : « EPSG:n »). */
function epsgName(code: number): string | null {
  const known: Record<number, string> = {
    4326: 'WGS 84 (géographique)',
    4258: 'ETRS89 (géographique)',
    4269: 'NAD83 (géographique)',
    4171: 'RGF93 (géographique)',
    2154: 'RGF93 v1 / Lambert-93',
    9794: 'RGF93 v2 / Lambert-93',
    27572: 'NTF (Paris) / Lambert zone II',
    3035: 'ETRS89 / LAEA Europe',
    3857: 'WGS 84 / Pseudo-Mercator (Web Mercator)',
    2056: 'CH1903+ / LV95',
    5070: 'NAD83 / Conus Albers',
    32630: 'WGS 84 / UTM 30N',
    32631: 'WGS 84 / UTM 31N',
    32632: 'WGS 84 / UTM 32N',
  };
  if (known[code]) return known[code];
  if (code >= 32601 && code <= 32660) return `WGS 84 / UTM ${code - 32600}N`;
  if (code >= 32701 && code <= 32760) return `WGS 84 / UTM ${code - 32700}S`;
  if (code >= 25828 && code <= 25838) return `ETRS89 / UTM ${code - 25800}N`;
  if (code >= 26901 && code <= 26923) return `NAD83 / UTM ${code - 26900}N`;
  if (code >= 3942 && code <= 3950) return `RGF93 / CC${code - 3900}`;
  return null;
}

const LINEAR_UNITS: Record<number, { unit: 'm' | 'ft' | 'ftUS'; toM: number }> = {
  9001: { unit: 'm', toM: 1 },
  9002: { unit: 'ft', toM: 0.3048 },
  9003: { unit: 'ftUS', toM: 1200 / 3937 },
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function dataTypeLabel(fmt: number, bits: number) {
  if (fmt === 3) return `Float${bits}`;
  if (fmt === 2) return `Int${bits}`;
  return `UInt${bits}`;
}

/**
 * Interprète les métadonnées. Renvoie `meta` (null si le fichier est
 * inexploitable) et la liste des anomalies (erreurs bloquantes,
 * avertissements, informations).
 */
export function describeDem(raw: RawTiffInfo): { meta: DemMetadata | null; issues: DemIssue[] } {
  const issues: DemIssue[] = [];
  const err = (code: string, message: string) => issues.push({ level: 'error', code, message });
  const warn = (code: string, message: string) => issues.push({ level: 'warning', code, message });
  const info = (code: string, message: string) => issues.push({ level: 'info', code, message });

  if (!(raw.width > 1 && raw.height > 1)) err('dimensions', `Dimensions invalides : ${raw.width} × ${raw.height}`);
  if (raw.samplesPerPixel > 1)
    warn('multi-bandes', `${raw.samplesPerPixel} bandes : seule la première est lue comme altitude.`);
  if (raw.sampleFormat === 1 && raw.bitsPerSample === 8)
    warn('uint8', 'Données sur 8 bits non signés : il s’agit probablement d’une image et non d’un MNT (altitudes limitées à 0–255).');
  if (![1, 2, 3].includes(raw.sampleFormat)) err('type', `Type de données non pris en charge (SampleFormat ${raw.sampleFormat}).`);
  if (!COMPRESSION[raw.compression]) warn('compression', `Compression ${raw.compression} inconnue : la lecture peut échouer.`);
  if (raw.compression === 7 || raw.compression === 50001)
    warn('compression-perte', 'Compression avec pertes (JPEG/WebP) : altitudes altérées, inadapté à l’analyse hydrologique.');

  // --- Géoréférencement (pixel → CRS) ---
  let originX: number;
  let originY: number;
  let pixelX: number;
  let pixelY: number;
  if (raw.transformation && raw.transformation.length >= 8) {
    const t = raw.transformation;
    if (Math.abs(t[1]) > 1e-12 || Math.abs(t[4]) > 1e-12) {
      err('rotation', 'Le géoréférencement comporte une rotation ou un cisaillement (ModelTransformation) : non pris en charge. Reprojeter le MNT sur une grille alignée Nord-Sud.');
      return { meta: null, issues };
    }
    pixelX = t[0];
    pixelY = -t[5];
    originX = t[3];
    originY = t[7];
  } else if (raw.pixelScale && raw.tiepoint && raw.tiepoint.length >= 6) {
    pixelX = raw.pixelScale[0];
    pixelY = raw.pixelScale[1];
    originX = raw.tiepoint[3] - raw.tiepoint[0] * pixelX;
    originY = raw.tiepoint[4] + raw.tiepoint[1] * pixelY;
  } else {
    err('georef-absent', 'Aucun géoréférencement (ModelPixelScale/ModelTiepoint ou ModelTransformation) : la taille des mailles est inconnue, l’analyse est impossible. Exporter le MNT en GeoTIFF géoréférencé.');
    return { meta: null, issues };
  }
  if (!(pixelX > 0) || !(pixelY > 0)) {
    if (pixelX < 0 || pixelY < 0)
      err('orientation', 'Grille orientée de bas en haut ou de droite à gauche (pas négatif) : non prise en charge. Réexporter le MNT avec l’origine au coin nord-ouest.');
    else err('pas-nul', 'Taille de pixel nulle ou invalide.');
    return { meta: null, issues };
  }
  const keys = raw.geoKeys ?? {};
  const rasterType = num(keys.GTRasterTypeGeoKey);
  const pixelIsPoint = rasterType === 2;
  if (pixelIsPoint) {
    // Le point de calage désigne le centre du pixel : on ramène au coin.
    originX -= pixelX / 2;
    originY += pixelY / 2;
    info('pixel-point', 'Calage « PixelIsPoint » : origine décalée d’un demi-pixel vers le coin nord-ouest.');
  }
  const bbox = {
    minX: originX,
    maxX: originX + raw.width * pixelX,
    maxY: originY,
    minY: originY - raw.height * pixelY,
  };

  // --- Système de coordonnées ---
  const modelType = num(keys.GTModelTypeGeoKey);
  const projCode = num(keys.ProjectedCSTypeGeoKey ?? keys.ProjectedCRSGeoKey);
  const geoCode = num(keys.GeographicTypeGeoKey ?? keys.GeodeticCRSGeoKey);
  const citation = typeof keys.GTCitationGeoKey === 'string' ? keys.GTCitationGeoKey : '';
  const looksLikeDegrees =
    bbox.minX >= -180.5 && bbox.maxX <= 360.5 && bbox.minY >= -90.5 && bbox.maxY <= 90.5 && pixelX < 0.5 && pixelY < 0.5;

  let crsKind: CrsKind;
  let epsg: number | null = null;
  if (modelType === 3) {
    err('geocentrique', 'CRS géocentrique : non pris en charge pour un MNT.');
    return { meta: null, issues };
  } else if (modelType === 2) {
    crsKind = 'geographic';
    epsg = geoCode && geoCode !== 32767 ? geoCode : null;
  } else if (modelType === 1) {
    epsg = projCode && projCode !== 32767 ? projCode : null;
    crsKind = epsg === 3857 || epsg === 900913 ? 'web-mercator' : 'projected';
  } else {
    // CRS non déclaré : déduction prudente, signalée.
    if (looksLikeDegrees) {
      crsKind = 'geographic';
      warn('crs-deduit', 'CRS non déclaré : les coordonnées ressemblent à des degrés, le MNT est traité comme géographique (WGS 84 supposé). Vérifier.');
    } else {
      crsKind = 'projected';
      warn('crs-deduit', 'CRS non déclaré : le MNT est traité comme projeté en mètres. Vérifier les distances et surfaces obtenues.');
    }
  }

  let horizontalUnit: DemMetadata['horizontalUnit'] = 'm';
  let horizontalToMetre = 1;
  if (crsKind === 'geographic') {
    const ang = num(keys.GeogAngularUnitsGeoKey);
    if (ang !== null && ang !== 9102 && ang !== 9122) {
      err('unite-angulaire', `Unité angulaire ${ang} non prise en charge (seul le degré l’est).`);
      return { meta: null, issues };
    }
    horizontalUnit = '°';
    if (!looksLikeDegrees) {
      err('projection-incoherente', `CRS déclaré géographique mais coordonnées hors des bornes en degrés (X ${bbox.minX.toFixed(0)} → ${bbox.maxX.toFixed(0)}, Y ${bbox.minY.toFixed(0)} → ${bbox.maxY.toFixed(0)}) : métadonnées de projection erronées.`);
      return { meta: null, issues };
    }
  } else {
    const lin = num(keys.ProjLinearUnitsGeoKey);
    if (lin !== null && lin !== 32767) {
      const u = LINEAR_UNITS[lin];
      if (!u) {
        err('unite-lineaire', `Unité linéaire ${lin} non prise en charge (mètre, pied international ou pied US attendus).`);
        return { meta: null, issues };
      }
      horizontalUnit = u.unit;
      horizontalToMetre = u.toM;
      if (u.unit !== 'm') info('pieds', `Coordonnées en ${u.unit === 'ft' ? 'pieds internationaux' : 'pieds US'} : converties en mètres.`);
    }
    if (looksLikeDegrees && pixelX < 0.01) {
      err('projection-incoherente', `CRS déclaré projeté mais pixel de ${pixelX} ${horizontalUnit} et coordonnées comprises dans ±180/±90 : il s’agit vraisemblablement de degrés. Métadonnées de projection erronées.`);
      return { meta: null, issues };
    }
  }

  // --- Unité verticale ---
  const vu = num(keys.VerticalUnitsGeoKey);
  let verticalUnit: DemMetadata['verticalUnit'] = 'non déclarée';
  let verticalToMetre = 1;
  if (vu !== null && vu !== 32767) {
    const u = LINEAR_UNITS[vu];
    if (!u) {
      err('unite-verticale', `Unité verticale ${vu} non prise en charge.`);
      return { meta: null, issues };
    }
    verticalUnit = u.unit;
    verticalToMetre = u.toM;
    if (u.unit !== 'm') info('altitudes-pieds', 'Altitudes en pieds : converties en mètres.');
  } else {
    info('unite-verticale-absente', 'Unité des altitudes non déclarée : le mètre est supposé (plausibilité contrôlée à la lecture).');
  }

  // --- Taille réelle des pixels ---
  let pixelXm: number;
  let pixelYm: number;
  let scaleVariation = 0;
  let bboxLonLat: DemMetadata['bboxLonLat'] = null;
  if (crsKind === 'geographic') {
    const latC = (bbox.minY + bbox.maxY) / 2;
    pixelXm = pixelX * metresPerDegreeLon(latC);
    pixelYm = pixelY * metresPerDegreeLat(latC);
    const latFar = Math.abs(bbox.minY) > Math.abs(bbox.maxY) ? bbox.minY : bbox.maxY;
    scaleVariation = Math.abs(1 - metresPerDegreeLon(latFar) / metresPerDegreeLon(latC));
    bboxLonLat = { west: bbox.minX, east: bbox.maxX, south: bbox.minY, north: bbox.maxY };
  } else if (crsKind === 'web-mercator') {
    // Web Mercator : facteur d'échelle 1/cos(φ) — les distances « en mètres » du
    // fichier sont fausses ; on les corrige à la latitude centrale.
    const latN = webMercatorYToLat(bbox.maxY);
    const latS = webMercatorYToLat(bbox.minY);
    const latC = webMercatorYToLat((bbox.minY + bbox.maxY) / 2);
    const k = Math.cos((latC * Math.PI) / 180);
    pixelXm = pixelX * k;
    pixelYm = pixelY * k;
    const latFar = Math.abs(latS) > Math.abs(latN) ? latS : latN;
    scaleVariation = Math.abs(1 - Math.cos((latFar * Math.PI) / 180) / k);
    bboxLonLat = {
      west: (bbox.minX / 6378137) * (180 / Math.PI),
      east: (bbox.maxX / 6378137) * (180 / Math.PI),
      south: latS,
      north: latN,
    };
    warn('web-mercator', `Web Mercator (EPSG:3857) : projection non conforme ; tailles de pixel corrigées du facteur cos(φ) à la latitude centrale (${latC.toFixed(2)}°).`);
  } else {
    pixelXm = pixelX * horizontalToMetre;
    pixelYm = pixelY * horizontalToMetre;
  }
  if (scaleVariation > 0.005)
    warn('echelle-variable', `La largeur réelle des mailles varie de ±${(scaleVariation * 100).toFixed(1)} % sur l’emprise (latitude) ; une taille unique, celle du centre, est utilisée. Surfaces et pentes en sont affectées d’autant.`);
  if (crsKind === 'geographic')
    info('geographique', `CRS géographique : pas de ${fmtDeg(pixelX)} × ${fmtDeg(pixelY)} convertis en ${pixelXm.toFixed(1)} × ${pixelYm.toFixed(1)} m à la latitude centrale (ellipsoïde WGS 84). Aucune distance métrique n’est appliquée directement aux degrés.`);

  if (pixelXm < 0.05 || pixelXm > 5000)
    warn('resolution', `Taille de pixel de ${pixelXm.toFixed(2)} m inhabituelle pour un MNT hydrologique.`);

  const name = (epsg !== null ? epsgName(epsg) : null) ?? (epsg !== null ? `EPSG:${epsg}` : citation || (crsKind === 'geographic' ? 'Géographique (non précisé)' : 'Projeté (non précisé)'));
  if (epsg === null && (modelType === 1 || modelType === 2))
    warn('crs-utilisateur', 'CRS défini par paramètres (sans code EPSG) : il est lu tel quel, sans vérification de cohérence avec un référentiel connu.');

  return {
    meta: {
      width: raw.width,
      height: raw.height,
      bands: raw.samplesPerPixel,
      dataType: dataTypeLabel(raw.sampleFormat, raw.bitsPerSample),
      compression: COMPRESSION[raw.compression] ?? `code ${raw.compression}`,
      layout: raw.tiled ? 'tuilé' : 'en bandes',
      fileBytes: raw.fileBytes,
      epsg,
      crsName: name,
      crsKind,
      horizontalUnit,
      horizontalToMetre,
      verticalUnit,
      verticalToMetre,
      originX,
      originY,
      pixelX,
      pixelY,
      pixelIsPoint,
      bbox,
      bboxLonLat,
      pixelXm,
      pixelYm,
      scaleVariation,
      noData: raw.gdalNoData,
    },
    issues,
  };
}

function fmtDeg(d: number) {
  const s = d * 3600;
  return s < 60 ? `${s.toFixed(2)}″` : `${d.toFixed(5)}°`;
}
