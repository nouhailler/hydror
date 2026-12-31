import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AreaChart,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Download,
  FileText,
  FileUp,
  Globe2,
  Info,
  Menu,
  Radio,
  Search,
  Trash2,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { FRENCH_BASINS, FRENCH_REGIONS, frenchBasinRegion, isFrenchBasinId, type FrenchBasinEntry } from '../../data/frenchBasins';
import { ENGINE_VERSION } from '../../data/provenance';
import { canInstall, onInstallAvailabilityChange, onUpdateReady, promptInstall } from '../../lib/pwa';
import { BasinDefinition, ScreenType } from '../../types';
import { cx, fmt, Kbd } from '../ui/ui';

export const NAV_ITEMS: { id: ScreenType; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'map', label: 'Carte & analyse', short: 'Carte', icon: Globe2 },
  { id: 'hypsometry', label: 'Hypsométrie', short: 'Relief', icon: AreaChart },
  { id: 'landcover', label: 'Occupation du sol', short: 'Sols', icon: Trees },
  { id: 'flood', label: 'Estimation de crue', short: 'Crues', icon: Waves },
  { id: 'model', label: 'Modèle pluie–débit (GR4J)', short: 'GR4J', icon: Activity },
  { id: 'reports', label: 'Rapports', short: 'Rapports', icon: FileText },
];

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <div
      className="relative rounded-2xl flex items-center justify-center shadow-[0_10px_30px_-10px_rgb(34_211_238/0.7)] overflow-hidden"
      style={{ width: size, height: size, background: 'linear-gradient(140deg,#67e8f9 0%,#06b6d4 45%,#0f766e 100%)' }}
    >
      <svg viewBox="0 0 32 32" width={size * 0.62} height={size * 0.62} fill="none">
        <path d="M16 3.5c4.8 6 8.5 10.6 8.5 15a8.5 8.5 0 1 1-17 0c0-4.4 3.7-9 8.5-15Z" fill="#031525" fillOpacity="0.22" stroke="#031525" strokeWidth="2" strokeLinejoin="round" />
        <path d="M10.5 19.5c1.8-1.4 3.6-1.4 5.5 0s3.7 1.4 5.5 0" stroke="#031525" strokeWidth="2" strokeLinecap="round" />
        <path d="M11.5 23.4c1.5-1 3-1 4.5 0s3 1 4.5 0" stroke="#031525" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.7" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Application installable (PWA)
// ---------------------------------------------------------------------------
/** Bouton « Installer », visible seulement quand le navigateur propose l'installation (Chrome, Edge). */
function InstallButton() {
  const [available, setAvailable] = useState(canInstall);
  useEffect(() => onInstallAvailabilityChange(() => setAvailable(canInstall())), []);
  if (!available) return null;
  return (
    <button
      onClick={() => void promptInstall()}
      data-testid="pwa-install"
      title="Installer HydroSphere comme application sur cet ordinateur (fenêtre dédiée, utilisable hors ligne)"
      className="w-[64px] py-2 rounded-2xl flex flex-col items-center gap-1 text-ink-400 hover:text-cyan-200 hover:bg-white/[0.04] transition-colors"
    >
      <Download className="w-[19px] h-[19px]" />
      <span className="text-[10.5px] font-medium">Installer</span>
    </button>
  );
}

/** Annonce, une fois, qu'une nouvelle version publiée est prête. */
function UpdateNotice() {
  const { notify } = useAppState();
  useEffect(
    () => onUpdateReady(() => notify('Nouvelle version d’HydroSphere téléchargée : elle s’appliquera à la prochaine ouverture, après fermeture de toutes ses fenêtres.', 'info')),
    [notify],
  );
  return null;
}

// ---------------------------------------------------------------------------
// Navigation latérale (bureau)
// ---------------------------------------------------------------------------
export function Sidebar() {
  const { screen, setScreen, reports, telemetry } = useAppState();
  const alerts = telemetry.filter((t) => t.status !== 'normal').length;
  return (
    <nav className="hidden lg:flex fixed left-0 top-0 bottom-0 w-[84px] z-40 flex-col items-center py-4 gap-2 border-r border-white/[0.06] bg-abyss-950/70 backdrop-blur-xl">
      <div className="mb-4">
        <Logo />
      </div>
      {NAV_ITEMS.map((item) => {
        const active = screen === item.id;
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            onClick={() => setScreen(item.id)}
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            data-demo-id={`nav-${item.id}`}
            className={cx(
              'group relative w-[64px] py-2.5 rounded-2xl flex flex-col items-center gap-1 transition-colors',
              active ? 'text-cyan-200' : 'text-ink-400 hover:text-ink-100 hover:bg-white/[0.04]',
            )}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-2xl bg-gradient-to-b from-cyan-300/15 to-teal-300/5 ring-1 ring-inset ring-cyan-300/25"
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
              />
            )}
            <span className="relative">
              <Icon className="w-[21px] h-[21px]" />
              {item.id === 'reports' && reports.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-cyan-300 text-abyss-950 text-[9px] font-bold flex items-center justify-center">
                  {reports.length}
                </span>
              )}
              {item.id === 'map' && alerts > 0 && (
                <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-amber-300 ring-2 ring-abyss-950" />
              )}
            </span>
            <span className="relative text-[10.5px] font-medium">{item.short}</span>
          </button>
        );
      })}
      <div className="mt-auto flex flex-col items-center gap-3">
        <InstallButton />
        <div className="text-[10px] font-mono text-ink-600" title="Version du moteur de calcul">
          v{ENGINE_VERSION}
        </div>
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Navigation inférieure (mobile)
// ---------------------------------------------------------------------------
export function MobileNav() {
  const { screen, setScreen } = useAppState();
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none">
      <div className="pointer-events-auto glass !bg-abyss-900/95 shadow-2xl shadow-black/60 rounded-2xl flex items-center justify-around h-16 px-1 max-w-lg mx-auto">
        {NAV_ITEMS.map((item) => {
          const active = screen === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setScreen(item.id)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={cx('relative flex-1 h-12 mx-0.5 rounded-xl flex flex-col items-center justify-center gap-0.5', active ? 'text-cyan-200' : 'text-ink-400')}
            >
              {active && <motion.span layoutId="mnav-active" className="absolute inset-0 rounded-xl bg-cyan-300/10 ring-1 ring-inset ring-cyan-300/20" />}
              <Icon className="relative w-5 h-5" />
              <span className="relative text-[10px] font-medium">{item.short}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Sélecteur de bassin
// ---------------------------------------------------------------------------
export function BasinSelector() {
  const { def, setBasinId, loadFrenchBasin, terrain, basins, setDemImportOpen, deleteImportedBasin } = useAppState();
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const demo = basins.filter((b) => b.source !== 'imported');
  const imported = basins.filter((b) => b.source === 'imported' && !isFrenchBasinId(b.id));
  const loadedFrenchIds = new Set(basins.filter((b) => isFrenchBasinId(b.id)).map((b) => b.id));
  const [basinQuery, setBasinQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('all');
  const [openRegions, setOpenRegions] = useState<Record<string, boolean>>({});
  const normSearch = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const activeRegion = useMemo(() => {
    const cur = FRENCH_BASINS.find((b) => b.id === def.id);
    return cur ? frenchBasinRegion(cur) : FRENCH_REGIONS[0];
  }, [def.id]);
  const regionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const fb of FRENCH_BASINS) {
      const r = frenchBasinRegion(fb);
      map.set(r, (map.get(r) ?? 0) + 1);
    }
    return map;
  }, []);
  const filteredFrench = useMemo(() => {
    const tokens = normSearch(basinQuery.trim()).split(/\s+/).filter(Boolean);
    return FRENCH_BASINS.filter((fb) => {
      if (regionFilter !== 'all' && frenchBasinRegion(fb) !== regionFilter) return false;
      if (tokens.length === 0) return true;
      const hay = normSearch(`${fb.name} ${fb.river} ${fb.region} ${fb.regime} ${fb.stationCode}`);
      return tokens.every((tk) => hay.includes(tk));
    });
  }, [basinQuery, regionFilter]);
  const groupedFrench = useMemo(() => {
    const map = new Map<string, FrenchBasinEntry[]>();
    for (const fb of filteredFrench) {
      const r = frenchBasinRegion(fb);
      if (!map.has(r)) map.set(r, []);
      map.get(r)!.push(fb);
    }
    return FRENCH_REGIONS.filter((r) => map.has(r)).map((r) => ({ region: r, items: map.get(r)! }));
  }, [filteredFrench]);
  const isSearching = basinQuery.trim().length > 0 || regionFilter !== 'all';
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);
  const renderFrenchRow = (fb: FrenchBasinEntry) => {
    const active = def.id === fb.id;
    const cached = loadedFrenchIds.has(fb.id);
    return (
      <div key={fb.id} className={cx('relative rounded-xl transition-colors', active ? 'bg-teal-300/[0.1]' : 'hover:bg-white/[0.05]')}>
        <button
          onClick={() => {
            setOpen(false);
            if (fb.id !== def.id) void loadFrenchBasin(fb);
          }}
          data-demo-id={`bassin-${fb.id}`}
          className="w-full text-left flex items-start gap-2.5 px-2.5 py-2"
        >
          <span className="mt-0.5 w-11 h-8 shrink-0 rounded-lg bg-teal-300/[0.08] ring-1 ring-inset ring-teal-300/20 flex items-center justify-center font-mono text-[9.5px] text-teal-200">
            {fb.stationCode}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-ink-50 truncate">{fb.name}</span>
              {active ? (
                <Check className="w-3.5 h-3.5 text-teal-300 shrink-0" />
              ) : cached ? (
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-ink-300 shrink-0">local</span>
              ) : null}
            </span>
            <span className="block text-[10.5px] text-ink-400 truncate">
              {fb.region} · {fmt(fb.publishedAreaKm2, fb.publishedAreaKm2 < 100 ? 1 : 0)} km² · {fmt(fb.minElevationM)}–{fmt(fb.maxElevationM)} m
            </span>
            <span className="block text-[10px] text-teal-200/75 truncate">{fb.regime}</span>
          </span>
        </button>
      </div>
    );
  };
  return (
    <div ref={ref} className="relative min-w-0">
      <button
        onClick={() => setOpen((o) => !o)}
        data-demo-id="selecteur-bassin"
        className="group flex items-center gap-3 min-w-0 rounded-2xl pl-2 pr-3 py-1.5 hover:bg-white/[0.04] transition-colors"
        aria-expanded={open}
      >
        <div className="hidden sm:flex w-9 h-9 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 items-center justify-center font-mono text-[11px] text-cyan-200">
          {def.code}
        </div>
        <div className="min-w-0 text-left">
          <div className="text-[10px] uppercase tracking-[0.14em] text-ink-400 font-semibold">Bassin versant</div>
          <div className="flex items-center gap-1.5 font-display text-[17px] font-semibold text-ink-50 leading-tight">
            <span className="truncate">{def.name}</span>
            <ChevronDown className={cx('w-4 h-4 text-ink-400 transition-transform shrink-0', open && 'rotate-180')} />
          </div>
        </div>
        <div className="hidden xl:block text-[11px] text-ink-400 pl-3 ml-1 border-l border-white/10">
          <div className="font-mono text-ink-200">{fmt(terrain.stats.areaKm2, 1)} km²</div>
          {isFrenchBasinId(def.id) ? (
            <div className="text-teal-200/80">France · GLO-90</div>
          ) : def.source === 'imported' ? (
            <div className="text-sky-200/80">MNT importé</div>
          ) : (
            <div className="text-amber-200/80">Bassin synthétique</div>
          )}
        </div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            className="absolute left-0 top-full mt-2 w-[420px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100vh-6rem)] overflow-y-auto glass rounded-2xl p-2 z-50"
          >
            <div className="px-2 pt-1 pb-2 text-[11px] text-ink-400">
              Chaque bassin dispose de son propre MNT ; toute la chaîne d’analyse est recalculée à la sélection.
            </div>
            <div className="px-2 pt-1 pb-1 text-[10px] uppercase tracking-[0.14em] text-amber-200/70 font-semibold">Démonstration (relief synthétique)</div>
            {demo.map((b) => (
              <BasinItem key={b.id} b={b} active={b.id === def.id} onPick={() => { setOpen(false); if (b.id !== def.id) setBasinId(b.id); }} />
            ))}
            <div className="px-2 pt-3 pb-1.5 text-[10px] uppercase tracking-[0.14em] text-teal-200/80 font-semibold flex items-center justify-between gap-2">
              <span>Bassins français réels ({FRENCH_BASINS.length})</span>
              <span className="font-mono text-[9px] text-ink-400 normal-case tracking-normal">Copernicus GLO-90 · Hub’Eau</span>
            </div>
            <div className="px-2 pb-2 space-y-1.5">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-ink-400 absolute left-2.5 pointer-events-none" />
                <input
                  value={basinQuery}
                  onChange={(e) => setBasinQuery(e.target.value)}
                  placeholder="Filtrer : rivière, ville, code Hub’Eau…"
                  className="w-full h-8 pl-8 pr-7 rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] focus:ring-teal-300/40 outline-none text-[12px] text-ink-50 placeholder:text-ink-500"
                />
                {basinQuery && (
                  <button
                    type="button"
                    onClick={() => setBasinQuery('')}
                    aria-label="Effacer la recherche"
                    className="absolute right-2 text-ink-400 hover:text-ink-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                aria-label="Filtrer par région"
                className="w-full h-8 px-2.5 rounded-lg bg-abyss-900 ring-1 ring-inset ring-white/[0.08] focus:ring-teal-300/40 outline-none text-[12px] text-ink-100"
              >
                <option value="all">Toutes les régions ({FRENCH_BASINS.length} bassins · {FRENCH_REGIONS.length} régions)</option>
                {FRENCH_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r} ({regionCounts.get(r) ?? 0})
                  </option>
                ))}
              </select>
            </div>
            {filteredFrench.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11.5px] text-ink-400">
                Aucun bassin ne correspond à ce filtre.
              </div>
            ) : (
              <div className="space-y-1">
                {groupedFrench.map(({ region, items }) => {
                  const expanded = isSearching || (openRegions[region] ?? region === activeRegion);
                  return (
                    <div key={region} className="rounded-xl bg-white/[0.02] ring-1 ring-inset ring-white/[0.05]">
                      <button
                        type="button"
                        onClick={() => setOpenRegions((prev) => ({ ...prev, [region]: !expanded }))}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 text-left hover:bg-white/[0.04] rounded-xl transition-colors"
                        aria-expanded={expanded}
                      >
                        <span className="text-[11.5px] font-semibold text-teal-100/90">{region}</span>
                        <span className="flex items-center gap-1.5 text-[10px] font-mono text-ink-400">
                          {items.length}
                          <ChevronDown className={cx('w-3.5 h-3.5 transition-transform', expanded && 'rotate-180')} />
                        </span>
                      </button>
                      {expanded && <div className="px-1 pb-1">{items.map(renderFrenchRow)}</div>}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="px-2 pt-3 pb-1 text-[10px] uppercase tracking-[0.14em] text-sky-200/70 font-semibold">MNT importés (stockage local)</div>
            {imported.length === 0 && <div className="px-2 pb-1 text-[11px] text-ink-400">Aucun autre MNT importé.</div>}
            {imported.map((b) => (
              <BasinItem
                key={b.id}
                b={b}
                active={b.id === def.id}
                onPick={() => { setOpen(false); if (b.id !== def.id) setBasinId(b.id); }}
                onDelete={() => setConfirmDelete(b.id)}
                confirming={confirmDelete === b.id}
                onConfirmDelete={() => { setConfirmDelete(null); deleteImportedBasin(b.id); }}
                onCancelDelete={() => setConfirmDelete(null)}
              />
            ))}
            <button
              onClick={() => { setOpen(false); setDemImportOpen(true); }}
              className="mt-2 w-full flex items-center gap-2 justify-center h-10 rounded-xl bg-sky-300/[0.08] ring-1 ring-inset ring-sky-300/20 text-sky-100 text-sm hover:bg-sky-300/[0.14]"
            >
              <FileUp className="w-4 h-4" /> Importer un MNT (GeoTIFF)…
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BasinItem({
  b,
  active,
  onPick,
  onDelete,
  confirming,
  onConfirmDelete,
  onCancelDelete,
}: {
  b: BasinDefinition;
  active: boolean;
  onPick: () => void;
  onDelete?: () => void;
  confirming?: boolean;
  onConfirmDelete?: () => void;
  onCancelDelete?: () => void;
}) {
  return (
    <div className={cx('relative rounded-xl transition-colors', active ? 'bg-cyan-300/[0.08]' : 'hover:bg-white/[0.05]')}>
      <button onClick={onPick} data-demo-id={`bassin-${b.id}`} className="w-full text-left flex items-start gap-3 p-2.5 pr-10">
        <span className="mt-0.5 w-9 h-9 shrink-0 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 flex items-center justify-center font-mono text-[10px] text-cyan-200">
          {b.code.slice(0, 6)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-ink-50 truncate">{b.name}</span>
            {active && <Check className="w-4 h-4 text-cyan-300 shrink-0" />}
          </span>
          <span className="block text-[11px] text-ink-400">
            {b.region} · {fmt(b.targetAreaKm2, 1)} km² · {fmt(b.minElevationM)}–{fmt(b.maxElevationM)} m
          </span>
          {b.source !== 'imported' && <span className="block text-[11px] text-ink-300 mt-0.5 leading-snug">{b.description}</span>}
        </span>
      </button>
      {onDelete && !confirming && (
        <button
          onClick={onDelete}
          className="absolute right-2 top-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-ink-400 hover:text-rose-200 hover:bg-rose-400/10"
          aria-label={`Supprimer le MNT ${b.name}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
      {confirming && (
        <div className="flex items-center gap-2 px-2.5 pb-2.5 text-[11px] text-rose-100">
          Supprimer ce MNT et ses rapports ?
          <button onClick={onConfirmDelete} className="px-2 py-1 rounded-lg bg-rose-400/20 hover:bg-rose-400/30">Supprimer</button>
          <button onClick={onCancelDelete} className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1]">Annuler</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barre supérieure
// ---------------------------------------------------------------------------
export function TopBar() {
  const { setPaletteOpen, telemetry, setSelectedStationId } = useAppState();
  const online = telemetry.length;
  const alerts = telemetry.filter((t) => t.status !== 'normal');
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <header className="sticky top-0 z-30 h-[72px] flex items-center gap-3 px-3 sm:px-5 border-b border-white/[0.06] bg-abyss-950/75 backdrop-blur-xl">
      <button
        className="lg:hidden w-10 h-10 rounded-xl flex items-center justify-center text-ink-200 hover:bg-white/[0.06]"
        onClick={() => setPaletteOpen(true)}
        aria-label="Ouvrir le menu"
      >
        <Menu className="w-5 h-5" />
      </button>
      <div className="lg:hidden">
        <Logo size={34} />
      </div>
      <BasinSelector />
      <div className="flex-1" />
      <button
        onClick={() => setPaletteOpen(true)}
        data-demo-id="recherche-fonction"
        className="hidden md:flex items-center gap-2 h-10 w-[280px] px-3 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08] text-ink-400 hover:text-ink-200 hover:ring-white/15 transition-colors"
      >
        <Search className="w-4 h-4" />
        <span className="text-sm flex-1 text-left truncate whitespace-nowrap">Rechercher une fonction…</span>
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </button>
      {online > 0 && (
      <button
        onClick={() => alerts[0] && setSelectedStationId(alerts[0].id)}
        data-demo-id="telemetrie-simulee"
        className={cx(
          'hidden sm:flex items-center gap-2 h-10 px-3 rounded-xl ring-1 ring-inset text-xs font-medium',
          alerts.length ? 'bg-amber-300/10 ring-amber-300/25 text-amber-200' : 'bg-teal-300/10 ring-teal-300/20 text-teal-200',
        )}
        title={
          alerts.length
            ? 'Télémétrie simulée (démonstration) — voir la station en vigilance'
            : 'Télémétrie simulée (démonstration) — toutes les stations sont nominales'
        }
      >
        <Radio className="w-4 h-4" />
        <span>
          {online} stations simulées · {alerts.length ? `${alerts.length} en vigilance` : 'nominal'}
        </span>
      </button>
      )}
      <div className="hidden xl:block text-right">
        <div className="font-mono text-sm text-ink-100 tabular">{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
        <div className="text-[10px] text-ink-400">{now.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
      </div>
      <button
        onClick={() => setPaletteOpen(true)}
        className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center text-ink-200 hover:bg-white/[0.06]"
        aria-label="Rechercher"
      >
        <Search className="w-5 h-5" />
      </button>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
export function Toasts() {
  const { toasts, dismissToast } = useAppState();
  const icons = {
    success: <CircleCheck className="w-4 h-4 text-teal-300" />,
    info: <Info className="w-4 h-4 text-cyan-300" />,
    warning: <CircleAlert className="w-4 h-4 text-amber-300" />,
    error: <CircleAlert className="w-4 h-4 text-rose-300" />,
  };
  return (
    <>
      <UpdateNotice />
      <div className="fixed z-[60] bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 items-center pointer-events-none w-[min(92vw,440px)]">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto glass rounded-2xl pl-3.5 pr-2 py-2.5 flex items-center gap-3 text-sm text-ink-100 w-full"
              role="status"
            >
              {icons[t.tone]}
              <span className="flex-1">{t.message}</span>
              <button onClick={() => dismissToast(t.id)} className="text-ink-400 hover:text-white p-1" aria-label="Fermer la notification">
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
