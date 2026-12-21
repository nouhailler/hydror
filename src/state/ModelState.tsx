/**
 * État du modèle pluie–débit (GR4J) du bassin actif : forçages (pluie, ETP),
 * paramètres, période et dernière simulation. Forçages et configuration sont
 * conservés localement (IndexedDB, magasin `models`) ; la simulation, rapide,
 * est recalculée à la demande et n'est pas stockée.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAppState } from './AppState';
import { cellToLonLat } from '../lib/dem/georef';
import { idbAvailable, run } from '../lib/dem/store';
import { Forcing, ForcingError, parseForcingCsv, syntheticForcing } from '../lib/models/forcing';
import { Gr4jError, GR4J_MEDIAN_PARAMS, Gr4jParams } from '../lib/models/gr4j';
import { Gr4jSimulation, simulateGr4j, SimulationError } from '../lib/models/simulation';

export interface ModelConfig {
  params: Gr4jParams;
  warmupDays: number;
  s0Ratio: number;
  r0Ratio: number;
  start: string | null;
  end: string | null;
  /** Latitude saisie (bassins sans géoréférencement), pour l'ETP d'Oudin */
  latitudeDeg: number | null;
}

interface ModelRecord {
  key: string;
  basinId: string;
  forcing: Forcing | null;
  config: ModelConfig;
}

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  params: { ...GR4J_MEDIAN_PARAMS },
  warmupDays: 365,
  s0Ratio: 0.3,
  r0Ratio: 0.5,
  start: null,
  end: null,
  latitudeDeg: null,
};

interface ModelCtx {
  forcing: Forcing | null;
  config: ModelConfig;
  setConfig: (c: Partial<ModelConfig>) => void;
  setParams: (p: Partial<Gr4jParams>) => void;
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
  const [forcing, setForcing] = useState<Forcing | null>(null);
  const [config, setConfigState] = useState<ModelConfig>(DEFAULT_MODEL_CONFIG);
  const [simulation, setSimulation] = useState<Gr4jSimulation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  // Lecture du stockage local à chaque changement de bassin
  useEffect(() => {
    let alive = true;
    setSimulation(null);
    setError(null);
    setLoadedFor(null);
    loadRecord(def.id).then((r) => {
      if (!alive) return;
      setForcing(r?.forcing ?? null);
      setConfigState(r?.config ? { ...DEFAULT_MODEL_CONFIG, ...r.config } : DEFAULT_MODEL_CONFIG);
      setLoadedFor(def.id);
    });
    return () => {
      alive = false;
    };
  }, [def.id]);

  // Écriture après chaque modification (une fois l'enregistrement du bassin lu)
  useEffect(() => {
    if (loadedFor !== def.id) return;
    void saveRecord({ key: key(def.id), basinId: def.id, forcing, config });
  }, [forcing, config, loadedFor, def.id]);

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
  }, []);
  const setParams = useCallback((p: Partial<Gr4jParams>) => {
    setConfigState((o) => ({ ...o, params: { ...o.params, ...p } }));
    setSimulation(null);
  }, []);

  const adopt = useCallback(
    (f: Forcing) => {
      setForcing(f);
      setSimulation(null);
      setError(null);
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
        areaKm2: terrain.stats.areaKm2,
        start: config.start,
        end: config.end,
        warmupDays: config.warmupDays,
        s0Ratio: config.s0Ratio,
        r0Ratio: config.r0Ratio,
      });
      setSimulation(s);
      setError(null);
    } catch (e) {
      if (e instanceof SimulationError || e instanceof Gr4jError) setError(e.message);
      else throw e;
    }
  }, [forcing, config, terrain.stats.areaKm2]);

  const periods = useMemo(() => (forcing ? completePeriods(forcing) : []), [forcing]);

  const value: ModelCtx = {
    forcing,
    config,
    setConfig,
    setParams,
    latitude,
    areaKm2: terrain.stats.areaKm2,
    importCsv,
    loadSynthetic,
    clearForcing,
    simulate,
    simulation,
    error,
    completePeriods: periods,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useModel() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useModel hors de ModelStateProvider');
  return c;
}

