import React, { useId, useMemo } from 'react';
import { StreamNetwork, TerrainModel } from '../../lib/hydro';
import { floodDataUrl, streamPath } from '../../lib/render';
import { getBaseRaster, getBoundary, getContours, getZoneOutlines } from '../../state/useMapAssets';
import { BasinDefinition, LayerState, StationLive, StationStatus } from '../../types';

export const STATUS_COLORS: Record<StationStatus, string> = {
  normal: '#22d3ee',
  vigilance: '#fbbf24',
  alerte: '#fb7185',
};

export const ORDER_COLORS = ['#bae6fd', '#93c5fd', '#7dd3fc', '#38bdf8', '#22d3ee', '#67e8f9', '#a5f3fc', '#cffafe'];
export const ORDER_WIDTH = (o: number) => 0.7 + o * 0.75;

/**
 * Unité graphique : les symboles (stations, exutoire, flèches, décorations)
 * sont dessinés en unités de grille et calibrés pour la grille 144 × 144 ;
 * on les agrandit proportionnellement pour les grilles importées plus grandes.
 */
export const symbolUnit = (t: TerrainModel) => Math.max(t.grid.w, t.grid.h) / 144;

export interface MapSvgProps {
  def: BasinDefinition;
  terrain: TerrainModel;
  network: StreamNetwork;
  layers: LayerState;
  viewBox?: string;
  /** Facteur de zoom courant (px par cellule ÷ référence) pour garder des symboles de taille constante */
  symbolScale?: number;
  baseRasterOverride?: string;
  floodDepth?: Float32Array | null;
  floodedPois?: string[];
  telemetry?: StationLive[];
  selectedStationId?: string | null;
  onStationClick?: (id: string) => void;
  children?: React.ReactNode;
  svgRef?: React.Ref<SVGSVGElement>;
  className?: string;
  animated?: boolean;
  /** Figure statique (rapport, export) : ajoute échelle et flèche du Nord dans le SVG */
  staticDecorations?: { scale: boolean; north: boolean; legend?: boolean };
  print?: boolean;
  onPointerDown?: React.PointerEventHandler<SVGSVGElement>;
  onPointerMove?: React.PointerEventHandler<SVGSVGElement>;
  onPointerUp?: React.PointerEventHandler<SVGSVGElement>;
  onPointerLeave?: React.PointerEventHandler<SVGSVGElement>;
  onClick?: React.MouseEventHandler<SVGSVGElement>;
  onDoubleClick?: React.MouseEventHandler<SVGSVGElement>;
  style?: React.CSSProperties;
}

const ARROW = 'M-0.9 -0.55 L0.9 0 L-0.9 0.55 L-0.45 0 Z';

export function MapSvg({
  def,
  terrain,
  network,
  layers,
  viewBox,
  symbolScale = 1,
  baseRasterOverride,
  floodDepth,
  floodedPois = [],
  telemetry,
  selectedStationId,
  onStationClick,
  children,
  svgRef,
  className,
  animated = true,
  staticDecorations,
  print,
  ...handlers
}: MapSvgProps) {
  const W = terrain.grid.w;
  const H = terrain.grid.h;
  const u = symbolUnit(terrain);
  const vb = viewBox ?? `0 0 ${W} ${H}`;
  const raster = baseRasterOverride ?? getBaseRaster(terrain, layers.base);
  const boundary = getBoundary(terrain);
  const contours = layers.contours ? getContours(terrain) : [];
  const zones = layers.zones ? getZoneOutlines(terrain) : null;
  const floodUrl = useMemo(() => (floodDepth ? floodDataUrl(floodDepth, terrain.grid) : null), [floodDepth, terrain.grid]);
  const reactId = useId();
  const uid = `${def.id}-${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const k = symbolScale / u;

  const flowArrows = useMemo(() => {
    if (!layers.flowDirections) return [];
    const res: { x: number; y: number; a: number; w: number }[] = [];
    const step = Math.max(4, Math.round(4 * u));
    const accRef = Math.log10(Math.max(10, terrain.accOutlet)) / 1.3;
    for (let y = 2; y < H; y += step) {
      for (let x = 2; x < W; x += step) {
        const i = y * W + x;
        if (!terrain.mask[i] || terrain.dir[i] < 0) continue;
        res.push({ x: x + 0.5, y: y + 0.5, a: terrain.dir[i] * 45, w: Math.min(1, Math.log10(terrain.acc[i]) / accRef) });
      }
    }
    return res;
  }, [layers.flowDirections, terrain]);

  const chainsByOrder = useMemo(() => {
    const groups: string[] = [];
    for (const c of network.chains) groups[c.order] = (groups[c.order] ?? '') + streamPath(c);
    return groups;
  }, [network]);

  const stationsById = new Map(telemetry?.map((t) => [t.id, t]) ?? []);
  const scaleKm = staticDecorations?.scale ? niceScale(terrain.grid.dxKm * W * 0.25) : 0;
  const scaleLen = scaleKm / terrain.grid.dxKm;

  return (
    <svg
      ref={svgRef}
      viewBox={vb}
      xmlns="http://www.w3.org/2000/svg"
      xmlnsXlink="http://www.w3.org/1999/xlink"
      className={className}
      preserveAspectRatio="xMidYMid meet"
      {...handlers}
    >
      <defs>
        <clipPath id={`clip-${uid}`}>
          <path d={boundary} />
        </clipPath>
        <filter id={`glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="0.8" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <pattern id={`hatch-${uid}`} width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="2" stroke="#a3e635" strokeWidth="0.35" strokeOpacity="0.7" />
        </pattern>
        <pattern id={`dots-${uid}`} width="2.2" height="2.2" patternUnits="userSpaceOnUse">
          <circle cx="1.1" cy="1.1" r="0.35" fill="#fbbf24" fillOpacity="0.8" />
        </pattern>
      </defs>

      <rect x={-W} y={-H} width={W * 3} height={H * 3} fill={print ? '#eef2f7' : '#050c18'} />

      {/* Fond raster */}
      <image
        href={raster}
        x={0}
        y={0}
        width={W}
        height={H}
        preserveAspectRatio="none"
        clipPath={layers.outside ? undefined : `url(#clip-${uid})`}
        style={{ imageRendering: layers.base === 'landcover' || layers.base === 'accumulation' ? 'pixelated' : 'auto' }}
      />

      {/* Courbes de niveau */}
      {layers.contours && (
        <g fill="none" clipPath={`url(#clip-${uid})`}>
          {contours.map((c) => (
            <path
              key={c.value}
              d={c.d}
              stroke={print ? '#334155' : '#e2ecfa'}
              strokeOpacity={c.major ? 0.42 : 0.16}
              strokeWidth={c.major ? 0.9 : 0.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      )}

      {/* Zonages environnementaux */}
      {zones && (
        <g>
          <path d={zones.natura2000} fill={`url(#hatch-${uid})`} stroke="#a3e635" strokeWidth="1.2" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" />
          <path d={zones.znieff} fill={`url(#dots-${uid})`} stroke="#fbbf24" strokeWidth="1.2" strokeOpacity="0.85" vectorEffect="non-scaling-stroke" />
          <path d={zones.trameBleue} fill="#38bdf8" fillOpacity="0.16" stroke="#38bdf8" strokeWidth="1" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />
        </g>
      )}

      {/* Emprise inondée */}
      {layers.flood && floodUrl && (
        <image href={floodUrl} x={0} y={0} width={W} height={H} preserveAspectRatio="none" style={{ imageRendering: 'auto' }} opacity={0.92} />
      )}

      {/* Limite du bassin versant */}
      {layers.boundary && (
        <g fill="none">
          <path d={boundary} stroke="#020617" strokeOpacity="0.55" strokeWidth="5" vectorEffect="non-scaling-stroke" />
          <path d={boundary} stroke={print ? '#0369a1' : '#67e8f9'} strokeWidth="2" vectorEffect="non-scaling-stroke" filter={print ? undefined : `url(#glow-${uid})`} />
        </g>
      )}

      {/* Directions d'écoulement D8 */}
      {layers.flowDirections && (
        <g fill={print ? '#0f172a' : '#e0f2fe'}>
          {flowArrows.map((a, i) => (
            <path key={i} d={ARROW} transform={`translate(${a.x} ${a.y}) rotate(${a.a}) scale(${(0.7 + a.w * 0.6) * u})`} opacity={0.45 + a.w * 0.45} />
          ))}
        </g>
      )}

      {/* Réseau hydrographique hiérarchisé (Strahler) */}
      {layers.streams && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          {chainsByOrder.map((d, order) =>
            d ? (
              <path
                key={`h${order}`}
                d={d}
                stroke="#020617"
                strokeOpacity={0.45}
                strokeWidth={ORDER_WIDTH(order) + 1.6}
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}
          {chainsByOrder.map((d, order) =>
            d ? (
              <path
                key={`s${order}`}
                d={d}
                stroke={print ? ['#0ea5e9', '#38bdf8', '#0ea5e9', '#0284c7', '#0369a1', '#075985', '#0c4a6e'][order - 1] : ORDER_COLORS[order - 1]}
                strokeWidth={ORDER_WIDTH(order)}
                vectorEffect="non-scaling-stroke"
                filter={order >= network.maxOrder - 1 && !print ? `url(#glow-${uid})` : undefined}
              />
            ) : null,
          )}
          {animated &&
            chainsByOrder.map((d, order) =>
              d && order >= 2 ? (
                <path
                  key={`f${order}`}
                  d={d}
                  className="stream-flow"
                  stroke="#ffffff"
                  strokeOpacity={0.55}
                  strokeWidth={Math.max(0.8, ORDER_WIDTH(order) * 0.45)}
                  vectorEffect="non-scaling-stroke"
                  style={{ animationDuration: `${2.6 - order * 0.3}s` }}
                />
              ) : null,
            )}
        </g>
      )}

      {/* Enjeux exposés (affichés avec la couche crue) */}
      {layers.flood &&
        terrain.pois.map((p) => {
          const hit = floodedPois.includes(p.id);
          return (
            <g key={p.id} transform={`translate(${p.x + 0.5} ${p.y + 0.5}) scale(${0.6 / k})`}>
              <rect x={-2.1} y={-2.1} width={4.2} height={4.2} rx={0.8} transform="rotate(45)" fill={hit ? '#fb7185' : '#f1f5f9'} stroke="#020617" strokeWidth={0.7} />
              <title>{p.name}</title>
            </g>
          );
        })}

      {/* Exutoire */}
      <g transform={`translate(${(terrain.outlet % W) + 0.5} ${Math.floor(terrain.outlet / W) + 0.5 - 2 * u}) scale(${0.6 / k})`}>
        <path d="M0 3.2 L-2.6 -1.6 L2.6 -1.6 Z" fill="#5eead4" stroke="#020617" strokeWidth="0.6" />
      </g>

      {/* Stations de mesure */}
      {layers.stations &&
        def.stations.map((st) => {
          const placement = terrain.stations.find((p) => p.role === st.role);
          if (!placement) return null;
          const live = stationsById.get(st.id);
          const color = STATUS_COLORS[live?.status ?? 'normal'];
          const selected = selectedStationId === st.id;
          return (
            <g
              key={st.id}
              transform={`translate(${placement.x + 0.5} ${placement.y + 0.5}) scale(${0.6 / k})`}
              onClick={(e) => {
                e.stopPropagation();
                onStationClick?.(st.id);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ cursor: onStationClick ? 'pointer' : undefined }}
            >
              {animated && (
                <circle r="4" fill={color} opacity="0.35">
                  <animate attributeName="r" values="3;9;3" dur="2.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.45;0;0.45" dur="2.6s" repeatCount="indefinite" />
                </circle>
              )}
              <circle r={selected ? 5.2 : 4.2} fill="#020617" stroke={color} strokeWidth={selected ? 2 : 1.6} />
              <circle r="1.9" fill={color} />
              <title>{st.name}</title>
            </g>
          );
        })}

      {children}

      {/* Décorations statiques pour les figures exportées */}
      {staticDecorations && (
        <g fontFamily="Inter Variable, Inter, sans-serif">
          {staticDecorations.north && (
            <g transform={`translate(${W - 10 * u} ${11 * u}) scale(${u})`}>
              <circle r="6.2" fill={print ? '#ffffff' : '#0b1628'} fillOpacity="0.9" stroke={print ? '#94a3b8' : '#334155'} strokeWidth="0.4" />
              <path d="M0 -4.6 L2 1.4 L0 0.4 L-2 1.4 Z" fill={print ? '#0f172a' : '#e2e8f0'} />
              <path d="M0 0.4 L2 1.4 L0 4.4 L-2 1.4 Z" fill={print ? '#94a3b8' : '#475569'} />
              <text y="-7.4" textAnchor="middle" fontSize="3.4" fontWeight="700" fill={print ? '#0f172a' : '#e2e8f0'}>
                N
              </text>
            </g>
          )}
          {staticDecorations.scale && (
            <g transform={`translate(${6 * u} ${H - 7 * u})`}>
              <rect x={-2 * u} y={-6 * u} width={scaleLen + 4 * u} height={9 * u} rx={1.5 * u} fill={print ? '#ffffff' : '#0b1628'} fillOpacity="0.85" />
              <rect x={0} y={0} width={scaleLen / 2} height={1.4 * u} fill={print ? '#0f172a' : '#e2e8f0'} />
              <rect x={scaleLen / 2} y={0} width={scaleLen / 2} height={1.4 * u} fill={print ? '#94a3b8' : '#64748b'} />
              <text x={0} y={-1.6 * u} fontSize={3 * u} fill={print ? '#0f172a' : '#e2e8f0'}>
                0
              </text>
              <text x={scaleLen} y={-1.6 * u} fontSize={3 * u} textAnchor="end" fill={print ? '#0f172a' : '#e2e8f0'}>
                {scaleKm} km
              </text>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

export function niceScale(targetKm: number) {
  const steps = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200];
  return steps.reduce((best, s) => (Math.abs(s - targetKm) < Math.abs(best - targetKm) ? s : best), steps[0]);
}

/** Emprise (en unités de grille) du bassin, avec marge. */
export function basinBounds(t: TerrainModel, margin = 6 * symbolUnit(t)) {
  const W = t.grid.w;
  const H = t.grid.h;
  let x0 = W;
  let y0 = H;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < t.mask.length; i++) {
    if (!t.mask[i]) continue;
    const x = i % W;
    const y = (i / W) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0: x0 - margin, y0: y0 - margin, x1: x1 + 1 + margin, y1: Math.min(H, y1 + 1 + margin) };
}
