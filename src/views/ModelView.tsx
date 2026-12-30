import React, { useMemo, useRef } from 'react';
import { Activity, AlertTriangle, CloudRain, Database, Download, FileUp, Gauge, Play, RotateCcw, Scale, Sigma, Timer, Trash2 } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { useModel } from '../state/ModelState';
import { Badge, Button, Card, CardHeader, cx, fmt, Stat } from '../components/ui/ui';
import { LineChart, niceTicks } from '../components/ui/charts';
import { Page, PageHeader } from './PageHeader';
import { GR4J_MEDIAN_PARAMS, GR4J_TYPICAL_RANGES, Gr4jParams } from '../lib/models/gr4j';
import { GR4J_HYPOTHESES, GR4J_LIMITS, Gr4jSimulation } from '../lib/models/simulation';
import { forcingGaps } from '../lib/models/forcing';
import { exportGr4jCsv, exportGr4jJson } from '../lib/export';
import { isValidDay } from '../lib/obs/daily';
import { ComparePanel, SensitivityPanel } from '../components/model/ComparePanels';
import { ScenarioPanel } from '../components/model/ScenarioPanel';
import { SnowPanel } from '../components/model/SnowPanel';

const Q_COLOR = '#38bdf8';
const P_COLOR = '#818cf8';
const SNOW_COLOR = '#e0f2fe';

const PARAMS: {
  k: keyof Gr4jParams;
  label: string;
  unit: string;
  step: number;
  help: string;
}[] = [
  {
    k: 'x1',
    label: 'X1',
    unit: 'mm',
    step: 10,
    help: 'Capacité du réservoir de production (sol)',
  },
  {
    k: 'x2',
    label: 'X2',
    unit: 'mm/j',
    step: 0.1,
    help: 'Échange souterrain : > 0 gain, < 0 perte',
  },
  {
    k: 'x3',
    label: 'X3',
    unit: 'mm',
    step: 5,
    help: 'Capacité du réservoir de routage',
  },
  {
    k: 'x4',
    label: 'X4',
    unit: 'j',
    step: 0.1,
    help: 'Temps de base de l’hydrogramme unitaire',
  },
];

const yearFrac = (d: string) => {
  const t = Date.parse(d + 'T00:00:00Z');
  const y = new Date(t).getUTCFullYear();
  const y0 = Date.UTC(y, 0, 1);
  return y + (t - y0) / (Date.UTC(y + 1, 0, 1) - y0);
};

export function ModelView() {
  const { def } = useAppState();
  const m = useModel();
  const fileRef = useRef<HTMLInputElement>(null);
  const f = m.forcing;
  const gaps = useMemo(() => (f ? forcingGaps(f) : []), [f]);
  const periodOk = !!(m.config.start && m.config.end && isValidDay(m.config.start) && isValidDay(m.config.end) && m.config.start <= m.config.end);
  const imported = def.source === 'imported';

  return (
    <Page>
      <PageHeader
        eyebrow="Modélisation pluie–débit"
        title="Modèle GR4J"
        icon={<Activity className="w-6 h-6" />}
        description={
          <>
            Modèle conceptuel journalier global à quatre paramètres (Perrin, Michel et Andréassian, 2003) : à partir d’une pluie de bassin et d’une
            évapotranspiration potentielle, il simule le débit journalier à l’exutoire. Les résultats sont <strong>calculés</strong>, jamais observés ; sans
            calage sur des débits mesurés, les paramètres par défaut ne représentent pas ce bassin.
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.15fr] gap-5">
        {/* Entrées */}
        <Card className="p-5" data-testid="model-forcing">
          <CardHeader icon={<CloudRain className="w-4 h-4" />} accent="violet" title="Données d’entrée" subtitle="Pluie de bassin et ETP journalières (mm/j)" />
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              data-testid="model-csv-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void m.importCsv(file);
                e.target.value = '';
              }}
            />
            <Button variant="primary" size="sm" icon={<FileUp className="w-4 h-4" />} onClick={() => fileRef.current?.click()} data-testid="model-import">
              Importer un CSV
            </Button>
            <Button size="sm" icon={<Database className="w-4 h-4" />} onClick={m.loadSynthetic} data-testid="model-synthetic" data-demo-id="gr4j-forcage-demo">
              Forçage synthétique de démonstration
            </Button>
            {f && (
              <Button size="sm" variant="ghost" icon={<Trash2 className="w-4 h-4" />} onClick={m.clearForcing} data-testid="model-clear">
                Retirer
              </Button>
            )}
          </div>

          {!imported || m.latitude.origin !== 'mnt' ? (
            <label className="mt-3 flex items-center gap-2 text-xs text-ink-300">
              Latitude du bassin (°, pour l’ETP d’Oudin)
              <input
                type="number"
                step={0.1}
                min={-90}
                max={90}
                value={m.config.latitudeDeg ?? ''}
                placeholder="ex. 45"
                onChange={(e) =>
                  m.setConfig({
                    latitudeDeg: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                className="w-24 rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1 font-mono text-ink-50"
                data-testid="model-latitude" data-demo-id="gr4j-latitude"
              />
            </label>
          ) : (
            <p className="mt-3 text-[11px] text-ink-400">Latitude de l’exutoire (MNT) : {fmt(m.latitude.value ?? 0, 3)}°</p>
          )}

          {m.error && (
            <p className="mt-3 text-xs text-rose-200 flex gap-2" data-testid="model-error" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {m.error}
            </p>
          )}

          {f ? (
            <div className="mt-4 space-y-2 text-xs" data-testid="model-forcing-summary" data-demo-id="gr4j-resume-forcage">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-50 font-medium truncate max-w-[60%]">{f.name}</span>
                {f.source === 'synthetique' ? (
                  <Badge tone="amber" dot>
                    Synthétique — aucune observation
                  </Badge>
                ) : (
                  <Badge tone="violet" dot>
                    Importée
                  </Badge>
                )}
                <Badge tone="slate">ETP {f.petMethod === 'oudin' ? 'calculée (Oudin)' : 'importée'}</Badge>
              </div>
              <div className="text-ink-300">
                {f.dates[0]} → {f.dates[f.dates.length - 1]} · {fmt(f.counts.days)} jours · lacunes : pluie {fmt(f.counts.missingP)}, ETP{' '}
                {fmt(f.counts.missingE)}
                {f.counts.duplicates ? ` · ${f.counts.duplicates} date(s) en double écartée(s)` : ''}
              </div>
              {gaps.length > 0 && (
                <p className="text-amber-200">
                  {gaps.length} période(s) lacunaire(s), la plus longue de {fmt(Math.max(...gaps.map((g) => g.days)))} j. Aucun comblement : la période simulée
                  doit être complète (plus longue période complète :{' '}
                  {m.completePeriods[0] ? `${m.completePeriods[0].start} → ${m.completePeriods[0].end}` : 'aucune'}
                  ).
                </p>
              )}
              <details className="text-ink-400">
                <summary className="cursor-pointer text-ink-200">Provenance et traitements</summary>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  <li>Importé ou généré le {new Date(f.createdAt).toLocaleString('fr-FR')}</li>
                  {f.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
            </div>
          ) : (
            <div className="mt-4 text-[11px] text-ink-400 leading-relaxed space-y-1.5">
              <p>
                Aucune donnée météorologique n’est téléchargée par HydroR : fournir un CSV de <strong>pluie de bassin</strong> (moyenne spatiale, mm/j) avec
                soit l’<strong>ETP</strong> (mm/j), soit la <strong>température moyenne</strong> (°C, l’ETP est alors calculée par la formule d’Oudin).
              </p>
              <pre className="font-mono text-[10px] text-ink-300 bg-white/[0.03] rounded-lg p-2 overflow-x-auto">
                {'# source : …\ndate;pluie;etp\n2015-01-01;4,2;0,3\n2015-01-02;0;0,4'}
              </pre>
              <p>
                Séparateur « ; » (virgule décimale), « , » ou tabulation ; dates AAAA-MM-JJ, AAAAMMJJ ou JJ/MM/AAAA ; lignes « # » conservées comme provenance.
              </p>
            </div>
          )}
        </Card>

        {/* Paramètres */}
        <Card className="p-5" data-testid="model-params" data-demo-id="gr4j-parametres">
          <CardHeader
            icon={<Gauge className="w-4 h-4" />}
            accent="cyan"
            title="Paramètres et période"
            subtitle={`Surface du bassin : ${fmt(m.areaKm2, 1)} km² (${imported ? 'délimitée sur le MNT' : 'bassin synthétique'})`}
            actions={
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={() => m.setParams({ ...GR4J_MEDIAN_PARAMS })}
                data-testid="model-reset"
              >
                Médianes
              </Button>
            }
          />
          <div className="mt-4 grid grid-cols-2 gap-3">
            {PARAMS.map((p) => {
              const v = m.config.params[p.k];
              const [lo, hi] = GR4J_TYPICAL_RANGES[p.k];
              const out = v < lo || v > hi;
              return (
                <label key={p.k} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink-50">
                      {p.label} <span className="text-ink-400 font-normal">({p.unit})</span>
                    </span>
                    <span className={cx('text-[10px]', out ? 'text-amber-200' : 'text-ink-500')}>
                      usuel {fmt(lo, p.k === 'x4' ? 1 : 0)} à {fmt(hi, p.k === 'x4' ? 1 : 0)}
                    </span>
                  </div>
                  <input
                    type="number"
                    step={p.step}
                    value={Number.isFinite(v) ? v : ''}
                    onChange={(e) =>
                      m.setParams({
                        [p.k]: e.target.value === '' ? NaN : Number(e.target.value),
                      })
                    }
                    className={cx(
                      'mt-1 w-full rounded-lg bg-white/[0.04] ring-1 ring-inset px-2 py-1.5 font-mono text-ink-50',
                      out ? 'ring-amber-300/40' : 'ring-white/10',
                    )}
                    data-testid={`model-${p.k}`}
                  />
                  <div className="text-[10px] text-ink-500 mt-0.5">{p.help}</div>
                </label>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label>
              <span className="text-ink-300">Début</span>
              <input
                type="date"
                value={m.config.start ?? ''}
                onChange={(e) => m.setConfig({ start: e.target.value || null })}
                className="mt-1 w-full rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1.5 font-mono text-ink-50"
                data-testid="model-start"
              />
            </label>
            <label>
              <span className="text-ink-300">Fin</span>
              <input
                type="date"
                value={m.config.end ?? ''}
                onChange={(e) => m.setConfig({ end: e.target.value || null })}
                className="mt-1 w-full rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1.5 font-mono text-ink-50"
                data-testid="model-end"
              />
            </label>
            <label>
              <span className="text-ink-300">Mise en route (j)</span>
              <input
                type="number"
                min={0}
                step={30}
                value={m.config.warmupDays}
                onChange={(e) =>
                  m.setConfig({
                    warmupDays: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mt-1 w-full rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1.5 font-mono text-ink-50"
                data-testid="model-warmup"
              />
            </label>
            <label>
              <span className="text-ink-300">S₀/X1 · R₀/X3</span>
              <div className="mt-1 flex gap-1">
                {(['s0Ratio', 'r0Ratio'] as const).map((k) => (
                  <input
                    key={k}
                    type="number"
                    min={0}
                    max={1}
                    step={0.1}
                    value={m.config[k]}
                    onChange={(e) =>
                      m.setConfig({
                        [k]: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-1/2 rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-1.5 py-1.5 font-mono text-ink-50"
                    aria-label={k === 's0Ratio' ? 'Remplissage initial du réservoir de production' : 'Remplissage initial du réservoir de routage'}
                  />
                ))}
              </div>
            </label>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Button variant="primary" icon={<Play className="w-4 h-4" />} disabled={!f || !periodOk} onClick={m.simulate} data-testid="model-run" data-demo-id="gr4j-lancer">
              Lancer la simulation
            </Button>
            <span className="text-[11px] text-ink-400">Calcul local, dans le navigateur. Calage sur débits observés : carte « Comparaison » ci-dessous.</span>
          </div>
        </Card>
      </div>

      <SnowPanel />

      {m.simulation && <Results sim={m.simulation} />}

      <ComparePanel sim={m.simulation} />
      <SensitivityPanel />
      <ScenarioPanel />

      <Card className="p-5" data-testid="model-limits" data-demo-id="gr4j-limites">
        <CardHeader icon={<AlertTriangle className="w-4 h-4" />} accent="amber" title="Domaine d’application, hypothèses et limites" />
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs text-ink-300 leading-relaxed">
          <div>
            <div className="text-ink-100 font-medium mb-1">Hypothèses</div>
            <ul className="list-disc pl-4 space-y-1">
              {GR4J_HYPOTHESES.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-ink-100 font-medium mb-1">Limites</div>
            <ul className="list-disc pl-4 space-y-1">
              {GR4J_LIMITS.map((h) => (
                <li key={h}>{h}</li>
              ))}
              <li>
                La méthode rationnelle de l’écran « Estimation de crue » reste disponible pour les petits bassins et les pluies de projet ; GR4J simule des
                chroniques continues journalières. Les deux ne répondent pas à la même question.
              </li>
            </ul>
          </div>
        </div>
      </Card>
    </Page>
  );
}

function Results({ sim }: { sim: Gr4jSimulation }) {
  const { def } = useAppState();
  const n = sim.dates.length;
  const xs = useMemo(() => sim.dates.map(yearFrac), [sim]);
  const q = useMemo(() => xs.map((x, i) => ({ x, y: sim.qM3s[i] })), [xs, sim]);
  const p = useMemo(() => xs.map((x, i) => ({ x, y: sim.p[i] })), [xs, sim]);
  const xDomain: [number, number] = [xs[0], xs[n - 1] + 1 / 365];
  const span = xDomain[1] - xDomain[0];
  const xTicks = niceTicks(xDomain[0], xDomain[1], span < 2 ? 3 : 6).filter((v) => v >= xDomain[0] && v <= xDomain[1]);
  const qTicks = niceTicks(0, sim.peak.qM3s, 4);
  const pMax = Math.max(1, ...sim.p);
  const pTicks = niceTicks(0, pMax, 3);
  const byX = (x: number) => Math.max(0, Math.min(n - 1, Math.round((x - xDomain[0]) * 365.25)));
  const b = sim.balance;
  const coef = sim.rainMm > 0 ? sim.runoffMm / sim.rainMm : 0;
  const fmtX = (v: number) => (span < 2 ? fmt(v, 1) : String(Math.round(v)));
  const snow = sim.snow;
  const sp = useMemo(() => (snow ? xs.map((x, i) => ({ x, y: snow.snowPack[i] })) : []), [xs, snow]);
  const spMax = snow ? Math.max(1, ...snow.snowPack) : 1;
  const spTicks = niceTicks(0, spMax, 3);

  return (
    <Card className="p-5" data-testid="model-results" data-demo-id="gr4j-resultats">
      <CardHeader
        icon={<Activity className="w-4 h-4" />}
        accent="sky"
        title="Résultats de la simulation"
        subtitle={`${sim.config.start} → ${sim.config.end} · mise en route ${fmt(sim.warmupUsed)} j · calculée le ${new Date(sim.computedAt).toLocaleString('fr-FR')}`}
        actions={
          <>
            <Badge tone="sky" dot>
              Calculé
            </Badge>
            {sim.forcing.source === 'synthetique' && <Badge tone="amber">Forçage synthétique</Badge>}
            {snow && <Badge tone="sky">CemaNeige-GR4J · {snow.nLayers} bande{snow.nLayers > 1 ? 's' : ''}</Badge>}
          </>
        }
      />
      {sim.warnings.length > 0 && (
        <ul className="mt-3 text-xs text-amber-200 space-y-1" data-testid="model-warnings">
          {sim.warnings.map((w) => (
            <li key={w} className="flex gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {w}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3" data-testid="model-stats" data-demo-id="gr4j-indicateurs">
        <Stat
          label="Débit de pointe (moyen journalier)"
          value={fmt(sim.peak.qM3s, sim.peak.qM3s < 10 ? 2 : 1)}
          unit="m³/s"
          accent="sky"
          icon={<Gauge className="w-4 h-4" />}
          hint={`le ${sim.peak.date} · ${fmt(sim.peak.qMm, 1)} mm/j`}
        />
        <Stat
          label="Volume écoulé"
          value={fmt(sim.volumeHm3, sim.volumeHm3 < 10 ? 2 : 0)}
          unit="hm³"
          accent="cyan"
          icon={<Sigma className="w-4 h-4" />}
          hint={`Lame ${fmt(sim.runoffMm)} mm pour ${fmt(sim.rainMm)} mm de pluie (${fmt(coef * 100, 0)} %)`}
        />
        <Stat
          label="Débit moyen"
          value={fmt(sim.meanQM3s, sim.meanQM3s < 10 ? 2 : 1)}
          unit="m³/s"
          accent="teal"
          icon={<Activity className="w-4 h-4" />}
          hint={`${fmt(n)} jours restitués`}
        />
        <Stat
          label="Durée du calcul"
          value={fmt(sim.runtimeMs, 1)}
          unit="ms"
          accent="slate"
          icon={<Timer className="w-4 h-4" />}
          hint={`${fmt(n + sim.warmupUsed)} pas journaliers`}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 xl:grid-cols-[1.7fr_1fr] gap-5">
        <div className="min-w-0">
          <LineChart
            height={110}
            series={[{ points: p, color: P_COLOR, width: 1, fill: true }]}
            xDomain={xDomain}
            yDomain={[0, pTicks[pTicks.length - 1]]}
            xTicks={xTicks}
            yTicks={pTicks}
            formatX={fmtX}
            yLabel="Pluie mm/j"
            tooltip={(x) => {
              const i = byX(x);
              return (
                <div>
                  <div className="font-mono text-ink-50">{sim.dates[i]}</div>
                  <div className="font-mono">
                    P {fmt(sim.p[i], 1)} · ETP {fmt(sim.e[i], 1)} mm/j
                  </div>
                </div>
              );
            }}
          />
          <LineChart
            height={230}
            series={[{ points: q, color: Q_COLOR, width: 1.3, label: 'Débit simulé' }]}
            xDomain={xDomain}
            yDomain={[0, qTicks[qTicks.length - 1]]}
            xTicks={xTicks}
            yTicks={qTicks}
            formatX={fmtX}
            formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
            yLabel="Débit simulé m³/s"
            tooltip={(x) => {
              const i = byX(x);
              return (
                <div>
                  <div className="font-mono text-ink-50">{sim.dates[i]}</div>
                  <div className="font-mono">{fmt(sim.qM3s[i], sim.qM3s[i] < 10 ? 3 : 1)} m³/s (calculé)</div>
                </div>
              );
            }}
          />
          {snow && (
            <div data-testid="model-snowpack">
              <LineChart
                height={110}
                series={[{ points: sp, color: SNOW_COLOR, width: 1.1, fill: true, label: 'Stock de neige' }]}
                xDomain={xDomain}
                yDomain={[0, spTicks[spTicks.length - 1]]}
                xTicks={xTicks}
                yTicks={spTicks}
                formatX={fmtX}
                yLabel="Neige mm"
                tooltip={(x) => {
                  const i = byX(x);
                  return (
                    <div>
                      <div className="font-mono text-ink-50">{sim.dates[i]}</div>
                      <div className="font-mono">
                        Stock {fmt(snow.snowPack[i], 1)} mm · fonte {fmt(snow.melt[i], 1)} · neige tombée {fmt(snow.psol[i], 1)} mm/j (calculés)
                      </div>
                    </div>
                  );
                }}
              />
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-5 text-xs content-start">
          <div data-testid="model-balance" data-demo-id="gr4j-bilan">
            <div className="text-ink-100 font-medium mb-2 flex items-center gap-2">
              <Scale className="w-4 h-4 text-ink-400" /> Bilan hydrique de la période (mm)
            </div>
            <table className="w-full font-mono text-[11px]">
              <tbody className="[&_td]:py-0.5 [&_td:last-child]:text-right">
                <tr>
                  <td className="text-ink-400">{snow ? 'Précipitation totale P (pluie + neige)' : 'Pluie P'}</td>
                  <td>{fmt(b.precipitation, 1)}</td>
                </tr>
                <tr>
                  <td className="text-ink-400">− Évapotranspiration réelle</td>
                  <td>{fmt(b.actualEvapotranspiration, 1)}</td>
                </tr>
                <tr>
                  <td className="text-ink-400">+ Échange souterrain effectif</td>
                  <td>{fmt(b.exchange, 1)}</td>
                </tr>
                <tr>
                  <td className="text-ink-400">− Débit simulé Q</td>
                  <td>{fmt(b.discharge, 1)}</td>
                </tr>
                <tr>
                  <td className="text-ink-400">− Variation des stocks{snow ? ' (sol, routage, neige)' : ''}</td>
                  <td>{fmt(b.storageChange, 1)}</td>
                </tr>
                <tr className="border-t border-white/10">
                  <td className="text-ink-200">Résidu (doit être nul)</td>
                  <td className={Math.abs(b.residual) < 1e-6 ? 'text-teal-200' : 'text-rose-200'} data-testid="model-residual">
                    {b.residual.toExponential(1)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div>
            <div className="text-ink-100 font-medium mb-2">Paramètres et provenance</div>
            <ul className="text-ink-300 space-y-1">
              <li className="font-mono">
                X1 {sim.config.params.x1} mm · X2 {sim.config.params.x2} mm/j · X3 {sim.config.params.x3} mm · X4 {sim.config.params.x4} j
              </li>
              {snow && (
                <li className="font-mono" data-testid="model-snow-summary">
                  CNX1 {snow.params.cnx1} · CNX2 {snow.params.cnx2} mm/°C/j · {snow.nLayers} bande(s) ({snow.zLayers.map((z) => Math.round(z)).join(', ')} m) ·
                  part solide {fmt(snow.solidFraction * 100, 0)} %
                </li>
              )}
              <li>
                État initial S/X1 = {sim.config.s0Ratio}, R/X3 = {sim.config.r0Ratio} ; surface {fmt(sim.config.areaKm2, 1)} km²
              </li>
              <li>
                Forçage : {sim.forcing.name} ({sim.forcing.source === 'synthetique' ? 'synthétique' : 'importé'}, ETP{' '}
                {sim.forcing.petMethod === 'oudin' ? 'calculée par Oudin' : 'importée'})
              </li>
              <li>
                Débit : calculé par {snow ? 'CemaNeige (Valéry et al., 2014) puis GR4J (Perrin et al., 2003)' : 'GR4J (Perrin et al., 2003)'}, implémentation
                HydroR
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" icon={<Download className="w-4 h-4" />} onClick={() => exportGr4jCsv(def, sim)} data-testid="model-export-csv">
                CSV
              </Button>
              <Button size="sm" icon={<Download className="w-4 h-4" />} onClick={() => exportGr4jJson(def, sim)} data-testid="model-export-json">
                JSON
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
