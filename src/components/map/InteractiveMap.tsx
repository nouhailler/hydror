import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Box,
  CircleDot,
  Download,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Map as MapIcon,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Ruler,
  Undo2,
} from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { cellInfo } from '../../lib/hydro';
import { formatLocalKm, LOCAL_CRS } from '../../data/provenance';
import { exportGeoJson, exportPng, exportSvg, exportTelemetryCsv } from '../../lib/export';
import { LAND_COVER_CLASSES } from '../../data/basins';
import { LayerState } from '../../types';
import { basinBounds, MapSvg, niceScale, symbolUnit } from './MapSvg';
import { ObsStationMarkers } from './ObsStationMarkers';
import { LayerPanel } from './LayerPanel';
import { MapLegend } from './MapLegend';
import { Terrain3D } from './Terrain3D';
import { cx, fmt, IconButton } from '../ui/ui';


interface View {
  cx: number;
  cy: number;
  s: number; // pixels par cellule
}

const DIRECTIONS = ['E', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'];

export function InteractiveMap({
  layersOverride,
  floodDepth,
  floodedPois,
  baseRasterOverride,
  allow3D = true,
  showLegend = true,
  className,
  topLeft,
}: {
  layersOverride?: Partial<LayerState>;
  floodDepth?: Float32Array | null;
  floodedPois?: string[];
  baseRasterOverride?: string;
  allow3D?: boolean;
  showLegend?: boolean;
  className?: string;
  topLeft?: React.ReactNode;
}) {
  const {
    def,
    terrain,
    network,
    layers: globalLayers,
    mapTool,
    setMapTool,
    is3D,
    setIs3D,
    telemetry,
    selectedStationId,
    setSelectedStationId,
    flood,
    notify,
    changeOutlet,
    busy,
  } = useAppState();
  const imported = def.source === 'imported';
  const layers = useMemo(() => ({ ...globalLayers, ...layersOverride }), [globalLayers, layersOverride]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [measure, setMeasure] = useState<[number, number][]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const pinchStart = useRef<{ dist: number; view: View } | null>(null);
  const show3D = allow3D && is3D;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitView = useCallback((): View => {
    const b = basinBounds(terrain);
    const s = size.w > 10 && size.h > 10 ? Math.min(size.w / (b.x1 - b.x0), size.h / (b.y1 - b.y0)) : 1;
    return { cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, s };
  }, [terrain, size]);

  // Recentrage au changement de bassin ou au premier affichage
  const fittedFor = useRef<string>('');
  useEffect(() => {
    // MNT importé : recadrage aussi quand l'exutoire (donc le bassin) change.
    const key = terrain.source === 'imported' ? `${terrain.basinId}|${terrain.outlet}` : `${terrain.basinId}`;
    if (fittedFor.current !== key && size.w > 10) {
      fittedFor.current = key;
      setView(fitView());
      setMeasure([]);
    }
  }, [terrain, size, fitView]);

  const v = view ?? fitView();
  const fit = fitView();
  const vb = `${v.cx - size.w / (2 * v.s)} ${v.cy - size.h / (2 * v.s)} ${size.w / v.s} ${size.h / v.s}`;
  // Échelle des symboles. Bassins de démonstration : relative au cadrage du
  // bassin (comportement V4). MNT importé : relative à une grille de référence
  // de 144 cellules sur la plus petite dimension de la carte, pour une taille
  // à l'écran constante quel que soit le bassin délimité.
  const gridFit = size.w > 10 && size.h > 10 ? Math.min(size.w / terrain.grid.w, size.h / terrain.grid.h) : fit.s;
  const symbolScale =
    terrain.source === 'imported' && size.w > 10 && size.h > 10 ? (v.s * symbolUnit(terrain)) / (Math.min(size.w, size.h) / 144) : v.s / (fit.s || 1);
  // MNT importé : on peut dézoomer jusqu'à l'emprise entière (stations hors bassin).
  const minScale = (terrain.source === 'imported' ? Math.min(fit.s, gridFit) : fit.s) * 0.6;

  const clampView = (nv: View): View => {
    const s = Math.min(fit.s * 10, Math.max(minScale, nv.s));
    return { s, cx: Math.min(terrain.grid.w, Math.max(0, nv.cx)), cy: Math.min(terrain.grid.h, Math.max(0, nv.cy)) };
  };

  /** Cellule du réseau hydrographique affiché la plus proche du point (rayon en cellules), ou -1. */
  const nearestStreamCell = (gx: number, gy: number, radius: number) => {
    const { w, h } = terrain.grid;
    const cx0 = Math.floor(gx);
    const cy0 = Math.floor(gy);
    let best = -1;
    let bestD = Infinity;
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx0 + dx;
        const y = cy0 + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = y * w + x;
        if (!network.order[i]) continue;
        const d = Math.hypot((x + 0.5 - gx) * terrain.grid.dxKm, (y + 0.5 - gy) * terrain.grid.dyKm);
        if (d < bestD || (d === bestD && terrain.acc[i] > terrain.acc[best])) {
          bestD = d;
          best = i;
        }
      }
    return best;
  };

  const toGrid = (clientX: number, clientY: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return {
      x: v.cx + (clientX - r.left - size.w / 2) / v.s,
      y: v.cy + (clientY - r.top - size.h / 2) / v.s,
    };
  };

  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    setView((cur) => {
      const c = cur ?? fit;
      const r = wrapRef.current!.getBoundingClientRect();
      const px = clientX !== undefined ? clientX - r.left : size.w / 2;
      const py = clientY !== undefined ? clientY - r.top : size.h / 2;
      const gx = c.cx + (px - size.w / 2) / c.s;
      const gy = c.cy + (py - size.h / 2) / c.s;
      const s = Math.min(fit.s * 10, Math.max(minScale, c.s * factor));
      return clampView({ s, cx: gx - (px - size.w / 2) / s, cy: gy - (py - size.h / 2) / s });
    });
  };

  // Molette : écouteur non passif pour empêcher le défilement de la page
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || show3D) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  useEffect(() => {
    if (mapTool !== 'measure') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMeasure([]);
      if (e.key === 'Backspace') setMeasure((m) => m.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mapTool]);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), view: v };
      dragStart.current = null;
    } else {
      dragStart.current = { x: e.clientX, y: e.clientY, view: v, moved: false };
    }
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = toGrid(e.clientX, e.clientY);
    setHover(g);
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinchStart.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const st = pinchStart.current;
      setView(clampView({ ...st.view, s: st.view.s * (d / st.dist) }));
      return;
    }
    const ds = dragStart.current;
    if (!ds) return;
    const dx = e.clientX - ds.x;
    const dy = e.clientY - ds.y;
    if (Math.hypot(dx, dy) > 3) ds.moved = true;
    if (ds.moved) setView(clampView({ s: ds.view.s, cx: ds.view.cx - dx / ds.view.s, cy: ds.view.cy - dy / ds.view.s }));
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    const ds = dragStart.current;
    dragStart.current = null;
    if (ds && !ds.moved && mapTool === 'measure') {
      const g = toGrid(e.clientX, e.clientY);
      setMeasure((m) => [...m, [g.x, g.y]]);
    }
    if (ds && !ds.moved && mapTool === 'outlet' && imported && !busy) {
      const g = toGrid(e.clientX, e.clientY);
      const cell = nearestStreamCell(g.x, g.y, Math.max(2, Math.ceil(24 / v.s)));
      if (cell < 0) notify('Cliquez sur un cours d’eau du réseau affiché (ou à proximité immédiate) pour placer l’exutoire', 'warning');
      else {
        setMapTool('identify');
        changeOutlet(cell);
      }
    }
  };

  const info = hover ? cellInfo(terrain, hover.x, hover.y) : null;
  const measureKm = useMemo(() => {
    let d = 0;
    const { dxKm, dyKm } = terrain.grid;
    for (let i = 1; i < measure.length; i++)
      d += Math.hypot((measure[i][0] - measure[i - 1][0]) * dxKm, (measure[i][1] - measure[i - 1][1]) * dyKm);
    return d;
  }, [measure, terrain.grid]);

  // Échelle horizontale : une unité SVG = une colonne de largeur dxKm
  const scaleKm = niceScale((110 / v.s) * terrain.grid.dxKm);
  const scalePx = (scaleKm / terrain.grid.dxKm) * v.s;
  const fname = `hydrosphere-${def.id}-carte`;

  const doExport = async (kind: 'svg' | 'png' | 'geojson' | 'csv') => {
    setExportOpen(false);
    try {
      if (kind === 'svg' && svgRef.current) exportSvg(svgRef.current, `${fname}.svg`);
      if (kind === 'png' && svgRef.current) await exportPng(svgRef.current, `${fname}.png`, 192);
      if (kind === 'geojson') exportGeoJson(def, terrain, network);
      if (kind === 'csv') exportTelemetryCsv(def, telemetry);
      notify(
        kind === 'geojson'
          ? 'GeoJSON exporté (bassin synthétique, ancrage fictif 0° N 0° E)'
          : kind === 'csv'
            ? 'Télémétrie SIMULÉE exportée (CSV, séparateur « ; »)'
            : `Carte exportée en ${kind.toUpperCase()}`,
      );
    } catch {
      notify("L'export a échoué", 'error');
    }
  };

  const ToolbarDivider = () => <div className="h-px w-6 bg-white/10 self-center my-0.5" />;

  return (
    <div ref={wrapRef} className={cx(className?.includes('absolute') ? '' : 'relative', 'overflow-hidden bg-abyss-950 select-none', className)}>
      {show3D ? (
        <Terrain3D terrain={terrain} network={network} base={layers.base} showStreams={layers.streams} />
      ) : (
        <MapSvg
          def={def}
          terrain={terrain}
          network={network}
          layers={layers}
          viewBox={vb}
          symbolScale={symbolScale}
          baseRasterOverride={baseRasterOverride}
          floodDepth={layers.flood ? (floodDepth ?? flood.depth) : null}
          floodedPois={floodedPois ?? flood.floodedPois}
          telemetry={telemetry}
          selectedStationId={selectedStationId}
          onStationClick={(id) => setSelectedStationId(id)}
          svgRef={svgRef}
          className={cx('absolute inset-0 w-full h-full touch-none', mapTool === 'measure' || mapTool === 'outlet' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => setHover(null)}
          onDoubleClick={() => mapTool === 'pan' || mapTool === 'identify' ? zoomAt(1.6) : undefined}
        >
          {terrain.source === 'imported' && layers.stations && <ObsStationMarkers k={symbolScale / symbolUnit(terrain)} />}
          {measure.length > 0 && (
            <g>
              <polyline
                points={measure.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke="#020617"
                strokeOpacity="0.6"
                strokeWidth="5"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={measure.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke="#fcd34d"
                strokeWidth="2.2"
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
              {measure.map(([x, y], i) => (
                <circle key={i} cx={x} cy={y} r={3.2 / v.s} fill="#fcd34d" stroke="#020617" strokeWidth={1.2 / v.s} />
              ))}
            </g>
          )}
        </MapSvg>
      )}

      {/* Bandeau supérieur gauche */}
      <div className="absolute top-3 left-3 right-16 flex flex-wrap items-start gap-2 pointer-events-none z-10">
        {topLeft && <div className="pointer-events-auto">{topLeft}</div>}
        {mapTool === 'outlet' && !show3D && (
          <div className="pointer-events-auto glass rounded-xl px-3 py-2 flex items-center gap-3 text-xs" role="status">
            <CircleDot className="w-4 h-4 text-sky-300" />
            <div>
              <div className="text-ink-50 font-semibold">Cliquez sur un cours d’eau pour placer l’exutoire</div>
              <div className="text-[10px] text-ink-400">Le point est rattaché au cours d’eau affiché le plus proche · le bassin est redélimité</div>
            </div>
            {def.imported?.outletMode === 'user' && (
              <button onClick={() => { setMapTool('identify'); changeOutlet(null); }} className="text-sky-200 hover:text-white whitespace-nowrap">
                Exutoire automatique
              </button>
            )}
          </div>
        )}
        {mapTool === 'measure' && !show3D && (
          <div className="pointer-events-auto glass rounded-xl px-3 py-2 flex items-center gap-3 text-xs">
            <Ruler className="w-4 h-4 text-amber-300" />
            <div>
              <div className="text-ink-50 font-semibold font-mono tabular">{fmt(measureKm, 2)} km</div>
              <div className="text-[10px] text-ink-400">
                {measure.length < 2 ? 'Cliquez pour poser des points' : `${measure.length} points · Échap pour effacer`}
              </div>
            </div>
            {measure.length > 0 && (
              <button onClick={() => setMeasure((m) => m.slice(0, -1))} className="text-ink-300 hover:text-white" aria-label="Retirer le dernier point">
                <Undo2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Barre d'outils verticale */}
      <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
        <div className="glass rounded-2xl p-1 flex flex-col">
          <IconButton label="Couches" active={panelOpen} onClick={() => setPanelOpen((o) => !o)} data-demo-id="carte-couches">
            <Layers className="w-[18px] h-[18px]" />
          </IconButton>
          {allow3D && (
            <IconButton label={show3D ? 'Vue 2D' : 'Vue 3D du relief'} active={show3D} onClick={() => setIs3D(!is3D)} data-demo-id="carte-3d">
              {show3D ? <MapIcon className="w-[18px] h-[18px]" /> : <Box className="w-[18px] h-[18px]" />}
            </IconButton>
          )}
          {!show3D && (
            <>
              <ToolbarDivider />
              <IconButton label="Zoom avant" onClick={() => zoomAt(1.4)}>
                <Plus className="w-[18px] h-[18px]" />
              </IconButton>
              <IconButton label="Zoom arrière" onClick={() => zoomAt(1 / 1.4)}>
                <Minus className="w-[18px] h-[18px]" />
              </IconButton>
              <IconButton label="Recentrer sur le bassin" onClick={() => setView(fitView())}>
                <Maximize className="w-[18px] h-[18px]" />
              </IconButton>
              <ToolbarDivider />
              <IconButton label="Identifier / déplacer" active={mapTool !== 'measure' && mapTool !== 'outlet'} onClick={() => setMapTool('identify')}>
                <MousePointer2 className="w-[18px] h-[18px]" />
              </IconButton>
              <IconButton
                label="Mesurer une distance"
                tone="amber"
                active={mapTool === 'measure'}
                onClick={() => {
                  setMapTool(mapTool === 'measure' ? 'identify' : 'measure');
                  setMeasure([]);
                }}
              >
                <Ruler className="w-[18px] h-[18px]" />
              </IconButton>
              {imported && (
                <IconButton label="Placer l’exutoire" active={mapTool === 'outlet'} onClick={() => setMapTool(mapTool === 'outlet' ? 'identify' : 'outlet')}>
                  <CircleDot className="w-[18px] h-[18px]" />
                </IconButton>
              )}
              <ToolbarDivider />
              <IconButton label="Exporter" active={exportOpen} onClick={() => setExportOpen((o) => !o)}>
                <Download className="w-[18px] h-[18px]" />
              </IconButton>
            </>
          )}
        </div>
      </div>

      <AnimatePresence>
        {exportOpen && !show3D && (
          <motion.div
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="absolute top-3 right-[4.25rem] z-30 glass rounded-2xl p-1.5 w-60"
          >
            {[
              { k: 'png' as const, icon: <ImageIcon className="w-4 h-4 text-cyan-300" />, t: 'Image PNG', s: 'Vue courante, 192 dpi' },
              { k: 'svg' as const, icon: <MapIcon className="w-4 h-4 text-teal-300" />, t: 'Carte vectorielle SVG', s: 'Éditable (Inkscape, Illustrator)' },
              { k: 'geojson' as const, icon: <FileJson className="w-4 h-4 text-amber-300" />, t: 'GeoJSON', s: 'Bassin, réseau, stations (ancrage fictif)' },
              { k: 'csv' as const, icon: <FileSpreadsheet className="w-4 h-4 text-lime-300" />, t: 'Télémétrie CSV', s: '24 h de valeurs simulées, compatible Excel' },
            ].map((o) => (
              <button
                key={o.k}
                onClick={() => doExport(o.k)}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.06] text-left"
              >
                <span className="w-8 h-8 rounded-lg bg-white/[0.05] flex items-center justify-center">{o.icon}</span>
                <span>
                  <span className="block text-[13px] text-ink-50">{o.t}</span>
                  <span className="block text-[11px] text-ink-400">{o.s}</span>
                </span>
              </button>
            ))}
          </motion.div>
        )}
        {panelOpen && (
          <div className="absolute top-3 right-[4.25rem] bottom-3 z-30 flex">
            <LayerPanel onClose={() => setPanelOpen(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Échelle, coordonnées et identification */}
      {!show3D && (
        <div className="absolute left-3 bottom-3 z-10 flex flex-col gap-2 pointer-events-none">
          {info && (
            <div className="glass rounded-xl px-3 py-2 text-[11px] text-ink-300 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 min-w-[210px]">
              <span>Altitude</span>
              <span className="font-mono text-ink-50 text-right">{fmt(info.elevation)} m</span>
              <span>Pente</span>
              <span className="font-mono text-ink-50 text-right">{fmt(info.slope, 1)}°</span>
              <span>Surface drainée</span>
              <span className="font-mono text-ink-50 text-right">{fmt(info.drainedKm2, info.drainedKm2 < 10 ? 2 : 0)} km²</span>
              <span>Écoulement</span>
              <span className="font-mono text-ink-50 text-right">{info.direction >= 0 ? DIRECTIONS[info.direction] : '—'}</span>
              <span>Occupation</span>
              <span className="text-ink-50 text-right truncate">{LAND_COVER_CLASSES[info.landCover]?.shortName ?? "non renseignée"}</span>
              <span className="col-span-2 pt-1 mt-1 border-t border-white/[0.06] font-mono text-[10px] text-ink-400">
                {formatLocalKm(terrain, hover!.x, hover!.y)}
                {info.inside ? '' : ' · hors bassin'}
              </span>
            </div>
          )}
          <div className="glass rounded-xl px-3 py-1.5 flex items-center gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex" style={{ width: scalePx }}>
                <div className="h-1.5 flex-1 bg-ink-50 rounded-l-sm" />
                <div className="h-1.5 flex-1 bg-ink-500 rounded-r-sm" />
              </div>
              <div className="flex justify-between font-mono text-[10px] text-ink-300" style={{ width: scalePx }}>
                <span>0</span>
                <span>{scaleKm} km</span>
              </div>
            </div>
            <span className="font-mono text-[10px] text-ink-400 hidden sm:inline" title={LOCAL_CRS}>
              {terrain.source === 'imported' ? 'MNT importé' : 'Repère local'} · maille {Math.round(terrain.grid.dxKm * 1000)}{terrain.grid.dyKm !== terrain.grid.dxKm ? `×${Math.round(terrain.grid.dyKm * 1000)}` : ''} m
            </span>
          </div>
        </div>
      )}

      {showLegend && !panelOpen && (
        <div className="absolute right-3 bottom-3 z-10 hidden md:block">
          <MapLegend layers={layers} terrain={terrain} network={network} />
        </div>
      )}
    </div>
  );
}
