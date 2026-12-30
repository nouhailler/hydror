/**
 * Scénarios GR4J (V5.6) : enregistrer la configuration courante sous un nom,
 * la dupliquer, la recharger, comparer jusqu'à quatre scénarios et exporter.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Copy, Download, Layers, Save, Trash2, Upload } from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { useModel } from '../../state/ModelState';
import { Badge, Button, Card, CardHeader, cx, fmt } from '../ui/ui';
import { LineChart, niceTicks } from '../ui/charts';
import { OBS_COLOR } from '../map/ObsStationMarkers';
import { Gr4jScenario, MAX_COMPARED, MAX_SCENARIOS, scenarioCompatibility, ScenarioOutcome } from '../../lib/models/scenarios';
import { exportScenariosCsv, exportScenariosJson } from '../../lib/export';

export const SCENARIO_COLORS = ['#38bdf8', '#f472b6', '#a3e635', '#fbbf24'];
const ORIGIN_LABEL: Record<Gr4jScenario['origin'], string> = { saisi: 'saisi', cale: 'calé', duplique: 'copie' };

const yearFrac = (d: string) => {
  const t = Date.parse(d + 'T00:00:00Z');
  const y = new Date(t).getUTCFullYear();
  const y0 = Date.UTC(y, 0, 1);
  return y + (t - y0) / (Date.UTC(y + 1, 0, 1) - y0);
};
const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v), 1)} %`;
const inputsText = (s: Gr4jScenario) => (s.inputs.pFactor === 1 && s.inputs.eFactor === 1 ? 'données telles quelles' : `pluie × ${s.inputs.pFactor} · ETP × ${s.inputs.eFactor}`);

const field = 'rounded-lg bg-white/[0.04] ring-1 ring-inset ring-white/10 px-2 py-1.5 text-ink-50 text-xs';

export function ScenarioPanel() {
  const m = useModel();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [pFactor, setPFactor] = useState(1);
  const [eFactor, setEFactor] = useState(1);
  const ready = !!(m.forcing && m.config.start && m.config.end);
  const save = () => {
    if (m.saveScenario({ name, note, pFactor, eFactor })) {
      setName('');
      setNote('');
    }
  };
  const hypothesis = pFactor !== 1 || eFactor !== 1;

  return (
    <Card className="p-5" data-testid="model-scenarios" data-demo-id="gr4j-scenarios">
      <CardHeader
        icon={<Layers className="w-4 h-4" />}
        accent="lime"
        title="Scénarios"
        subtitle={`Configurations nommées et figées, conservées dans ce navigateur (${m.scenarios.length}/${MAX_SCENARIOS})`}
      />
      <p className="mt-2 text-[11px] text-ink-400 leading-snug">
        Un scénario fige les paramètres, la période, la mise en route, l’état initial et la surface ; il est recalculé à la demande, seulement sur le forçage avec
        lequel il a été créé. Les facteurs pluie / ETP sont des <strong>hypothèses</strong> (« et si la pluie était 10 % plus forte ? ») : ni des projections
        climatiques, ni des probabilités.
      </p>

      <div className="mt-3 grid grid-cols-1 md:grid-cols-[1.4fr_1.6fr_0.6fr_0.6fr_auto] gap-2 items-end text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-ink-300">Nom</span>
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="ex. Calé 2002–2012" className={field} data-testid="scenario-name" data-demo-id="scenario-nom" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ink-300">Note (facultative)</span>
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={field} data-testid="scenario-note" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ink-300">Pluie ×</span>
          <input type="number" step={0.05} min={0.5} max={1.5} value={pFactor} onChange={(e) => setPFactor(Number(e.target.value))} className={cx(field, 'font-mono')} data-testid="scenario-pfactor" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ink-300">ETP ×</span>
          <input type="number" step={0.05} min={0.5} max={1.5} value={eFactor} onChange={(e) => setEFactor(Number(e.target.value))} className={cx(field, 'font-mono')} data-testid="scenario-efactor" />
        </label>
        <Button size="sm" variant="primary" disabled={!ready || !name.trim()} onClick={save} icon={<Save className="w-4 h-4" />} data-testid="scenario-save" data-demo-id="scenario-enregistrer">
          Enregistrer
        </Button>
      </div>
      <p className="mt-1.5 text-[11px] text-ink-500">
        Enregistre : X1 {m.config.params.x1} · X2 {m.config.params.x2} · X3 {m.config.params.x3} · X4 {m.config.params.x4} · {m.config.start ?? '—'} → {m.config.end ?? '—'} ·{' '}
        {fmt(m.areaKm2, 1)} km²
        {hypothesis && <span className="text-amber-200"> · entrées modifiées (hypothèse)</span>}
      </p>

      {m.scenarios.length > 0 && <ScenarioList />}
      {m.scenarioOutcomes.length > 0 && <ScenarioComparison outcomes={m.scenarioOutcomes} />}
    </Card>
  );
}

function ScenarioList() {
  const m = useModel();
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-xs" data-testid="scenario-list" data-demo-id="scenario-liste">
        <thead>
          <tr className="text-left text-ink-400 border-b border-white/[0.06]">
            <th className="py-1.5 pr-2 font-normal">Comparer</th>
            <th className="py-1.5 pr-2 font-normal">Nom</th>
            <th className="py-1.5 pr-2 font-normal">X1 / X2 / X3 / X4</th>
            <th className="py-1.5 pr-2 font-normal">Période</th>
            <th className="py-1.5 pr-2 font-normal">Entrées</th>
            <th className="py-1.5 pr-2 font-normal">Forçage</th>
            <th className="py-1.5 font-normal text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {m.scenarios.map((s) => {
            const comp = scenarioCompatibility(s, m.forcingFingerprint);
            const idx = m.comparedIds.indexOf(s.id);
            const full = idx < 0 && m.comparedIds.length >= MAX_COMPARED;
            return (
              <tr key={s.id} className="border-b border-white/[0.04] align-top" data-scenario={s.name}>
                <td className="py-1.5 pr-2">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={idx >= 0}
                      disabled={!comp.ok || full}
                      onChange={() => m.toggleCompared(s.id)}
                      aria-label={`Comparer ${s.name}`}
                      data-testid="scenario-compare"
                    />
                    {idx >= 0 && <span className="w-2.5 h-2.5 rounded-full" style={{ background: SCENARIO_COLORS[idx] }} />}
                  </label>
                </td>
                <td className="py-1.5 pr-2 text-ink-50">
                  {s.name} <Badge className="ml-1">{ORIGIN_LABEL[s.origin]}</Badge>
                  {s.note && <div className="text-[11px] text-ink-400">{s.note}</div>}
                </td>
                <td className="py-1.5 pr-2 font-mono text-ink-200">
                  {s.config.params.x1} / {s.config.params.x2} / {s.config.params.x3} / {s.config.params.x4}
                </td>
                <td className="py-1.5 pr-2 font-mono text-ink-300">
                  {s.config.start} → {s.config.end}
                </td>
                <td className={cx('py-1.5 pr-2', s.inputs.pFactor !== 1 || s.inputs.eFactor !== 1 ? 'text-amber-200' : 'text-ink-300')}>{inputsText(s)}</td>
                <td className="py-1.5 pr-2">
                  {comp.ok ? (
                    <span className="text-ink-300">{s.forcing.name}</span>
                  ) : (
                    <span className="text-amber-200 flex gap-1" data-testid="scenario-incompatible">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {comp.reason}
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" icon={<Upload className="w-3.5 h-3.5" />} onClick={() => m.loadScenario(s.id)} data-testid="scenario-load">
                    Charger
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Copy className="w-3.5 h-3.5" />} onClick={() => m.duplicateScenario(s.id)} data-testid="scenario-duplicate">
                    Dupliquer
                  </Button>
                  <Button size="sm" variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => m.removeScenario(s.id)} aria-label={`Supprimer ${s.name}`} data-testid="scenario-delete">
                    Supprimer
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1.5 text-[11px] text-ink-500">Cocher jusqu’à {MAX_COMPARED} scénarios pour les comparer.</p>
    </div>
  );
}

function ScenarioComparison({ outcomes }: { outcomes: ScenarioOutcome[] }) {
  const { def } = useAppState();
  const m = useModel();
  const ok = outcomes.filter((o) => o.simulation);
  const ref = ok[0]?.simulation ?? null;
  const obsByDate = useMemo(() => (m.observed ? new Map(m.observed.points.filter((p) => p.q !== null).map((p) => [p.date, p.q as number])) : null), [m.observed]);
  const allDates = [...new Set(ok.flatMap((o) => o.simulation!.dates))].sort();
  if (!ref || allDates.length === 0) {
    return (
      <p className="mt-3 text-xs text-amber-200" data-testid="scenario-comparison-empty">
        Aucun des scénarios cochés n’a pu être calculé : {outcomes.map((o) => o.error).filter(Boolean).join(' ; ')}
      </p>
    );
  }
  const x0 = yearFrac(allDates[0]);
  const x1 = yearFrac(allDates[allDates.length - 1]) + 1 / 365;
  const span = x1 - x0;
  const series = ok.map((o) => ({
    points: o.simulation!.dates.map((d, i) => ({ x: yearFrac(d), y: o.simulation!.qM3s[i] })),
    color: SCENARIO_COLORS[outcomes.indexOf(o)],
    width: 1.1,
    label: o.scenario.name,
  }));
  const obsPts = obsByDate ? allDates.map((d) => ({ x: yearFrac(d), y: obsByDate.get(d) ?? NaN })) : null;
  const maxQ = Math.max(1e-6, ...ok.map((o) => o.simulation!.peak.qM3s), ...(obsPts ? obsPts.map((p) => (Number.isFinite(p.y) ? p.y : 0)) : []));
  const yTicks = niceTicks(0, maxQ, 4);
  const xTicks = niceTicks(x0, x1, span < 2 ? 3 : 6).filter((v) => v >= x0 && v <= x1);
  const obsLabel = m.observed ? `${m.observed.provider} ${m.observed.stationId} — ${m.observed.provenance.source}` : null;

  return (
    <div className="mt-5 pt-4 border-t border-white/[0.06]" data-testid="scenario-comparison">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-[11px] text-ink-300">
          {outcomes.map((o, i) => (
            <span key={o.scenario.id} className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5" style={{ background: SCENARIO_COLORS[i] }} /> {o.scenario.name}
            </span>
          ))}
          {obsPts && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5" style={{ background: OBS_COLOR }} /> Débit observé (réel)
            </span>
          )}
        </div>
        <div className="flex gap-1.5">
          <Button
            size="sm"
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={() => exportScenariosCsv(def, outcomes, obsByDate && obsLabel ? { label: obsLabel, byDate: obsByDate } : null)}
            data-testid="scenario-csv"
          >
            CSV
          </Button>
          <Button size="sm" icon={<Download className="w-3.5 h-3.5" />} onClick={() => exportScenariosJson(def, m.scenarios, outcomes)} data-testid="scenario-json">
            JSON
          </Button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-5">
        <div className="min-w-0">
          <LineChart
            height={230}
            series={[...(obsPts ? [{ points: obsPts, color: OBS_COLOR, width: 1, label: 'Observé' }] : []), ...series]}
            xDomain={[x0, x1]}
            yDomain={[0, yTicks[yTicks.length - 1]]}
            xTicks={xTicks}
            yTicks={yTicks}
            formatX={(v) => (span < 2 ? fmt(v, 1) : String(Math.round(v)))}
            formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
            yLabel="m³/s"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs" data-testid="scenario-table">
            <thead>
              <tr className="text-left text-ink-400 border-b border-white/[0.06]">
                <th className="py-1 pr-2 font-normal">Scénario</th>
                <th className="py-1 pr-2 font-normal text-right">Pointe (m³/s)</th>
                <th className="py-1 pr-2 font-normal text-right">Volume (hm³)</th>
                <th className="py-1 pr-2 font-normal text-right">KGE / NSE</th>
              </tr>
            </thead>
            <tbody>
              {outcomes.map((o, i) => {
                const s = o.simulation;
                return (
                  <tr key={o.scenario.id} className="border-b border-white/[0.04] align-top" data-row={o.scenario.name}>
                    <td className="py-1 pr-2">
                      <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: SCENARIO_COLORS[i] }} />
                      {o.scenario.name}
                      <div className="text-[10px] text-ink-500">
                        {o.scenario.config.start} → {o.scenario.config.end} · {inputsText(o.scenario)}
                      </div>
                    </td>
                    {s ? (
                      <>
                        <td className="py-1 pr-2 text-right font-mono">
                          {fmt(s.peak.qM3s, s.peak.qM3s < 10 ? 2 : 1)}
                          <div className="text-[10px] text-ink-500">{s.peak.date}</div>
                          {s !== ref && <div className="text-[10px] text-ink-400">{pct((s.peak.qM3s / ref.peak.qM3s - 1) * 100)}</div>}
                        </td>
                        <td className="py-1 pr-2 text-right font-mono">
                          {fmt(s.volumeHm3, s.volumeHm3 < 10 ? 2 : 1)}
                          {s !== ref && <div className="text-[10px] text-ink-400">{pct((s.volumeHm3 / ref.volumeHm3 - 1) * 100)}</div>}
                        </td>
                        <td className="py-1 pr-2 text-right font-mono" title={o.metricsReason ?? undefined}>
                          {o.kge !== null && o.nse !== null ? `${fmt(o.kge, 2)} / ${fmt(o.nse, 2)}` : '—'}
                        </td>
                      </>
                    ) : (
                      <td colSpan={3} className="py-1 pr-2 text-amber-200">
                        {o.error}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-ink-500 leading-snug">
            Écarts relatifs au premier scénario coché. Si les périodes diffèrent, pointes et volumes ne sont pas comparables entre eux. KGE / NSE : contre le débit
            observé de la station à l’exutoire, mêmes conditions que la carte « Comparaison » ; « — » si absent ou insuffisant.
          </p>
        </div>
      </div>
    </div>
  );
}
