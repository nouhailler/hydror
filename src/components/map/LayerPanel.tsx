import React from 'react';
import { motion } from 'motion/react';
import { Mountain, TrendingDown, Trees, Waves } from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { BaseLayer, LayerState } from '../../types';
import { cx, Eyebrow, fmt, Slider, Switch, CloseButton } from '../ui/ui';
import { ACC_GRADIENT, HYPSO_GRADIENT, SLOPE_GRADIENT } from '../../lib/render';
import { LAND_COVER_CLASSES } from '../../data/basins';

const BASES: { id: BaseLayer; label: string; icon: React.ReactNode; swatch: string }[] = [
  { id: 'relief', label: 'Relief ombré', icon: <Mountain className="w-4 h-4" />, swatch: `linear-gradient(135deg, ${HYPSO_GRADIENT})` },
  { id: 'slope', label: 'Pentes', icon: <TrendingDown className="w-4 h-4" />, swatch: `linear-gradient(135deg, ${SLOPE_GRADIENT})` },
  {
    id: 'landcover',
    label: 'Occupation du sol',
    icon: <Trees className="w-4 h-4" />,
    swatch: `conic-gradient(${LAND_COVER_CLASSES.map((c, i) => `${c.color} ${(i / 6) * 100}% ${((i + 1) / 6) * 100}%`).join(',')})`,
  },
  { id: 'accumulation', label: 'Accumulation', icon: <Waves className="w-4 h-4" />, swatch: `linear-gradient(135deg, ${ACC_GRADIENT})` },
];

const OVERLAYS: { key: keyof Omit<LayerState, 'base'>; label: string; hint: string; color: string }[] = [
  { key: 'streams', label: 'Réseau hydrographique', hint: 'Hiérarchie de Strahler', color: '#38bdf8' },
  { key: 'boundary', label: 'Limite du bassin', hint: 'Ligne de partage des eaux', color: '#67e8f9' },
  { key: 'contours', label: 'Courbes de niveau', hint: 'Équidistance 100 m', color: '#cbd5e1' },
  { key: 'stations', label: 'Stations de mesure', hint: 'Stations fictives · télémétrie simulée', color: '#22d3ee' },
  { key: 'flowDirections', label: 'Directions D8', hint: 'Sens d’écoulement', color: '#e0f2fe' },
  { key: 'zones', label: 'Zonages environnementaux', hint: 'Zonages fictifs de démonstration', color: '#a3e635' },
  { key: 'flood', label: 'Emprise de crue', hint: 'Simulation HAND', color: '#60a5fa' },
  { key: 'outside', label: 'Terrain hors bassin', hint: 'Contexte topographique', color: '#94a3b8' },
];

export function LayerPanel({ onClose }: { onClose: () => void }) {
  const { layers, setLayers, streamThresholdKm2, setStreamThresholdKm2, network, terrain } = useAppState();
  const imported = terrain.source === 'imported';
  // MNT importé : ni occupation du sol, ni zonages (rien n'est inventé) ; la
  // couche « stations » y montre les stations réelles recherchées (V5.2).
  const bases = BASES.filter((b) => b.id !== 'landcover' || terrain.hasLandCover);
  const overlays = OVERLAYS.filter((o) => !imported || o.key !== 'zones').map((o) =>
    imported && o.key === 'contours'
      ? { ...o, hint: 'Équidistance adaptée au relief' }
      : imported && o.key === 'stations'
        ? { ...o, label: 'Stations observées', hint: 'Hub’Eau ou USGS · onglet Stations' }
        : o,
  );
  return (
    <motion.div
      initial={{ opacity: 0, x: 16, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 16, scale: 0.98 }}
      className="glass rounded-2xl w-[300px] max-h-[calc(100%-1.5rem)] overflow-y-auto p-4 flex flex-col gap-4 [&>*]:shrink-0"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="font-display text-[15px] font-semibold text-ink-50">Couches</div>
          <div className="text-[11px] text-ink-400">Fond cartographique et surcouches</div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div>
        <Eyebrow className="mb-2">Fond de carte</Eyebrow>
        <div className="grid grid-cols-2 gap-2">
          {bases.map((b) => {
            const active = layers.base === b.id;
            return (
              <button
                key={b.id}
                onClick={() => setLayers((l) => ({ ...l, base: b.id }))}
                data-demo-id={`fond-${b.id}`}
                className={cx(
                  'group relative rounded-xl p-2 text-left ring-1 ring-inset transition-all',
                  active ? 'ring-cyan-300/70 bg-cyan-300/[0.08]' : 'ring-white/[0.08] hover:ring-white/20',
                )}
              >
                <div className="h-12 rounded-lg mb-1.5 opacity-90" style={{ background: b.swatch }} />
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-100">
                  <span className={active ? 'text-cyan-300' : 'text-ink-400'}>{b.icon}</span>
                  {b.label}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <Eyebrow className="mb-1">Surcouches</Eyebrow>
        <div className="flex flex-col">
          {overlays.map((o) => (
            <label key={o.key} className="flex items-center justify-between gap-3 py-2 border-b border-white/[0.05] last:border-0 cursor-pointer">
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: o.color, boxShadow: `0 0 10px ${o.color}` }} />
                <span className="min-w-0">
                  <span className="block text-[13px] text-ink-100 leading-tight">{o.label}</span>
                  <span className="block text-[11px] text-ink-400 leading-tight">{o.hint}</span>
                </span>
              </span>
              <Switch checked={layers[o.key]} onChange={(v) => setLayers((l) => ({ ...l, [o.key]: v }))} label={o.label} />
            </label>
          ))}
        </div>
      </div>

      <div className="rounded-xl bg-black/20 ring-1 ring-inset ring-white/[0.06] p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-200 font-medium">Seuil d’initiation des cours d’eau</span>
          <span className="font-mono text-cyan-200">{fmt(streamThresholdKm2, 1)} km²</span>
        </div>
        <Slider label="Seuil d’initiation" value={streamThresholdKm2} min={1} max={40} step={0.5} onChange={setStreamThresholdKm2} className="mt-2" />
        <div className="text-[11px] text-ink-400 mt-1">
          {network.chains.length} tronçons · ordre max {network.maxOrder} · {fmt(network.totalLengthKm)} km · cellule{' '}
          {fmt(terrain.cellKm * 1000)} m
        </div>
      </div>
    </motion.div>
  );
}
