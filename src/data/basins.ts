import { BasinDefinition, LandCoverClass } from '../types';

/**
 * Bassins versants de démonstration.
 * Les MNT sont générés de façon procédurale et déterministe (graine) puis
 * traités par la chaîne hydrologique complète (comblement, D8, accumulation,
 * délimitation, Strahler…). Les grandeurs affichées sont toutes calculées.
 */
export const BASINS: BasinDefinition[] = [
  {
    id: 'basin-402',
    code: '#402',
    name: 'Upper Clearwater',
    hucCode: 'HUC-8 #17060306',
    region: 'Massif de Bitterroot',
    description: 'Bassin montagnard à régime nival, fortement boisé, exutoire en vallée agricole.',
    seed: 402,
    minElevationM: 482,
    maxElevationM: 2648,
    targetAreaKm2: 1428.6,
    centerLat: 46.53,
    centerLon: -115.8,
    projection: 'EPSG:32611 · UTM 11N',
    demResolution: 'MNT 10 m ré-échantillonné',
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
      { id: 'sta-12340500', name: 'Clearwater à l’exutoire', type: 'limnigraph', role: 'outlet' },
      { id: 'sta-08-lochsa', name: 'Affluent Lochsa Fork', type: 'runoff', role: 'tributary' },
      { id: 'snotel-540', name: 'SNOTEL Lolo Pass Ridge', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Natura 2000', code: 'FR8201654', name: 'Directive Habitats — forêts subalpines', status: 'Actif' },
      { kind: 'znieff', label: 'ZNIEFF type I', code: '830005412', name: 'Tourbières et zones humides de tête de bassin', status: 'Inventorié' },
      { kind: 'trameBleue', label: 'Trame bleue', code: 'Corridor 42', name: 'Continuité écologique fluviale & ripisylves', status: 'Prioritaire' },
    ],
  },
  {
    id: 'basin-405',
    code: '#405',
    name: 'Middle Fork Clearwater',
    hucCode: 'HUC-8 #17060304',
    region: 'Contreforts de Selway',
    description: 'Bassin intermédiaire allongé, vallées encaissées et plaine alluviale urbanisée à l’aval.',
    seed: 405,
    minElevationM: 395,
    maxElevationM: 2210,
    targetAreaKm2: 982.4,
    centerLat: 46.15,
    centerLon: -115.6,
    projection: 'EPSG:32611 · UTM 11N',
    demResolution: 'MNT 10 m ré-échantillonné',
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
      { id: 'sta-13336500', name: 'Middle Fork à Kooskia (aval)', type: 'limnigraph', role: 'outlet' },
      { id: 'sta-13-selway', name: 'Affluent Selway Creek', type: 'runoff', role: 'tributary' },
      { id: 'snotel-656', name: 'SNOTEL Savage Pass', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Natura 2000', code: 'FR8201702', name: 'Directive Oiseaux — falaises et gorges', status: 'Actif' },
      { kind: 'znieff', label: 'ZNIEFF type I', code: '830020511', name: 'Prairies humides de fond de vallée', status: 'Inventorié' },
      { kind: 'trameBleue', label: 'Trame bleue', code: 'Corridor 17', name: 'Réservoir biologique — poissons migrateurs', status: 'Prioritaire' },
    ],
  },
  {
    id: 'basin-408',
    code: '#408',
    name: 'Lochsa River',
    hucCode: 'HUC-8 #17060303',
    region: 'Haute vallée de la Lochsa',
    description: 'Bassin jeune très montagneux, pentes fortes et réponse hydrologique rapide.',
    seed: 408,
    minElevationM: 640,
    maxElevationM: 2715,
    targetAreaKm2: 1120.0,
    centerLat: 46.45,
    centerLon: -114.95,
    projection: 'EPSG:32611 · UTM 11N',
    demResolution: 'MNT 10 m ré-échantillonné',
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
      { id: 'sta-13337000', name: 'Lochsa à Lowell (exutoire)', type: 'limnigraph', role: 'outlet' },
      { id: 'sta-21-crooked', name: 'Affluent Crooked Fork', type: 'runoff', role: 'tributary' },
      { id: 'snotel-588', name: 'SNOTEL Lost Horse Ridge', type: 'snotel', role: 'headwater' },
    ],
    zones: [
      { kind: 'natura2000', label: 'Natura 2000', code: 'FR8201733', name: 'Directive Habitats — pelouses alpines', status: 'Actif' },
      { kind: 'znieff', label: 'ZNIEFF type I', code: '830007784', name: 'Lacs et tourbières d’altitude', status: 'Inventorié' },
      { kind: 'trameBleue', label: 'Trame bleue', code: 'Corridor 08', name: 'Cours d’eau en très bon état écologique', status: 'Prioritaire' },
    ],
  },
];

export const DEFAULT_BASIN_ID = BASINS[0].id;

export const getBasinDefinition = (id: string) => BASINS.find((b) => b.id === id) ?? BASINS[0];

/** Nomenclature Corine Land Cover agrégée (niveau 1/2) et coefficients de ruissellement. */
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
