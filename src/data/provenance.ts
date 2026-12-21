/**
 * Qualification des données : chaque jeu de données manipulé par HydroSphere (dépôt hydror) porte
 * un statut explicite (réel, importé, synthétique, procédural, indisponible,
 * non vérifié) et ses métadonnées (source, résolution, unité, repère,
 * transformations). Aucune donnée de cette version n'est une observation réelle.
 */
import type { TerrainModel } from '../lib/hydro';
import type { BasinDefinition } from '../types';

export type DataStatus = 'reelle' | 'importee' | 'synthetique' | 'procedurale' | 'indisponible' | 'non_verifiee';

export const DATA_STATUS_LABEL: Record<DataStatus, string> = {
  reelle: 'Donnée réelle',
  importee: 'Importée par l’utilisateur',
  synthetique: 'Synthétique (calculée par le logiciel)',
  procedurale: 'Procédurale (démonstration)',
  indisponible: 'Indisponible',
  non_verifiee: 'Non vérifiée',
};

export interface DatasetMeta {
  id: string;
  label: string;
  status: DataStatus;
  source: string;
  /** Date de récupération (données externes) ; null si générée localement. */
  retrievedAt: string | null;
  /** Période ou date de validité ; null si sans objet. */
  validity: string | null;
  resolution: string;
  unit: string;
  crs: string;
  transformations: string[];
}

/** Version du moteur de calcul : conservée dans les rapports pour la traçabilité. */
export const ENGINE_VERSION = '4.0.0';

/**
 * Les bassins ne sont pas géoréférencés. Pour produire des fichiers GeoJSON
 * conformes (RFC 7946, WGS 84 obligatoire), la grille est ancrée sur un point
 * fictif conventionnel (0° N, 0° E, en plein océan) : ces coordonnées ne
 * désignent aucun lieu réel.
 */
export const DEMO_ANCHOR = { lat: 0, lon: 0 } as const;

export const LOCAL_CRS = 'Repère cartésien local en km (non géoréférencé)';

export function demResolutionLabel(t: TerrainModel) {
  return `Grille ${t.grid.w} × ${t.grid.h}, maille ≈ ${cellLabelM(t)} m`;
}

/** Taille de maille en mètres, « dx×dy » si les mailles ne sont pas carrées. */
export function cellLabelM(t: TerrainModel) {
  const dx = Math.round(t.grid.dxKm * 1000);
  const dy = Math.round(t.grid.dyKm * 1000);
  return dx === dy ? `${dx}` : `${dx}×${dy}`;
}

/** Catalogue des jeux de données utilisés pour un bassin, avec leur statut réel. */
export function datasetCatalog(def: BasinDefinition, t: TerrainModel): DatasetMeta[] {
  const grid = `maille ≈ ${cellLabelM(t)} m (${t.grid.w} × ${t.grid.h})`;
  const generated = (label: string) => `Générée par HydroSphere (${label}, graine ${def.seed})`;
  return [
    {
      id: 'dem',
      label: 'Modèle numérique de terrain',
      status: 'procedurale',
      source: generated('bruit de Perlin fBm + crêtes, incision fluviale'),
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: 'm',
      crs: LOCAL_CRS,
      transformations: [
        `Altitudes recalées entre ${def.minElevationM} et ${def.maxElevationM} m (paramètres)`,
        `Taille de maille déduite de la superficie cible ${def.targetAreaKm2} km²`,
        'Comblement des dépressions (Priority-Flood + ε)',
        'Aplanissement des plaines alluviales',
      ],
    },
    {
      id: 'basin',
      label: 'Limite du bassin et réseau hydrographique',
      status: 'synthetique',
      source: 'Calculés sur le MNT procédural (D8, accumulation, Strahler)',
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: 'km, km²',
      crs: LOCAL_CRS,
      transformations: ['Lissage de Chaikin des tracés (affichage uniquement)'],
    },
    {
      id: 'landcover',
      label: 'Occupation du sol',
      status: 'procedurale',
      source: generated('règles altitude/pente/HAND + bruit'),
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: 'classe',
      crs: LOCAL_CRS,
      transformations: ['Classes inspirées de la nomenclature CORINE Land Cover (niveaux 1-2) ; ce n’est pas un extrait CORINE'],
    },
    {
      id: 'soils',
      label: 'Caractéristiques pédologiques',
      status: 'indisponible',
      source: 'Aucune donnée de sol : le ruissellement dépend uniquement de l’occupation du sol (coefficient C)',
      retrievedAt: null,
      validity: null,
      resolution: '—',
      unit: '—',
      crs: '—',
      transformations: [],
    },
    {
      id: 'zones',
      label: 'Zonages environnementaux',
      status: 'procedurale',
      source: generated('règles altitude/HAND + bruit'),
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: 'km²',
      crs: LOCAL_CRS,
      transformations: ['Zonages fictifs sans identifiant réglementaire'],
    },
    {
      id: 'design-storm',
      label: 'Pluie de projet (Montana)',
      status: 'procedurale',
      source: `Coefficients illustratifs du bassin (a₁₀₀ = ${def.montanaA100} mm/h, b = ${def.montanaB}), non issus d’une station pluviométrique`,
      retrievedAt: null,
      validity: 'Périodes de retour 10, 30, 100 ans (rapports fixes 0,64 / 0,8 / 1)',
      resolution: 'durée = temps de concentration',
      unit: 'mm/h',
      crs: '—',
      transformations: ['Abattement spatial (Leclerc & Schaake)'],
    },
    {
      id: 'observed-rain',
      label: 'Pluviométrie observée',
      status: 'indisponible',
      source: 'Aucune série de pluie observée n’est chargée dans cette version',
      retrievedAt: null,
      validity: null,
      resolution: '—',
      unit: 'mm',
      crs: '—',
      transformations: [],
    },
    {
      id: 'baseflow',
      label: 'Débit de base à l’exutoire',
      status: 'procedurale',
      source: `Paramètre de démonstration (${def.baseflowM3s.toLocaleString('fr-FR')} m³/s), non mesuré`,
      retrievedAt: null,
      validity: null,
      resolution: '—',
      unit: 'm³/s',
      crs: '—',
      transformations: [],
    },
    {
      id: 'telemetry',
      label: 'Stations et télémétrie',
      status: 'synthetique',
      source: 'Stations fictives placées par le modèle ; séries générées (cycle journalier + bruit déterministe)',
      retrievedAt: null,
      validity: '24 dernières heures glissantes',
      resolution: 'pas de 15 min',
      unit: 'm³/s, m, °C, mm',
      crs: LOCAL_CRS,
      transformations: ['Hauteur déduite du débit par une courbe de tarage fictive'],
    },
    {
      id: 'pois',
      label: 'Enjeux (bourgs, ponts, équipements)',
      status: 'procedurale',
      source: generated('cellules urbaines les plus basses, ponts sur le talweg'),
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: '—',
      crs: LOCAL_CRS,
      transformations: ['Noms et tirants d’air fictifs'],
    },
  ];
}

/** Coordonnées locales (km) d'un point de la grille : origine au coin sud-ouest, Y vers le nord. */
export function gridToLocalKm(t: TerrainModel, x: number, y: number): [number, number] {
  return [x * t.grid.dxKm, (t.grid.h - y) * t.grid.dyKm];
}

export function formatLocalKm(t: TerrainModel, x: number, y: number) {
  const [e, n] = gridToLocalKm(t, x, y);
  return `X ${e.toFixed(1).replace('.', ',')} km · Y ${n.toFixed(1).replace('.', ',')} km`;
}
