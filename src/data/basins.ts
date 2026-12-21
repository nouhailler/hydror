import { BasinDefinition, LandCoverClass } from '../types';

/**
 * Bassins versants de DÉMONSTRATION, entièrement synthétiques.
 *
 * Les MNT sont générés de façon procédurale et déterministe (graine) puis
 * traités par la chaîne hydrologique complète (comblement, D8, accumulation,
 * délimitation, Strahler…). Ils ne représentent aucun bassin réel et ne sont
 * pas géoréférencés.
 *
 * Historique (audit V4) : le prototype associait ces terrains à des bassins
 * réels de l'Idaho (noms, codes HUC, stations USGS/SNOTEL) et à des codes
 * Natura 2000/ZNIEFF français, sans lien avec les données calculées. Ces
 * identifiants ont été retirés (voir reports/audit-v4/AUDIT_DONNEES_GEO.md).
 * Les superficies, altitudes, coefficients de Montana et débits de base sont
 * des paramètres de démonstration, pas des valeurs mesurées.
 */
export const BASINS: BasinDefinition[] = [
  {
    id: 'basin-402',
    code: '#402',
    name: 'Démo A — montagne nivale',
    region: 'Bassin synthétique · graine 402',
    description: 'Bassin synthétique de type montagnard, fortement boisé, exutoire en vallée agricole.',
    seed: 402,
    minElevationM: 482,
    maxElevationM: 2648,
    targetAreaKm2: 1428.6,
    hypsoGamma: 1.4,
    shape: { elongation: 1.15, rotation: -0.25, irregularity: 0.32, outletX: 0.56 },
    urbanization: 0.55,
    agriculture: 0.6,
    montanaA100: 48,
    montanaB: 0.66,
    baseflowM3s: 42.8,
    manningN: 0.038,
    channelWidthM: 46,
    stations: [
      { id: 'DEMO-A-EXU', name: 'Station simulée — exutoire', type: 'limnigraph', role: 'outlet' },
      { id: 'DEMO-A-AFF', name: 'Station simulée — affluent', type: 'runoff', role: 'tributary' },
      { id: 'DEMO-A-NIV', name: 'Nivomètre simulé — tête de bassin', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Zone de protection (fictive)', code: 'DEMO-A-ZP', name: 'Milieux d’altitude à protéger', status: 'Fictif' },
      { kind: 'znieff', label: 'Zone d’inventaire écologique (fictive)', code: 'DEMO-A-ZI', name: 'Zones humides de tête de bassin', status: 'Fictif' },
      { kind: 'trameBleue', label: 'Corridor aquatique (fictif)', code: 'DEMO-A-CA', name: 'Cours d’eau principaux et ripisylves (tampon)', status: 'Fictif' },
    ],
  },
  {
    id: 'basin-405',
    code: '#405',
    name: 'Démo B — vallée urbanisée',
    region: 'Bassin synthétique · graine 405',
    description: 'Bassin synthétique allongé, vallées encaissées et plaine alluviale urbanisée à l’aval.',
    seed: 405,
    minElevationM: 395,
    maxElevationM: 2210,
    targetAreaKm2: 982.4,
    hypsoGamma: 1.65,
    shape: { elongation: 1.45, rotation: 0.35, irregularity: 0.26, outletX: 0.48 },
    urbanization: 0.85,
    agriculture: 0.85,
    montanaA100: 44,
    montanaB: 0.64,
    baseflowM3s: 27.5,
    manningN: 0.035,
    channelWidthM: 38,
    stations: [
      { id: 'DEMO-B-EXU', name: 'Station simulée — exutoire', type: 'limnigraph', role: 'outlet' },
      { id: 'DEMO-B-AFF', name: 'Station simulée — affluent', type: 'runoff', role: 'tributary' },
      { id: 'DEMO-B-NIV', name: 'Nivomètre simulé — tête de bassin', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Zone de protection (fictive)', code: 'DEMO-B-ZP', name: 'Milieux d’altitude à protéger', status: 'Fictif' },
      { kind: 'znieff', label: 'Zone d’inventaire écologique (fictive)', code: 'DEMO-B-ZI', name: 'Zones humides de tête de bassin', status: 'Fictif' },
      { kind: 'trameBleue', label: 'Corridor aquatique (fictif)', code: 'DEMO-B-CA', name: 'Cours d’eau principaux et ripisylves (tampon)', status: 'Fictif' },
    ],
  },
  {
    id: 'basin-408',
    code: '#408',
    name: 'Démo C — haute montagne',
    region: 'Bassin synthétique · graine 408',
    description: 'Bassin synthétique de haute montagne au relief jeune.',
    seed: 408,
    minElevationM: 640,
    maxElevationM: 2715,
    targetAreaKm2: 1120.0,
    hypsoGamma: 1.1,
    shape: { elongation: 0.95, rotation: 0.1, irregularity: 0.38, outletX: 0.62 },
    urbanization: 0.25,
    agriculture: 0.3,
    montanaA100: 52,
    montanaB: 0.68,
    baseflowM3s: 35.1,
    manningN: 0.042,
    channelWidthM: 40,
    stations: [
      { id: 'DEMO-C-EXU', name: 'Station simulée — exutoire', type: 'limnigraph', role: 'outlet' },
      { id: 'DEMO-C-AFF', name: 'Station simulée — affluent', type: 'runoff', role: 'tributary' },
      { id: 'DEMO-C-NIV', name: 'Nivomètre simulé — tête de bassin', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Zone de protection (fictive)', code: 'DEMO-C-ZP', name: 'Milieux d’altitude à protéger', status: 'Fictif' },
      { kind: 'znieff', label: 'Zone d’inventaire écologique (fictive)', code: 'DEMO-C-ZI', name: 'Zones humides de tête de bassin', status: 'Fictif' },
      { kind: 'trameBleue', label: 'Corridor aquatique (fictif)', code: 'DEMO-C-CA', name: 'Cours d’eau principaux et ripisylves (tampon)', status: 'Fictif' },
    ],
  },
];

export const DEFAULT_BASIN_ID = BASINS[0].id;

/**
 * Bassins issus de MNT importés (V5) : registre en mémoire, alimenté au
 * démarrage depuis le stockage local (IndexedDB) et après chaque import.
 */
const importedBasins = new Map<string, BasinDefinition>();

export function registerImportedBasin(def: BasinDefinition) {
  importedBasins.set(def.id, def);
}
export function unregisterImportedBasin(id: string) {
  importedBasins.delete(id);
}
export const listImportedBasins = () => [...importedBasins.values()];
export const isKnownBasin = (id: string) => BASINS.some((b) => b.id === id) || importedBasins.has(id);
export const isImportedBasin = (def: BasinDefinition) => def.source === 'imported';

export const getBasinDefinition = (id: string) => BASINS.find((b) => b.id === id) ?? importedBasins.get(id) ?? BASINS[0];

/**
 * Paramètres hydrologiques par défaut d'un bassin importé : valeurs
 * illustratives, explicitement présentées comme hypothèses à remplacer.
 */
export const IMPORTED_DEFAULTS = {
  runoffC: 0.35,
  montanaA100: 45,
  montanaB: 0.6,
  baseflowM3s: 0,
  manningN: 0.04,
  channelWidthM: 15,
} as const;

/**
 * Classes d'occupation du sol, inspirées de la nomenclature CORINE Land Cover
 * (niveaux 1-2). L'occupation affichée est générée par HydroR : ce n'est pas
 * un extrait de la base CORINE. Les coefficients de ruissellement C sont des
 * valeurs usuelles de la méthode rationnelle (ordres de grandeur de la
 * littérature), sans calage local.
 */
export const LAND_COVER_CLASSES: LandCoverClass[] = [
  {
    id: 0,
    code: 'CLC 1.x',
    name: 'Territoires artificialisés',
    shortName: 'Artificialisé',
    color: '#f43f5e',
    runoffCoefficient: 0.8,
    description: 'Tissu urbain, zones d’activités, réseaux routiers. Forte imperméabilisation.',
  },
  {
    id: 1,
    code: 'CLC 2.x',
    name: 'Territoires agricoles',
    shortName: 'Agricole',
    color: '#facc15',
    runoffCoefficient: 0.4,
    description: 'Terres arables, prairies et cultures de fond de vallée. Infiltration moyenne.',
  },
  {
    id: 2,
    code: 'CLC 3.1',
    name: 'Forêts',
    shortName: 'Forêts',
    color: '#22c55e',
    runoffCoefficient: 0.15,
    description: 'Forêts de conifères et mixtes montagnardes. Fort pouvoir de rétention.',
  },
  {
    id: 3,
    code: 'CLC 3.2',
    name: 'Végétation arbustive et herbacée',
    shortName: 'Landes & pelouses',
    color: '#a3e635',
    runoffCoefficient: 0.25,
    description: 'Landes, pelouses subalpines et forêts en mutation.',
  },
  {
    id: 4,
    code: 'CLC 3.3',
    name: 'Espaces ouverts, roches nues',
    shortName: 'Roches & éboulis',
    color: '#b8b2a7',
    runoffCoefficient: 0.6,
    description: 'Crêtes rocheuses, éboulis et névés. Ruissellement rapide.',
  },
  {
    id: 5,
    code: 'CLC 5.1',
    name: 'Surfaces en eau',
    shortName: 'Eaux',
    color: '#38bdf8',
    runoffCoefficient: 1,
    description: 'Lits mineurs des cours d’eau principaux et plans d’eau.',
  },
];

/** Périodes de retour disponibles et ratio de pluie par rapport à T = 100 ans. */
export const RETURN_PERIODS = [
  { years: 10, label: 'Décennale', ratio: 0.64 },
  { years: 30, label: 'Trentennale', ratio: 0.8 },
  { years: 100, label: 'Centennale', ratio: 1 },
];
