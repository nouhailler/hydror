export type ScreenType = 'map' | 'hypsometry' | 'landcover' | 'flood' | 'reports';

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

/** Paramètres de génération et de modélisation d'un bassin versant. */
export interface BasinDefinition {
  id: string;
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
