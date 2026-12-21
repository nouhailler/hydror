import React, { useEffect, useState } from 'react';
import { AlertTriangle, CircleDot, FileUp, Save } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { crsLabel } from '../data/provenance';
import { importedParams, type HydroParams } from '../lib/dem/importedBasins';
import { Badge, Button, Card, CardHeader, fmt } from './ui/ui';

const FIELDS: { k: keyof HydroParams; label: string; step: number; min: number; max: number }[] = [
  { k: 'runoffC', label: 'Coefficient C', step: 0.05, min: 0.01, max: 1 },
  { k: 'montanaA100', label: 'Montana a₁₀₀ (mm/h)', step: 1, min: 1, max: 500 },
  { k: 'montanaB', label: 'Montana b', step: 0.01, min: 0.05, max: 0.95 },
  { k: 'baseflowM3s', label: 'Débit de base (m³/s)', step: 0.5, min: 0, max: 100000 },
  { k: 'manningN', label: 'Manning n', step: 0.005, min: 0.01, max: 0.2 },
  { k: 'channelWidthM', label: 'Largeur du lit (m)', step: 1, min: 1, max: 5000 },
];

/** Fiche d'un MNT importé : traçabilité, exutoire, paramètres hydrologiques (hypothèses). */
export function ImportedDemCard() {
  const { def, terrain, setMapTool, changeOutlet, updateHydroParams, busy } = useAppState();
  const info = def.imported!;
  const [p, setP] = useState<HydroParams>(() => importedParams(def));
  useEffect(() => setP(importedParams(def)), [def]);
  const valid = p.runoffC > 0 && p.runoffC <= 1 && p.montanaA100 > 0 && p.montanaB > 0 && p.montanaB < 1 && p.baseflowM3s >= 0 && p.manningN > 0 && p.channelWidthM > 0;
  const dirty = FIELDS.some((f) => p[f.k] !== importedParams(def)[f.k]);
  return (
    <Card className="p-4" data-testid="imported-dem-card">
      <CardHeader icon={<FileUp className="w-4 h-4" />} accent="cyan" title="MNT importé" subtitle={`« ${info.fileName} » · importé le ${new Date(info.importedAt).toLocaleDateString('fr-FR')}`} actions={<Badge tone="sky">Importée</Badge>} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] mt-3">
        <dt className="text-ink-400">Système</dt>
        <dd className="text-ink-100">{crsLabel(def)}</dd>
        <dt className="text-ink-400">Grille</dt>
        <dd className="text-ink-100 font-mono">
          {terrain.grid.w} × {terrain.grid.h} · {fmt(terrain.grid.dxKm * 1000, 1)} × {fmt(terrain.grid.dyKm * 1000, 1)} m
        </dd>
        <dt className="text-ink-400">Source déclarée</dt>
        <dd className="text-ink-100">{info.declaredSource || <span className="text-ink-500">non déclarée</span>}</dd>
        <dt className="text-ink-400">Licence déclarée</dt>
        <dd className="text-ink-100">{info.declaredLicence || <span className="text-ink-500">non déclarée</span>}</dd>
        <dt className="text-ink-400">Exutoire</dt>
        <dd className="text-ink-100">{info.outletMode === 'user' ? 'choisi sur la carte' : 'automatique (sortie la plus drainante)'}</dd>
      </dl>
      {terrain.edgeContactCells > 0 && (
        <div className="flex gap-2 text-[12px] leading-snug rounded-xl px-3 py-2 mt-3 ring-1 ring-inset bg-amber-300/[0.07] ring-amber-200/20 text-amber-100" role="alert">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
          Le bassin touche le bord du MNT ou une zone NoData ({fmt(terrain.edgeContactCells)} cellules) : il est peut-être tronqué. Surface, réseau et débits sont alors sous-estimés.
        </div>
      )}
      <Button size="sm" variant="subtle" className="mt-3 w-full" icon={<CircleDot className="w-4 h-4" />} disabled={!!busy} onClick={() => setMapTool('outlet')}>
        Placer l’exutoire sur la carte
      </Button>
      {info.outletMode === 'user' && (
        <Button size="sm" variant="ghost" className="mt-1 w-full" disabled={!!busy} onClick={() => changeOutlet(null)}>
          Revenir à l’exutoire automatique
        </Button>
      )}
      <div className="flex items-center gap-2 mt-4">
        <span className="text-[12px] font-semibold text-ink-100">Paramètres hydrologiques</span>
        <Badge tone="rose">Hypothèses</Badge>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        {FIELDS.map((f) => (
          <label key={f.k} className="flex flex-col gap-1">
            <span className="text-[11px] text-ink-400">{f.label}</span>
            <input
              type="number"
              step={f.step}
              min={f.min}
              max={f.max}
              value={Number.isFinite(p[f.k]) ? p[f.k] : ''}
              onChange={(e) => setP({ ...p, [f.k]: Number(e.target.value) })}
              className="h-8 px-2.5 rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 text-[13px] text-ink-50 font-mono focus:outline-none focus:ring-cyan-300/50"
            />
          </label>
        ))}
      </div>
      {!valid && <p className="text-[11px] text-rose-200 mt-2">Paramètres hors bornes (0 &lt; C ≤ 1, 0 &lt; b &lt; 1, valeurs positives).</p>}
      <Button size="sm" className="mt-3 w-full" icon={<Save className="w-4 h-4" />} disabled={!valid || !dirty} onClick={() => updateHydroParams(p)}>
        Enregistrer les hypothèses
      </Button>
      <p className="text-[11px] text-ink-400 leading-snug mt-2">
        Aucune occupation du sol, pluie ou station n’est associée au MNT : ces paramètres, uniformes sur le bassin, déterminent seuls l’estimation de crue.
      </p>
    </Card>
  );
}
