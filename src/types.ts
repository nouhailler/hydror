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
  status: 'Actif' | 'Inventorié' | 'Prioritaire';
}

/** Paramètres de génération et de modélisation d'un bassin versant. */
export interface BasinDefinition {
  id: string;
  code: string;
  name: string;
  hucCode: string;
  region: string;
  description: string;
  seed: number;
  minElevationM: number;
  maxElevationM: number;
  targetAreaKm2: number;
  centerLat: number;
  centerLon: number;
  projection: string;
  demResolution: string;
  /** Exposant appliqué à l'altitude relative : < 1 = bassin « jeune », > 1 = bassin érodé. */
  hypsoGamma: number;
  shape: { elongation: number; rotation: number; irregularity: number; outletX: number };
  /** Facteurs d'anthropisation (0-1) influençant l'occupation du sol. */
  urbanization: number;
  agriculture: number;
  /** Coefficients de Montana pour T = 100 ans : i (mm/h) = a · t(h)^-b */
  montanaA100: number;
  montanaB: number;
  /** Débit d'étiage de référence (Q90) à l'exutoire, m³/s */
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
