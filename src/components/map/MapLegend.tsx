import React from 'react';
import { LAND_COVER_CLASSES } from '../../data/basins';
import { ACC_GRADIENT, HYPSO_GRADIENT, SLOPE_GRADIENT } from '../../lib/render';
import { StreamNetwork, TerrainModel } from '../../lib/hydro';
import { LayerState } from '../../types';
import { fmt } from '../ui/ui';
import { ORDER_COLORS, ORDER_WIDTH } from './MapSvg';

export function MapLegend({
  layers,
  terrain,
  network,
  compact,
}: {
  layers: LayerState;
  terrain: TerrainModel;
  network: StreamNetwork;
  compact?: boolean;
}) {
  const { minElevationM, maxElevationM } = terrain.stats;
  return (
    <div className="glass rounded-2xl p-3 w-[230px] text-[11px] text-ink-300 flex flex-col gap-3" onPointerDown={(e) => e.stopPropagation()}>
      {layers.base === 'relief' && (
        <div>
          <div className="text-ink-100 font-medium mb-1.5">Altitude</div>
          <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${HYPSO_GRADIENT})` }} />
          <div className="flex justify-between mt-1 font-mono text-[10px]">
            <span>{fmt(minElevationM)} m</span>
            <span>{fmt(maxElevationM)} m</span>
          </div>
        </div>
      )}
      {layers.base === 'slope' && (
        <div>
          <div className="text-ink-100 font-medium mb-1.5">Pente</div>
          <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${SLOPE_GRADIENT})` }} />
          <div className="flex justify-between mt-1 font-mono text-[10px]">
            <span>0°</span>
            <span>12°</span>
            <span>≥ 25°</span>
          </div>
        </div>
      )}
      {layers.base === 'accumulation' && (
        <div>
          <div className="text-ink-100 font-medium mb-1.5">Surface drainée (log)</div>
          <div className="h-2 rounded-full" style={{ background: `linear-gradient(90deg, ${ACC_GRADIENT})` }} />
          <div className="flex justify-between mt-1 font-mono text-[10px]">
            <span>{fmt(terrain.cellAreaKm2, 2)} km²</span>
            <span>{fmt(terrain.stats.areaKm2)} km²</span>
          </div>
        </div>
      )}
      {layers.base === 'landcover' && (
        <div>
          <div className="text-ink-100 font-medium mb-1.5">Occupation du sol (procédurale)</div>
          <div className="grid grid-cols-1 gap-1">
            {LAND_COVER_CLASSES.map((c) => (
              <div key={c.id} className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-[4px]" style={{ background: c.color }} />
                <span className="truncate">{c.shortName}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!compact && layers.streams && (
        <div>
          <div className="text-ink-100 font-medium mb-1.5">Ordres de Strahler</div>
          <div className="flex items-end gap-2">
            {Array.from({ length: network.maxOrder }, (_, k) => k + 1).map((o) => (
              <div key={o} className="flex flex-col items-center gap-1">
                <svg width="22" height="12">
                  <line x1="2" y1="6" x2="20" y2="6" stroke={ORDER_COLORS[o - 1]} strokeWidth={ORDER_WIDTH(o)} strokeLinecap="round" />
                </svg>
                <span className="font-mono text-[10px]">{o}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {!compact && (layers.zones || layers.flood) && (
        <div className="flex flex-col gap-1">
          {layers.zones && (
            <>
              <LegendSwatch color="#a3e635" label="Zone de protection (fictive)" pattern="hatch" />
              <LegendSwatch color="#fbbf24" label="Inventaire écologique (fictif)" pattern="dots" />
              <LegendSwatch color="#38bdf8" label="Corridor aquatique (fictif)" />
            </>
          )}
          {layers.flood && <LegendSwatch color="#60a5fa" label="Zone potentiellement inondable (0 → ≥ 3 m)" solid />}
        </div>
      )}
    </div>
  );
}

function LegendSwatch({ color, label, pattern, solid }: { color: string; label: string; pattern?: 'hatch' | 'dots'; solid?: boolean }) {
  const bg =
    pattern === 'hatch'
      ? `repeating-linear-gradient(45deg, ${color}aa 0 2px, transparent 2px 5px)`
      : pattern === 'dots'
        ? `radial-gradient(${color} 1px, transparent 1.5px) 0 0/5px 5px`
        : solid
          ? `linear-gradient(90deg, #93c5fd, #2563eb)`
          : `${color}33`;
  return (
    <div className="flex items-center gap-2">
      <span className="w-3.5 h-3.5 rounded-[4px] ring-1" style={{ background: bg, boxShadow: `inset 0 0 0 1px ${color}` }} />
      <span>{label}</span>
    </div>
  );
}
