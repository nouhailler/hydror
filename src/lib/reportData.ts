/**
 * Données d'un rapport : recalculées de façon déterministe à partir du bassin
 * et des paramètres figés dans le rapport (aucune valeur n'est stockée).
 */
import { getBasinDefinition } from '../data/basins';
import { DATA_STATUS_LABEL, datasetCatalog, ENGINE_VERSION } from '../data/provenance';
import { buildTerrain, computeNetwork, TerrainModel } from './hydro';
import { buildHydrograph, floodExtent, peakDischarge } from './flood';
import { initialTelemetry } from '../state/telemetry';
import { BasinDefinition, SavedReport, StationLive } from '../types';

// Cache des modèles de terrain (calcul ~100 ms par bassin synthétique)
const terrainCache = new Map<string, TerrainModel>();

/**
 * Modèle de terrain d'un bassin. Bassin synthétique : généré à la demande.
 * Bassin importé : doit avoir été chargé (ensureImportedTerrain) — l'analyse
 * d'un MNT réel est asynchrone (Worker).
 */
export function getTerrain(def: BasinDefinition) {
  let t = terrainCache.get(def.id);
  if (!t) {
    if (def.source === 'imported') throw new Error(`MNT importé « ${def.name} » non chargé`);
    t = buildTerrain(def);
    terrainCache.set(def.id, t);
  }
  return t;
}

/** Modèle déjà en mémoire (sans calcul), ou null. */
export const peekTerrain = (id: string) => terrainCache.get(id) ?? null;

/**
 * Enregistre le modèle d'un bassin importé. Un seul MNT importé est gardé en
 * mémoire (≈ 100 Mo pour 1 million de cellules) : les autres sont libérés.
 */
export function setImportedTerrain(def: BasinDefinition, t: TerrainModel) {
  for (const [id, m] of terrainCache) if (m.source === 'imported' && id !== def.id) terrainCache.delete(id);
  terrainCache.set(def.id, t);
}

export const dropTerrain = (id: string) => terrainCache.delete(id);

/** Conversion d'un seuil de surface drainée (km²) en nombre de cellules (minimum 4). */
export const km2ToCells = (t: TerrainModel, km2: number) => Math.max(4, Math.round(km2 / t.cellAreaKm2));

export function computeReportData(report: SavedReport, liveTelemetry?: StationLive[], now = Date.now()) {
  const def = getBasinDefinition(report.basinId);
  const terrain = getTerrain(def);
  const network = computeNetwork(terrain, km2ToCells(terrain, report.streamThresholdKm2));
  const peak = peakDischarge(def, terrain, terrain.stats.compositeC, report.floodReturnPeriod);
  const hydrograph = buildHydrograph(peak.q, def.baseflowM3s, peak.tc);
  const flood = floodExtent(terrain, def, hydrograph.peak, def.baseflowM3s);
  const telemetry = liveTelemetry ?? initialTelemetry(def, terrain, now);
  return { def, terrain, network, peak, hydrograph, flood, telemetry };
}

export type ReportData = ReturnType<typeof computeReportData>;

/** Export JSON des résultats d'un rapport, avec statut des données et unités explicites. */
export function buildReportJson(report: SavedReport, data: ReportData) {
  const { def, terrain, network, peak, hydrograph, flood, telemetry } = data;
  const s = terrain.stats;
  return {
    report: {
      id: report.id,
      title: report.config.title,
      author: report.config.author,
      createdAt: report.createdAt,
      engineVersionAtCreation: report.engineVersion ?? null,
      engineVersionUsed: ENGINE_VERSION,
    },
    dataStatus: {
      summary:
        def.source === 'imported'
          ? 'Relief issu d’un MNT importé ; limite, réseau et indices calculés ; paramètres hydrologiques saisis (hypothèses) ; aucun résultat comparé à des observations.'
          : 'Bassin de démonstration entièrement synthétique : aucune valeur observée.',
      datasets: datasetCatalog(def, terrain).map((d) => ({ id: d.id, label: d.label, status: d.status, statusLabel: DATA_STATUS_LABEL[d.status], source: d.source })),
    },
    basin: {
      id: def.id,
      code: def.code,
      name: def.name,
      source: def.source ?? 'synthetic',
      georeferenced: terrain.georef !== null,
      crs: terrain.georef ? { name: terrain.georef.crsName, epsg: terrain.georef.epsg } : null,
      cellSizeM: Math.round(terrain.cellKm * 1000),
      cellSizeXYM: [Math.round(terrain.grid.dxKm * 1000 * 10) / 10, Math.round(terrain.grid.dyKm * 1000 * 10) / 10],
      possiblyTruncated: terrain.edgeContactCells > 0,
      ...(def.imported ? { importedDem: def.imported } : {}),
    },
    parameters: {
      streamThresholdKm2: report.streamThresholdKm2,
      floodReturnPeriodYears: report.floodReturnPeriod,
      montana: { a100MmPerH: def.montanaA100, b: def.montanaB },
      baseflowM3s: def.baseflowM3s,
      manningN: def.manningN,
      channelWidthM: def.channelWidthM,
    },
    morphometry: {
      areaKm2: s.areaKm2,
      areaIsInputParameter: def.source !== 'imported',
      perimeterKm: s.perimeterKm,
      graveliusKc: s.graveliusKc,
      elevationM: { min: s.minElevationM, mean: s.meanElevationM, median: s.medianElevationM, max: s.maxElevationM },
      meanSlopeDeg: s.meanSlopeDeg,
      hypsometricIntegral: s.hypsometricIntegral,
      concentrationTimeH: s.concentrationTimeH,
      mainChannelLengthKm: s.mainChannelLengthKm,
      equivalentRectangleKm: s.equivalentRectangle,
    },
    network: {
      maxOrder: network.maxOrder,
      countByOrder: network.countByOrder.slice(1),
      lengthByOrderKm: network.lengthByOrderKm.slice(1),
      drainageDensityKmPerKm2: network.drainageDensity,
      bifurcationRatio: network.bifurcationRatio,
    },
    landCover:
      def.source === 'imported'
        ? { status: 'indisponible', compositeC: s.compositeC, compositeCStatus: 'hypothese' }
        : { percent: s.landCoverPercent, km2: s.landCoverKm2, compositeC: s.compositeC, status: 'procedurale' },
    zonesKm2: def.source === 'imported' ? { status: 'indisponible' } : { ...s.zonesKm2, status: 'fictifs' },
    flood: {
      method: 'rationnelle (hors domaine de validité) + hydrogramme gamma + emprise HAND/Manning',
      rationalMethodOutOfDomain: peak.outOfDomain,
      runoffPeakM3s: hydrograph.runoffPeak,
      totalPeakM3s: hydrograph.peak,
      baseflowM3s: hydrograph.base,
      timeToPeakH: hydrograph.timeToPeakH,
      runoffVolumeHm3: hydrograph.volumeHm3,
      intensityMmPerH: peak.intensity,
      rainDepthMm: peak.rainDepthMm,
      arealReductionFactor: peak.arf,
      potentialFloodAreaKm2: flood.areaKm2,
      potentialFloodUrbanKm2: flood.urbanKm2,
      outletRiseM: flood.outletRiseM,
      exposedFictitiousAssets: terrain.pois.filter((p) => flood.floodedPois.includes(p.id)).map((p) => p.name),
    },
    stations: telemetry.map((t) => ({
      id: t.id,
      nature: 'simulee',
      dischargeM3s: t.discharge,
      gaugeHeightM: t.gaugeHeight,
      status: t.status,
    })),
  };
}
