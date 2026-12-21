/**
 * Données hydrométriques observées (Hub'Eau, USGS) : types communs.
 * Toutes les valeurs de débit sont converties en m³/s ; l'unité et le
 * facteur d'origine sont conservés dans la provenance de la série.
 */

export type ObsProvider = 'hubeau' | 'usgs';

/** Emprise WGS 84 en degrés. */
export interface LonLatBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ObsStation {
  provider: ObsProvider;
  /** Identifiant du producteur (code du site Hub'Eau, identifiant USGS-…) */
  id: string;
  name: string;
  river: string | null;
  lon: number;
  lat: number;
  /** Surface de bassin publiée par le producteur (km²) */
  areaKm2: number | null;
  /** Origine et conversion de la surface publiée */
  areaNote: string | null;
  /** En service d'après le producteur ; null si l'information manque */
  active: boolean | null;
  /** Période de la série de débits journaliers, si le producteur la publie */
  period: { begin: string; end: string | null } | null;
  /** Référence de la série à télécharger (code du site Hub'Eau, time_series_id USGS) */
  seriesRef: string;
  /** Particularités à signaler (type de site, série secondaire…) */
  notes: string[];
}

/**
 * Statut d'une observation (cahier des charges V5.7) :
 * `reelle` mesurée ; `reconstituee` estimée par le producteur (lacune comblée,
 * glace, panne) ; `calculee` obtenue par le producteur à partir d'autres données.
 */
export type ObsPointStatus = 'reelle' | 'reconstituee' | 'calculee';
export type ObsValidation = 'validee' | 'provisoire' | 'brute';

export interface ObsPoint {
  /** Jour (AAAA-MM-JJ) */
  date: string;
  /** Débit moyen journalier (m³/s) ; null = lacune (aucune valeur publiée) */
  q: number | null;
  status: ObsPointStatus | null;
  validation: ObsValidation | null;
  /** Libellés d'origine du producteur (statut, qualification, méthode, qualificatifs) */
  quality: string | null;
}

export interface ObsProvenance {
  /** Producteur et service interrogé */
  source: string;
  licence: string;
  /** Requête(s) exécutée(s) */
  requests: string[];
  /** Date et heure de récupération (ISO) */
  retrievedAt: string;
  sourceUnit: string;
  /** Facteur appliqué pour obtenir des m³/s */
  toM3s: number;
  /** Choix de série et traitements appliqués */
  processing: string[];
}

export interface ObsSeries {
  provider: ObsProvider;
  stationId: string;
  stationName: string;
  variable: 'QmnJ';
  label: 'Débit moyen journalier';
  unit: 'm³/s';
  /** Bornes demandées (AAAA-MM-JJ, incluses) */
  start: string;
  end: string;
  /** Un point par jour de `start` à `end`, lacunes comprises */
  points: ObsPoint[];
  counts: { days: number; values: number; missing: number; reconstituee: number; calculee: number; provisoire: number; brute: number };
  provenance: ObsProvenance;
}
