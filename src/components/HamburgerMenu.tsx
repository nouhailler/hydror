import React, { useState } from 'react';
import {
  X,
  Search,
  Globe2,
  Box,
  Droplets,
  Ruler,
  AreaChart,
  Sliders,
  Activity,
  Waves,
  AlertTriangle,
  Trees,
  ShieldCheck,
  FileText,
  Printer,
  Camera,
  FileSpreadsheet,
  Compass,
  ChevronRight,
  Layers,
  MapPin,
  Sparkles,
  Download,
} from 'lucide-react';
import { CLEARWATER_BASIN, GAUGING_STATIONS } from '../data/basinData';
import { ScreenType, StationData } from '../types';

interface HamburgerMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (screen: ScreenType) => void;
  onOpenReportModal: () => void;
  onOpenReportViewer: () => void;
  onOpenFloodSimulation: () => void;
  onSelectStation: (station: StationData) => void;
  onToggle3DMode?: () => void;
  isFloodOverlayActive: boolean;
}

interface MenuItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  badge?: string;
  badgeColor?: string;
  action: () => void;
}

interface MenuCategory {
  id: string;
  title: string;
  icon: React.ReactNode;
  color: string;
  items: MenuItem[];
}

export const HamburgerMenu: React.FC<HamburgerMenuProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenReportModal,
  onOpenReportViewer,
  onOpenFloodSimulation,
  onSelectStation,
  onToggle3DMode,
  isFloodOverlayActive,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  const handleAction = (callback: () => void) => {
    callback();
    onClose();
  };

  const handleExportCsv = () => {
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      'Station_ID,Nom,Type,Hauteur_m,Debit_m3s,Vitesse_ms,Temperature_C,Statut\n' +
      GAUGING_STATIONS.map(
        (s) =>
          `"${s.id}","${s.name}","${s.type}",${s.gaugeHeight},${s.discharge},${s.velocity},${s.temperature},"${s.status}"`
      ).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `hydrosphere-export-bassin-402.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onClose();
  };

  const categories: MenuCategory[] = [
    {
      id: 'carto',
      title: '1. Cartographie & SIG Vectoriel',
      icon: <Globe2 className="w-4 h-4" />,
      color: '#0ea5e9',
      items: [
        {
          id: 'map-view',
          title: 'Carte Interactive du Bassin',
          subtitle: 'Vue vectorielle 2D, courbes de niveau & emprise HUC-8',
          icon: <Globe2 className="w-4 h-4 text-[#0ea5e9]" />,
          badge: 'Principal',
          badgeColor: 'bg-[#0ea5e9]/20 text-[#89ceff] border-[#0ea5e9]/30',
          action: () => onNavigate('map'),
        },
        {
          id: 'dem-3d',
          title: 'Modèle Numérique de Terrain (3D DEM)',
          subtitle: 'Relief maillé 10m avec perspective tridimensionnelle',
          icon: <Box className="w-4 h-4 text-[#4edea3]" />,
          badge: '3D WebGL',
          badgeColor: 'bg-[#00a572]/20 text-[#4edea3] border-[#00a572]/30',
          action: () => {
            onNavigate('map');
            if (onToggle3DMode) onToggle3DMode();
          },
        },
        {
          id: 'hydro-strahler',
          title: 'Réseau Hydrographique & Strahler',
          subtitle: 'Classification hiérarchique des cours d’eau (Ordres 1 à 5)',
          icon: <Droplets className="w-4 h-4 text-[#89ceff]" />,
          action: () => onNavigate('map'),
        },
        {
          id: 'geodesic-measure',
          title: 'Outil de Mesure Géodésique',
          subtitle: 'Calculateur métrique de distances en coordonnées UTM',
          icon: <Ruler className="w-4 h-4 text-[#ffb95f]" />,
          action: () => onNavigate('map'),
        },
      ],
    },
    {
      id: 'hydrology',
      title: '2. Hydrologie & Morphométrie',
      icon: <AreaChart className="w-4 h-4" />,
      color: '#89ceff',
      items: [
        {
          id: 'hypso-curve',
          title: 'Courbe Hypsométrique Intégrale',
          subtitle: 'Distribution relative des surfaces et calcul du HI (0,46)',
          icon: <AreaChart className="w-4 h-4 text-[#0ea5e9]" />,
          badge: 'HI = 0.46',
          badgeColor: 'bg-[#0ea5e9]/20 text-[#89ceff] border-[#0ea5e9]/30',
          action: () => onNavigate('hypsometry'),
        },
        {
          id: 'hypso-slider',
          title: 'Réglette Altimétrique & Dénivelé',
          subtitle: 'Surface au-dessus d’un seuil (482 m à 2 648 m)',
          icon: <Sliders className="w-4 h-4 text-[#ffb95f]" />,
          action: () => onNavigate('hypsometry'),
        },
        {
          id: 'telemetry-stations',
          title: 'Télémétrie des Stations Limnimétriques',
          subtitle: '3 balises actives (Clearwater Outlet, SNOTEL Lolo Pass, Lochsa)',
          icon: <Activity className="w-4 h-4 text-[#4edea3]" />,
          badge: '3/3 En direct',
          badgeColor: 'bg-[#00a572]/20 text-[#4edea3] border-[#00a572]/30',
          action: () => {
            onNavigate('map');
            onSelectStation(GAUGING_STATIONS[0]);
          },
        },
      ],
    },
    {
      id: 'risks',
      title: '3. Risques & Modélisation des Crues',
      icon: <Waves className="w-4 h-4" />,
      color: '#ff4d4f',
      items: [
        {
          id: 'flood-sim',
          title: 'Simulateur de Crue Centennale (Q100)',
          subtitle: 'Modèle dynamique avec pic à 540 m³/s et chronologie t=0h-24h',
          icon: <Waves className="w-4 h-4 text-[#ff4d4f]" />,
          badge: 'Simulation 2D',
          badgeColor: 'bg-[#ff4d4f]/20 text-[#ffb4ab] border-[#ff4d4f]/30',
          action: () => onOpenFloodSimulation(),
        },
        {
          id: 'flood-vulnerability',
          title: 'Zonages de Submersion & Vulnérabilité',
          subtitle: 'Cartographie des zones inondables et franchissements routiers',
          icon: <AlertTriangle className="w-4 h-4 text-[#ffb95f]" />,
          badge: isFloodOverlayActive ? 'Actif sur carte' : 'Inactif',
          badgeColor: isFloodOverlayActive
            ? 'bg-[#ff4d4f]/20 text-[#ffb4ab] border-[#ff4d4f]/30'
            : 'bg-[#232a3a] text-[#88929b] border-[#3e4850]/40',
          action: () => {
            onNavigate('map');
            onOpenFloodSimulation();
          },
        },
      ],
    },
    {
      id: 'ecology',
      title: '4. Occupation du Sol & Écologie',
      icon: <Trees className="w-4 h-4" />,
      color: '#4edea3',
      items: [
        {
          id: 'corine-landcover',
          title: 'Inventaire Corine Land Cover (CLC 2024)',
          subtitle: 'Forêts (52%), Territoires agricoles (33%), Bâti & Eau (15%)',
          icon: <Trees className="w-4 h-4 text-[#4edea3]" />,
          badge: 'CLC 2024',
          badgeColor: 'bg-[#00a572]/20 text-[#4edea3] border-[#00a572]/30',
          action: () => onNavigate('landcover'),
        },
        {
          id: 'runoff-simulator',
          title: 'Simulateur d’Imperméabilisation',
          subtitle: 'Impact de l’urbanisation sur le coefficient C (Méthode rationnelle)',
          icon: <Sliders className="w-4 h-4 text-[#0ea5e9]" />,
          action: () => onNavigate('landcover'),
        },
        {
          id: 'environmental-zones',
          title: 'Zonages Réglementaires & RAMSAR',
          subtitle: 'Natura 2000 (FR8201654), ZNIEFF Type I & Trame Bleue',
          icon: <ShieldCheck className="w-4 h-4 text-[#89ceff]" />,
          badge: '41.8% protégé',
          badgeColor: 'bg-[#0ea5e9]/20 text-[#89ceff] border-[#0ea5e9]/30',
          action: () => onNavigate('landcover'),
        },
      ],
    },
    {
      id: 'reports',
      title: '5. Rapports, Exports & Données',
      icon: <FileText className="w-4 h-4" />,
      color: '#ffb95f',
      items: [
        {
          id: 'generate-report-modal',
          title: 'Générateur de Rapport PDF A4 Synthèse',
          subtitle: 'Configuration des calques thématiques, orientation et résolution 300 DPI',
          icon: <FileText className="w-4 h-4 text-[#0ea5e9]" />,
          badge: 'Générateur',
          badgeColor: 'bg-[#0ea5e9]/20 text-[#89ceff] border-[#0ea5e9]/30',
          action: () => onOpenReportModal(),
        },
        {
          id: 'preview-report',
          title: 'Aperçu & Impression du Rapport',
          subtitle: 'Document A4 mis en page avec cartographie vectorielle et tables',
          icon: <Printer className="w-4 h-4 text-[#4edea3]" />,
          action: () => onOpenReportViewer(),
        },
        {
          id: 'reports-library',
          title: 'Bibliothèque de Rapports & Audits',
          subtitle: 'Historique, archivage et consultations des diagnostics passés',
          icon: <Layers className="w-4 h-4 text-[#ffb95f]" />,
          action: () => onNavigate('reports'),
        },
        {
          id: 'export-csv',
          title: 'Export Données Brutes (CSV / Excel)',
          subtitle: 'Téléchargement direct des débits, cotes, vitesses et capteurs',
          icon: <FileSpreadsheet className="w-4 h-4 text-[#4edea3]" />,
          badge: 'CSV',
          badgeColor: 'bg-[#00a572]/20 text-[#4edea3] border-[#00a572]/30',
          action: () => handleExportCsv(),
        },
      ],
    },
    {
      id: 'system',
      title: '6. Métadonnées Spatiales & Système',
      icon: <Compass className="w-4 h-4" />,
      color: '#bec8d2',
      items: [
        {
          id: 'sys-basin',
          title: 'Bassin Actif : Upper Clearwater (#402)',
          subtitle: 'HUC-8 #17060306 • Superficie : 1 428,6 km² • Périmètre : 284,2 km',
          icon: <MapPin className="w-4 h-4 text-[#0ea5e9]" />,
          action: () => onNavigate('map'),
        },
        {
          id: 'sys-crs',
          title: 'Système de Projection & MNT',
          subtitle: `${CLEARWATER_BASIN.projection} • ${CLEARWATER_BASIN.demResolution}`,
          icon: <Compass className="w-4 h-4 text-[#89ceff]" />,
          action: () => onNavigate('map'),
        },
      ],
    },
  ];

  // Filter categories and items based on search query
  const filteredCategories = categories
    .map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.subtitle.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    }))
    .filter((cat) => cat.items.length > 0);

  return (
    <div
      id="hamburger-menu-overlay"
      className="fixed inset-0 z-50 flex bg-[#070e1d]/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Sliding Drawer Container */}
      <div
        id="hamburger-menu-drawer"
        className="relative w-full max-w-md h-full bg-[#0c1322] border-r border-[#232a3a] shadow-[10px_0_40px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden animate-in slide-in-from-left duration-250"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-4 bg-[#141b2b]/95 border-b border-[#232a3a] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0ea5e9] to-[#00a572] flex items-center justify-center text-white shadow-md shadow-cyan-500/20 shrink-0">
              <svg
                className="w-5 h-5 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                <path d="M12 12a3 3 0 0 1 3 3" />
              </svg>
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-bold text-[#dce2f7] tracking-tight">
                  HydroSphere GIS
                </span>
                <span className="px-1.5 py-0.2 rounded bg-[#0ea5e9]/20 text-[#89ceff] font-mono text-[9px] font-bold border border-[#0ea5e9]/30">
                  v2.4.0
                </span>
              </div>
              <span className="text-[11px] text-[#4edea3] font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4edea3] animate-pulse"></span>
                <span>Toutes les fonctionnalités</span>
              </span>
            </div>
          </div>

          <button
            id="close-hamburger-menu-btn"
            onClick={onClose}
            aria-label="Fermer le menu"
            className="w-8 h-8 rounded-lg bg-[#232a3a] hover:bg-[#2e3545] text-[#bec8d2] hover:text-[#dce2f7] flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Search Filter */}
        <div className="p-3 bg-[#141b2b]/60 border-b border-[#232a3a] shrink-0">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#191f2f] border border-[#232a3a]">
            <Search className="w-4 h-4 text-[#88929b] shrink-0" />
            <input
              id="hamburger-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une fonction (MNT, crue, CLC, PDF...)"
              className="w-full bg-transparent border-none outline-none text-xs text-[#dce2f7] placeholder-[#88929b] font-mono"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-[#88929b] hover:text-[#dce2f7]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Categorized Features Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-5">
          {filteredCategories.length === 0 ? (
            <div className="p-6 text-center text-[#88929b] font-mono text-xs">
              Aucune fonctionnalité trouvée pour « {searchQuery} »
            </div>
          ) : (
            filteredCategories.map((cat) => (
              <div key={cat.id} className="flex flex-col gap-2">
                {/* Category Header */}
                <div className="flex items-center gap-2 px-1">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <h4
                    className="font-mono text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: cat.color }}
                  >
                    {cat.title}
                  </h4>
                </div>

                {/* Items in Category */}
                <div className="flex flex-col gap-1.5">
                  {cat.items.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => handleAction(item.action)}
                      className="w-full text-left p-2.5 rounded-xl bg-[#141b2b] hover:bg-[#191f2f] border border-[#232a3a] hover:border-[#0ea5e9]/40 transition-all flex items-center justify-between gap-3 group"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#191f2f] border border-[#232a3a] flex items-center justify-center shrink-0 mt-0.5 group-hover:border-[#0ea5e9]/50 transition-colors">
                          {item.icon}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-[#dce2f7] group-hover:text-[#89ceff] transition-colors truncate">
                              {item.title}
                            </span>
                            {item.badge && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold border ${item.badgeColor}`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[#88929b] mt-0.5 truncate leading-tight">
                            {item.subtitle}
                          </span>
                        </div>
                      </div>

                      <ChevronRight className="w-4 h-4 text-[#88929b] group-hover:text-[#89ceff] group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Drawer Bottom Action Dock */}
        <div className="p-3 bg-[#141b2b]/95 border-t border-[#232a3a] flex items-center justify-between gap-2 shrink-0">
          <button
            onClick={() => handleAction(onOpenReportModal)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#070e1d] font-bold font-mono text-xs transition-all shadow-md active:scale-95"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Rapport A4</span>
          </button>

          <button
            onClick={() => handleAction(onOpenFloodSimulation)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#ff4d4f]/20 hover:bg-[#ff4d4f]/30 text-[#ffb4ab] border border-[#ff4d4f]/40 font-bold font-mono text-xs transition-all active:scale-95"
          >
            <Waves className="w-3.5 h-3.5 text-[#ff4d4f]" />
            <span>Simuler Crue</span>
          </button>
        </div>
      </div>
    </div>
  );
};
