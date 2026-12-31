import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BASINS, DEFAULT_BASIN_ID, getBasinDefinition, isKnownBasin, listImportedBasins } from '../data/basins';
import { computeNetwork, StreamNetwork, TerrainModel } from '../lib/hydro';
import { getTerrain, km2ToCells, peekTerrain, setImportedTerrain } from '../lib/reportData';
import { buildHydrograph, floodExtent, FloodResult, Hydrograph, peakDischarge } from '../lib/flood';
import {
  BasinDefinition,
  ImportedDemInfo,
  LayerState,
  ReportConfig,
  SavedReport,
  ScreenType,
  StationLive,
} from '../types';
import { advanceTelemetry, initialTelemetry } from './telemetry';
import { ENGINE_VERSION } from '../data/provenance';
import {
  ensureImportedTerrain,
  removeImportedBasin,
  setImportedOutlet,
  updateImportedParams,
  type HydroParams,
} from '../lib/dem/importedBasins';
import { type FrenchBasinEntry } from '../data/frenchBasins';
import { loadFrenchBasinFromCatalog } from '../lib/dem/frenchLoader';

// ---------------------------------------------------------------------------
// Persistance locale
// ---------------------------------------------------------------------------
const STORAGE = {
  basin: 'hydrosphere.basin',
  layers: 'hydrosphere.layers',
  reports: 'hydrosphere.reports',
  threshold: 'hydrosphere.threshold',
};

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function loadArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const BASE_LAYERS = ['relief', 'slope', 'landcover', 'accumulation'] as const;

/** Valide un état de couches relu du stockage local (valeurs inconnues → valeurs par défaut). */
export function sanitizeLayers(raw: unknown): LayerState {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: LayerState = { ...DEFAULT_LAYERS };
  if (BASE_LAYERS.includes(src.base as LayerState['base'])) out.base = src.base as LayerState['base'];
  for (const k of ['contours', 'streams', 'flowDirections', 'zones', 'flood', 'stations', 'boundary', 'outside'] as const) {
    if (typeof src[k] === 'boolean') out[k] = src[k] as boolean;
  }
  return out;
}

export const STREAM_THRESHOLD_RANGE = { min: 1, max: 40, default: 8 } as const;

/** Seuil de genèse du réseau (km²) : borné, valeur par défaut si invalide. */
export function sanitizeThreshold(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return STREAM_THRESHOLD_RANGE.default;
  return Math.min(STREAM_THRESHOLD_RANGE.max, Math.max(STREAM_THRESHOLD_RANGE.min, n));
}

/** Rapports relus : on écarte les entrées corrompues ou rattachées à un bassin inconnu. */
export function sanitizeReports(raw: unknown): SavedReport[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((r): r is SavedReport => {
    if (!r || typeof r !== 'object') return false;
    const o = r as Record<string, unknown>;
    const cfg = o.config as Record<string, unknown> | undefined;
    return (
      typeof o.id === 'string' &&
      typeof o.basinId === 'string' &&
      isKnownBasin(o.basinId) &&
      typeof o.createdAt === 'string' &&
      !Number.isNaN(Date.parse(o.createdAt)) &&
      !!cfg &&
      typeof cfg.title === 'string' &&
      Number.isFinite(o.streamThresholdKm2 as number) &&
      [10, 30, 100].includes(o.floodReturnPeriod as number)
    );
  }).map((r) => ({ ...r, config: { ...DEFAULT_REPORT_CONFIG, ...r.config } }));
}

const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible : on ignore */
  }
};

export const DEFAULT_LAYERS: LayerState = {
  base: 'relief',
  contours: true,
  streams: true,
  flowDirections: false,
  zones: false,
  flood: false,
  stations: true,
  boundary: true,
  outside: true,
};

export const DEFAULT_REPORT_CONFIG: ReportConfig = {
  title: 'Diagnostic hydrologique du bassin versant',
  author: '',
  includeHydroStrahler: true,
  includeDemRelief: true,
  includeCorineLulc: true,
  includeEnvironmentalRamsar: false,
  includeFloodVulnerability: true,
  includeStations: true,
  pageOrientation: 'portrait',
  resolutionDpi: 300,
  includeScaleRose: true,
  includeDynamicLegend: true,
  includeInventoryTables: true,
};

// ---------------------------------------------------------------------------
// Cache des modèles de terrain : voir lib/reportData (réexporté ici)
// ---------------------------------------------------------------------------
export { getTerrain, km2ToCells };

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
export interface Toast {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

// ---------------------------------------------------------------------------
// Contexte global
// ---------------------------------------------------------------------------
export type MapTool = 'pan' | 'measure' | 'identify' | 'outlet';

interface AppStateValue {
  screen: ScreenType;
  setScreen: (s: ScreenType) => void;

  basinId: string;
  setBasinId: (id: string) => void;
  /** Bassins disponibles : démonstration (V4) puis MNT importés (V5) */
  basins: BasinDefinition[];
  /** Tâche longue en cours (chargement/analyse d'un MNT importé) */
  busy: { label: string; fraction: number } | null;
  /** Ajoute un bassin importé déjà analysé et le sélectionne */
  addImportedBasin: (def: BasinDefinition) => void;
  /** Charge (ou sélectionne s'il est déjà en cache) un bassin français réel du catalogue */
  loadFrenchBasin: (entry: FrenchBasinEntry) => Promise<void>;
  /** Exutoire d'un bassin importé : cellule de la grille, ou null pour l'exutoire automatique */
  changeOutlet: (cell: number | null, opt?: { snapRadiusCells?: number; station?: NonNullable<ImportedDemInfo['outletStation']> }) => Promise<void>;
  updateHydroParams: (p: HydroParams) => Promise<void>;
  deleteImportedBasin: (id: string) => Promise<void>;
  demImportOpen: boolean;
  setDemImportOpen: (v: boolean) => void;
  def: BasinDefinition;
  terrain: TerrainModel;
  network: StreamNetwork;
  streamThresholdKm2: number;
  setStreamThresholdKm2: (v: number) => void;

  layers: LayerState;
  setLayers: (fn: (l: LayerState) => LayerState) => void;
  mapTool: MapTool;
  setMapTool: (t: MapTool) => void;
  is3D: boolean;
  setIs3D: (v: boolean) => void;

  returnPeriod: number;
  setReturnPeriod: (T: number) => void;
  floodHour: number;
  setFloodHour: (h: number | ((h: number) => number)) => void;
  floodPlaying: boolean;
  setFloodPlaying: (v: boolean) => void;
  peak: ReturnType<typeof peakDischarge>;
  hydrograph: Hydrograph;
  flood: FloodResult;
  floodAtPeak: FloodResult;

  urbanDelta: number;
  setUrbanDelta: (v: number) => void;

  telemetry: StationLive[];
  selectedStationId: string | null;
  setSelectedStationId: (id: string | null) => void;

  reports: SavedReport[];
  saveReport: (config: ReportConfig) => SavedReport;
  deleteReport: (id: string) => void;
  viewedReport: SavedReport | null;
  setViewedReportId: (id: string | null) => void;
  reportBuilderOpen: boolean;
  setReportBuilderOpen: (v: boolean) => void;
  lastReportConfig: ReportConfig;

  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;

  toasts: Toast[];
  notify: (message: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState doit être utilisé dans <AppStateProvider>');
  return ctx;
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [screen, setScreen] = useState<ScreenType>('map');
  const [basinId, setBasinIdRaw] = useState<string>(() => {
    const stored = load<{ id: string }>(STORAGE.basin, { id: DEFAULT_BASIN_ID }).id;
    // Un bassin importé n'est retenu que si son MNT a été chargé au démarrage (main.tsx)
    if (!isKnownBasin(stored)) return DEFAULT_BASIN_ID;
    const d = getBasinDefinition(stored);
    return d.source === 'imported' && !peekTerrain(d.id) ? DEFAULT_BASIN_ID : stored;
  });
  // Révision du registre des bassins importés (exutoire, paramètres, ajout, suppression)
  const [registryRev, setRegistryRev] = useState(0);
  const def = useMemo(() => getBasinDefinition(basinId), [basinId, registryRev]);
  const basins = useMemo(() => [...BASINS, ...listImportedBasins()], [registryRev]);
  // Le cache ne garde qu'un MNT importé : si celui du bassin actif a été libéré
  // (ouverture d'un rapport d'un autre MNT), il est réinséré depuis l'état courant.
  const terrainRef = useRef<TerrainModel | null>(null);
  const terrain = useMemo(() => {
    const cached = peekTerrain(def.id);
    let t: TerrainModel;
    if (cached) t = cached;
    else if (def.source === 'imported' && terrainRef.current?.basinId === def.id) {
      t = { ...terrainRef.current, stats: { ...terrainRef.current.stats, compositeC: def.imported?.runoffC ?? terrainRef.current.stats.compositeC } };
      setImportedTerrain(def, t);
    } else t = getTerrain(def);
    terrainRef.current = t;
    return t;
  }, [def]);
  const [busy, setBusy] = useState<{ label: string; fraction: number } | null>(null);
  const [demImportOpen, setDemImportOpen] = useState(false);

  const [streamThresholdKm2, setStreamThresholdRaw] = useState<number>(() =>
    sanitizeThreshold(load<{ v: number }>(STORAGE.threshold, { v: STREAM_THRESHOLD_RANGE.default }).v),
  );
  const network = useMemo(
    () => computeNetwork(terrain, km2ToCells(terrain, streamThresholdKm2)),
    [terrain, streamThresholdKm2],
  );

  const [layers, setLayersRaw] = useState<LayerState>(() => sanitizeLayers(load(STORAGE.layers, DEFAULT_LAYERS)));
  const setLayers = useCallback((fn: (l: LayerState) => LayerState) => {
    setLayersRaw((prev) => {
      const next = fn(prev);
      save(STORAGE.layers, next);
      return next;
    });
  }, []);
  const [mapTool, setMapTool] = useState<MapTool>('identify');
  const [is3D, setIs3D] = useState(false);

  // Crue
  const [returnPeriod, setReturnPeriod] = useState(100);
  const peak = useMemo(
    () => peakDischarge(def, terrain, terrain.stats.compositeC, returnPeriod),
    [def, terrain, returnPeriod],
  );
  const hydrograph = useMemo(() => buildHydrograph(peak.q, def.baseflowM3s, peak.tc), [peak, def]);
  const [floodHour, setFloodHour] = useState(() => 0);
  const [floodPlaying, setFloodPlaying] = useState(false);
  useEffect(() => setFloodHour(Math.round(hydrograph.timeToPeakH * 2) / 2), [hydrograph.timeToPeakH]);
  const flood = useMemo(
    () => floodExtent(terrain, def, hydrograph.at(floodHour), def.baseflowM3s),
    [terrain, def, hydrograph, floodHour],
  );
  const floodAtPeak = useMemo(
    () => floodExtent(terrain, def, hydrograph.peak, def.baseflowM3s),
    [terrain, def, hydrograph],
  );
  useEffect(() => {
    if (!floodPlaying) return;
    const id = window.setInterval(() => {
      setFloodHour((h) => {
        const next = h + 0.5;
        if (next > hydrograph.durationH) {
          setFloodPlaying(false);
          return hydrograph.durationH;
        }
        return next;
      });
    }, 160);
    return () => window.clearInterval(id);
  }, [floodPlaying, hydrograph.durationH]);

  const [urbanDelta, setUrbanDelta] = useState(0);

  // Télémétrie
  const [telemetry, setTelemetry] = useState<StationLive[]>(() => initialTelemetry(def, terrain));
  const telemetryBasin = useRef(def.id);
  useEffect(() => {
    if (telemetryBasin.current !== def.id) {
      telemetryBasin.current = def.id;
      setTelemetry(initialTelemetry(def, terrain));
    }
    const id = window.setInterval(() => setTelemetry((cur) => advanceTelemetry(def, terrain, cur)), 5000);
    return () => window.clearInterval(id);
  }, [def, terrain]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const notify = useCallback(
    (message: string, tone: Toast['tone'] = 'success') => {
      const id = ++toastId.current;
      setToasts((t) => [...t.slice(-3), { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), 3800);
    },
    [dismissToast],
  );

  const applyBasin = useCallback(
    (id: string, message: string) => {
      setBasinIdRaw(id);
      save(STORAGE.basin, { id });
      setUrbanDelta(0);
      setFloodPlaying(false);
      setSelectedStationId(null);
      notify(message, 'info');
    },
    [notify],
  );

  const setBasinId = useCallback(
    (id: string) => {
      const d = getBasinDefinition(id);
      if (d.source !== 'imported' || peekTerrain(id)) {
        applyBasin(id, `Bassin « ${d.name} » chargé — chaîne hydrologique recalculée`);
        return;
      }
      setBusy({ label: `Analyse du MNT « ${d.name} »`, fraction: 0 });
      ensureImportedTerrain(d, (label, fraction) => setBusy({ label, fraction }))
        .then(() => applyBasin(id, `MNT « ${d.name} » analysé — chaîne hydrologique recalculée`))
        .catch((e: Error) => notify(`Chargement impossible : ${e.message}`, 'error'))
        .finally(() => setBusy(null));
    },
    [applyBasin, notify],
  );

  const addImportedBasin = useCallback(
    (d: BasinDefinition) => {
      setRegistryRev((r) => r + 1);
      applyBasin(d.id, `MNT « ${d.name} » importé et analysé`);
    },
    [applyBasin],
  );

  const loadFrenchBasin = useCallback(
    async (entry: FrenchBasinEntry) => {
      // Déjà présent dans le registre (IndexedDB) : simple sélection / analyse
      if (isKnownBasin(entry.id)) {
        setBasinId(entry.id);
        return;
      }
      setBusy({ label: `Chargement de ${entry.name}`, fraction: 0.05 });
      try {
        const { def: loaded, persisted } = await loadFrenchBasinFromCatalog(entry, (label, fraction) => setBusy({ label, fraction }));
        setRegistryRev((r) => r + 1);
        applyBasin(
          loaded.id,
          persisted
            ? `Bassin français « ${entry.name} » chargé (Copernicus GLO-90 · Hub’Eau ${entry.stationCode})`
            : `Bassin « ${entry.name} » chargé (non enregistré localement : stockage indisponible)`,
        );
      } catch (e) {
        notify(`Chargement impossible de « ${entry.name} » : ${(e as Error).message}`, 'error');
      } finally {
        setBusy(null);
      }
    },
    [applyBasin, notify, setBasinId],
  );

  const changeOutlet = useCallback(
    async (cell: number | null, opt?: { snapRadiusCells?: number; station?: NonNullable<ImportedDemInfo['outletStation']> }) => {
      if (def.source !== 'imported') return;
      setBusy({ label: 'Délimitation depuis le nouvel exutoire', fraction: 0 });
      try {
        const { terrain: t } = await setImportedOutlet(def, cell, (label, fraction) => setBusy({ label, fraction }), opt?.snapRadiusCells ?? 0, opt?.station);
        setRegistryRev((r) => r + 1);
        notify(
          cell === null
            ? `Exutoire automatique rétabli — ${t.stats.areaKm2.toFixed(1).replace('.', ',')} km²`
            : `Nouvel exutoire — bassin de ${t.stats.areaKm2.toFixed(1).replace('.', ',')} km²${t.edgeContactCells > 0 ? ' (touche le bord du MNT : peut être tronqué)' : ''}`,
          t.edgeContactCells > 0 ? 'warning' : 'success',
        );
      } catch (e) {
        notify(`Délimitation impossible : ${(e as Error).message}`, 'error');
      } finally {
        setBusy(null);
      }
    },
    [def, notify],
  );

  const updateHydroParams = useCallback(
    async (p: HydroParams) => {
      if (def.source !== 'imported') return;
      try {
        await updateImportedParams(def, p);
        setRegistryRev((r) => r + 1);
        notify('Paramètres hydrologiques enregistrés (hypothèses)', 'success');
      } catch (e) {
        notify(`Enregistrement impossible : ${(e as Error).message}`, 'error');
      }
    },
    [def, notify],
  );

  const deleteImportedBasin = useCallback(
    async (id: string) => {
      const name = getBasinDefinition(id).name;
      if (id === basinId) applyBasin(DEFAULT_BASIN_ID, `Bassin « ${getBasinDefinition(DEFAULT_BASIN_ID).name} » chargé`);
      try {
        await removeImportedBasin(id);
        setRegistryRev((r) => r + 1);
        setReports((list) => {
          const next = list.filter((r) => r.basinId !== id);
          save(STORAGE.reports, next);
          return next;
        });
        notify(`MNT « ${name} » supprimé du stockage local`, 'info');
      } catch (e) {
        notify(`Suppression impossible : ${(e as Error).message}`, 'error');
      }
    },
    [basinId, applyBasin, notify],
  );

  const setStreamThresholdKm2 = useCallback((v: number) => {
    const clean = sanitizeThreshold(v);
    setStreamThresholdRaw(clean);
    save(STORAGE.threshold, { v: clean });
  }, []);

  // Rapports
  const [reports, setReports] = useState<SavedReport[]>(() => sanitizeReports(loadArray<unknown>(STORAGE.reports)));
  const [viewedReportId, setViewedReportId] = useState<string | null>(null);
  const [reportBuilderOpen, setReportBuilderOpen] = useState(false);
  const [lastReportConfig, setLastReportConfig] = useState<ReportConfig>(DEFAULT_REPORT_CONFIG);
  const saveReport = useCallback(
    (config: ReportConfig) => {
      const report: SavedReport = {
        id: `rep-${Date.now().toString(36)}`,
        basinId: def.id,
        createdAt: new Date().toISOString(),
        config,
        streamThresholdKm2,
        floodReturnPeriod: returnPeriod,
        engineVersion: ENGINE_VERSION,
      };
      setLastReportConfig(config);
      setReports((list) => {
        const next = [report, ...list].slice(0, 50);
        save(STORAGE.reports, next);
        return next;
      });
      return report;
    },
    [def.id, streamThresholdKm2, returnPeriod],
  );
  const deleteReport = useCallback((id: string) => {
    setReports((list) => {
      const next = list.filter((r) => r.id !== id);
      save(STORAGE.reports, next);
      return next;
    });
  }, []);
  const viewedReport = reports.find((r) => r.id === viewedReportId) ?? null;

  const [paletteOpen, setPaletteOpen] = useState(false);

  const value: AppStateValue = {
    screen,
    setScreen,
    basinId,
    setBasinId,
    basins,
    busy,
    addImportedBasin,
    loadFrenchBasin,
    changeOutlet,
    updateHydroParams,
    deleteImportedBasin,
    demImportOpen,
    setDemImportOpen,
    def,
    terrain,
    network,
    streamThresholdKm2,
    setStreamThresholdKm2,
    layers,
    setLayers,
    mapTool,
    setMapTool,
    is3D,
    setIs3D,
    returnPeriod,
    setReturnPeriod,
    floodHour,
    setFloodHour,
    floodPlaying,
    setFloodPlaying,
    peak,
    hydrograph,
    flood,
    floodAtPeak,
    urbanDelta,
    setUrbanDelta,
    telemetry,
    selectedStationId,
    setSelectedStationId,
    reports,
    saveReport,
    deleteReport,
    viewedReport,
    setViewedReportId,
    reportBuilderOpen,
    setReportBuilderOpen,
    lastReportConfig,
    paletteOpen,
    setPaletteOpen,
    toasts,
    notify,
    dismissToast,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}
