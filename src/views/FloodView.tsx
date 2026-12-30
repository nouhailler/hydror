import React from 'react';
import { AlertTriangle, Building2, CloudRain, Droplets, Factory, Pause, Play, RotateCcw, Tent, Waves, Landmark, House } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { RETURN_PERIODS } from '../data/basins';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { Badge, Button, Card, CardHeader, cx, fmt, roundSig, Segmented, Slider, Stat } from '../components/ui/ui';
import { LineChart, niceTicks } from '../components/ui/charts';
import { Page, PageHeader } from './PageHeader';

const POI_ICONS = {
  bourg: House,
  pont: Landmark,
  step: Factory,
  camping: Tent,
  za: Building2,
};

export function FloodView() {
  const {
    def,
    terrain,
    returnPeriod,
    setReturnPeriod,
    hydrograph,
    floodHour,
    setFloodHour,
    floodPlaying,
    setFloodPlaying,
    flood,
    floodAtPeak,
    peak,
    setLayers,
    setScreen,
    notify,
  } = useAppState();

  const q = hydrograph.at(floodHour);
  const pts = Array.from({ length: hydrograph.durationH * 4 + 1 }, (_, i) => ({ x: i / 4, y: hydrograph.at(i / 4) }));
  const yTicks = niceTicks(0, hydrograph.peak * 1.08, 5);
  const xTicks = niceTicks(0, hydrograph.durationH, 6);
  const phase = floodHour < hydrograph.timeToPeakH - 0.5 ? 'Montée de crue' : floodHour <= hydrograph.timeToPeakH + 0.5 ? 'Pic de crue' : 'Décrue';
  const severity = flood.floodedPois.length >= 3 || flood.urbanKm2 > 2 ? 'rose' : flood.floodedPois.length > 0 || flood.areaKm2 > 3 ? 'amber' : 'teal';

  return (
    <Page>
      <PageHeader
        eyebrow="Risque inondation"
        title="Estimation de crue"
        icon={<Waves className="w-6 h-6" />}
        description={
          <>
            Pluie de projet (Montana) sur le temps de concentration, débit de pointe par la méthode rationnelle, propagation par hydrogramme
            synthétique et cartographie des zones potentiellement inondables par la méthode HAND couplée à Manning-Strickler. Bassin synthétique de démonstration : ordres de grandeur, pas une simulation hydraulique.
          </>
        }
        actions={
          <Segmented
            value={returnPeriod}
            onChange={(T) => {
              setReturnPeriod(T);
              setFloodPlaying(false);
            }}
            options={RETURN_PERIODS.map((r) => ({ value: r.years, label: `T${r.years}`, demoId: `crue-t${r.years}` }))}
          />
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" data-demo-id="crue-indicateurs">
        <Stat label={`Débit à t = ${fmt(floodHour, 1)} h`} value={fmt(q)} unit="m³/s" accent="sky" icon={<Droplets className="w-4 h-4" />} hint={`Pointe ≈ ${fmt(roundSig(hydrograph.peak, 2))} m³/s (dont ${fmt(hydrograph.base)} de base) à ${fmt(hydrograph.timeToPeakH, 1)} h`} />
        <Stat label="Surélévation à l’exutoire" value={`+${fmt(flood.outletRiseM, 2)}`} unit="m" accent="amber" icon={<Waves className="w-4 h-4" />} hint={`Hauteur d’eau ${fmt(flood.outletStageM, 2)} m`} />
        <Stat label="Zone potentiellement inondable (estimation, hors lit mineur)" value={fmt(flood.areaKm2, 1)} unit="km²" accent="cyan" icon={<CloudRain className="w-4 h-4" />} hint={`Max. à la pointe : ${fmt(floodAtPeak.areaKm2, 1)} km²`} />
        <Stat label="Urbain potentiellement touché" value={fmt(flood.urbanKm2, 2)} unit="km²" accent="rose" icon={<Building2 className="w-4 h-4" />} hint={`${flood.floodedPois.length} enjeu(x) sur ${terrain.pois.length}`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-5">
        <Card className="overflow-hidden flex flex-col xl:min-h-[560px]" data-demo-id="crue-carte">
          <div className="p-5 pb-3 flex items-center justify-between gap-3">
            <CardHeader icon={<Waves className="w-4 h-4" />} accent="sky" title="Zone potentiellement inondable" subtitle={`${phase} · période de retour ${returnPeriod} ans`} />
            <Badge tone={severity} dot>
              {severity === 'rose' ? 'Exposition estimée élevée' : severity === 'amber' ? 'Exposition estimée modérée' : 'Exposition estimée faible'}
            </Badge>
          </div>
          <InteractiveMap
            className="h-[440px] xl:h-auto xl:flex-1 mx-3 mb-3 rounded-2xl"
            allow3D={false}
            layersOverride={{ flood: true, stations: true, zones: false, flowDirections: false }}
          />
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="p-5" data-demo-id="crue-hydrogramme">
            <CardHeader
              icon={<CloudRain className="w-4 h-4" />}
              title="Hydrogramme de crue à l’exutoire"
              subtitle={`Volume ruisselé ${fmt(hydrograph.volumeHm3, 1)} hm³ · i = ${fmt(peak.intensity, 1)} mm/h · ARF ${fmt(peak.arf, 2)}`}
            />
            <div className="mt-3">
              <LineChart
                height={240}
                series={[
                  { points: pts, color: '#38bdf8', fill: true, width: 2.6 },
                  { points: pts.filter((p) => p.x <= floodHour), color: '#fb7185', width: 3 },
                ]}
                xDomain={[0, hydrograph.durationH]}
                yDomain={[0, yTicks[yTicks.length - 1]]}
                xTicks={xTicks}
                yTicks={yTicks}
                formatX={(v) => `${fmt(v)} h`}
                xLabel="Temps depuis le début de l’épisode"
                marker={{ x: floodHour, color: '#fb7185' }}
                onScrub={(x) => {
                  setFloodPlaying(false);
                  setFloodHour(Math.round(x * 2) / 2);
                }}
                tooltip={(x) => (
                  <>
                    <div className="text-ink-400 text-[10px]">t = {fmt(x, 1)} h</div>
                    <div className="font-mono text-ink-50">{fmt(hydrograph.at(x))} m³/s</div>
                  </>
                )}
              />
            </div>
            <div className="flex items-center gap-3 mt-3">
              <Button
                variant="primary"
                size="sm"
                icon={floodPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                onClick={() => {
                  if (!floodPlaying && floodHour >= hydrograph.durationH) setFloodHour(0);
                  setFloodPlaying(!floodPlaying);
                }}
                data-demo-id="crue-animer"
              >
                {floodPlaying ? 'Pause' : 'Animer'}
              </Button>
              <Slider label="Instant de la simulation" value={floodHour} min={0} max={hydrograph.durationH} step={0.5} onChange={(v) => { setFloodPlaying(false); setFloodHour(v); }} accent="#fb7185" className="flex-1" />
              <button
                onClick={() => {
                  setFloodPlaying(false);
                  setFloodHour(Math.round(hydrograph.timeToPeakH * 2) / 2);
                }}
                className="w-8 h-8 rounded-lg text-ink-300 hover:text-white hover:bg-white/[0.06] flex items-center justify-center"
                aria-label="Aller à la pointe de crue"
                title="Aller à la pointe de crue"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </Card>

          <Card className="p-5" data-demo-id="crue-enjeux">
            <CardHeader
              icon={<AlertTriangle className="w-4 h-4" />}
              accent="rose"
              title="Enjeux exposés"
              subtitle="Enjeux fictifs en zone potentiellement inondable, ponts dont le tirant d’air estimé est dépassé"
            />
            <div className="flex flex-col gap-2 mt-4">
              {terrain.pois.map((p) => {
                const hit = flood.floodedPois.includes(p.id);
                const hitPeak = floodAtPeak.floodedPois.includes(p.id);
                const Icon = POI_ICONS[p.kind];
                return (
                  <div
                    key={p.id}
                    className={cx(
                      'flex items-center gap-3 p-2.5 rounded-xl ring-1 ring-inset transition-colors',
                      hit ? 'bg-rose-500/10 ring-rose-400/30' : 'bg-white/[0.02] ring-white/[0.06]',
                    )}
                  >
                    <span className={cx('w-8 h-8 rounded-lg flex items-center justify-center', hit ? 'bg-rose-400/20 text-rose-200' : 'bg-white/[0.05] text-ink-300')}>
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-ink-50 truncate">{p.name}</div>
                      <div className="text-[11px] text-ink-400">
                        {fmt(terrain.elev[p.cell])} m
                        {p.clearanceM !== undefined ? ` · tirant d’air ${fmt(p.clearanceM, 1)} m` : ` · ${fmt(terrain.hand[p.cell], 1)} m au-dessus du cours d’eau`}
                      </div>
                    </div>
                    {hit ? <Badge tone="rose">Potentiellement touché</Badge> : hitPeak ? <Badge tone="amber">À la pointe</Badge> : <Badge tone="teal">Hors emprise estimée</Badge>}
                  </div>
                );
              })}
              {terrain.pois.length === 0 && <div className="text-sm text-ink-400">Aucun enjeu recensé dans ce bassin.</div>}
            </div>
            <div className="flex gap-2 mt-4">
              <Button
                size="sm"
                className="flex-1"
                onClick={() => {
                  setLayers((l) => ({ ...l, flood: true }));
                  setScreen('map');
                  notify('Emprise de crue affichée sur la carte principale', 'info');
                }}
              >
                Voir sur la carte principale
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <p className="text-[11px] text-ink-500 leading-relaxed">
        Estimation simplifiée à visée pédagogique {def.source === 'imported' ? 'sur un MNT importé, avec des paramètres hydrologiques saisis comme hypothèses' : 'sur un bassin synthétique de démonstration'} (ce n’est pas une simulation hydraulique) : hydrogramme = débit de base + ruissellement de la méthode rationnelle, appliquée ici hors de son domaine usuel (bassins ≤ 10 km²), emprise par la méthode HAND : {def.name}, n = {def.manningN}, largeur de lit {def.channelWidthM} m à
        l’exutoire, coefficients de Montana a = {fmt(def.montanaA100 * (RETURN_PERIODS.find((r) => r.years === returnPeriod)?.ratio ?? 1), 1)} ; b ={' '}
        {def.montanaB}. Ne remplace pas une modélisation hydraulique 2D réglementaire (PPRI).
      </p>
    </Page>
  );
}
