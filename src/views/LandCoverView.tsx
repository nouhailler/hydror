import React, { useDeferredValue, useMemo } from 'react';
import { Building2, Droplets, Image as ImageIcon, RotateCcw, Sliders, Trees, Waves } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { LAND_COVER_CLASSES } from '../data/basins';
import { landCoverStats, simulateLandCover } from '../lib/hydro';
import { peakDischarge } from '../lib/flood';
import { renderLandCover } from '../lib/render';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { Badge, Button, Card, CardHeader, cx, fmt, fmtSigned, Slider, Stat } from '../components/ui/ui';
import { Donut } from '../components/ui/charts';
import { Page, PageHeader } from './PageHeader';

export function LandCoverView() {
  const { terrain } = useAppState();
  return terrain.hasLandCover ? <LandCoverContent /> : <NoLandCover />;
}

/** MNT importé : aucune occupation du sol n'est disponible ni inventée. */
function NoLandCover() {
  const { def, setScreen } = useAppState();
  return (
    <Page>
      <PageHeader
        eyebrow="Hydrologie de surface"
        title="Occupation du sol & ruissellement"
        icon={<Trees className="w-6 h-6" />}
        description="Aucune occupation du sol n’est associée à un MNT importé : le logiciel n’en invente pas."
      />
      <Card className="p-5 max-w-2xl" data-testid="no-landcover">
        <CardHeader icon={<Droplets className="w-4 h-4" />} title="Ruissellement : coefficient saisi" subtitle={def.name} actions={<Badge tone="rose">Hypothèse</Badge>} />
        <p className="text-sm text-ink-300 leading-relaxed mt-3">
          Le coefficient de ruissellement est uniforme sur le bassin : C = <span className="font-mono text-ink-50">{fmt(def.imported?.runoffC ?? 0, 2)}</span>, valeur saisie par
          l’utilisateur. La simulation d’imperméabilisation, qui suppose une carte d’occupation du sol, n’est pas disponible pour ce bassin.
        </p>
        <Button size="sm" className="mt-4" onClick={() => setScreen('map')}>
          Modifier les hypothèses (fiche du MNT)
        </Button>
      </Card>
    </Page>
  );
}

function LandCoverContent() {
  const { def, terrain, urbanDelta, setUrbanDelta, returnPeriod, setLayers, setScreen } = useAppState();
  const s = terrain.stats;
  const deferredDelta = useDeferredValue(urbanDelta);

  const simulated = useMemo(() => simulateLandCover(terrain, deferredDelta), [terrain, deferredDelta]);
  const stats = useMemo(() => landCoverStats(terrain, simulated), [terrain, simulated]);
  const raster = useMemo(() => renderLandCover(terrain, simulated, { scale: 3 }), [terrain, simulated]);
  const baseQ = useMemo(() => peakDischarge(def, terrain, s.compositeC, returnPeriod).q, [def, terrain, s.compositeC, returnPeriod]);
  const simQ = useMemo(() => peakDischarge(def, terrain, stats.compositeC, returnPeriod).q, [def, terrain, stats.compositeC, returnPeriod]);
  const dQ = ((simQ - baseQ) / baseQ) * 100;
  const dC = ((stats.compositeC - s.compositeC) / s.compositeC) * 100;

  return (
    <Page>
      <PageHeader
        eyebrow="Hydrologie de surface"
        title="Occupation du sol & ruissellement"
        icon={<Trees className="w-6 h-6" />}
        description="Occupation du sol procédurale (classes inspirées de CORINE, non issues d’un inventaire réel), coefficients de ruissellement de la méthode rationnelle et simulation spatialisée de l’imperméabilisation."
        actions={
          <Button
            size="sm"
            icon={<ImageIcon className="w-4 h-4" />}
            onClick={() => {
              setLayers((l) => ({ ...l, base: 'landcover' }));
              setScreen('map');
            }}
          >
            Ouvrir sur la carte
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3" data-demo-id="sols-classes">
        {LAND_COVER_CLASSES.map((c) => {
          const delta = stats.percent[c.id] - s.landCoverPercent[c.id];
          return (
            <Card key={c.id} className="p-4 relative overflow-hidden">
              <div className="absolute inset-x-0 top-0 h-1" style={{ background: c.color }} />
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-ink-400">{c.code}</span>
                <span className="text-[10px] font-mono text-ink-400">C = {fmt(c.runoffCoefficient, 2)}</span>
              </div>
              <div className="text-sm font-semibold text-ink-50 mt-2 leading-tight min-h-[2.5em]">{c.name}</div>
              <div className="flex items-baseline gap-1.5 mt-2">
                <span className="font-display text-2xl font-semibold tabular" style={{ color: c.color }}>
                  {fmt(stats.percent[c.id], 1)}
                </span>
                <span className="text-xs text-ink-400">%</span>
                {Math.abs(delta) >= 0.05 && (
                  <span className={cx('text-[11px] font-mono ml-auto', delta > 0 ? 'text-rose-300' : 'text-teal-300')}>{fmtSigned(delta, 1)}</span>
                )}
              </div>
              <div className="text-[11px] text-ink-400 mt-0.5">{fmt(stats.km2[c.id], 1)} km²</div>
              <p className="text-[11px] text-ink-400 mt-2 leading-snug hidden md:block">{c.description}</p>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-5">
        <Card className="overflow-hidden flex flex-col xl:min-h-[560px]">
          <div className="p-5 pb-3">
            <CardHeader
              icon={<Building2 className="w-4 h-4" />}
              accent="rose"
              title="Carte du scénario"
              subtitle={deferredDelta === 0 ? 'Situation actuelle' : `Urbanisation ${fmtSigned(deferredDelta)} points — extension depuis les zones bâties existantes`}
              actions={deferredDelta !== urbanDelta ? <Badge tone="cyan">Calcul…</Badge> : undefined}
            />
          </div>
          <InteractiveMap
            className="h-[440px] xl:h-auto xl:flex-1 mx-3 mb-3 rounded-2xl"
            allow3D={false}
            baseRasterOverride={raster}
            layersOverride={{ base: 'landcover', contours: false, flood: false, zones: false, flowDirections: false }}
          />
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="p-5">
            <CardHeader icon={<Sliders className="w-4 h-4" />} title="Simulateur d’imperméabilisation" subtitle="Méthode rationnelle : Q = C · i · A · ARF / 3,6" />
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-ink-200">Variation de la surface artificialisée</span>
                <span className={cx('font-mono text-base font-semibold', urbanDelta > 0 ? 'text-rose-300' : urbanDelta < 0 ? 'text-teal-300' : 'text-ink-200')}>
                  {fmtSigned(urbanDelta)} pts
                </span>
              </div>
              <Slider
                label="Variation de l’urbanisation"
                value={urbanDelta}
                min={-Math.min(5, Math.floor(s.landCoverPercent[0]))}
                max={20}
                step={1}
                onChange={setUrbanDelta}
                accent={urbanDelta > 0 ? '#fb7185' : '#2dd4bf'}
                className="mt-2"
              />
              <div className="flex justify-between text-[10.5px] text-ink-500">
                <span>Renaturation</span>
                <span>Actuel</span>
                <span>Forte urbanisation</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {[0, 5, 10, 20].map((v) => (
                  <button
                    key={v}
                    onClick={() => setUrbanDelta(v)}
                    data-demo-id={`urbanisation-${v}`}
                    className={cx(
                      'h-7 px-3 rounded-lg text-[11px] font-medium ring-1 ring-inset transition-colors',
                      urbanDelta === v ? 'bg-cyan-300/15 ring-cyan-300/40 text-cyan-100' : 'ring-white/10 text-ink-300 hover:text-ink-50',
                    )}
                  >
                    {v === 0 ? 'Actuel' : `+${v} pts`}
                  </button>
                ))}
                {urbanDelta !== 0 && (
                  <button onClick={() => setUrbanDelta(0)} className="h-7 px-2 rounded-lg text-ink-400 hover:text-ink-50" aria-label="Réinitialiser">
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3 gap-3" data-demo-id="sols-resultats">
            <Stat label="Coefficient C composite" value={fmt(stats.compositeC, 3)} icon={<Droplets className="w-4 h-4" />} hint={`Référence ${fmt(s.compositeC, 3)} (${fmtSigned(dC, 1)} %)`} />
            <Stat
              label={`Pointe de ruissellement Q${returnPeriod} (hors débit de base)`}
              value={fmt(simQ)}
              unit="m³/s"
              accent="rose"
              icon={<Waves className="w-4 h-4" />}
              hint={<span className={dQ > 0 ? 'text-rose-300' : dQ < 0 ? 'text-teal-300' : ''}>{fmtSigned(dQ, 1)} % vs situation actuelle</span>}
            />
            <Stat label="Surface artificialisée" value={fmt(stats.km2[0], 1)} unit="km²" accent="amber" icon={<Building2 className="w-4 h-4" />} hint={`${fmt(stats.percent[0], 1)} % du bassin`} />
          </div>

          <Card className="p-5">
            <div className="flex items-center gap-5">
              <Donut
                size={132}
                thickness={16}
                parts={LAND_COVER_CLASSES.map((c) => ({ value: stats.percent[c.id], color: c.color, label: c.name }))}
                center={
                  <>
                    <span className="font-display text-xl text-ink-50 font-semibold">{fmt(s.areaKm2)}</span>
                    <span className="text-[10px] text-ink-400">km²</span>
                  </>
                }
              />
              <div className="flex-1 text-xs text-ink-300 leading-relaxed">
                La conversion progresse depuis les zones bâties existantes (distance de propagation) sur les terrains de pente &lt; 25°. Chaque cellule
                convertie remplace son coefficient par C = 0,80, ce qui modifie le débit de pointe calculé avec le temps de concentration du bassin.
              </div>
            </div>
          </Card>
        </div>
      </div>
    </Page>
  );
}
