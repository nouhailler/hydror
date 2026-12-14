import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BASINS, DEFAULT_BASIN_ID, getBasinDefinition } from '../data/basins';
import { buildTerrain, computeNetwork, StreamNetwork, TerrainModel } from '../lib/hydro';
import { buildHydrograph, floodExtent, FloodResult, Hydrograph, peakDischarge } from '../lib/flood';
import {
  BasinDefinition,
  LayerState,
  ReportConfig,
  SavedReport,
  ScreenType,
  StationLive,
} from '../types';
import { advanceTelemetry, initialTelemetry } from './telemetry';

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
// Cache des modèles de terrain (calcul ~100 ms par bassin)
// ---------------------------------------------------------------------------
const terrainCache = new Map<string, TerrainModel>();
export function getTerrain(def: BasinDefinition) {
  let t = terrainCache.get(def.id);
  if (!t) {
    t = buildTerrain(def);
    terrainCache.set(def.id, t);
  }
  return t;
}

export const km2ToCells = (t: TerrainModel, km2: number) => Math.max(4, Math.round(km2 / t.cellAreaKm2));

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
export type MapTool = 'pan' | 'measure' | 'identify';

interface AppStateValue {
  screen: ScreenType;
  setScreen: (s: ScreenType) => void;

  basinId: string;
  setBasinId: (id: string) => void;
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
    return BASINS.some((b) => b.id === stored) ? stored : DEFAULT_BASIN_ID;
  });
  const def = getBasinDefinition(basinId);
  const terrain = useMemo(() => getTerrain(def), [def]);

  const [streamThresholdKm2, setStreamThresholdRaw] = useState<number>(
    () => load<{ v: number }>(STORAGE.threshold, { v: 8 }).v,
  );
  const network = useMemo(
    () => computeNetwork(terrain, km2ToCells(terrain, streamThresholdKm2)),
    [terrain, streamThresholdKm2],
  );

  const [layers, setLayersRaw] = useState<LayerState>(() => load(STORAGE.layers, DEFAULT_LAYERS));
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

  const setBasinId = useCallback(
    (id: string) => {
      setBasinIdRaw(id);
      save(STORAGE.basin, { id });
      setUrbanDelta(0);
      setFloodPlaying(false);
      setSelectedStationId(null);
      notify(`Bassin « ${getBasinDefinition(id).name} » chargé — chaîne hydrologique recalculée`, 'info');
    },
    [notify],
  );

  const setStreamThresholdKm2 = useCallback((v: number) => {
    setStreamThresholdRaw(v);
    save(STORAGE.threshold, { v });
  }, []);

  // Rapports
  const [reports, setReports] = useState<SavedReport[]>(() => loadArray<SavedReport>(STORAGE.reports));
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
