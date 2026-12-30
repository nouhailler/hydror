import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Clock,
  FileText,
  GitBranch,
  Gauge,
  Mountain,
  Radio,
  ShieldCheck,
  Snowflake,
  SquareDashed,
  TrendingDown,
  Trees,
  Waves,
} from 'lucide-react';
import { STREAM_THRESHOLD_RANGE, useAppState } from '../state/AppState';
import { useObs } from '../state/ObsState';
import { ObservedStationsPanel } from '../components/ObservedStationsPanel';
import { LAND_COVER_CLASSES } from '../data/basins';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { ORDER_COLORS, STATUS_COLORS } from '../components/map/MapSvg';
import { DataStatusCard } from '../components/DataStatusCard';
import { ImportedDemCard } from '../components/ImportedDemCard';
import { Badge, Button, Card, CardHeader, cx, Eyebrow, fmt, ProgressBar, roundSig, Segmented, Slider, Stat } from '../components/ui/ui';
import { Donut, Sparkline } from '../components/ui/charts';

type Tab = 'synthese' | 'reseau' | 'stations';

export function MapView() {
  const { def, terrain } = useAppState();
  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-72px)]">
      <div data-demo-id="carte-principale" className="relative h-[60vh] min-h-[420px] lg:h-auto lg:flex-1 lg:min-h-0 lg:m-3 lg:mr-0 lg:rounded-3xl overflow-hidden lg:ring-1 lg:ring-white/[0.07]">
        <InteractiveMap
          className="absolute inset-0"
          topLeft={
            <div className="glass rounded-2xl px-3.5 py-2.5 hidden sm:block">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-teal-300 shadow-[0_0_10px_#5eead4] animate-shimmer" />
                <span className="text-[11px] uppercase tracking-[0.14em] text-ink-400 font-semibold">{def.region}</span>
              </div>
              <div className="font-display text-ink-50 font-semibold mt-0.5">
                {def.name} <span className="text-ink-400 font-normal">· {fmt(terrain.stats.areaKm2, 1)} km²</span>
              </div>
            </div>
          }
        />
      </div>
      <AnalysisPanel />
    </div>
  );
}

function AnalysisPanel() {
  const [tab, setTab] = useState<Tab>('synthese');
  const { reveal } = useObs();
  // Station observée sélectionnée sur la carte : afficher sa fiche.
  useEffect(() => {
    if (reveal > 0) setTab('stations');
  }, [reveal]);
  return (
    <aside className="lg:w-[440px] xl:w-[480px] shrink-0 [&>*]:shrink-0 lg:overflow-y-auto px-3 sm:px-4 lg:px-4 pt-4 pb-28 lg:pb-6 flex flex-col gap-4 -mt-6 lg:mt-0 relative z-10 rounded-t-3xl lg:rounded-none bg-abyss-950 lg:bg-transparent">
      <div className="lg:hidden w-12 h-1.5 rounded-full bg-white/15 self-center" />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        className="w-full"
        options={[
          { value: 'synthese', label: 'Synthèse', demoId: 'onglet-synthese' },
          { value: 'reseau', label: 'Réseau', demoId: 'onglet-reseau' },
          { value: 'stations', label: 'Stations', demoId: 'onglet-stations' },
        ]}
      />
      {tab === 'synthese' && <SynthesisTab />}
      {tab === 'reseau' && <NetworkTab />}
      {tab === 'stations' && <StationsTab />}
    </aside>
  );
}

function SynthesisTab() {
  const { terrain, setScreen, setReportBuilderOpen, peak, hydrograph, returnPeriod, def, setLayers } = useAppState();
  const s = terrain.stats;
  const imported = def.source === 'imported';
  const hiLabel = s.hypsometricIntegral > 0.6 ? 'Jeune (déséquilibre)' : s.hypsometricIntegral > 0.35 ? 'Mature (équilibre)' : 'Sénile (pénéplaine)';
  const curve = s.hypsometricCurve;
  return (
    <>
      <div data-demo-id="carte-synthese" className="relative overflow-hidden rounded-3xl p-5 surface">
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-cyan-400/10 blur-3xl" />
        <Eyebrow>Débit de pointe estimé · T = {returnPeriod} ans</Eyebrow>
        <div className="flex items-end justify-between gap-3 mt-1">
          <div>
            <div className="font-display text-[42px] leading-none font-semibold text-gradient-water tabular">≈ {fmt(roundSig(hydrograph.peak, 2))}</div>
            <div className="text-sm text-ink-300 mt-1">m³/s à l’exutoire (dont {fmt(def.baseflowM3s)} de base)</div>
          </div>
          <Sparkline
            values={Array.from({ length: 40 }, (_, k) => hydrograph.at((k / 39) * hydrograph.durationH))}
            className="w-32"
            height={50}
          />
        </div>
        <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/[0.07] text-xs">
          <div>
            <div className="text-ink-400">Temps de concentration</div>
            <div className="font-mono text-ink-50 mt-0.5">{fmt(peak.tc, 1)} h</div>
          </div>
          <div>
            <div className="text-ink-400">Intensité de projet</div>
            <div className="font-mono text-ink-50 mt-0.5">{fmt(peak.intensity, 1)} mm/h</div>
          </div>
          <div>
            <div className="text-ink-400">Coef. C composite</div>
            <div className="font-mono text-ink-50 mt-0.5">{fmt(s.compositeC, 2)}</div>
          </div>
        </div>
        <p className="text-[11px] text-ink-400 leading-snug mt-3">
          {s.areaKm2 > 10 ? `Méthode rationnelle appliquée hors de son domaine usuel (bassin de ${fmt(s.areaKm2)} km²)` : 'Méthode rationnelle'} : ordre de grandeur
          indicatif{imported ? ' — relief issu du MNT importé, paramètres hydrologiques saisis comme hypothèses.' : ' sur données synthétiques.'}
        </p>
        <div className="flex gap-2 mt-4">
          <Button variant="primary" size="sm" icon={<Waves className="w-4 h-4" />} onClick={() => setScreen('flood')} className="flex-1">
            Simuler la crue
          </Button>
          <Button size="sm" icon={<FileText className="w-4 h-4" />} onClick={() => setReportBuilderOpen(true)} className="flex-1">
            Générer un rapport
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Surface (A)" value={fmt(s.areaKm2, 1)} unit="km²" icon={<SquareDashed className="w-4 h-4" />} hint={`Périmètre ${fmt(s.perimeterKm, 1)} km`} />
        <Stat
          label="Compacité de Gravelius"
          value={fmt(s.graveliusKc, 2)}
          accent="amber"
          icon={<GitBranch className="w-4 h-4" />}
          hint={s.graveliusKc < 1.25 ? 'Forme ramassée' : s.graveliusKc < 1.5 ? 'Forme ovoïde' : 'Forme allongée'}
        />
        <Stat
          label="Altitude moyenne"
          value={fmt(s.meanElevationM)}
          unit="m"
          accent="teal"
          icon={<Mountain className="w-4 h-4" />}
          hint={`${fmt(s.minElevationM)} → ${fmt(s.maxElevationM)} m`}
        />
        <Stat label="Pente moyenne" value={fmt(s.meanSlopeDeg, 1)} unit="°" accent="rose" icon={<TrendingDown className="w-4 h-4" />} hint={`Talweg : ${fmt(s.mainChannelSlope * 100, 2)} %`} />
      </div>

      <Card className="p-4">
        <CardHeader
          icon={<Mountain className="w-4 h-4" />}
          title="Courbe hypsométrique"
          subtitle={`HI = ${fmt(s.hypsometricIntegral, 2)} · stade ${hiLabel.toLowerCase()}`}
          actions={
            <Button variant="ghost" size="sm" onClick={() => setScreen('hypsometry')}>
              Détail <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          }
        />
        <svg viewBox="0 0 300 120" className="w-full mt-3">
          <defs>
            <linearGradient id="hy-mini" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((t) => (
            <line key={t} x1="0" x2="300" y1={10 + t * 100} y2={10 + t * 100} stroke="rgb(148 180 220 / 0.1)" strokeDasharray="3 4" />
          ))}
          <line x1="0" y1="10" x2="300" y2="110" stroke="rgb(148 180 220 / 0.3)" strokeDasharray="4 4" />
          <path
            d={`${curve.map((p, i) => `${i ? 'L' : 'M'}${(p.aRel * 300).toFixed(1)} ${(10 + (1 - p.hRel) * 100).toFixed(1)}`).join('')}L0 110Z`}
            fill="url(#hy-mini)"
          />
          <path
            d={curve.map((p, i) => `${i ? 'L' : 'M'}${(p.aRel * 300).toFixed(1)} ${(10 + (1 - p.hRel) * 100).toFixed(1)}`).join('')}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
        <div className="flex justify-between text-[10px] font-mono text-ink-500 mt-1">
          <span>a/A = 0</span>
          <span>a/A = 1</span>
        </div>
      </Card>

      {imported ? (
        <ImportedDemCard />
      ) : (
      <>
      <Card className="p-4">
        <CardHeader
          icon={<Trees className="w-4 h-4" />}
          accent="lime"
          title="Occupation du sol"
          subtitle="Occupation procédurale · classes type CORINE"
          actions={
            <Button variant="ghost" size="sm" onClick={() => setScreen('landcover')}>
              Scénarios <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          }
        />
        <div className="flex items-center gap-4 mt-3">
          <Donut
            size={120}
            thickness={14}
            parts={LAND_COVER_CLASSES.map((c) => ({ value: s.landCoverPercent[c.id], color: c.color, label: c.name }))}
            center={
              <>
                <span className="font-display text-lg font-semibold text-ink-50">{fmt(s.compositeC, 2)}</span>
                <span className="text-[10px] text-ink-400">C moyen</span>
              </>
            }
          />
          <div className="flex-1 flex flex-col gap-1.5 min-w-0">
            {LAND_COVER_CLASSES.filter((c) => s.landCoverPercent[c.id] > 0.05).map((c) => (
              <div key={c.id} className="flex items-center gap-2 text-xs">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                <span className="flex-1 truncate text-ink-200">{c.shortName}</span>
                <span className="font-mono text-ink-100 tabular">{fmt(s.landCoverPercent[c.id], 1)} %</span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <CardHeader
          icon={<ShieldCheck className="w-4 h-4" />}
          accent="teal"
          title="Zonages environnementaux"
          subtitle={`Zonages fictifs de démonstration · ${fmt(s.zonesPercent, 1)} % du bassin`}
          actions={
            <Button variant="ghost" size="sm" onClick={() => setLayers((l) => ({ ...l, zones: !l.zones }))}>
              Carte
            </Button>
          }
        />
        <div className="flex flex-col gap-3 mt-3">
          {def.zones.map((z) => {
            const km2 = s.zonesKm2[z.kind];
            const color = z.kind === 'natura2000' ? '#a3e635' : z.kind === 'znieff' ? '#fbbf24' : '#38bdf8';
            return (
              <div key={z.kind}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold" style={{ color }}>
                      {z.label}
                    </span>
                    <span className="text-ink-400 truncate">{z.name}</span>
                  </span>
                  <span className="font-mono text-ink-100 shrink-0">{fmt(km2, 1)} km²</span>
                </div>
                <ProgressBar value={(km2 / s.areaKm2) * 100} color={color} className="mt-1.5" />
              </div>
            );
          })}
        </div>
      </Card>
      </>
      )}

      <DataStatusCard />
    </>
  );
}

function NetworkTab() {
  const { terrain, network, streamThresholdKm2, setStreamThresholdKm2, setLayers, layers, notify } = useAppState();
  const s = terrain.stats;
  const maxLen = Math.max(...network.lengthByOrderKm.slice(1));
  return (
    <>
      <Card className="p-4">
        <CardHeader icon={<GitBranch className="w-4 h-4" />} title="Extraction du réseau (D8)" subtitle="Comblement Priority-Flood · directions D8 · accumulation" />
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-ink-300">Seuil d’initiation des cours d’eau</span>
            <span className="font-mono text-cyan-200">{fmt(streamThresholdKm2, 1)} km²</span>
          </div>
          <Slider label="Seuil d’initiation" value={streamThresholdKm2} min={STREAM_THRESHOLD_RANGE.min} max={STREAM_THRESHOLD_RANGE.max} step={0.5} onChange={setStreamThresholdKm2} className="mt-2" />
          <div className="flex justify-between text-[10px] text-ink-500 font-mono">
            <span>Réseau dense</span>
            <span>Réseau principal</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          {[
            ['Ordre max.', String(network.maxOrder), ''],
            ['Densité Dd', fmt(network.drainageDensity, 2), 'km/km²'],
            ['Bifurcation Rb', fmt(network.bifurcationRatio, 2), ''],
          ].map(([l, v, u]) => (
            <div key={l} className="rounded-xl bg-black/20 ring-1 ring-inset ring-white/[0.06] p-2.5">
              <div className="text-[10.5px] text-ink-400">{l}</div>
              <div className="font-display text-lg text-ink-50 font-semibold">
                {v} <span className="text-[10px] text-ink-400 font-sans font-normal">{u}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-3">
          <Button
            size="sm"
            variant={layers.flowDirections ? 'subtle' : 'secondary'}
            className="flex-1"
            onClick={() => setLayers((l) => ({ ...l, flowDirections: !l.flowDirections }))}
          >
            {layers.flowDirections ? 'Masquer' : 'Afficher'} les flèches D8
          </Button>
          <Button
            size="sm"
            className="flex-1"
            onClick={() => {
              setLayers((l) => ({ ...l, base: 'accumulation', streams: true }));
              notify('Fond « accumulation de flux » affiché', 'info');
            }}
          >
            Carte d’accumulation
          </Button>
        </div>
      </Card>

      <Card className="p-4" data-demo-id="reseau-strahler">
        <CardHeader icon={<Waves className="w-4 h-4" />} accent="sky" title="Classification de Strahler" subtitle="Nombre et longueur des tronçons par ordre" />
        <div className="flex flex-col gap-2.5 mt-4">
          {network.countByOrder.slice(1).map((count, k) => {
            const order = k + 1;
            const len = network.lengthByOrderKm[order];
            return (
              <div key={order} className="grid grid-cols-[28px_1fr_auto] items-center gap-3">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-semibold text-abyss-950"
                  style={{ background: ORDER_COLORS[order - 1] }}
                >
                  {order}
                </span>
                <div>
                  <ProgressBar value={(len / maxLen) * 100} color={ORDER_COLORS[order - 1]} />
                  <div className="text-[10.5px] text-ink-400 mt-1">
                    {count} tronçon{count > 1 ? 's' : ''} · longueur moyenne {fmt(len / Math.max(1, count), 1)} km
                  </div>
                </div>
                <span className="font-mono text-xs text-ink-100 tabular">{fmt(len, 1)} km</span>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="p-4">
        <CardHeader icon={<Clock className="w-4 h-4" />} accent="amber" title="Talweg principal & temps de réponse" />
        <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 mt-4 text-xs">
          <dt className="text-ink-400">Longueur du talweg</dt>
          <dd className="text-right font-mono text-ink-50">{fmt(s.mainChannelLengthKm, 1)} km</dd>
          <dt className="text-ink-400">Pente (10–85 %)</dt>
          <dd className="text-right font-mono text-ink-50">{fmt(s.mainChannelSlope * 1000, 1)} m/km</dd>
          <dt className="text-ink-400">Rectangle équivalent</dt>
          <dd className="text-right font-mono text-ink-50">
            {s.equivalentRectangle ? `${fmt(s.equivalentRectangle.lengthKm, 1)} × ${fmt(s.equivalentRectangle.widthKm, 1)} km` : '—'}
          </dd>
          <dt className="text-ink-400">Temps de concentration</dt>
          <dd className="text-right font-mono text-ink-50">{fmt(s.concentrationTimeH, 1)} h (Giandotti)</dd>
          <dt className="text-ink-400">Résolution de calcul</dt>
          <dd className="text-right font-mono text-ink-50">{fmt(terrain.cellKm * 1000)} m · {fmt(terrain.maskCount)} cellules</dd>
        </dl>
      </Card>
    </>
  );
}

function StationsTab() {
  const { def, telemetry, setSelectedStationId, terrain } = useAppState();
  if (def.source === 'imported') return <ObservedStationsPanel />;
  return (
    <>
      <Card className="p-4">
        <CardHeader icon={<Radio className="w-4 h-4" />} title="Réseau de mesure" subtitle="Stations fictives · séries simulées, rafraîchies toutes les 5 s" actions={<Badge tone="amber" dot>Simulation</Badge>} />
      </Card>
      {def.stations.map((st) => {
        const live = telemetry.find((t) => t.id === st.id);
        const placement = terrain.stations.find((p) => p.role === st.role);
        if (!live || !placement) return null;
        const color = STATUS_COLORS[live.status];
        return (
          <button
            key={st.id}
            onClick={() => setSelectedStationId(st.id)}
            className="surface surface-hover rounded-2xl p-4 text-left flex flex-col gap-3 hover:-translate-y-0.5"
          >
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl flex items-center justify-center ring-1 ring-inset ring-white/10" style={{ background: `${color}1f`, color }}>
                {st.type === 'snotel' ? <Snowflake className="w-5 h-5" /> : <Gauge className="w-5 h-5" />}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-ink-50 truncate">{st.name}</div>
                <div className="text-[11px] text-ink-400">
                  {st.id} · {fmt(terrain.elev[placement.cell])} m · {fmt(terrain.acc[placement.cell] * terrain.cellAreaKm2, 0)} km² drainés
                </div>
              </div>
              <Badge tone={live.status === 'normal' ? 'teal' : live.status === 'vigilance' ? 'amber' : 'rose'}>
                {live.status === 'normal' ? 'Nominal' : live.status === 'vigilance' ? 'Vigilance' : 'Alerte'}
              </Badge>
            </div>
            <div className="flex items-end gap-4">
              <div>
                <div className="font-display text-2xl font-semibold text-ink-50 tabular">
                  {fmt(live.discharge, live.discharge < 10 ? 2 : 1)}
                  <span className="text-xs text-ink-400 font-sans font-normal ml-1">m³/s</span>
                </div>
                <div className={cx('text-[11px]', 'text-ink-400')}>
                  H {fmt(live.gaugeHeight, 2)} m{live.swe !== undefined ? ` · SWE ${fmt(live.swe)} mm` : ` · ${fmt(live.temperature, 1)} °C`}
                </div>
              </div>
              <Sparkline values={live.history.slice(-48).map((h) => h.discharge)} color={color} className="flex-1" height={44} />
            </div>
          </button>
        );
      })}
    </>
  );
}
