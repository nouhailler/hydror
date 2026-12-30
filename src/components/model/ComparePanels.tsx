import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRight, Check, Download, Gauge, GitCompare, Loader2, Save, SlidersHorizontal, Target } from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { CalibrationOutcome, Comparison, useModel } from '../../state/ModelState';
import { Badge, Button, Card, CardHeader, cx, fmt, Segmented } from '../ui/ui';
import { LineChart, niceTicks } from '../ui/charts';
import { OBS_COLOR } from '../map/ObsStationMarkers';
import { METRIC_DOCS, MIN_COVERAGE, MIN_PAIRS, Metrics, MetricsResult } from '../../lib/models/metrics';
import { relChange, SENSITIVITY_GROUP_LABEL, SensitivityResult } from '../../lib/models/sensitivity';
import { CALIBRATION_BOUNDS, CalibrationResult } from '../../lib/models/calibration';
import { exportComparisonCsv, exportComparisonJson } from '../../lib/export';
import type { Gr4jSimulation } from '../../lib/models/simulation';

const SIM_COLOR = '#38bdf8';
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const yearFrac = (d: string) => {
  const t = Date.parse(d + 'T00:00:00Z');
  const y = new Date(t).getUTCFullYear();
  const y0 = Date.UTC(y, 0, 1);
  return y + (t - y0) / (Date.UTC(y + 1, 0, 1) - y0);
};
const f2 = (v: number) => fmt(v, 2);
const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v), d)}`;

function Legend({ items }: { items: { color: string; label: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-[11px] text-ink-300">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <svg width="18" height="6" aria-hidden>
            <line x1="0" y1="3" x2="18" y2="3" stroke={i.color} strokeWidth="2" strokeDasharray={i.dashed ? '4 3' : undefined} />
          </svg>
          {i.label}
        </span>
      ))}
    </div>
  );
}

/** Tableau des indicateurs, avec définitions et précautions de lecture. */
export function MetricsTable({ r, benchmark, testId }: { r: MetricsResult; benchmark: number | null; testId?: string }) {
  if (!r.ok) {
    return (
      <p className="text-xs text-amber-200 flex gap-2" data-testid={testId} role="status">
        <AlertTriangle className="w-4 h-4 shrink-0" /> Indicateurs non calculés : {r.reason}
      </p>
    );
  }
  const m: Metrics = r.metrics;
  const rows: { k: keyof typeof METRIC_DOCS; v: string }[] = [
    { k: 'nse', v: f2(m.nse) },
    { k: 'kge', v: `${f2(m.kge)}  (r ${f2(m.r)} · α ${f2(m.alpha)} · β ${f2(m.beta)})` },
    { k: 'rmse', v: `${fmt(m.rmse, m.rmse < 10 ? 2 : 1)} m³/s` },
    { k: 'mae', v: `${fmt(m.mae, m.mae < 10 ? 2 : 1)} m³/s` },
    { k: 'bias', v: `${signed(m.bias, Math.abs(m.bias) < 10 ? 2 : 1)} m³/s` },
    { k: 'pbias', v: `${signed(m.pbias)} %` },
  ];
  return (
    <div data-testid={testId}>
      <table className="w-full text-[11px]">
        <tbody>
          {rows.map((row) => (
            <tr key={row.k} className="border-b border-white/[0.05] align-top">
              <td className="py-1 pr-2 text-ink-200 whitespace-nowrap">
                <details>
                  <summary className="cursor-pointer">{METRIC_DOCS[row.k].name}</summary>
                  <div className="mt-1 text-ink-400 leading-snug max-w-[34ch] whitespace-normal">
                    <div className="font-mono text-ink-300">{METRIC_DOCS[row.k].formula}</div>
                    <div>{METRIC_DOCS[row.k].reading}</div>
                    <div className="text-amber-200/80">{METRIC_DOCS[row.k].caution}</div>
                  </div>
                </details>
              </td>
              <td className="py-1 text-right font-mono text-ink-50" data-metric={row.k}>
                {row.v}
              </td>
            </tr>
          ))}
          <tr className="align-top">
            <td className="py-1 pr-2 text-ink-400">NSE de référence « régime moyen »</td>
            <td className="py-1 text-right font-mono text-ink-300" data-metric="benchmark">
              {benchmark === null ? '—' : f2(benchmark)}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-ink-500 leading-snug">
        {fmt(m.n)} jours appariés. Référence : chaque jour reçoit la moyenne observée du même jour calendaire ; un modèle qui ne la dépasse pas n’apporte rien
        au-delà de la saisonnalité.
      </p>
    </div>
  );
}

export function ComparePanel({ sim }: { sim: Gr4jSimulation | null }) {
  const { def, terrain } = useAppState();
  const m = useModel();
  const st = def.imported?.outletStation;

  let blocker: string | null = null;
  if (def.source !== 'imported') blocker = 'Bassin de démonstration : ses stations sont fictives, aucune chronique observée ne peut lui être comparée. Importer un MNT réel et placer l’exutoire sur une station.';
  else if (!st) blocker = 'Placer l’exutoire du MNT sur une station hydrométrique (onglet Stations de la carte) pour comparer la simulation à ses débits.';
  else if (!m.observed) blocker = `Télécharger la chronique de ${st.name} dans l’onglet Stations : elle sera relue ici depuis le cache local.`;

  return (
    <Card className="p-5" data-testid="model-compare" data-demo-id="gr4j-comparaison">
      <CardHeader
        icon={<GitCompare className="w-4 h-4" />}
        accent="violet"
        title="Comparaison aux débits observés"
        subtitle={st && m.observed ? `${st.name} (${st.provider === 'hubeau' ? 'Hub’Eau' : 'USGS'} ${st.id}) · chronique ${m.observed.start} → ${m.observed.end}` : 'Station à l’exutoire'}
      />
      {blocker ? (
        <p className="mt-3 text-xs text-ink-300" data-testid="model-compare-blocked">
          {blocker}
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-ink-300">Surface de conversion</span>
            <Segmented
              value={m.config.areaSource}
              onChange={(v) => m.setConfig({ areaSource: v })}
              options={[
                { value: 'mnt', label: `Délimitée ${fmt(terrain.stats.areaKm2, 0)} km²` },
                ...(m.publishedAreaKm2 ? [{ value: 'publiee' as const, label: `Publiée ${fmt(m.publishedAreaKm2, 0)} km²` }] : []),
              ]}
            />
            {terrain.edgeContactCells > 0 && m.config.areaSource === 'mnt' && m.publishedAreaKm2 && (
              <span className="text-amber-200 flex items-center gap-1" data-testid="model-area-hint">
                <AlertTriangle className="w-3.5 h-3.5" /> Bassin tronqué par le MNT : la surface publiée est plus sûre.
              </span>
            )}
          </div>
          {!sim ? (
            <p className="mt-3 text-xs text-ink-400">Lancer une simulation sur une période couverte par la chronique observée.</p>
          ) : (
            m.comparison && <CompareResults c={m.comparison} sim={sim} />
          )}
          <CalibrationBlock />
        </>
      )}
      <p className="mt-4 text-[10px] text-ink-500 leading-snug">
        Conditions de calcul retenues par HydroR : au moins {MIN_PAIRS} jours avec observation et simulation, et observations sur au moins {MIN_COVERAGE * 100} % des
        jours simulés ; débit observé non constant. Les jours sans observation sont exclus, jamais interpolés. Les deux débits sont des moyennes journalières en m³/s.
      </p>
    </Card>
  );
}

function CompareResults({ c, sim }: { c: Comparison; sim: Gr4jSimulation }) {
  const { def } = useAppState();
  const m = useModel();
  const n = sim.dates.length;
  const xs = useMemo(() => sim.dates.map(yearFrac), [sim]);
  const obsByDay = useMemo(() => new Map(c.pairs.dates.map((d, i) => [d, c.pairs.obs[i]])), [c]);
  const simPts = useMemo(() => xs.map((x, i) => ({ x, y: sim.qM3s[i] })), [xs, sim]);
  const obsPts = useMemo(() => xs.map((x, i) => ({ x, y: obsByDay.get(sim.dates[i]) ?? NaN })), [xs, sim, obsByDay]);
  const maxQ = Math.max(1e-6, sim.peak.qM3s, ...c.pairs.obs);
  const xDomain: [number, number] = [xs[0], xs[n - 1] + 1 / 365];
  const span = xDomain[1] - xDomain[0];
  const xTicks = niceTicks(xDomain[0], xDomain[1], span < 2 ? 3 : 6).filter((v) => v >= xDomain[0] && v <= xDomain[1]);
  const yTicks = niceTicks(0, maxQ, 4);
  const byX = (x: number) => Math.max(0, Math.min(n - 1, Math.round((x - xDomain[0]) * 365.25)));
  const reg = c.volumes.monthly;
  const regMax = Math.max(1e-6, ...reg.map((r) => Math.max(r.obs ?? 0, r.sim ?? 0)));
  const regTicks = niceTicks(0, regMax, 3);
  const exportDoc = {
    station: c.station,
    observedProvenance: m.observed!.provenance,
    pairs: c.pairs,
    metrics: c.metrics.ok ? { ok: true, metrics: { ...c.metrics.metrics } } : { ok: false, reason: c.metrics.reason },
    benchmarkNse: c.benchmarkNse,
  };

  return (
    <div className="mt-4" data-testid="model-compare-results">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Legend items={[{ color: OBS_COLOR, label: 'Débit observé (réel, producteur)' }, { color: SIM_COLOR, label: `Débit simulé ${sim.model} (calculé)` }]} />
        <span className={cx('text-[11px]', c.pairs.coverage < MIN_COVERAGE ? 'text-amber-200' : 'text-ink-400')} data-testid="model-coverage">
          {fmt(c.pairs.dates.length)} jours appariés sur {fmt(c.pairs.days)} ({fmt(c.pairs.coverage * 100, 1)} %)
        </span>
      </div>
      <div className="mt-2 grid grid-cols-1 xl:grid-cols-[1.7fr_1fr] gap-5">
        <div className="min-w-0">
          <LineChart
            height={240}
            series={[
              { points: obsPts, color: OBS_COLOR, width: 1.2, label: 'Observé' },
              { points: simPts, color: SIM_COLOR, width: 1.1, label: 'Simulé' },
            ]}
            xDomain={xDomain}
            yDomain={[0, yTicks[yTicks.length - 1]]}
            xTicks={xTicks}
            yTicks={yTicks}
            formatX={(v) => (span < 2 ? fmt(v, 1) : String(Math.round(v)))}
            formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
            yLabel="m³/s"
            tooltip={(x) => {
              const i = byX(x);
              const o = obsByDay.get(sim.dates[i]);
              return (
                <div>
                  <div className="font-mono text-ink-50">{sim.dates[i]}</div>
                  <div className="font-mono" style={{ color: OBS_COLOR }}>
                    obs. {o === undefined ? 'lacune' : `${fmt(o, o < 10 ? 2 : 1)} m³/s`}
                  </div>
                  <div className="font-mono" style={{ color: SIM_COLOR }}>
                    sim. {fmt(sim.qM3s[i], sim.qM3s[i] < 10 ? 2 : 1)} m³/s
                  </div>
                </div>
              );
            }}
          />
          <div className="mt-3 text-[11px] text-ink-300">Régime mensuel moyen (jours appariés)</div>
          <LineChart
            height={130}
            series={[
              { points: reg.map((r) => ({ x: r.month, y: r.obs ?? NaN })), color: OBS_COLOR, width: 1.6 },
              { points: reg.map((r) => ({ x: r.month, y: r.sim ?? NaN })), color: SIM_COLOR, width: 1.6, dashed: true },
            ]}
            xDomain={[1, 12]}
            yDomain={[0, regTicks[regTicks.length - 1]]}
            xTicks={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]}
            yTicks={regTicks}
            formatX={(v) => MONTHS[Math.round(v) - 1] ?? ''}
            formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
            yLabel="m³/s"
          />
        </div>
        <div className="space-y-4 text-xs">
          <MetricsTable r={c.metrics} benchmark={c.benchmarkNse} testId="model-metrics" />
          <div data-testid="model-volumes">
            <div className="text-ink-100 font-medium mb-1">Volumes (jours appariés)</div>
            <div className="font-mono text-[11px] text-ink-300">
              observé {fmt(c.volumes.volumeObsHm3, 1)} hm³ · simulé {fmt(c.volumes.volumeSimHm3, 1)} hm³ · rapport {f2(c.volumes.volumeRatio)}
            </div>
          </div>
          <div data-testid="model-peaks">
            <div className="text-ink-100 font-medium mb-1">Maximums annuels (années ≥ 330 jours appariés)</div>
            {c.peaks.length === 0 ? (
              <p className="text-ink-400">Aucune année assez complète.</p>
            ) : (
              <table className="w-full font-mono text-[10.5px]">
                <thead className="text-ink-500">
                  <tr>
                    <th className="text-left font-normal">Année</th>
                    <th className="text-right font-normal">Obs.</th>
                    <th className="text-right font-normal">Sim.</th>
                    <th className="text-right font-normal">Écart</th>
                    <th className="text-right font-normal">Décalage</th>
                  </tr>
                </thead>
                <tbody className="text-ink-300">
                  {c.peaks.map((p) => (
                    <tr key={p.year}>
                      <td>{p.year}</td>
                      <td className="text-right">{fmt(p.obs.q, 1)}</td>
                      <td className="text-right">{fmt(p.sim.q, 1)}</td>
                      <td className={cx('text-right', Math.abs(p.relErr) > 0.3 && 'text-amber-200')}>{signed(p.relErr * 100, 0)} %</td>
                      <td className="text-right">{p.lagDays === 0 ? '0 j' : `${signed(p.lagDays, 0)} j`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-1 text-[10px] text-ink-500">Maximums de débits moyens journaliers, pas de pointes instantanées.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<Download className="w-4 h-4" />} onClick={() => exportComparisonCsv(def, sim, exportDoc)} data-testid="model-compare-csv">
              CSV
            </Button>
            <Button size="sm" icon={<Download className="w-4 h-4" />} onClick={() => exportComparisonJson(def, sim, exportDoc)} data-testid="model-compare-json">
              JSON
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CalibrationBlock() {
  const m = useModel();
  const cal: CalibrationOutcome | null = m.calibration;
  const ready = !!(m.forcing && m.config.start && m.config.end);
  return (
    <div className="mt-5 pt-4 border-t border-white/[0.06]" data-testid="model-calibration">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-ink-50 flex items-center gap-2">
          <Target className="w-4 h-4 text-violet-300" /> Calage et contrôle
        </span>
        <Segmented
          value={m.config.objective}
          onChange={(v) => m.setConfig({ objective: v })}
          options={[
            { value: 'kge', label: 'KGE' },
            { value: 'nse', label: 'NSE' },
          ]}
        />
        <Segmented
          value={m.config.calibrationMethod}
          onChange={(v) => m.setConfig({ calibrationMethod: v })}
          options={[
            { value: 'locale', label: 'Locale' },
            { value: 'sceua', label: 'Globale (SCE-UA)' },
          ]}
        />
        <Button
          size="sm"
          variant="primary"
          disabled={!ready || m.calibrating}
          onClick={m.calibrate}
          icon={m.calibrating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gauge className="w-4 h-4" />}
          data-testid="model-calibrate"
        >
          {m.calibrating ? 'Calage en cours…' : 'Caler sur la 1re moitié, contrôler sur la 2de'}
        </Button>
      </div>
      <p className="mt-1.5 text-[11px] text-ink-400 leading-snug">
        Test en deux périodes (Klemeš, 1986) : les paramètres sont ajustés sur la première moitié de la période choisie, puis jugés sur la seconde, qu’ils n’ont
        pas vue. Seul le score de contrôle renseigne sur la capacité du modèle à simuler des débits qu’il ne connaît pas. Méthode :{' '}
        {m.config.calibrationMethod === 'sceua'
          ? 'SCE-UA (Duan et al., 1994), recherche globale dans tout le domaine borné, graine fixe donc reproductible ; quelques secondes de calcul, interface figée pendant le calage'
          : 'criblage, Hooke et Jeeves, Nelder et Mead (locale, déterministe)'}{' '}
        ; bornes X1 {CALIBRATION_BOUNDS.x1.join('–')} mm, X2 {CALIBRATION_BOUNDS.x2.join(' à ')} mm/j, X3{' '}
        {CALIBRATION_BOUNDS.x3.join('–')} mm, X4 {CALIBRATION_BOUNDS.x4.join('–')} j
        {m.config.snow.enabled ? `, CNX1 ${CALIBRATION_BOUNDS.cnx1.join('–')}, CNX2 ${CALIBRATION_BOUNDS.cnx2.join('–')} mm/°C/j (module neige actif : 6 paramètres)` : ''}.
      </p>
      {cal && (
        <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs" data-testid="model-calibration-result">
          <div>
            <div className="text-ink-100 font-medium">
              Calage {cal.calibration.start} → {cal.calibration.end}
            </div>
            <div className="mt-1 font-mono text-[11px] text-ink-200" data-testid="model-calibrated-params">
              X1 {cal.calibration.params.x1} mm · X2 {cal.calibration.params.x2} mm/j · X3 {cal.calibration.params.x3} mm · X4 {cal.calibration.params.x4} j
              {cal.calibration.snowParams && (
                <>
                  {' '}
                  · CNX1 {cal.calibration.snowParams.cnx1} · CNX2 {cal.calibration.snowParams.cnx2} mm/°C/j
                </>
              )}
            </div>
            <div className="mt-1 text-ink-400">
              {cal.calibration.objective.toUpperCase()} de calage {f2(cal.calibration.score)} · {fmt(cal.calibration.pairs)} jours · {fmt(cal.calibration.evaluations)}{' '}
              simulations en {fmt(cal.calibration.runtimeMs / 1000, 1)} s · surface {fmt(cal.areaKm2, 1)} km²
            </div>
            <div className="mt-0.5 text-ink-500" data-testid="model-calibration-method">
              {methodLabel(cal.calibration)}
            </div>
            <NearOptimalBlock r={cal.calibration} />
            {cal.calibration.warnings.map((w) => (
              <p key={w} className="mt-1 text-amber-200 flex gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {w}
              </p>
            ))}
            <Button size="sm" className="mt-3" icon={<Check className="w-4 h-4" />} onClick={m.applyCalibration} data-testid="model-apply-calibration">
              Appliquer ces paramètres
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="mt-3 ml-1.5"
              icon={<Save className="w-4 h-4" />}
              onClick={() =>
                m.saveScenario({
                  name: `Calé ${cal.calibration.objective.toUpperCase()} ${cal.calibration.start.slice(0, 4)}–${cal.calibration.end.slice(0, 4)}`,
                  note: `Calage ${cal.calibration.start} → ${cal.calibration.end} ; contrôle ${cal.control.start} → ${cal.control.end} ; ${methodLabel(cal.calibration)}`,
                  pFactor: 1,
                  eFactor: 1,
                  origin: 'cale',
                  params: cal.calibration.params,
                  snowParams: cal.calibration.snowParams,
                })
              }
              data-testid="model-save-calibration"
            >
              Enregistrer comme scénario
            </Button>
          </div>
          <div>
            <div className="text-ink-100 font-medium flex items-center gap-1.5">
              <ArrowRight className="w-3.5 h-3.5" /> Contrôle {cal.control.start} → {cal.control.end}
            </div>
            <div className="mt-1">
              <MetricsTable r={cal.control.metrics} benchmark={cal.control.benchmarkNse} testId="model-control-metrics" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const SCE_STOP_LABEL = { stagnation: 'meilleur score stabilisé', population: 'population resserrée', evaluations: 'plafond d’évaluations' } as const;

function methodLabel(c: CalibrationResult) {
  if (c.method !== 'sceua' || !c.search) return 'Méthode locale (criblage, Hooke et Jeeves, Nelder et Mead)';
  const s = c.search;
  return `SCE-UA · graine ${s.seed} · ${s.complexes} complexes · ${s.loops} brassages · arrêt : ${SCE_STOP_LABEL[s.stop]}`;
}

const PARAM_LABEL: Record<string, [string, string, number]> = {
  x1: ['X1', 'mm', 0],
  x2: ['X2', 'mm/j', 2],
  x3: ['X3', 'mm', 0],
  x4: ['X4', 'j', 2],
  cnx1: ['CNX1', '', 2],
  cnx2: ['CNX2', 'mm/°C/j', 2],
};

/** Étendue des jeux évalués à moins de δ du meilleur score : indicateur d'équifinalité */
function NearOptimalBlock({ r }: { r: CalibrationResult }) {
  const n = r.nearOptimal;
  if (!n || n.count < 2) return null;
  return (
    <div className="mt-2 rounded-lg bg-white/[0.02] ring-1 ring-inset ring-white/[0.05] p-2" data-testid="model-near-optimal">
      <div className="text-ink-300">
        Équifinalité : {fmt(n.count)} jeux évalués à moins de {fmt(n.delta, 2)} du meilleur {r.objective.toUpperCase()}
      </div>
      <div className="mt-1 font-mono text-[10px] text-ink-400 flex flex-wrap gap-x-3">
        {Object.entries(n.ranges).map(([k, v]) => {
          const [lab, unit, d] = PARAM_LABEL[k];
          return (
            <span key={k}>
              {lab} {fmt(v![0], d)}–{fmt(v![1], d)}
              {unit ? ` ${unit}` : ''}
            </span>
          );
        })}
      </div>
      <p className="mt-1 text-[10px] text-ink-500 leading-snug">
        Des jeux de paramètres différents donnent des scores presque égaux. Ces étendues ne sont pas des intervalles d’incertitude : elles ne portent que sur
        les jeux que la recherche a évalués{r.method === 'sceua' ? ', concentrés autour de l’optimum' : ', proches de son chemin'}.
      </p>
    </div>
  );
}

export function SensitivityPanel() {
  const m = useModel();
  const r: SensitivityResult | null = m.sensitivity;
  const ready = !!(m.forcing && m.config.start && m.config.end);
  return (
    <Card className="p-5" data-testid="model-sensitivity" data-demo-id="gr4j-sensibilite">
      <CardHeader
        icon={<SlidersHorizontal className="w-4 h-4" />}
        accent="amber"
        title="Sensibilité locale"
        subtitle="Un facteur à la fois, autour des paramètres et de la période actuels"
        actions={
          <Button size="sm" disabled={!ready} onClick={m.analyseSensitivity} data-testid="model-sensitivity-run" data-demo-id="gr4j-sensibilite-analyser">
            Analyser
          </Button>
        }
      />
      <p className="mt-2 text-[11px] text-ink-400 leading-snug">
        Variation contrôlée : X1, X3, X4 ± 20 %, X2 ± 1 mm/j, réservoirs initiaux à 10 % ou 90 %, pluie et ETP ± 10 %. C’est une analyse de{' '}
        <strong>sensibilité</strong>, pas d’<strong>incertitude</strong> : aucune probabilité n’est associée aux variations, les interactions entre facteurs ne
        sont pas explorées, et l’incertitude de structure du modèle (un autre modèle répondrait autrement) n’est pas représentée.
      </p>
      {r && <SensitivityTable r={r} />}
    </Card>
  );
}

function Bar({ v, max }: { v: number; max: number }) {
  const w = max > 0 ? Math.min(50, (Math.abs(v) / max) * 50) : 0;
  return (
    <div className="relative h-2.5 w-full bg-white/[0.03] rounded">
      <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/20" />
      <div className={cx('absolute top-0 bottom-0 rounded', v >= 0 ? 'bg-sky-400/70' : 'bg-amber-300/70')} style={v >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }} />
    </div>
  );
}

function SensitivityTable({ r }: { r: SensitivityResult }) {
  const vol = r.rows.map((x) => [relChange(x.low.volumeHm3, r.base.volumeHm3), relChange(x.high.volumeHm3, r.base.volumeHm3)]);
  const pk = r.rows.map((x) => [relChange(x.low.peakM3s, r.base.peakM3s), relChange(x.high.peakM3s, r.base.peakM3s)]);
  const max = Math.max(1, ...vol.flat().map(Math.abs), ...pk.flat().map(Math.abs));
  const hasObs = r.base.kge !== null;
  let lastGroup = '';
  return (
    <div className="mt-4 overflow-x-auto" data-testid="model-sensitivity-table" data-demo-id="gr4j-sensibilite-tableau">
      <div className="text-[11px] text-ink-400 mb-2">
        Référence : pointe {fmt(r.base.peakM3s, 1)} m³/s · volume {fmt(r.base.volumeHm3, 1)} hm³{hasObs ? ` · KGE ${f2(r.base.kge!)}` : ''} ({r.evaluations} simulations).
        Barres : variation (bas | haut) ; bleu = hausse, ambre = baisse.
      </div>
      <table className="w-full text-[11px] min-w-[640px]">
        <thead className="text-ink-500">
          <tr>
            <th className="text-left font-normal py-1">Facteur</th>
            <th className="font-normal">Pointe (bas | haut)</th>
            <th className="font-normal">Volume (bas | haut)</th>
            {hasObs && <th className="text-right font-normal">KGE bas / haut</th>}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => {
            const head = row.group !== lastGroup;
            lastGroup = row.group;
            return (
              <React.Fragment key={row.id}>
                {head && (
                  <tr>
                    <td colSpan={hasObs ? 4 : 3} className="pt-2 text-[10px] uppercase tracking-wider text-ink-500">
                      {SENSITIVITY_GROUP_LABEL[row.group]}
                    </td>
                  </tr>
                )}
                <tr className="border-b border-white/[0.04]" data-row={row.id}>
                  <td className="py-1.5 pr-3 text-ink-200">{row.label}</td>
                  {[pk[i], vol[i]].map((pair, j) => (
                    <td key={j} className="px-2 w-[30%]">
                      <div className="grid grid-cols-2 gap-1">
                        <Bar v={pair[0]} max={max} />
                        <Bar v={pair[1]} max={max} />
                      </div>
                      <div className="flex justify-between font-mono text-[10px] text-ink-400 mt-0.5">
                        <span>{signed(pair[0])} %</span>
                        <span>{signed(pair[1])} %</span>
                      </div>
                    </td>
                  ))}
                  {hasObs && (
                    <td className="text-right font-mono text-ink-300">
                      {row.low.kge === null ? '—' : f2(row.low.kge)} / {row.high.kge === null ? '—' : f2(row.high.kge)}
                    </td>
                  )}
                </tr>
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
      <Badge tone="slate" className="mt-3">
        Sensibilité locale · non probabiliste
      </Badge>
    </div>
  );
}
