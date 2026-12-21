/**
 * Qualification des données : chaque jeu de données manipulé par HydroSphere (dépôt hydror) porte
 * un statut explicite (réel, importé, synthétique, procédural, indisponible,
 * non vérifié) et ses métadonnées (source, résolution, unité, repère,
 * transformations). Aucune donnée de cette version n'est une observation réelle.
 */
import type { TerrainModel } from '../lib/hydro';
import type { BasinDefinition } from '../types';

export type DataStatus =
  | 'reelle'
  | 'importee'
  | 'calculee'
  | 'hypothese'
  | 'synthetique'
  | 'procedurale'
  | 'indisponible'
  | 'non_verifiee';

export const DATA_STATUS_LABEL: Record<DataStatus, string> = {
  reelle: 'Donnée réelle',
  importee: 'Importée par l’utilisateur',
  calculee: 'Calculée (à partir de données importées ou réelles)',
  hypothese: 'Hypothèse saisie par l’utilisateur',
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

/** Libellé du système de coordonnées d'un bassin. */
export function crsLabel(def: BasinDefinition) {
  const i = def.imported;
  if (!i) return LOCAL_CRS;
  return i.epsg !== null && !i.crsName.includes(`EPSG:${i.epsg}`) ? `${i.crsName} (EPSG:${i.epsg})` : i.crsName;
}

/** Catalogue d'un bassin issu d'un MNT importé : altitudes importées, dérivés calculés, paramètres = hypothèses. */
function importedCatalog(def: BasinDefinition, t: TerrainModel): DatasetMeta[] {
  const i = def.imported!;
  const grid = `maille ${cellLabelM(t)} m (${t.grid.w} × ${t.grid.h})`;
  const crs = crsLabel(def);
  const none = (id: string, label: string, source: string, unit = '—'): DatasetMeta => ({
    id,
    label,
    status: 'indisponible',
    source,
    retrievedAt: null,
    validity: null,
    resolution: '—',
    unit,
    crs: '—',
    transformations: [],
  });
  const hyp = (id: string, label: string, source: string, unit: string, validity: string | null = null): DatasetMeta => ({
    id,
    label,
    status: 'hypothese',
    source,
    retrievedAt: null,
    validity,
    resolution: '—',
    unit,
    crs: '—',
    transformations: [],
  });
  const demTransfo = [
    `Fichier source ${i.sourceWidth} × ${i.sourceHeight} pixels de ${i.sourcePixel} (${i.dataType}, compression ${i.compression})`,
  ];
  const [x0, y0, x1, y1] = i.window;
  if (x0 || y0 || x1 !== i.sourceWidth || y1 !== i.sourceHeight) demTransfo.push(`Découpage : pixels [${x0} ; ${x1}[ × [${y0} ; ${y1}[`);
  if (i.fx > 1 || i.fy > 1) demTransfo.push(`Agrégation ${i.fx} × ${i.fy} pixels (moyenne des pixels valides)`);
  if (i.crsKind === 'geographic') demTransfo.push('Degrés convertis en mètres à la latitude centrale (ellipsoïde WGS 84)');
  if (i.crsKind === 'web-mercator') demTransfo.push('Pas Web Mercator corrigés du facteur cos(φ)');
  if (i.verticalScale !== 1) demTransfo.push(`Altitudes multipliées par ${i.verticalScale} (unité choisie à l’import)`);
  if (i.noDataCells) demTransfo.push(`${i.noDataCells} cellules NoData exclues`);
  demTransfo.push('Analyse : comblement des dépressions (Priority-Flood + ε) ; relief non modifié par ailleurs');
  return [
    {
      id: 'dem',
      label: 'Modèle numérique de terrain',
      status: 'importee',
      source: `Fichier « ${i.fileName} »${i.declaredSource ? ` — source déclarée : ${i.declaredSource}` : ' — source non déclarée'}${i.declaredLicence ? ` ; licence déclarée : ${i.declaredLicence}` : ' ; licence non déclarée'} (déclarations non vérifiées par le logiciel)`,
      retrievedAt: i.importedAt,
      validity: null,
      resolution: grid,
      unit: i.verticalUnit === 'non déclarée' ? 'm (supposé)' : 'm',
      crs,
      transformations: demTransfo,
    },
    {
      id: 'basin',
      label: 'Limite du bassin et réseau hydrographique',
      status: 'calculee',
      source: `Calculés sur le MNT importé (D8, accumulation, Strahler) ; exutoire ${i.outletMode === 'user' ? 'choisi par l’utilisateur sur le réseau hydrographique affiché' : 'automatique (sortie la plus drainante)'}${t.edgeContactCells > 0 ? ' ; le bassin touche le bord du MNT ou une zone NoData : il peut être tronqué' : ''}`,
      retrievedAt: null,
      validity: null,
      resolution: grid,
      unit: 'km, km²',
      crs,
      transformations: ['Lissage de Chaikin des tracés (affichage uniquement)'],
    },
    none('landcover', 'Occupation du sol', 'Aucune occupation du sol n’est associée à un MNT importé'),
    hyp('runoff-c', 'Coefficient de ruissellement C', `C = ${i.runoffC.toLocaleString('fr-FR')} saisi par l’utilisateur, uniforme sur le bassin`, '—'),
    none('soils', 'Caractéristiques pédologiques', 'Aucune donnée de sol'),
    none('zones', 'Zonages environnementaux', 'Aucun zonage associé'),
    hyp(
      'design-storm',
      'Pluie de projet (Montana)',
      `Coefficients saisis (a₁₀₀ = ${def.montanaA100} mm/h, b = ${def.montanaB}) — valeurs par défaut illustratives tant qu’elles ne sont pas remplacées par des coefficients locaux`,
      'mm/h',
      'Périodes de retour 10, 30, 100 ans (rapports fixes 0,64 / 0,8 / 1)',
    ),
    none('observed-rain', 'Pluviométrie observée', 'Aucune série de pluie observée n’est chargée', 'mm'),
    hyp('baseflow', 'Débit de base à l’exutoire', `${def.baseflowM3s.toLocaleString('fr-FR')} m³/s saisi par l’utilisateur`, 'm³/s'),
    hyp('channel', 'Lit mineur (Manning)', `n = ${def.manningN}, largeur ${def.channelWidthM} m à l’exutoire, saisis par l’utilisateur`, 's·m⁻¹ᐟ³, m'),
    i.outletStation
      ? {
          id: 'telemetry',
          label: 'Station hydrométrique à l’exutoire',
          status: 'reelle',
          source: `${i.outletStation.name} (${i.outletStation.id}) — ${i.outletStation.provider === 'hubeau' ? 'Hub’Eau, API Hydrométrie' : 'USGS Water Data OGC API'}${i.outletStation.areaKm2 !== null ? ` ; surface publiée ${i.outletStation.areaKm2.toLocaleString('fr-FR')} km²` : ''}. Débits observés consultables dans l’onglet Stations ; non utilisés par l’estimation de crue`,
          retrievedAt: null,
          validity: null,
          resolution: 'débit moyen journalier',
          unit: 'm³/s',
          crs: 'WGS 84 (position de la station)',
          transformations: [
            i.outletStation.snap === 'surface'
              ? 'Exutoire recalé à moins de 300 m de la station sur la cellule dont la surface drainée est la plus proche de la surface publiée'
              : 'Exutoire recalé sur la cellule la plus drainante à moins de 300 m de la station',
          ],
        }
      : none('telemetry', 'Stations hydrométriques', 'Aucune station retenue comme exutoire ; stations Hub’Eau ou USGS consultables à la demande (onglet Stations)', 'm³/s'),
    none('pois', 'Enjeux (bourgs, ponts, équipements)', 'Aucun enjeu n’est inventé pour un MNT importé'),
  ];
}

/** Catalogue des jeux de données utilisés pour un bassin, avec leur statut réel. */
export function datasetCatalog(def: BasinDefinition, t: TerrainModel): DatasetMeta[] {
  if (def.source === 'imported' && def.imported) return importedCatalog(def, t);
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
