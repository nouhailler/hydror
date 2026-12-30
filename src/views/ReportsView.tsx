import React, { useMemo, useState } from 'react';
import { CalendarDays, Eye, FilePlus2, FileText, Library, Printer, Search, Trash2, User } from 'lucide-react';
import { useAppState, getTerrain } from '../state/AppState';
import { getBasinDefinition } from '../data/basins';
import { peekTerrain } from '../lib/reportData';
import { ensureImportedTerrain } from '../lib/dem/importedBasins';
import { getBaseRaster, getBoundary } from '../state/useMapAssets';
import { SavedReport } from '../types';
import { Badge, Button, Card, cx, IconButton, Segmented } from '../components/ui/ui';
import { Page, PageHeader } from './PageHeader';

const SECTION_BADGES: { key: keyof SavedReport['config']; label: string }[] = [
  { key: 'includeHydroStrahler', label: 'Réseau' },
  { key: 'includeDemRelief', label: 'Relief' },
  { key: 'includeCorineLulc', label: 'Occupation' },
  { key: 'includeEnvironmentalRamsar', label: 'Zonages' },
  { key: 'includeFloodVulnerability', label: 'Crue' },
  { key: 'includeStations', label: 'Stations' },
];

function Thumb({ basinId }: { basinId: string }) {
  const def = getBasinDefinition(basinId);
  // MNT importé non chargé en mémoire : pas d'analyse lancée pour une vignette
  if (def.source === 'imported' && !peekTerrain(def.id))
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#081426] text-[11px] text-ink-400" aria-hidden>
        MNT importé
      </div>
    );
  return <ThumbSvg basinId={basinId} />;
}

function ThumbSvg({ basinId }: { basinId: string }) {
  const def = getBasinDefinition(basinId);
  const terrain = getTerrain(def);
  const raster = getBaseRaster(terrain, 'relief');
  const boundary = getBoundary(terrain);
  const { w, h } = terrain.grid;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" aria-hidden>
      <defs>
        <clipPath id={`thumb-${basinId}`}>
          <path d={boundary} />
        </clipPath>
      </defs>
      <rect width={w} height={h} fill="#081426" />
      <image href={raster} width={w} height={h} opacity="0.28" preserveAspectRatio="none" />
      <image href={raster} width={w} height={h} clipPath={`url(#thumb-${basinId})`} preserveAspectRatio="none" />
      <path d={boundary} fill="none" stroke="#67e8f9" strokeWidth={1.4 * Math.max(w, h) / 144} />
    </svg>
  );
}

export function ReportsView() {
  const { reports, setReportBuilderOpen, setViewedReportId: setViewedRaw, deleteReport, notify, basins } = useAppState();
  /** Ouvre un rapport ; un MNT importé est d'abord rechargé et analysé si nécessaire. */
  const setViewedReportId = (id: string) => {
    const r = reports.find((x) => x.id === id);
    const def = r ? getBasinDefinition(r.basinId) : null;
    if (!def || def.source !== 'imported' || peekTerrain(def.id)) return setViewedRaw(id);
    notify(`Analyse du MNT « ${def.name} » avant ouverture du rapport…`, 'info');
    ensureImportedTerrain(def)
      .then(() => setViewedRaw(id))
      .catch((e: Error) => notify(`Ouverture impossible : ${e.message}`, 'error'));
  };
  const [query, setQuery] = useState('');
  const [basinFilter, setBasinFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (basinFilter !== 'all' && r.basinId !== basinFilter) return false;
      if (!q) return true;
      const def = getBasinDefinition(r.basinId);
      return [r.config.title, r.config.author, def.name, def.code].some((s) => s.toLowerCase().includes(q));
    });
  }, [reports, query, basinFilter]);

  const openAndPrint = (r: SavedReport) => {
    setViewedReportId(r.id);
    setTimeout(() => window.print(), 600);
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Production documentaire"
        title="Bibliothèque de rapports"
        icon={<Library className="w-6 h-6" />}
        description="Rapports d’analyse générés à partir des modèles du bassin : prévisualisation A4, impression ou PDF, export de la carte et des données. Les rapports sont conservés localement dans ce navigateur."
        actions={
          <Button variant="primary" icon={<FilePlus2 className="w-4 h-4" />} onClick={() => setReportBuilderOpen(true)} data-demo-id="rapport-nouveau">
            Nouveau rapport
          </Button>
        }
      />

      {reports.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <label className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un titre, un auteur, un bassin…"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 text-sm text-ink-50 placeholder:text-ink-500 focus:outline-none focus:ring-cyan-300/50"
            />
          </label>
          <Segmented
            size="sm"
            value={basinFilter}
            onChange={(v) => setBasinFilter(String(v))}
            options={[{ value: 'all', label: 'Tous' }, ...basins.filter((b) => reports.some((r) => r.basinId === b.id) || b.source !== 'imported').map((b) => ({ value: b.id, label: b.name.replace(/ River$/, '') }))]}
            className="overflow-x-auto"
          />
        </div>
      )}

      {reports.length === 0 ? (
        <Card className="p-10 sm:p-14 flex flex-col items-center text-center">
          <div className="relative w-20 h-20 mb-5">
            <div className="absolute inset-0 rounded-3xl bg-cyan-400/15 blur-xl" />
            <div className="relative w-20 h-20 rounded-3xl bg-gradient-to-br from-cyan-300/25 to-teal-300/5 ring-1 ring-inset ring-cyan-200/25 flex items-center justify-center text-cyan-200 animate-float">
              <FileText className="w-9 h-9" />
            </div>
          </div>
          <h2 className="font-display text-xl font-semibold text-ink-50">Aucun rapport pour l’instant</h2>
          <p className="text-sm text-ink-400 mt-2 max-w-md">
            Composez un rapport A4 à partir des analyses du bassin actif : carte de synthèse, réseau de Strahler, hypsométrie, occupation du sol,
            aléa inondation et stations.
          </p>
          <Button variant="primary" className="mt-6" icon={<FilePlus2 className="w-4 h-4" />} onClick={() => setReportBuilderOpen(true)}>
            Créer mon premier rapport
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-ink-400">Aucun rapport ne correspond à la recherche.</Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4" data-demo-id="rapports-liste">
          {filtered.map((r) => {
            const def = getBasinDefinition(r.basinId);
            const created = new Date(r.createdAt);
            return (
              <Card key={r.id} className="group overflow-hidden flex flex-col surface-hover">
                <button className="relative h-40 overflow-hidden text-left" onClick={() => setViewedReportId(r.id)} aria-label={`Ouvrir ${r.config.title}`}>
                  <div className="absolute inset-0 scale-[1.35] group-hover:scale-[1.42] transition-transform duration-500">
                    <Thumb basinId={r.basinId} />
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-abyss-900 via-abyss-900/30 to-transparent" />
                  <div className="absolute left-4 bottom-3 right-4 flex items-end justify-between gap-2">
                    <Badge tone="cyan">{def.code}</Badge>
                    <Badge tone="slate">
                      A4 {r.config.pageOrientation === 'portrait' ? 'portrait' : 'paysage'} · {r.config.resolutionDpi} dpi
                    </Badge>
                  </div>
                </button>
                <div className="p-4 flex flex-col gap-3 flex-1">
                  <div>
                    <h3 className="font-medium text-ink-50 leading-snug line-clamp-2">{r.config.title}</h3>
                    <div className="text-xs text-ink-400 mt-1">{def.name}</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SECTION_BADGES.filter((b) => r.config[b.key]).map((b) => (
                      <span key={b.key} className="text-[10.5px] px-2 py-0.5 rounded-md bg-white/[0.05] text-ink-300">
                        {b.label}
                      </span>
                    ))}
                    {r.config.includeFloodVulnerability && (
                      <span className="text-[10.5px] px-2 py-0.5 rounded-md bg-sky-400/10 text-sky-200">T{r.floodReturnPeriod}</span>
                    )}
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                    <div className="text-[11px] text-ink-400 flex flex-col gap-0.5 min-w-0">
                      <span className="flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5" />
                        {created.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })} ·{' '}
                        {created.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {r.config.author && (
                        <span className="flex items-center gap-1.5 truncate">
                          <User className="w-3.5 h-3.5" />
                          {r.config.author}
                        </span>
                      )}
                    </div>
                    <div className={cx('flex items-center')}>
                      <IconButton label="Ouvrir" onClick={() => setViewedReportId(r.id)}>
                        <Eye className="w-4 h-4" />
                      </IconButton>
                      <IconButton label="Imprimer" onClick={() => openAndPrint(r)}>
                        <Printer className="w-4 h-4" />
                      </IconButton>
                      <IconButton
                        label="Supprimer"
                        className="hover:!text-rose-300 hover:!bg-rose-500/10"
                        onClick={() => {
                          deleteReport(r.id);
                          notify('Rapport supprimé', 'info');
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </IconButton>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </Page>
  );
}
