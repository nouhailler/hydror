/**
 * Module neige CemaNeige (V6.4) de l'écran GR4J : activation, paramètres,
 * bandes d'altitude. Il n'est proposé que si le forçage contient une
 * température journalière (il n'y a pas de neige sans température).
 */
import { RotateCcw, Snowflake } from 'lucide-react';
import { useModel } from '../../state/ModelState';
import { Badge, Button, Card, CardHeader, fmt } from '../ui/ui';
import { CEMANEIGE_DEFAULT_PARAMS, layerElevations } from '../../lib/models/cemaneige';

const inputCls = 'mt-1 w-full rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1.5 font-mono text-ink-50';

export function SnowPanel() {
  const m = useModel();
  const f = m.forcing;
  const s = m.config.snow;
  const hasT = !!f?.t && f.t.some((v) => v !== null);
  const hypso = m.hypso;
  const nLayers = hypso ? s.nLayers : 1;
  const zLayers = hypso ? layerElevations(hypso.values, nLayers) : [];
  const zIn = hypso ? (s.zInputs ?? hypso.values[50]) : null;

  return (
    <Card className="p-5" data-testid="model-snow" data-demo-id="gr4j-neige">
      <CardHeader
        icon={<Snowflake className="w-4 h-4" />}
        accent="sky"
        title="Module neige CemaNeige"
        subtitle="Accumulation et fonte de la neige par bandes d’altitude, en amont de GR4J (Valéry et al., 2014)"
        actions={
          s.enabled ? (
            <Badge tone="sky" dot>
              CemaNeige-GR4J
            </Badge>
          ) : (
            <Badge tone="slate">GR4J seul</Badge>
          )
        }
      />
      {!hasT ? (
        <p className="mt-3 text-xs text-ink-400 leading-relaxed" data-testid="model-snow-unavailable">
          Indisponible : le forçage ne contient pas de température journalière. Le module neige a besoin d’une colonne de température moyenne (°C) dans le
          CSV ; sans elle, GR4J traite toute la précipitation comme de la pluie.
        </p>
      ) : (
        <div className="mt-4 space-y-4 text-xs">
          <label className="flex items-center gap-2 text-ink-100">
            <input type="checkbox" checked={s.enabled} onChange={(e) => m.setSnow({ enabled: e.target.checked })} data-testid="model-snow-toggle" />
            Activer le module neige (6 paramètres : X1 à X4, CNX1, CNX2)
          </label>
          {s.enabled && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label>
                  <span className="font-semibold text-ink-50">CNX1</span> <span className="text-ink-400">(–)</span>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.01}
                    value={Number.isFinite(s.params.cnx1) ? s.params.cnx1 : ''}
                    onChange={(e) => m.setSnow({ params: { cnx1: e.target.value === '' ? NaN : Number(e.target.value) } })}
                    className={inputCls}
                    data-testid="model-cnx1"
                  />
                  <div className="text-[10px] text-ink-500 mt-0.5">Inertie thermique du manteau, de 0 à 1</div>
                </label>
                <label>
                  <span className="font-semibold text-ink-50">CNX2</span> <span className="text-ink-400">(mm/°C/j)</span>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={Number.isFinite(s.params.cnx2) ? s.params.cnx2 : ''}
                    onChange={(e) => m.setSnow({ params: { cnx2: e.target.value === '' ? NaN : Number(e.target.value) } })}
                    className={inputCls}
                    data-testid="model-cnx2"
                  />
                  <div className="text-[10px] text-ink-500 mt-0.5">Facteur degré-jour de fonte</div>
                </label>
                <label>
                  <span className="font-semibold text-ink-50">Bandes d’altitude</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={1}
                    disabled={!hypso}
                    value={nLayers}
                    onChange={(e) => m.setSnow({ nLayers: Math.min(10, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                    className={inputCls}
                    data-testid="model-snow-layers"
                  />
                  <div className="text-[10px] text-ink-500 mt-0.5">Surfaces égales sur la courbe hypsométrique</div>
                </label>
                <label>
                  <span className="font-semibold text-ink-50">Altitude des données</span> <span className="text-ink-400">(m)</span>
                  <input
                    type="number"
                    step={10}
                    disabled={!hypso}
                    value={s.zInputs ?? ''}
                    placeholder={zIn !== null ? `médiane ${Math.round(zIn)}` : '—'}
                    onChange={(e) => m.setSnow({ zInputs: e.target.value === '' ? null : Number(e.target.value) })}
                    className={inputCls}
                    data-testid="model-snow-zinputs"
                  />
                  <div className="text-[10px] text-ink-500 mt-0.5">Vide : altitude médiane du bassin</div>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  onClick={() => m.setSnow({ params: { ...CEMANEIGE_DEFAULT_PARAMS } })}
                  data-testid="model-snow-reset"
                >
                  Valeurs de départ
                </Button>
                <span className="text-[11px] text-ink-400">
                  CNX1 = {CEMANEIGE_DEFAULT_PARAMS.cnx1}, CNX2 = {CEMANEIGE_DEFAULT_PARAMS.cnx2} : centre de la grille de départ du calage d’airGR, pas des
                  valeurs propres à ce bassin.
                </span>
              </div>
              <p className="text-[11px] text-ink-300 leading-relaxed" data-testid="model-snow-layers-info">
                {hypso ? (
                  <>
                    Courbe hypsométrique {hypso.origin === 'mnt-importe' ? 'du MNT importé (cellules du bassin délimité)' : 'du relief synthétique de démonstration'} :{' '}
                    {fmt(hypso.values[0], 0)} à {fmt(hypso.values[100], 0)} m. Bandes centrées sur {zLayers.map((z) => fmt(z, 0)).join(' · ')} m ; pluie
                    corrigée de 0,041 %/m et température selon un gradient journalier fixe (Valéry, 2010), depuis {fmt(zIn ?? 0, 0)} m.
                  </>
                ) : (
                  <>Pas de courbe hypsométrique : une seule bande, sans extrapolation de la pluie ni de la température.</>
                )}
              </p>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
