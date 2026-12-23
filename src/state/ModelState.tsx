/**
 * État du modèle pluie–débit (GR4J) du bassin actif : forçages (pluie, ETP),
 * paramètres, période et dernière simulation. Forçages et configuration sont
 * conservés localement (IndexedDB, magasin `models`) ; la simulation, rapide,
 * est recalculée à la demande et n'est pas stockée.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAppState } from './AppState';
import { useObs } from './ObsState';
import { loadSeries } from '../lib/obs/cache';
import type { ObsSeries } from '../lib/obs/types';
import { alignSeries, AlignedPairs, annualPeaks, computeMetrics, MetricsResult, PeakComparison, seasonalBenchmarkNse, volumesAndRegime } from '../lib/models/metrics';
import { calibrateGr4j, CalibrationMethod, CalibrationResult, Objective, splitPeriod } from '../lib/models/calibration';
import { sensitivityGr4j, SensitivityResult } from '../lib/models/sensitivity';
import { cellToLonLat } from '../lib/dem/georef';
import { idbAvailable, run } from '../lib/dem/store';
import { Forcing, ForcingError, parseForcingCsv, syntheticForcing } from '../lib/models/forcing';
import { Gr4jError, GR4J_MEDIAN_PARAMS, Gr4jParams } from '../lib/models/gr4j';
import { Gr4jSimulation, simulateGr4j, SimulationError, SnowConfig } from '../lib/models/simulation';
import { CEMANEIGE_DEFAULT_PARAMS, CemaNeigeError, CemaNeigeParams, hypsoFromElevations } from '../lib/models/cemaneige';
import {
  compareScenarios,
  createScenario,
  duplicateScenario,
  forcingFingerprint,
  Gr4jScenario,
  MAX_COMPARED,
  MAX_SCENARIOS,
  sanitizeScenarios,
  ScenarioError,
  ScenarioOutcome,
} from '../lib/models/scenarios';

export interface ModelConfig {
  params: Gr4jParams;
  warmupDays: number;
  s0Ratio: number;
  r0Ratio: number;
  start: string | null;
  end: string | null;
  /** Latitude saisie (bassins sans géoréférencement), pour l'ETP d'Oudin */
  latitudeDeg: number | null;
  /** Surface de conversion mm/j → m³/s : délimitée sur le MNT ou publiée pour la station à l'exutoire */
  areaSource: 'mnt' | 'publiee';
  objective: Objective;
  /** Méthode de calage (V6.5) : locale (défaut) ou globale SCE-UA */
  calibrationMethod: CalibrationMethod;
  /** Module neige CemaNeige (V6.4) : désactivé par défaut */
  snow: ModelSnowSettings;
}

export interface ModelSnowSettings {
  enabled: boolean;
  params: CemaNeigeParams;
  /** Nombre de bandes d'altitude (1 à 10), découpées sur la courbe hypsométrique du bassin */
  nLayers: number;
  /** Altitude des données de pluie et de température (m) ; null = altitude médiane du bassin */
  zInputs: number | null;
}

export const DEFAULT_SNOW_SETTINGS: ModelSnowSettings = { enabled: false, params: { ...CEMANEIGE_DEFAULT_PARAMS }, nLayers: 5, zInputs: null };

export interface Comparison {
  station: { provider: string; id: string; name: string };
  pairs: AlignedPairs;
  metrics: MetricsResult;
  benchmarkNse: number | null;
  peaks: PeakComparison[];
  volumes: ReturnType<typeof volumesAndRegime>;
}

export interface CalibrationOutcome {
  calibration: CalibrationResult;
  control: { start: string; end: string; metrics: MetricsResult; benchmarkNse: number | null };
  areaKm2: number;
}

interface ModelRecord {
  key: string;
  basinId: string;
  forcing: Forcing | null;
  config: ModelConfig;
  /** Scénarios nommés (V5.6), ajoutés au même enregistrement */
  scenarios?: Gr4jScenario[];
}

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  params: { ...GR4J_MEDIAN_PARAMS },
  warmupDays: 365,
  s0Ratio: 0.3,
  r0Ratio: 0.5,
  start: null,
  end: null,
  latitudeDeg: null,
  areaSource: 'mnt',
  objective: 'kge',
  calibrationMethod: 'locale',
  snow: DEFAULT_SNOW_SETTINGS,
};

interface ModelCtx {
  forcing: Forcing | null;
  config: ModelConfig;
  setConfig: (c: Partial<ModelConfig>) => void;
  setParams: (p: Partial<Gr4jParams>) => void;
  setSnow: (s: Partial<Omit<ModelSnowSettings, 'params'>> & { params?: Partial<CemaNeigeParams> }) => void;
  /** Courbe hypsométrique du bassin délimité (101 altitudes), pour les bandes du module neige */
  hypso: { values: number[]; origin: 'mnt-importe' | 'relief-synthetique' } | null;
  /** Latitude du bassin : exutoire du MNT importé, sinon saisie */
  latitude: { value: number | null; origin: 'mnt' | 'saisie' | null };
  areaKm2: number;
  importCsv: (file: File) => Promise<void>;
  loadSynthetic: () => void;
  clearForcing: () => void;
  simulate: () => void;
  simulation: Gr4jSimulation | null;
  error: string | null;
  /** Période simulable par défaut : la plus longue sans lacune */
  completePeriods: { start: string; end: string; days: number }[];
  /** Surface publiée de la station à l'exutoire, si elle existe */
  publishedAreaKm2: number | null;
  /** Chronique observée de la station à l'exutoire (cache local) */
  observed: ObsSeries | null;
  comparison: Comparison | null;
  calibrate: () => void;
  calibrating: boolean;
  calibration: CalibrationOutcome | null;
  applyCalibration: () => void;
  analyseSensitivity: () => void;
  sensitivity: SensitivityResult | null;
  /** Empreinte du forçage courant (compatibilité des scénarios) */
  forcingFingerprint: string | null;
  scenarios: Gr4jScenario[];
  saveScenario: (s: {
    name: string;
    note: string;
    pFactor: number;
    eFactor: number;
    origin?: Gr4jScenario['origin'];
    params?: Gr4jParams;
    snowParams?: CemaNeigeParams;
  }) => boolean;
  duplicateScenario: (id: string) => void;
  removeScenario: (id: string) => void;
  loadScenario: (id: string) => void;
  comparedIds: string[];
  toggleCompared: (id: string) => void;
  scenarioOutcomes: ScenarioOutcome[];
}

const Ctx = createContext<ModelCtx | null>(null);
const key = (id: string) => `model|${id}`;

async function loadRecord(id: string): Promise<ModelRecord | undefined> {
  if (!idbAvailable()) return undefined;
  try {
    return await run<ModelRecord>(['models'], 'readonly', (t) => t.objectStore('models').get(key(id)) as IDBRequest<ModelRecord>);
  } catch {
    return undefined;
  }
}

async function saveRecord(r: ModelRecord) {
  if (!idbAvailable()) return;
  try {
    await run(['models'], 'readwrite', (t) => {
      t.objectStore('models').put(r);
    });
  } catch {
    /* quota ou navigation privée : la session continue sans persistance */
  }
}

/** Périodes complètes (sans lacune de P ni de E), de la plus longue à la plus courte. */
export function completePeriods(f: Forcing) {
  const out: { start: string; end: string; days: number }[] = [];
  let s = -1;
  for (let i = 0; i <= f.dates.length; i++) {
    const ok = i < f.dates.length && f.p[i] !== null && f.e[i] !== null;
    if (ok && s < 0) s = i;
    if (!ok && s >= 0) {
      out.push({ start: f.dates[s], end: f.dates[i - 1], days: i - s });
      s = -1;
    }
  }
  return out.sort((a, b) => b.days - a.days);
}

/** Période proposée : la plus longue période complète, après un an de mise en route si possible. */
function defaultRange(f: Forcing, warmup: number) {
  const best = completePeriods(f)[0];
  if (!best) return { start: null, end: null };
  const i0 = f.dates.indexOf(best.start);
  const i1 = f.dates.indexOf(best.end);
  const s = i1 - i0 + 1 > warmup + 30 ? i0 + warmup : i0;
  return { start: f.dates[s], end: best.end };
}

export function ModelStateProvider({ children }: { children: React.ReactNode }) {
  const { def, terrain, notify } = useAppState();
  const obsCtx = useObs();
  const outletSt = def.imported?.outletStation ?? null;
  const [observed, setObserved] = useState<ObsSeries | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [calibration, setCalibration] = useState<CalibrationOutcome | null>(null);
  const [sensitivity, setSensitivity] = useState<SensitivityResult | null>(null);
  const obsSeriesKey = obsCtx.series ? `${obsCtx.series.series.stationId}|${obsCtx.series.series.start}|${obsCtx.series.series.end}|${obsCtx.series.series.provenance.retrievedAt}` : '';

  // Chronique de la station à l'exutoire, relue dans le cache à chaque téléchargement
  useEffect(() => {
    let alive = true;
    if (!outletSt) {
      setObserved(null);
      return;
    }
    loadSeries(outletSt.provider, outletSt.id).then((s) => {
      if (alive) setObserved(s ?? null);
    });
    return () => {
      alive = false;
    };
  }, [outletSt?.provider, outletSt?.id, obsSeriesKey]);
  const [forcing, setForcing] = useState<Forcing | null>(null);
  const [config, setConfigState] = useState<ModelConfig>(DEFAULT_MODEL_CONFIG);
  const [simulation, setSimulation] = useState<Gr4jSimulation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<Gr4jScenario[]>([]);
  const [comparedIds, setComparedIds] = useState<string[]>([]);

  // Lecture du stockage local à chaque changement de bassin
  useEffect(() => {
    let alive = true;
    setSimulation(null);
    setError(null);
    setLoadedFor(null);
    setCalibration(null);
    setSensitivity(null);
    loadRecord(def.id).then((r) => {
      if (!alive) return;
      setForcing(r?.forcing ?? null);
      setConfigState(r?.config ? { ...DEFAULT_MODEL_CONFIG, ...r.config, snow: { ...DEFAULT_SNOW_SETTINGS, ...r.config.snow } } : DEFAULT_MODEL_CONFIG);
      setScenarios(sanitizeScenarios(r?.scenarios));
      setComparedIds([]);
      setLoadedFor(def.id);
    });
    return () => {
      alive = false;
    };
  }, [def.id]);

  // Écriture après chaque modification (une fois l'enregistrement du bassin lu)
  useEffect(() => {
    if (loadedFor !== def.id) return;
    void saveRecord({ key: key(def.id), basinId: def.id, forcing, config, scenarios });
  }, [forcing, config, scenarios, loadedFor, def.id]);

  const latitude = useMemo<ModelCtx['latitude']>(() => {
    const g = terrain.georef;
    if (g) {
      const ll = cellToLonLat(g, terrain.outlet % terrain.grid.w, Math.floor(terrain.outlet / terrain.grid.w));
      if (ll) return { value: ll[1], origin: 'mnt' };
    }
    return config.latitudeDeg !== null ? { value: config.latitudeDeg, origin: 'saisie' } : { value: null, origin: null };
  }, [terrain.georef, terrain.outlet, terrain.grid.w, config.latitudeDeg]);

  const setConfig = useCallback((c: Partial<ModelConfig>) => {
    setConfigState((o) => ({ ...o, ...c }));
    setSimulation(null);
    setSensitivity(null);
    if (c.start !== undefined || c.end !== undefined || c.areaSource !== undefined || c.objective !== undefined || c.calibrationMethod !== undefined || c.warmupDays !== undefined) setCalibration(null);
  }, []);
  const setParams = useCallback((p: Partial<Gr4jParams>) => {
    setConfigState((o) => ({ ...o, params: { ...o.params, ...p } }));
    setSimulation(null);
    setSensitivity(null);
  }, []);
  const setSnow = useCallback<ModelCtx['setSnow']>((s) => {
    setConfigState((o) => ({ ...o, snow: { ...o.snow, ...s, params: { ...o.snow.params, ...(s.params ?? {}) } } }));
    setSimulation(null);
    setSensitivity(null);
    // Activer ou désactiver la neige, ou changer les bandes, change le modèle calé
    if (s.enabled !== undefined || s.nLayers !== undefined || s.zInputs !== undefined) setCalibration(null);
  }, []);
  // Courbe hypsométrique des cellules du bassin délimité (MNT importé, ou relief synthétique des bassins de démonstration)
  const hypso = useMemo<ModelCtx['hypso']>(() => {
    const z: number[] = [];
    for (let i = 0; i < terrain.mask.length; i++) if (terrain.mask[i] && Number.isFinite(terrain.elev[i])) z.push(terrain.elev[i]);
    if (z.length < 2) return null;
    return { values: hypsoFromElevations(z), origin: def.imported ? 'mnt-importe' : 'relief-synthetique' };
  }, [terrain.mask, terrain.elev, def.imported]);
  const snowConfig = useMemo<SnowConfig | undefined>(
    () => (config.snow.enabled ? { params: config.snow.params, hypso: hypso?.values ?? null, nLayers: config.snow.nLayers, zInputs: config.snow.zInputs } : undefined),
    [config.snow, hypso],
  );
  const publishedAreaKm2 = outletSt?.areaKm2 ?? null;
  const areaKm2 = config.areaSource === 'publiee' && publishedAreaKm2 ? publishedAreaKm2 : terrain.stats.areaKm2;
  const obsDated = useMemo(
    () => (observed ? { dates: observed.points.map((p) => p.date), values: observed.points.map((p) => p.q) } : null),
    [observed],
  );

  const adopt = useCallback(
    (f: Forcing) => {
      setForcing(f);
      setSimulation(null);
      setError(null);
      setCalibration(null);
      setSensitivity(null);
      setConfigState((o) => ({ ...o, ...defaultRange(f, o.warmupDays) }));
    },
    [],
  );

  const importCsv = useCallback(
    async (file: File) => {
      try {
        if (file.size > 20 * 1024 * 1024) throw new ForcingError('Fichier de plus de 20 Mo : refusé.');
        const text = await file.text();
        const f = parseForcingCsv(text, { name: file.name, latitudeDeg: latitude.value ?? undefined });
        adopt(f);
        notify(`Forçages importés : ${f.counts.days} jours${f.counts.missingP + f.counts.missingE ? ', lacunes présentes' : ', sans lacune'}`, f.counts.missingP + f.counts.missingE ? 'warning' : 'success');
      } catch (e) {
        setError(e instanceof ForcingError ? e.message : `Lecture impossible : ${(e as Error).message}`);
      }
    },
    [adopt, latitude.value, notify],
  );

  const loadSynthetic = useCallback(() => {
    if (latitude.value === null) {
      setError('Latitude du bassin inconnue : la saisir pour calculer l’ETP du forçage de démonstration.');
      return;
    }
    adopt(syntheticForcing(latitude.value));
  }, [adopt, latitude.value]);

  const clearForcing = useCallback(() => {
    setForcing(null);
    setSimulation(null);
    setError(null);
    setCalibration(null);
    setSensitivity(null);
    setConfigState((o) => ({ ...o, start: null, end: null }));
  }, []);

  const simulate = useCallback(() => {
    if (!forcing || !config.start || !config.end) {
      setError('Forçages ou période manquants.');
      return;
    }
    try {
      const s = simulateGr4j(forcing, {
        params: config.params,
        areaKm2,
        start: config.start,
        end: config.end,
        warmupDays: config.warmupDays,
        s0Ratio: config.s0Ratio,
        r0Ratio: config.r0Ratio,
        snow: snowConfig,
      });
      setSimulation(s);
      setError(null);
    } catch (e) {
      if (e instanceof SimulationError || e instanceof Gr4jError || e instanceof CemaNeigeError) setError(e.message);
      else throw e;
    }
  }, [forcing, config, areaKm2, snowConfig]);

  const comparison = useMemo<Comparison | null>(() => {
    if (!simulation || !observed || !obsDated || !outletSt) return null;
    const pairs = alignSeries({ dates: simulation.dates, values: simulation.qM3s }, obsDated);
    const metrics = computeMetrics(pairs);
    return {
      station: { provider: outletSt.provider, id: outletSt.id, name: outletSt.name },
      pairs,
      metrics,
      benchmarkNse: metrics.ok ? seasonalBenchmarkNse(pairs) : null,
      peaks: annualPeaks(pairs),
      volumes: volumesAndRegime(pairs),
    };
  }, [simulation, observed, obsDated, outletSt]);

  const calibrate = useCallback(() => {
    if (!forcing || !obsDated || !config.start || !config.end) {
      setError('Calage impossible : forçages, période ou débit observé manquants.');
      return;
    }
    const split = splitPeriod(forcing.dates, config.start, config.end);
    if (!split) {
      setError('Période trop courte pour être partagée en calage et contrôle.');
      return;
    }
    setCalibrating(true);
    setError(null);
    // Laisse l'interface afficher l'état « calage en cours » avant le calcul (≈ 1 s en local, quelques secondes en SCE-UA)
    window.setTimeout(() => {
      try {
        const base = { areaKm2, warmupDays: config.warmupDays, s0Ratio: config.s0Ratio, r0Ratio: config.r0Ratio };
        const cal = calibrateGr4j(forcing, obsDated, { ...base, ...split.calibration, objective: config.objective, method: config.calibrationMethod, snow: snowConfig });
        const ctrl = simulateGr4j(forcing, {
          ...base,
          params: cal.params,
          ...split.control,
          snow: snowConfig && cal.snowParams ? { ...snowConfig, params: cal.snowParams } : undefined,
        });
        const pairs = alignSeries({ dates: ctrl.dates, values: ctrl.qM3s }, obsDated);
        const metrics = computeMetrics(pairs);
        setCalibration({
          calibration: cal,
          control: { ...split.control, metrics, benchmarkNse: metrics.ok ? seasonalBenchmarkNse(pairs) : null },
          areaKm2,
        });
      } catch (e) {
        if (e instanceof SimulationError || e instanceof Gr4jError || e instanceof CemaNeigeError) setError(e.message);
        else setError(`Calage interrompu : ${(e as Error).message}`);
      } finally {
        setCalibrating(false);
      }
    }, 30);
  }, [forcing, obsDated, config, areaKm2, snowConfig]);

  const applyCalibration = useCallback(() => {
    if (!calibration) return;
    const sp = calibration.calibration.snowParams;
    setConfigState((o) => ({ ...o, params: { ...calibration.calibration.params }, snow: sp ? { ...o.snow, params: { ...sp } } : o.snow }));
    setSimulation(null);
    setSensitivity(null);
    notify('Paramètres calés appliqués : relancer la simulation', 'info');
  }, [calibration, notify]);

  const analyseSensitivity = useCallback(() => {
    if (!forcing || !config.start || !config.end) return;
    try {
      setSensitivity(
        sensitivityGr4j(
          forcing,
          { params: config.params, areaKm2, start: config.start, end: config.end, warmupDays: config.warmupDays, s0Ratio: config.s0Ratio, r0Ratio: config.r0Ratio, snow: snowConfig },
          obsDated,
        ),
      );
      setError(null);
    } catch (e) {
      if (e instanceof SimulationError || e instanceof Gr4jError || e instanceof CemaNeigeError) setError(e.message);
      else throw e;
    }
  }, [forcing, config, areaKm2, obsDated, snowConfig]);

  const periods = useMemo(() => (forcing ? completePeriods(forcing) : []), [forcing]);
  const fingerprint = useMemo(() => (forcing ? forcingFingerprint(forcing) : null), [forcing]);

  const saveScenario = useCallback<ModelCtx['saveScenario']>(
    ({ name, note, pFactor, eFactor, origin = 'saisi', params, snowParams }) => {
      if (!forcing || !fingerprint || !config.start || !config.end) {
        setError('Scénario impossible : forçages ou période manquants.');
        return false;
      }
      if (scenarios.length >= MAX_SCENARIOS) {
        setError(`${MAX_SCENARIOS} scénarios au plus par bassin : en supprimer un.`);
        return false;
      }
      if (scenarios.some((x) => x.name === name.trim())) {
        setError(`Un scénario « ${name.trim()} » existe déjà.`);
        return false;
      }
      try {
        const sc = createScenario(
          forcing,
          {
            name,
            note: note.trim(),
            origin,
            config: {
              params: params ?? config.params,
              areaKm2,
              areaSource: config.areaSource,
              start: config.start,
              end: config.end,
              warmupDays: config.warmupDays,
              s0Ratio: config.s0Ratio,
              r0Ratio: config.r0Ratio,
              ...(snowConfig ? { snow: { ...snowConfig, params: { ...(snowParams ?? snowConfig.params) } } } : {}),
            },
            inputs: { pFactor, eFactor },
          },
          fingerprint,
        );
        setScenarios((l) => [...l, sc]);
        setError(null);
        notify(`Scénario « ${sc.name} » enregistré`, 'success');
        return true;
      } catch (e) {
        if (e instanceof ScenarioError) {
          setError(e.message);
          return false;
        }
        throw e;
      }
    },
    [forcing, fingerprint, config, areaKm2, scenarios, notify, snowConfig],
  );
  const duplicate = useCallback((id: string) => {
    setScenarios((l) => {
      const s = l.find((x) => x.id === id);
      if (!s || l.length >= MAX_SCENARIOS) return l;
      return [...l, duplicateScenario(s, l.map((x) => x.name))];
    });
  }, []);
  const removeScenario = useCallback((id: string) => {
    setScenarios((l) => l.filter((x) => x.id !== id));
    setComparedIds((l) => l.filter((x) => x !== id));
  }, []);
  const loadScenario = useCallback(
    (id: string) => {
      const s = scenarios.find((x) => x.id === id);
      if (!s) return;
      const { params, start, end, warmupDays, s0Ratio, r0Ratio, areaSource, snow } = s.config;
      setConfigState((o) => ({
        ...o,
        params: { ...params },
        start,
        end,
        warmupDays,
        s0Ratio,
        r0Ratio,
        areaSource,
        snow: snow ? { enabled: true, params: { ...snow.params }, nLayers: snow.nLayers ?? 5, zInputs: snow.zInputs ?? null } : { ...o.snow, enabled: false },
      }));
      setSimulation(null);
      setSensitivity(null);
      setCalibration(null);
      notify(
        s.inputs.pFactor !== 1 || s.inputs.eFactor !== 1
          ? `Configuration de « ${s.name} » chargée ; ses facteurs pluie / ETP ne s’appliquent qu’en comparaison de scénarios`
          : `Configuration de « ${s.name} » chargée : relancer la simulation`,
        'info',
      );
    },
    [scenarios, notify],
  );
  const toggleCompared = useCallback((id: string) => {
    setComparedIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= MAX_COMPARED ? l : [...l, id]));
  }, []);
  const scenarioOutcomes = useMemo(() => {
    if (!forcing || comparedIds.length === 0) return [];
    const list = comparedIds.map((id) => scenarios.find((x) => x.id === id)).filter((x): x is Gr4jScenario => !!x);
    return compareScenarios(forcing, list, obsDated);
  }, [forcing, comparedIds, scenarios, obsDated]);

  const value: ModelCtx = {
    forcing,
    config,
    setConfig,
    setParams,
    setSnow,
    hypso,
    latitude,
    areaKm2,
    importCsv,
    loadSynthetic,
    clearForcing,
    simulate,
    simulation,
    error,
    completePeriods: periods,
    publishedAreaKm2,
    observed,
    comparison,
    calibrate,
    calibrating,
    calibration,
    applyCalibration,
    analyseSensitivity,
    sensitivity,
    forcingFingerprint: fingerprint,
    scenarios,
    saveScenario,
    duplicateScenario: duplicate,
    removeScenario,
    loadScenario,
    comparedIds,
    toggleCompared,
    scenarioOutcomes,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useModel() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useModel hors de ModelStateProvider');
  return c;
}

