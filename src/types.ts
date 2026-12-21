export type ScreenType = 'map' | 'hypsometry' | 'landcover' | 'flood' | 'model' | 'reports';

export type StationType = 'limnigraph' | 'snotel' | 'runoff';
export type StationRole = 'outlet' | 'tributary' | 'headwater';
export type StationStatus = 'normal' | 'vigilance' | 'alerte';

export interface StationDefinition {
  id: string;
  name: string;
  type: StationType;
  role: StationRole;
}

export interface ZoneDefinition {
  kind: 'natura2000' | 'znieff' | 'trameBleue';
  label: string;
  code: string;
  name: string;
  /** Tous les zonages de cette version sont fictifs (démonstration). */
  status: 'Fictif';
}

/** Géoréférencement d'un MNT importé (unités du système de coordonnées). */
export interface DemGeoref {
  /** Code EPSG du système de coordonnées, s'il est déclaré dans le fichier */
  epsg: number | null;
  /** Libellé lisible (citation GeoTIFF ou description) */
  crsName: string;
  kind: 'projected' | 'geographic' | 'web-mercator';
  /** Unité des coordonnées horizontales du CRS : mètre, degré, pied international ou US */
  horizontalUnit: 'm' | '°' | 'ft' | 'ftUS';
  /** Coordonnées du coin haut-gauche de la grille d'analyse et pas en x, y (unités du CRS) */
  originX: number;
  originY: number;
  pixelX: number;
  pixelY: number;
}

/** Anomalie relevée à l'import d'un MNT (copie sérialisable). */
export interface ImportIssue {
  level: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

/** Traçabilité d'un MNT importé par l'utilisateur. */
export interface ImportedDemInfo {
  fileName: string;
  fileBytes: number;
  importedAt: string;
  /** Source et licence déclarées par l'utilisateur (non vérifiées par le logiciel) */
  declaredSource: string;
  declaredLicence: string;
  crsName: string;
  epsg: number | null;
  crsKind: DemGeoref['kind'];
  /** Dimensions et pas du fichier source */
  sourceWidth: number;
  sourceHeight: number;
  sourcePixel: string;
  compression: string;
  dataType: string;
  /** Fenêtre lue [x0, y0, x1, y1) et agrégation */
  window: [number, number, number, number];
  fx: number;
  fy: number;
  verticalUnit: string;
  /** Facteur appliqué aux altitudes choisi par l'utilisateur (1 = mètres) */
  verticalScale: number;
  noData: number | null;
  noDataCells: number;
  issues: ImportIssue[];
  /** Exutoire : cellule de la grille d'analyse ; 'auto' = sortie la plus drainante */
  outlet: number | null;
  outletMode: 'auto' | 'user';
  /** Station hydrométrique sur laquelle l'exutoire a été placé (V5.2) */
  outletStation?: {
    provider: 'hubeau' | 'usgs';
    id: string;
    name: string;
    areaKm2: number | null;
    /** Recalage : guidé par la surface publiée, ou sur la cellule la plus drainante */
    snap: 'surface' | 'accumulation';
  };
  /** Coefficient de ruissellement retenu (hypothèse de l'utilisateur) */
  runoffC: number;
}

/** Paramètres de génération et de modélisation d'un bassin versant. */
export interface BasinDefinition {
  id: string;
  /** Origine du relief : procédural (V4, défaut) ou MNT importé (V5) */
  source?: 'synthetic' | 'imported';
  imported?: ImportedDemInfo;
  code: string;
  name: string;
  region: string;
  description: string;
  seed: number;
  minElevationM: number;
  maxElevationM: number;
  targetAreaKm2: number;
  /** Exposant appliqué à l'altitude relative : < 1 = bassin « jeune », > 1 = bassin érodé. */
  hypsoGamma: number;
  shape: { elongation: number; rotation: number; irregularity: number; outletX: number };
  /** Facteurs d'anthropisation (0-1) influençant l'occupation du sol. */
  urbanization: number;
  agriculture: number;
  /** Coefficients de Montana illustratifs pour T = 100 ans : i (mm/h) = a · t(h)^-b */
  montanaA100: number;
  montanaB: number;
  /** Débit de base à l'exutoire (m³/s) — paramètre de démonstration, non mesuré */
  baseflowM3s: number;
  manningN: number;
  channelWidthM: number;
  stations: StationDefinition[];
  zones: ZoneDefinition[];
}

export interface LandCoverClass {
  id: number;
  code: string;
  name: string;
  shortName: string;
  color: string;
  runoffCoefficient: number;
  description: string;
}

export type BaseLayer = 'relief' | 'slope' | 'landcover' | 'accumulation';

export interface LayerState {
  base: BaseLayer;
  contours: boolean;
  streams: boolean;
  flowDirections: boolean;
  zones: boolean;
  flood: boolean;
  stations: boolean;
  boundary: boolean;
  outside: boolean;
}

export interface ReportConfig {
  title: string;
  author: string;
  includeHydroStrahler: boolean;
  includeDemRelief: boolean;
  includeCorineLulc: boolean;
  includeEnvironmentalRamsar: boolean;
  includeFloodVulnerability: boolean;
  includeStations: boolean;
  pageOrientation: 'portrait' | 'landscape';
  resolutionDpi: 150 | 300;
  includeScaleRose: boolean;
  includeDynamicLegend: boolean;
  includeInventoryTables: boolean;
}

export interface SavedReport {
  id: string;
  basinId: string;
  createdAt: string;
  config: ReportConfig;
  /** Paramètres de modélisation figés au moment de la génération */
  streamThresholdKm2: number;
  floodReturnPeriod: number;
  /** Version du moteur ayant produit le rapport (absente pour les rapports antérieurs à la V4). */
  engineVersion?: string;
}

export interface StationReading {
  t: number; // timestamp ms
  discharge: number;
  gaugeHeight: number;
}

export interface StationLive {
  id: string;
  discharge: number;
  gaugeHeight: number;
  velocity: number;
  temperature: number;
  swe?: number;
  status: StationStatus;
  history: StationReading[];
}
