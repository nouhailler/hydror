/**
 * Stations hydrométriques observées (Hub'Eau, USGS) du MNT importé actif :
 * recherche dans l'emprise du MNT, placement sur la grille, chroniques de
 * débit journalier, cache local et fonctionnement hors ligne.
 *
 * Aucun appel réseau n'est fait sans action de l'utilisateur : à l'ouverture,
 * seul le cache local est lu.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAppState } from './AppState';
import { gridBoundsLonLat, lonLatToCell } from '../lib/dem/georef';
import { ObsError } from '../lib/obs/http';
import { fetchHubeauDaily, searchHubeau } from '../lib/obs/hubeau';
import { fetchUsgsDaily, searchUsgs } from '../lib/obs/usgs';
import { loadSearch, loadSeries, saveSearch, saveSeries } from '../lib/obs/cache';
import type { LonLatBox, ObsProvider, ObsSeries, ObsStation } from '../lib/obs/types';

export interface PlacedStation extends ObsStation {
  /** Cellule de la grille d'analyse, null si hors MNT */
  cell: number | null;
  col: number | null;
  row: number | null;
  /** Dans le bassin actuellement délimité */
  inBasin: boolean;
  /** Surface drainée par le MNT à la cellule de la station, avant recalage (km²) */
  demAreaKm2: number | null;
}

interface SearchState {
  provider: ObsProvider;
  bbox: LonLatBox;
  stations: ObsStation[];
  retrievedAt: string;
  requests: string[];
  fromCache: boolean;
}

export interface SeriesState {
  series: ObsSeries;
  fromCache: boolean;
}

interface ObsValue {
  /** Le MNT actif permet-il de situer des stations (CRS pris en charge) ? */
  available: boolean;
  unavailableReason: string | null;
  bbox: LonLatBox | null;
  provider: ObsProvider;
  setProvider: (p: ObsProvider) => void;
  search: SearchState | null;
  stations: PlacedStation[];
  searching: boolean;
  searchError: string | null;
  runSearch: () => Promise<void>;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  /** Sélection depuis la carte : incrémente `reveal` pour afficher l'onglet Stations */
  selectFromMap: (id: string) => void;
  reveal: number;
  selected: PlacedStation | null;
  series: SeriesState | null;
  seriesLoading: boolean;
  seriesError: string | null;
  loadSeriesFor: (st: PlacedStation, start: string, end: string, force?: boolean) => Promise<void>;
  cancel: () => void;
  placeOutletAt: (st: PlacedStation) => Promise<void>;
}

const Ctx = createContext<ObsValue | null>(null);
export const OUTLET_SNAP_M = 300;

/** Fournisseur par défaut selon la position du MNT (Amériques → USGS). */
export const guessProvider = (b: LonLatBox): ObsProvider => ((b.west + b.east) / 2 < -30 ? 'usgs' : 'hubeau');

const message = (e: unknown) => (e instanceof ObsError ? e.message : `Erreur inattendue : ${(e as Error).message}`);

export function ObsStateProvider({ children }: { children: React.ReactNode }) {
  const { def, terrain, changeOutlet, notify } = useAppState();
  const imported = def.source === 'imported' && terrain.source !== 'synthetic';
  const georef = imported ? terrain.georef : null;
  const bbox = useMemo(() => (georef ? gridBoundsLonLat(georef, terrain.grid) : null), [georef, terrain.grid]);
  const available = !!bbox;
  const unavailableReason = !imported
    ? 'Les bassins de démonstration sont synthétiques : aucune station réelle ne peut y être associée.'
    : !bbox
      ? `Le CRS du MNT (${georef?.crsName ?? 'inconnu'}) n’est pas pris en charge pour situer des points WGS 84 (projections reconnues : géographique, Web Mercator, Lambert-93, CC42–CC50, UTM, Conus Albers).`
      : null;

  const [provider, setProviderState] = useState<ObsProvider>('hubeau');
  const [search, setSearch] = useState<SearchState | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reveal, setReveal] = useState(0);
  const selectFromMap = useCallback((id: string) => {
    setSelectedId(id);
    setReveal((r) => r + 1);
  }, []);
  const [series, setSeries] = useState<SeriesState | null>(null);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const bboxKey = bbox ? `${def.id}|${bbox.west}|${bbox.south}|${bbox.east}|${bbox.north}` : def.id;

  const cancel = useCallback(() => {
    ctl.current?.abort();
    ctl.current = null;
  }, []);

  const readCache = useCallback(
    async (p: ObsProvider, b: LonLatBox) => {
      const c = await loadSearch(p, b);
      setSearch(c ? { provider: p, bbox: b, stations: c.stations, retrievedAt: c.retrievedAt, requests: c.requests, fromCache: true } : null);
    },
    [],
  );

  // Changement de MNT : fournisseur par défaut et lecture du cache seulement.
  useEffect(() => {
    cancel();
    setSearch(null);
    setSearchError(null);
    setSelectedId(null);
    setSeries(null);
    setSeriesError(null);
    if (!bbox) return;
    const p = guessProvider(bbox);
    setProviderState(p);
    void readCache(p, bbox);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bboxKey]);

  const setProvider = useCallback(
    (p: ObsProvider) => {
      cancel();
      setProviderState(p);
      setSearchError(null);
      setSelectedId(null);
      setSeries(null);
      if (bbox) void readCache(p, bbox);
    },
    [bbox, cancel, readCache],
  );

  const runSearch = useCallback(async () => {
    if (!bbox) return;
    cancel();
    const c = new AbortController();
    ctl.current = c;
    setSearching(true);
    setSearchError(null);
    try {
      const r = provider === 'hubeau' ? await searchHubeau(bbox, { signal: c.signal }) : await searchUsgs(bbox, { signal: c.signal });
      const retrievedAt = new Date().toISOString();
      setSearch({ provider, bbox, stations: r.stations, retrievedAt, requests: r.requests, fromCache: false });
      const saved = await saveSearch({ provider, bbox, stations: r.stations, requests: r.requests, retrievedAt });
      if (!saved) notify('Stations trouvées, mais non mises en cache (stockage local indisponible).', 'warning');
    } catch (e) {
      if (e instanceof ObsError && e.kind === 'annule') return;
      setSearchError(message(e));
      await readCache(provider, bbox);
    } finally {
      if (ctl.current === c) ctl.current = null;
      setSearching(false);
    }
  }, [bbox, provider, cancel, notify, readCache]);

  const stations = useMemo<PlacedStation[]>(() => {
    if (!search || !georef) return [];
    return search.stations.map((s) => {
      const c = lonLatToCell(georef, terrain.grid, s.lon, s.lat);
      const cell = c ? c.row * terrain.grid.w + c.col : null;
      const valid = cell !== null && (terrain.valid ? terrain.valid[cell] === 1 : true);
      return {
        ...s,
        cell: valid ? cell : null,
        col: valid ? c!.col : null,
        row: valid ? c!.row : null,
        inBasin: valid && terrain.mask[cell!] === 1,
        demAreaKm2: valid ? terrain.acc[cell!] * terrain.cellAreaKm2 : null,
      };
    });
  }, [search, georef, terrain]);

  const selected = useMemo(() => stations.find((s) => s.id === selectedId) ?? null, [stations, selectedId]);

  // Changement de station : chronique en cache si elle existe (sans réseau).
  useEffect(() => {
    setSeries(null);
    setSeriesError(null);
    if (!selected) return;
    let alive = true;
    void loadSeries(selected.provider, selected.id).then((s) => {
      if (alive && s) setSeries({ series: s, fromCache: true });
    });
    return () => {
      alive = false;
    };
  }, [selected?.provider, selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadSeriesFor = useCallback(
    async (st: PlacedStation, start: string, end: string, force = false) => {
      cancel();
      if (!force) {
        const cached = await loadSeries(st.provider, st.id);
        if (cached && cached.start === start && cached.end === end) {
          setSeries({ series: cached, fromCache: true });
          return;
        }
      }
      const c = new AbortController();
      ctl.current = c;
      setSeriesLoading(true);
      setSeriesError(null);
      try {
        const s = st.provider === 'hubeau' ? await fetchHubeauDaily(st, start, end, { signal: c.signal }) : await fetchUsgsDaily(st, start, end, { signal: c.signal });
        setSeries({ series: s, fromCache: false });
        if (!(await saveSeries(s))) notify('Chronique téléchargée, mais non mise en cache (stockage local indisponible).', 'warning');
      } catch (e) {
        if (e instanceof ObsError && e.kind === 'annule') return;
        setSeriesError(message(e));
        const cached = await loadSeries(st.provider, st.id);
        if (cached) setSeries({ series: cached, fromCache: true });
      } finally {
        if (ctl.current === c) ctl.current = null;
        setSeriesLoading(false);
      }
    },
    [cancel, notify],
  );

  const placeOutletAt = useCallback(
    async (st: PlacedStation) => {
      if (st.cell === null) return;
      const cellM = Math.min(terrain.grid.dxKm, terrain.grid.dyKm) * 1000;
      await changeOutlet(st.cell, {
        snapRadiusCells: Math.max(1, Math.round(OUTLET_SNAP_M / cellM)),
        station: { provider: st.provider, id: st.id, name: st.name, areaKm2: st.areaKm2, snap: st.areaKm2 ? 'surface' : 'accumulation' },
      });
    },
    [changeOutlet, terrain.grid],
  );

  const value: ObsValue = {
    available,
    unavailableReason,
    bbox,
    provider,
    setProvider,
    search,
    stations,
    searching,
    searchError,
    runSearch,
    selectedId,
    setSelectedId,
    selectFromMap,
    reveal,
    selected,
    series,
    seriesLoading,
    seriesError,
    loadSeriesFor,
    cancel,
    placeOutletAt,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useObs() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useObs hors de ObsStateProvider');
  return v;
}
