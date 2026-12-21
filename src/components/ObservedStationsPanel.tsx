/**
 * Onglet « Stations » d'un MNT importé : stations hydrométriques réelles
 * (Hub'Eau, USGS) de l'emprise, fiche, chronique de débits journaliers avec
 * statut de chaque observation, cache local et exutoire à la station.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CircleDot, Database, Download, FileJson, FileSpreadsheet, Loader2, Radio, RefreshCw, Search, WifiOff, X } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { useObs, type PlacedStation } from '../state/ObsState';
import { defaultPeriod, gaps, isValidDay, parseDay } from '../lib/obs/daily';
import type { ObsPoint, ObsProvider, ObsSeries } from '../lib/obs/types';
import { exportObsSeriesCsv, exportObsSeriesJson } from '../lib/export';
import { Badge, Button, Card, CardHeader, cx, Eyebrow, fmt, Segmented } from './ui/ui';
import { LineChart, niceTicks } from './ui/charts';
import { OBS_COLOR } from './map/ObsStationMarkers';

const PROVIDERS: { value: ObsProvider; label: string }[] = [
  { value: 'hubeau', label: 'Hub’Eau · France' },
  { value: 'usgs', label: 'USGS · États-Unis' },
];

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const STATUS_LABEL: Record<NonNullable<ObsPoint['status']>, string> = {
  reelle: 'observée',
  reconstituee: 'reconstituée',
  calculee: 'calculée',
};
const VALID_LABEL: Record<NonNullable<ObsPoint['validation']>, string> = {
  validee: 'validée',
  provisoire: 'provisoire',
  brute: 'brute',
};

export function ObservedStationsPanel() {
  const obs = useObs();
  const { def } = useAppState();
  const sorted = useMemo(
    () =>
      [...obs.stations].sort(
        (a, b) =>
          Number(b.inBasin) - Number(a.inBasin) || Number(b.cell !== null) - Number(a.cell !== null) || (b.areaKm2 ?? -1) - (a.areaKm2 ?? -1) || a.id.localeCompare(b.id),
      ),
    [obs.stations],
  );
  const outside = obs.stations.filter((s) => s.cell === null).length;

  if (!obs.available) {
    return (
      <Card className="p-4">
        <CardHeader icon={<Radio className="w-4 h-4" />} title="Stations hydrométriques" subtitle="Indisponible pour ce MNT" />
        <p className="mt-3 text-xs text-ink-300 leading-relaxed" data-testid="obs-unavailable">
          {obs.unavailableReason}
        </p>
      </Card>
    );
  }

  return (
    <>
      <Card className="p-4">
        <CardHeader
          icon={<Radio className="w-4 h-4" />}
          title="Stations hydrométriques observées"
          subtitle={
            obs.bbox
              ? `Emprise du MNT : ${fmt(obs.bbox.west, 3)}° → ${fmt(obs.bbox.east, 3)}° E · ${fmt(obs.bbox.south, 3)}° → ${fmt(obs.bbox.north, 3)}° N`
              : undefined
          }
          actions={<Badge tone="violet">Données réelles</Badge>}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={obs.provider} options={PROVIDERS} onChange={obs.setProvider} />
          <Button
            size="sm"
            variant="primary"
            icon={obs.searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            disabled={obs.searching}
            onClick={() => void obs.runSearch()}
            data-testid="obs-search"
          >
            {obs.search ? 'Actualiser la recherche' : 'Rechercher dans l’emprise'}
          </Button>
          {obs.searching && (
            <Button size="sm" variant="ghost" icon={<X className="w-3.5 h-3.5" />} onClick={obs.cancel}>
              Annuler
            </Button>
          )}
        </div>
        {obs.searchError && (
          <div className="mt-3 rounded-xl bg-rose-500/10 ring-1 ring-inset ring-rose-400/25 px-3 py-2 text-xs text-rose-100 flex gap-2" data-testid="obs-error" role="alert">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {obs.searchError}
              {obs.search?.fromCache && ' Résultats du cache local affichés.'}
            </span>
          </div>
        )}
        <div className="mt-3 text-[11px] text-ink-400 leading-relaxed" data-testid="obs-search-status">
          {obs.search ? (
            <>
              {obs.search.stations.length} station(s) trouvée(s) · {obs.search.stations.length - outside} sur le MNT valide
              {outside > 0 && ` · ${outside} hors MNT ou en NoData`} · récupérées le {dateTime(obs.search.retrievedAt)}
              {obs.search.fromCache && (
                <span className="inline-flex items-center gap-1 ml-1 text-amber-200">
                  <Database className="w-3 h-3" /> cache local
                </span>
              )}
            </>
          ) : (
            <>Aucune recherche pour cette emprise. La recherche interroge le service choisi (connexion requise) ; les résultats sont conservés localement.</>
          )}
        </div>
        <p className="mt-2 text-[10px] text-ink-500 leading-relaxed">
          {obs.provider === 'hubeau'
            ? 'Source : Hub’Eau, API Hydrométrie (licence Ouverte Etalab). Sites de jaugeage ponctuel exclus.'
            : 'Source : USGS Water Data OGC API (domaine public). Points disposant d’une série de débit journalier moyen.'}
        </p>
      </Card>

      {sorted.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="obs-list">
          {sorted.map((s) => (
            <StationRow key={s.id} s={s} selected={s.id === obs.selectedId} onSelect={() => obs.setSelectedId(s.id === obs.selectedId ? null : s.id)} outletHere={def.imported?.outletStation?.id === s.id} />
          ))}
        </div>
      )}

      {obs.selected && <StationDetail s={obs.selected} />}
    </>
  );
}

function StationRow({ s, selected, onSelect, outletHere }: { s: PlacedStation; selected: boolean; onSelect: () => void; outletHere: boolean }) {
  return (
    <button
      onClick={onSelect}
      data-testid={`obs-station-${s.id}`}
      aria-pressed={selected}
      className={cx('surface surface-hover rounded-2xl p-3 text-left flex items-start gap-3', selected && 'ring-1 ring-violet-300/50')}
    >
      <span className="w-8 h-8 rounded-lg flex items-center justify-center ring-1 ring-inset ring-white/10 shrink-0" style={{ background: `${OBS_COLOR}1f`, color: OBS_COLOR }}>
        <svg viewBox="-6 -6 12 12" className="w-4 h-4">
          <path d="M0 -5 L4.6 3.2 L-4.6 3.2 Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-semibold text-ink-50 truncate">{s.name}</div>
        <div className="text-[11px] text-ink-400 truncate">
          {s.id}
          {s.areaKm2 !== null && ` · ${fmt(s.areaKm2, s.areaKm2 < 100 ? 1 : 0)} km² publiés`}
          {s.period && ` · ${s.period.begin.slice(0, 4)}–${s.period.end ? s.period.end.slice(0, 4) : '…'}`}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {s.cell === null ? <Badge tone="slate">Hors MNT</Badge> : s.inBasin ? <Badge tone="teal">Dans le bassin</Badge> : <Badge tone="slate">Hors bassin</Badge>}
          {s.active === true && <Badge tone="sky">En service</Badge>}
          {s.active === false && <Badge tone="amber">Fermée ou inactive</Badge>}
          {outletHere && <Badge tone="violet">Exutoire</Badge>}
        </div>
      </div>
    </button>
  );
}

function StationDetail({ s }: { s: PlacedStation }) {
  const obs = useObs();
  const { def, terrain } = useAppState();
  const dflt = useMemo(() => defaultPeriod(s.period, new Date()), [s.period]);
  const [start, setStart] = useState(dflt.start);
  const [end, setEnd] = useState(dflt.end);
  useEffect(() => {
    setStart(obs.series?.series.start ?? dflt.start);
    setEnd(obs.series?.series.end ?? dflt.end);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.id, obs.series?.series.start, obs.series?.series.end]);
  const validPeriod = isValidDay(start) && isValidDay(end) && start <= end && parseDay(end) - parseDay(start) <= 80 * 366 * 86400000;
  const outletHere = def.imported?.outletStation?.id === s.id && def.imported?.outletStation?.provider === s.provider;
  const area = terrain.stats.areaKm2;
  const gap = outletHere && s.areaKm2 ? (area / s.areaKm2 - 1) * 100 : null;

  return (
    <Card className="p-4" data-testid="obs-detail">
      <CardHeader icon={<Radio className="w-4 h-4" />} title={s.name} subtitle={`${s.provider === 'hubeau' ? 'Hub’Eau' : 'USGS'} · ${s.id}`} />
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
        {s.river && (
          <>
            <dt className="text-ink-400">Cours d’eau</dt>
            <dd className="text-right text-ink-50">{s.river}</dd>
          </>
        )}
        <dt className="text-ink-400">Position (WGS 84)</dt>
        <dd className="text-right font-mono text-ink-50">
          {fmt(s.lat, 5)}° N · {fmt(s.lon, 5)}° E
        </dd>
        <dt className="text-ink-400">Surface publiée</dt>
        <dd className="text-right font-mono text-ink-50">{s.areaKm2 !== null ? `${fmt(s.areaKm2, 1)} km²` : 'non publiée'}</dd>
        <dt className="text-ink-400">Drainée par le MNT au point</dt>
        <dd className="text-right font-mono text-ink-50">{s.demAreaKm2 !== null ? `${fmt(s.demAreaKm2, 1)} km² (avant recalage)` : '—'}</dd>
        {s.period && (
          <>
            <dt className="text-ink-400">Série publiée</dt>
            <dd className="text-right font-mono text-ink-50">
              {s.period.begin} → {s.period.end ?? '…'}
            </dd>
          </>
        )}
      </dl>
      {s.areaNote && <p className="mt-1 text-[10px] text-ink-500">{s.areaNote}</p>}
      {s.notes.length > 0 && (
        <ul className="mt-2 text-[11px] text-amber-200/90 list-disc pl-4">
          {s.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="subtle" icon={<CircleDot className="w-3.5 h-3.5" />} disabled={s.cell === null} onClick={() => void obs.placeOutletAt(s)} data-testid="obs-outlet">
          Placer l’exutoire à cette station
        </Button>
      </div>
      {s.cell === null && <p className="mt-1 text-[11px] text-ink-400">La station est hors du MNT (ou sur une cellule NoData).</p>}
      {outletHere && (
        <div className="mt-3 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.07] p-3 text-xs" data-testid="obs-area-compare">
          <Eyebrow className="mb-1.5">Surface du bassin à la station</Eyebrow>
          <div className="flex justify-between">
            <span className="text-ink-400">Délimitée sur le MNT</span>
            <span className="font-mono text-ink-50">{fmt(area, 1)} km²</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-400">Publiée par le producteur</span>
            <span className="font-mono text-ink-50">{s.areaKm2 !== null ? `${fmt(s.areaKm2, 1)} km²` : 'non publiée'}</span>
          </div>
          {gap !== null && (
            <div className="flex justify-between">
              <span className="text-ink-400">Écart</span>
              <span className={cx('font-mono', Math.abs(gap) > 10 ? 'text-amber-200' : 'text-ink-50')}>
                {gap > 0 ? '+' : ''}
                {fmt(gap, 1)} %
              </span>
            </div>
          )}
          <p className="mt-2 text-[10px] text-ink-500 leading-relaxed">
            {def.imported?.outletStation?.snap === 'surface'
              ? 'Exutoire recalé, à moins de 300 m de la station, sur la cellule dont la surface drainée est la plus proche de la surface publiée : l’écart n’est donc pas une vérification indépendante de cette surface.'
              : 'Exutoire recalé sur la cellule la plus drainante à moins de 300 m de la station (surface non publiée) : vérifier qu’il ne bascule pas sur une rivière voisine.'}
            {terrain.edgeContactCells > 0 && ' Le bassin touche le bord du MNT ou du NoData : il est peut-être tronqué.'}
            {gap !== null && Math.abs(gap) > 10 && ' Écart important : vérifier la position de la station, le recalage et l’emprise du MNT.'}
          </p>
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-white/[0.06]">
        <Eyebrow className="mb-2">Débit moyen journalier</Eyebrow>
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-ink-400">Du</span>
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="bg-black/25 rounded-lg px-2 py-1 ring-1 ring-inset ring-white/10 text-ink-50 font-mono" aria-label="Début de la période" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-ink-400">Au</span>
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="bg-black/25 rounded-lg px-2 py-1 ring-1 ring-inset ring-white/10 text-ink-50 font-mono" aria-label="Fin de la période" />
          </label>
          <Button
            size="sm"
            variant="primary"
            disabled={!validPeriod || obs.seriesLoading}
            icon={obs.seriesLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            onClick={() => void obs.loadSeriesFor(s, start, end)}
            data-testid="obs-load"
          >
            Télécharger
          </Button>
          {obs.series && !obs.seriesLoading && (
            <Button size="sm" variant="ghost" icon={<RefreshCw className="w-3.5 h-3.5" />} disabled={!validPeriod} onClick={() => void obs.loadSeriesFor(s, start, end, true)} data-testid="obs-refresh">
              Actualiser
            </Button>
          )}
          {obs.seriesLoading && (
            <Button size="sm" variant="ghost" icon={<X className="w-3.5 h-3.5" />} onClick={obs.cancel}>
              Annuler
            </Button>
          )}
        </div>
        {!validPeriod && <p className="mt-1 text-[11px] text-amber-200">Période invalide (dates AAAA-MM-JJ, début avant fin, 80 ans au plus).</p>}
        {obs.seriesError && (
          <div className="mt-3 rounded-xl bg-rose-500/10 ring-1 ring-inset ring-rose-400/25 px-3 py-2 text-xs text-rose-100 flex gap-2" role="alert" data-testid="obs-series-error">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {obs.seriesError}
              {obs.series?.fromCache && ' Dernière chronique en cache affichée.'}
            </span>
          </div>
        )}
        {obs.series && obs.series.series.stationId === s.id && <SeriesView series={obs.series.series} fromCache={obs.series.fromCache} />}
      </div>
    </Card>
  );
}

const yearFrac = (d: string) => {
  const t = parseDay(d);
  const y = new Date(t).getUTCFullYear();
  const y0 = Date.UTC(y, 0, 1), y1 = Date.UTC(y + 1, 0, 1);
  return y + (t - y0) / (y1 - y0);
};

function SeriesView({ series, fromCache }: { series: ObsSeries; fromCache: boolean }) {
  const c = series.counts;
  const pts = useMemo(() => series.points.map((p) => ({ x: yearFrac(p.date), y: p.q === null ? NaN : p.q })), [series]);
  const maxQ = useMemo(() => Math.max(1e-6, ...series.points.map((p) => p.q ?? 0)), [series]);
  const xDomain: [number, number] = [pts[0].x, pts[pts.length - 1].x + 1 / 365];
  const yTicks = niceTicks(0, maxQ, 4);
  const yDomain: [number, number] = [0, Math.max(maxQ, yTicks[yTicks.length - 1])];
  const span = xDomain[1] - xDomain[0];
  const xTicks = niceTicks(xDomain[0], xDomain[1], span < 2 ? 3 : 6).filter((v) => v >= xDomain[0] && v <= xDomain[1]);
  const longest = gaps(series.points)[0];
  const share = (n: number) => (c.values ? `${fmt((100 * n) / c.values, 1)} %` : '—');
  const byX = (x: number) => series.points[Math.max(0, Math.min(series.points.length - 1, Math.round((x - xDomain[0]) * 365.25)))];

  return (
    <div className="mt-3" data-testid="obs-series">
      <div className="text-[11px] text-ink-400 flex flex-wrap items-center gap-x-2">
        <span>
          {series.start} → {series.end} · récupérée le {dateTime(series.provenance.retrievedAt)}
        </span>
        {fromCache && (
          <span className="inline-flex items-center gap-1 text-amber-200">
            <Database className="w-3 h-3" /> cache local
          </span>
        )}
      </div>
      {c.values === 0 ? (
        <p className="mt-3 text-xs text-amber-200 flex gap-2" data-testid="obs-series-empty">
          <AlertTriangle className="w-4 h-4 shrink-0" /> Aucune valeur publiée sur cette période.
        </p>
      ) : (
        <LineChart
          className="mt-2"
          height={200}
          series={[{ points: pts, color: OBS_COLOR, width: 1.2 }]}
          xDomain={xDomain}
          yDomain={yDomain}
          xTicks={xTicks}
          yTicks={yTicks}
          formatX={(v) => (span < 2 ? fmt(v, 1) : String(Math.round(v)))}
          formatY={(v) => fmt(v, v < 10 ? 1 : 0)}
          yLabel="m³/s"
          tooltip={(x) => {
            const p = byX(x);
            return (
              <div>
                <div className="font-mono text-ink-50">{p.date}</div>
                {p.q === null ? (
                  <div className="text-amber-200">lacune</div>
                ) : (
                  <>
                    <div className="font-mono">{fmt(p.q, p.q < 10 ? 3 : 1)} m³/s</div>
                    <div className="text-ink-400">
                      {p.status ? STATUS_LABEL[p.status] : ''} · {p.validation ? VALID_LABEL[p.validation] : ''}
                    </div>
                  </>
                )}
              </div>
            );
          }}
        />
      )}
      <dl className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]" data-testid="obs-counts">
        <Stat label="Jours" value={fmt(c.days)} />
        <Stat label="Valeurs publiées" value={fmt(c.values)} />
        <Stat label="Lacunes" value={`${fmt(c.missing)}${longest ? ` (max ${fmt(longest.days)} j)` : ''}`} warn={c.missing > 0} />
        <Stat label="Reconstituées" value={`${fmt(c.reconstituee)} · ${share(c.reconstituee)}`} warn={c.reconstituee > 0} />
        <Stat label="Calculées" value={`${fmt(c.calculee)} · ${share(c.calculee)}`} />
        <Stat label="Provisoires ou brutes" value={`${fmt(c.provisoire + c.brute)} · ${share(c.provisoire + c.brute)}`} warn={c.provisoire + c.brute > 0} />
      </dl>
      <details className="mt-3 text-[11px] text-ink-300">
        <summary className="cursor-pointer text-ink-200">Provenance et traitements</summary>
        <div className="mt-2 space-y-1 leading-relaxed">
          <div>
            <span className="text-ink-400">Source :</span> {series.provenance.source}
          </div>
          <div>
            <span className="text-ink-400">Licence :</span> {series.provenance.licence}
          </div>
          <div>
            <span className="text-ink-400">Unité d’origine :</span> {series.provenance.sourceUnit}, convertie en m³/s (× {series.provenance.toM3s})
          </div>
          <ul className="list-disc pl-4">
            {series.provenance.processing.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <div className="text-ink-400">Requêtes :</div>
          <ul className="font-mono text-[10px] break-all text-ink-400">
            {series.provenance.requests.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={<FileSpreadsheet className="w-3.5 h-3.5" />} onClick={() => exportObsSeriesCsv(series)} data-testid="obs-export-csv">
          CSV
        </Button>
        <Button size="sm" variant="secondary" icon={<FileJson className="w-3.5 h-3.5" />} onClick={() => exportObsSeriesJson(series)} data-testid="obs-export-json">
          JSON
        </Button>
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] px-2 py-1.5">
      <dt className="text-ink-400">{label}</dt>
      <dd className={cx('font-mono', warn ? 'text-amber-200' : 'text-ink-50')}>{value}</dd>
    </div>
  );
}
