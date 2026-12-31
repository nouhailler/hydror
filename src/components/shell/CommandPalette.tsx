import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AreaChart,
  Box,
  CornerDownLeft,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Globe2,
  Layers,
  MapPin,
  Mountain,
  Radio,
  Ruler,
  Search,
  ShieldCheck,
  Trees,
  TrendingDown,
  Waves,
} from 'lucide-react';
import { useAppState } from '../../state/AppState';
import { FRENCH_BASINS } from '../../data/frenchBasins';
import { exportGeoJson, exportMorphometryCsv, exportTelemetryCsv } from '../../lib/export';
import { cx, Kbd } from '../ui/ui';
import { Logo } from './Shell';

interface Command {
  id: string;
  group: string;
  title: string;
  hint: string;
  icon: React.ReactNode;
  keywords?: string;
  run: () => void;
}

export function CommandPalette() {
  const s = useAppState();
  const { paletteOpen, setPaletteOpen } = s;
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(!paletteOpen);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [paletteOpen, setPaletteOpen]);

  useEffect(() => {
    if (paletteOpen) {
      setQ('');
      setSel(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [paletteOpen]);

  const goMap = (fn?: () => void) => {
    s.setScreen('map');
    fn?.();
  };

  const commands: Command[] = useMemo(
    () => [
      { id: 'nav-map', group: 'Navigation', title: 'Carte interactive du bassin', hint: 'Relief, réseau, stations, outils SIG', icon: <Globe2 className="w-4 h-4" />, run: () => goMap() },
      { id: 'nav-hypso', group: 'Navigation', title: 'Courbe hypsométrique', hint: `HI = ${s.terrain.stats.hypsometricIntegral.toFixed(2)} · réglette altimétrique`, icon: <AreaChart className="w-4 h-4" />, keywords: 'hi integrale altitude', run: () => s.setScreen('hypsometry') },
      { id: 'nav-lc', group: 'Navigation', title: 'Occupation du sol & imperméabilisation', hint: 'Occupation procédurale, scénario d’urbanisation', icon: <Trees className="w-4 h-4" />, keywords: 'clc corine urbanisation ruissellement', run: () => s.setScreen('landcover') },
      { id: 'nav-flood', group: 'Navigation', title: 'Estimation de crue', hint: 'Hydrogramme, zone potentiellement inondable, enjeux', icon: <Waves className="w-4 h-4" />, keywords: 'q100 inondation submersion', run: () => s.setScreen('flood') },
      { id: 'nav-model', group: 'Navigation', title: 'Modèle pluie–débit GR4J', hint: 'Forçages pluie/ETP, simulation journalière, bilan', icon: <Activity className="w-4 h-4" />, keywords: 'gr4j pluie debit simulation etp oudin', run: () => s.setScreen('model') },
      { id: 'nav-reports', group: 'Navigation', title: 'Bibliothèque de rapports', hint: `${s.reports.length} rapport(s) enregistré(s)`, icon: <FileText className="w-4 h-4" />, run: () => s.setScreen('reports') },

      { id: 'map-3d', group: 'Cartographie', title: s.is3D ? 'Revenir à la vue 2D' : 'Vue 3D du modèle numérique de terrain', hint: 'Relief drapé, rotation libre', icon: <Box className="w-4 h-4" />, keywords: 'mnt dem 3d', run: () => goMap(() => s.setIs3D(!s.is3D)) },
      { id: 'map-measure', group: 'Cartographie', title: 'Mesurer une distance', hint: 'Polyligne multi-points en km', icon: <Ruler className="w-4 h-4" />, keywords: 'mesure distance geodesique', run: () => goMap(() => { s.setIs3D(false); s.setMapTool('measure'); }) },
      ...(['relief', 'slope', 'landcover', 'accumulation'] as const).map((b) => ({
        id: `base-${b}`,
        group: 'Cartographie',
        title: `Fond : ${{ relief: 'relief ombré', slope: 'carte des pentes', landcover: 'occupation du sol', accumulation: 'accumulation de flux' }[b]}`,
        hint: 'Changer le fond de carte',
        icon: b === 'slope' ? <TrendingDown className="w-4 h-4" /> : b === 'relief' ? <Mountain className="w-4 h-4" /> : <Layers className="w-4 h-4" />,
        run: () => goMap(() => s.setLayers((l) => ({ ...l, base: b }))),
      })),
      { id: 'layer-d8', group: 'Cartographie', title: `${s.layers.flowDirections ? 'Masquer' : 'Afficher'} les directions D8`, hint: 'Flèches de sens d’écoulement', icon: <Layers className="w-4 h-4" />, keywords: 'flux d8', run: () => goMap(() => s.setLayers((l) => ({ ...l, flowDirections: !l.flowDirections }))) },
      { id: 'layer-zones', group: 'Cartographie', title: `${s.layers.zones ? 'Masquer' : 'Afficher'} les zonages environnementaux`, hint: 'Zonages fictifs de démonstration', icon: <ShieldCheck className="w-4 h-4" />, keywords: 'ramsar natura znieff', run: () => goMap(() => s.setLayers((l) => ({ ...l, zones: !l.zones }))) },
      { id: 'layer-flood', group: 'Cartographie', title: `${s.layers.flood ? 'Masquer' : 'Afficher'} l’emprise de crue`, hint: `Période de retour ${s.returnPeriod} ans`, icon: <Waves className="w-4 h-4" />, run: () => goMap(() => s.setLayers((l) => ({ ...l, flood: !l.flood }))) },

      ...s.def.stations.map((st) => ({
        id: `st-${st.id}`,
        group: 'Stations',
        title: st.name,
        hint: `${st.id} · télémétrie détaillée`,
        icon: <Radio className="w-4 h-4" />,
        keywords: 'station limnigraphe snotel debit',
        run: () => s.setSelectedStationId(st.id),
      })),

      { id: 'rep-new', group: 'Rapports & exports', title: 'Générer un rapport A4', hint: 'Configurer sections, orientation, résolution', icon: <FileText className="w-4 h-4" />, keywords: 'pdf impression', run: () => s.setReportBuilderOpen(true) },
      { id: 'exp-geojson', group: 'Rapports & exports', title: 'Exporter en GeoJSON', hint: 'Bassin, réseau hiérarchisé, stations', icon: <FileJson className="w-4 h-4" />, keywords: 'sig qgis', run: () => { exportGeoJson(s.def, s.terrain, s.network); s.notify('Export GeoJSON téléchargé'); } },
      { id: 'exp-morpho', group: 'Rapports & exports', title: 'Exporter les paramètres morphométriques', hint: 'Tableau CSV compatible Excel', icon: <FileSpreadsheet className="w-4 h-4" />, keywords: 'excel csv', run: () => { exportMorphometryCsv(s.def, s.terrain, s.network); s.notify('Paramètres morphométriques exportés'); } },
      { id: 'exp-tele', group: 'Rapports & exports', title: 'Exporter la télémétrie', hint: '24 h de valeurs simulées, toutes stations', icon: <Download className="w-4 h-4" />, keywords: 'excel csv', run: () => { exportTelemetryCsv(s.def, s.telemetry); s.notify('Télémétrie exportée'); } },

      ...FRENCH_BASINS.filter((fb) => fb.id !== s.def.id).map((fb) => ({
        id: `fr-${fb.id}`,
        group: 'Bassins versants français',
        title: `${fb.name} (${fb.stationCode})`,
        hint: `${fb.region} · ${fb.regime} · ${fb.publishedAreaKm2.toLocaleString('fr-FR')} km² · GLO-90 + Hub’Eau`,
        icon: <MapPin className="w-4 h-4 text-teal-300" />,
        keywords: `france hubeau copernicus ${fb.river} ${fb.region} ${fb.regime} ${fb.stationCode}`,
        run: () => void s.loadFrenchBasin(fb),
      })),
      ...s.basins.filter((b) => b.id !== s.def.id && !FRENCH_BASINS.some((fb) => fb.id === b.id)).map((b) => ({
        id: `basin-${b.id}`,
        group: 'Bassins versants',
        title: `Charger ${b.name} (${b.code})`,
        hint: `${b.region} · ${b.targetAreaKm2.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km²`,
        icon: <MapPin className="w-4 h-4" />,
        run: () => s.setBasinId(b.id),
      })),
      { id: 'dem-import', group: 'Bassins versants', title: 'Importer un MNT (GeoTIFF)', hint: 'Modèle numérique de terrain réel, analysé localement', icon: <MapPin className="w-4 h-4" />, keywords: 'mnt dem geotiff tif import altitude', run: () => s.setDemImportOpen(true) },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.def, s.terrain, s.network, s.is3D, s.layers, s.reports.length, s.returnPeriod, s.telemetry, s.basins],
  );

  const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const filtered = useMemo(() => {
    const trimmed = q.trim();
    const frGroup = 'Bassins versants français';
    if (!trimmed) {
      let frShown = 0;
      return commands.filter((c) => {
        if (c.group !== frGroup) return true;
        frShown++;
        return frShown <= 6;
      });
    }
    const tokens = norm(trimmed).split(/\s+/);
    let frShown = 0;
    return commands.filter((c) => {
      const hay = norm(`${c.title} ${c.hint} ${c.keywords ?? ''} ${c.group}`);
      if (!tokens.every((w) => hay.includes(w))) return false;
      if (c.group === frGroup) {
        frShown++;
        return frShown <= 25;
      }
      return true;
    });
  }, [commands, q]);
  const groups = [...new Set(filtered.map((c) => c.group))];

  const run = (c: Command) => {
    setPaletteOpen(false);
    c.run();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((v) => Math.min(filtered.length - 1, v + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((v) => Math.max(0, v - 1));
    } else if (e.key === 'Enter' && filtered[sel]) {
      run(filtered[sel]);
    } else if (e.key === 'Escape') setPaletteOpen(false);
  };

  return (
    <AnimatePresence>
      {paletteOpen && (
        <motion.div className="fixed inset-0 z-[55] flex items-start justify-center p-3 sm:pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-abyss-950/70 backdrop-blur-sm" onClick={() => setPaletteOpen(false)} />
          <motion.div
            className="relative glass rounded-3xl w-full max-w-[620px] overflow-hidden flex flex-col max-h-[80vh]"
            initial={{ y: -12, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -12, scale: 0.98 }}
            role="dialog"
            aria-label="Palette de commandes"
          >
            <div className="flex items-center gap-3 px-4 h-16 border-b border-white/[0.07]">
              <div className="lg:hidden">
                <Logo size={30} />
              </div>
              <Search className="w-5 h-5 text-cyan-300 hidden lg:block" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={onKey}
                data-demo-id="palette-saisie"
                placeholder="Rechercher : crue, MNT, Strahler, export, station…"
                className="flex-1 bg-transparent outline-none text-[15px] text-ink-50 placeholder:text-ink-500"
              />
              <Kbd>Échap</Kbd>
            </div>
            <div className="overflow-y-auto p-2">
              {filtered.length === 0 && <div className="p-8 text-center text-sm text-ink-400">Aucune fonction ne correspond à « {q} ».</div>}
              {groups.map((g) => (
                <div key={g} className="mb-1">
                  <div className="px-3 pt-2 pb-1 text-[10.5px] uppercase tracking-[0.14em] font-semibold text-ink-500">{g}</div>
                  {filtered
                    .filter((c) => c.group === g)
                    .map((c) => {
                      const index = filtered.indexOf(c);
                      const active = index === sel;
                      return (
                        <button
                          key={c.id}
                          onMouseEnter={() => setSel(index)}
                          onClick={() => run(c)}
                          data-demo-id={`commande-${c.id}`}
                          className={cx('w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors', active ? 'bg-cyan-300/10' : '')}
                        >
                          <span className={cx('w-8 h-8 rounded-lg flex items-center justify-center ring-1 ring-inset', active ? 'bg-cyan-300/15 text-cyan-200 ring-cyan-300/25' : 'bg-white/[0.04] text-ink-300 ring-white/[0.06]')}>
                            {c.icon}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm text-ink-50 truncate">{c.title}</span>
                            <span className="block text-[11.5px] text-ink-400 truncate">{c.hint}</span>
                          </span>
                          {active && <CornerDownLeft className="w-4 h-4 text-ink-400" />}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
