import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AreaChart, Download, FileSpreadsheet, Image as ImageIcon, Mountain, Ruler, Sigma, TrendingDown } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { Badge, Button, Card, CardHeader, fmt, Slider, Stat } from '../components/ui/ui';
import { LineChart, niceTicks } from '../components/ui/charts';
import { exportMorphometryCsv, exportPng, exportSvg } from '../lib/export';
import { hypsoColor } from '../lib/render';
import { Page, PageHeader } from './PageHeader';

export function HypsometryView() {
  const { def, terrain, network, notify } = useAppState();
  const s = terrain.stats;
  const [threshold, setThreshold] = useState(Math.round(s.meanElevationM / 10) * 10);
  useEffect(() => setThreshold(Math.round(s.meanElevationM / 10) * 10), [s.meanElevationM]);
  const chartRef = useRef<SVGSVGElement>(null);

  const sortedElev = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < terrain.mask.length; i++) if (terrain.mask[i]) arr.push(terrain.elev[i]);
    return arr.sort((a, b) => a - b);
  }, [terrain]);
  const above = useMemo(() => {
    let lo = 0;
    let hi = sortedElev.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sortedElev[m] < threshold) lo = m + 1;
      else hi = m;
    }
    return (sortedElev.length - lo) / sortedElev.length;
  }, [sortedElev, threshold]);

  const hi = s.hypsometricIntegral;
  const stage = hi > 0.6 ? { t: 'Jeunesse', d: 'Relief peu entaillé, incision active : forte production sédimentaire.', tone: 'rose' as const } : hi > 0.35 ? { t: 'Maturité', d: 'Équilibre entre incision et dénudation : vallées ouvertes, réseau bien hiérarchisé.', tone: 'teal' as const } : { t: 'Vieillesse', d: 'Relief aplani (monadnock), faible énergie du relief.', tone: 'amber' as const };

  const yTicks = niceTicks(s.minElevationM, s.maxElevationM, 6);
  const histMax = Math.max(...s.elevationHistogram.map((b) => b.areaKm2));

  return (
    <Page>
      <PageHeader
        eyebrow="Morphométrie"
        title="Analyse hypsométrique"
        icon={<AreaChart className="w-6 h-6" />}
        description={
          <>
            Répartition des surfaces du bassin <b className="text-ink-100">{def.name}</b> par tranche d’altitude, calculée sur les{' '}
            {fmt(terrain.maskCount)} cellules du MNT délimité. Dénivelé ΔH = {fmt(s.reliefM)} m.
          </>
        }
        actions={
          <>
            <Button
              size="sm"
              icon={<ImageIcon className="w-4 h-4" />}
              onClick={async () => {
                if (chartRef.current) {
                  await exportPng(chartRef.current, `hypsometrie-${def.id}.png`, 192, '#091629');
                  notify('Courbe exportée en PNG');
                }
              }}
            >
              PNG
            </Button>
            <Button
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={() => {
                if (chartRef.current) {
                  exportSvg(chartRef.current, `hypsometrie-${def.id}.svg`);
                  notify('Courbe exportée en SVG');
                }
              }}
            >
              SVG
            </Button>
            <Button
              size="sm"
              variant="subtle"
              icon={<FileSpreadsheet className="w-4 h-4" />}
              onClick={() => {
                exportMorphometryCsv(def, terrain, network);
                notify('Paramètres morphométriques exportés');
              }}
            >
              Paramètres CSV
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Intégrale hypsométrique" value={fmt(hi, 3)} icon={<Sigma className="w-4 h-4" />} hint="HI = (Hmoy − Hmin) / (Hmax − Hmin)" />
        <Stat label="Altitude moyenne" value={fmt(s.meanElevationM)} unit="m" accent="teal" icon={<Mountain className="w-4 h-4" />} hint={`Médiane ${fmt(s.medianElevationM)} m`} />
        <Stat label="Dénivelé" value={fmt(s.reliefM)} unit="m" accent="amber" icon={<Ruler className="w-4 h-4" />} hint={`${fmt(s.minElevationM)} → ${fmt(s.maxElevationM)} m`} />
        <Stat label="Pente moyenne" value={fmt(s.meanSlopeDeg, 1)} unit="°" accent="rose" icon={<TrendingDown className="w-4 h-4" />} hint={`${fmt(s.meanSlopePercent, 1)} % · MNT ${fmt(terrain.cellKm * 1000)} m`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.6fr_1fr] gap-5">
        <Card className="p-5" data-demo-id="hypso-courbe">
          <CardHeader
            icon={<AreaChart className="w-4 h-4" />}
            title="Courbe hypsométrique"
            subtitle="Proportion de surface située au-dessus de chaque altitude"
            actions={<Badge tone={stage.tone}>Stade : {stage.t}</Badge>}
          />
          <div className="mt-4">
            <LineChart
              svgRef={chartRef}
              height={340}
              series={[
                {
                  points: [
                    { x: 0, y: s.maxElevationM },
                    { x: 1, y: s.minElevationM },
                  ],
                  color: 'rgb(148 180 220 / 0.45)',
                  dashed: true,
                  width: 1.4,
                },
                { points: s.hypsometricCurve.map((p) => ({ x: p.aRel, y: p.altM })), color: '#22d3ee', fill: true, width: 3 },
              ]}
              xDomain={[0, 1]}
              yDomain={[yTicks[0] > s.minElevationM ? s.minElevationM : yTicks[0], Math.max(s.maxElevationM, yTicks[yTicks.length - 1])]}
              xTicks={[0, 0.2, 0.4, 0.6, 0.8, 1]}
              yTicks={yTicks}
              formatX={(v) => `${fmt(v * 100)} %`}
              formatY={(v) => fmt(v)}
              xLabel="Surface relative cumulée a/A"
              yLabel="Altitude (m)"
              marker={{ y: threshold, color: '#fcd34d' }}
              tooltip={(x) => {
                const pts = s.hypsometricCurve;
                let alt = pts[pts.length - 1].altM;
                for (let k = 1; k < pts.length; k++) {
                  if (pts[k].aRel >= x) {
                    const p0 = pts[k - 1];
                    const p1 = pts[k];
                    const f = (x - p0.aRel) / (p1.aRel - p0.aRel || 1);
                    alt = p0.altM + (p1.altM - p0.altM) * f;
                    break;
                  }
                }
                return (
                  <>
                    <div className="text-ink-400 text-[10px]">{fmt(x * 100, 1)} % du bassin au-dessus de</div>
                    <div className="font-mono text-ink-50 text-sm">{fmt(alt)} m</div>
                    <div className="text-ink-400 text-[10px]">{fmt(x * s.areaKm2)} km²</div>
                  </>
                );
              }}
            />
          </div>
          <div className="mt-4 rounded-2xl bg-black/20 ring-1 ring-inset ring-white/[0.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-ink-100 font-medium">Réglette altimétrique</span>
              <span className="font-mono text-amber-200 text-sm">{fmt(threshold)} m</span>
            </div>
            <Slider label="Seuil d’altitude" value={threshold} min={Math.floor(s.minElevationM / 10) * 10} max={Math.ceil(s.maxElevationM / 10) * 10} step={10} onChange={setThreshold} accent="#fcd34d" className="mt-2" />
            <div className="grid grid-cols-2 gap-3 mt-3">
              <div>
                <div className="text-[11px] text-ink-400">Au-dessus du seuil</div>
                <div className="font-display text-xl text-ink-50 font-semibold tabular">
                  {fmt(above * s.areaKm2)} km² <span className="text-sm text-amber-200">· {fmt(above * 100, 1)} %</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] text-ink-400">En dessous du seuil</div>
                <div className="font-display text-xl text-ink-50 font-semibold tabular">
                  {fmt((1 - above) * s.areaKm2)} km² <span className="text-sm text-cyan-200">· {fmt((1 - above) * 100, 1)} %</span>
                </div>
              </div>
            </div>
            <div className="text-[11px] text-ink-500 mt-2">Utile pour estimer la surface enneigée (limite pluie-neige) ou les zones au-dessus d’une cote de référence.</div>
          </div>
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="p-5" data-demo-id="hypso-histogramme">
            <CardHeader icon={<Mountain className="w-4 h-4" />} accent="teal" title="Histogramme altimétrique" subtitle="Surface par tranche d’altitude" />
            <div className="flex flex-col gap-1.5 mt-4">
              {[...s.elevationHistogram].reverse().map((b) => {
                const t = ((b.fromM + b.toM) / 2 - s.minElevationM) / s.reliefM;
                const [r, g, bl] = hypsoColor(t);
                const active = threshold >= b.fromM && threshold < b.toM;
                return (
                  <div key={b.fromM} className="grid grid-cols-[82px_1fr_56px] items-center gap-2 text-[11px]">
                    <span className={`font-mono ${active ? 'text-amber-200' : 'text-ink-400'}`}>
                      {fmt(b.fromM)}–{fmt(b.toM)}
                    </span>
                    <div className="h-3.5 rounded-md bg-white/[0.04] overflow-hidden">
                      <div className="h-full rounded-md transition-all" style={{ width: `${(b.areaKm2 / histMax) * 100}%`, background: `rgb(${r},${g},${bl})`, outline: active ? '1.5px solid #fcd34d' : undefined }} />
                    </div>
                    <span className="font-mono text-ink-200 text-right">{fmt(b.areaKm2)} km²</span>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="p-5" data-demo-id="hypso-interpretation">
            <CardHeader icon={<Sigma className="w-4 h-4" />} accent={stage.tone} title={`Interprétation — ${stage.t}`} subtitle="Classification de Strahler (1952)" />
            <p className="text-sm text-ink-300 mt-3 leading-relaxed">{stage.d}</p>
            <div className="relative h-2.5 rounded-full mt-4 bg-gradient-to-r from-amber-300/70 via-teal-300/70 to-rose-400/70">
              <div className="absolute -top-1 w-1.5 h-4.5 rounded-full bg-white shadow" style={{ left: `calc(${hi * 100}% - 3px)`, height: 18 }} />
            </div>
            <div className="flex justify-between text-[10px] font-mono text-ink-500 mt-1.5">
              <span>0 · vieillesse</span>
              <span>0,35</span>
              <span>0,60</span>
              <span>1 · jeunesse</span>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-demo-id="hypso-indices">
        <Card className="p-4">
          <div className="text-[11px] text-ink-400">Indice de compacité de Gravelius</div>
          <div className="font-display text-2xl text-ink-50 font-semibold mt-1">Kc = {fmt(s.graveliusKc, 2)}</div>
          <p className="text-xs text-ink-300 mt-1.5 leading-relaxed">
            Kc = 0,28 · P / √A. {s.graveliusKc < 1.25 ? 'Bassin ramassé : concentration rapide des écoulements.' : s.graveliusKc < 1.5 ? 'Bassin ovoïde : concomitance modérée des ondes de crue.' : 'Bassin allongé : écoulements étalés dans le temps.'}
          </p>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-ink-400">Rectangle équivalent</div>
          <div className="font-display text-2xl text-ink-50 font-semibold mt-1">
            {s.equivalentRectangle ? `${fmt(s.equivalentRectangle.lengthKm, 1)} × ${fmt(s.equivalentRectangle.widthKm, 1)} km` : '—'}
          </div>
          <p className="text-xs text-ink-300 mt-1.5 leading-relaxed">Rectangle de même surface et même périmètre, utilisé pour comparer le comportement hydrologique des bassins.</p>
        </Card>
        <Card className="p-4">
          <div className="text-[11px] text-ink-400">Indice de pente global</div>
          <div className="font-display text-2xl text-ink-50 font-semibold mt-1">
            Ig = {s.equivalentRectangle ? fmt((sortedElev[Math.floor(sortedElev.length * 0.95)] - sortedElev[Math.floor(sortedElev.length * 0.05)]) / s.equivalentRectangle.lengthKm, 1) : '—'} m/km
          </div>
          <p className="text-xs text-ink-300 mt-1.5 leading-relaxed">Dénivelée D (5 %–95 % de la surface) rapportée à la longueur du rectangle équivalent.</p>
        </Card>
      </div>
    </Page>
  );
}
