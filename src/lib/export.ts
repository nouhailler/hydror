/**
 * Exports : SVG/PNG de figures, GeoJSON du bassin et du réseau, CSV de télémétrie.
 */
import { BasinDefinition, StationLive } from '../types';
import { StreamNetwork, TerrainModel } from './hydro';
import type { ObsSeries } from './obs/types';
import type { Gr4jSimulation } from './models/simulation';
import { GR4J_HYPOTHESES, GR4J_LIMITS } from './models/simulation';
import type { Gr4jScenario, ScenarioOutcome } from './models/scenarios';
import { gridToLonLat } from './render';
import { crsLabel, datasetCatalog, DEMO_ANCHOR, ENGINE_VERSION } from '../data/provenance';
import { webMercatorXToLon, webMercatorYToLat } from './dem/geodesy';
import { contours } from 'd3-contour';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function serializeSvg(svg: SVGSVGElement, size?: { width: number; height: number }) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  const box = svg.getBoundingClientRect();
  clone.setAttribute('width', String(size?.width ?? Math.round(box.width)));
  clone.setAttribute('height', String(size?.height ?? Math.round(box.height)));
  // Les animations CSS ne s'appliquent pas hors de la page : on retire les tirets animés
  clone.querySelectorAll('.stream-flow, animate').forEach((n) => n.remove());
  return new XMLSerializer().serializeToString(clone);
}

export function exportSvg(svg: SVGSVGElement, filename: string) {
  downloadBlob(new Blob([serializeSvg(svg)], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

/** Rasterise un SVG à la résolution demandée (dpi / 96). */
export function svgToPng(svg: SVGSVGElement, dpi = 150, background = '#050c18'): Promise<Blob> {
  const box = svg.getBoundingClientRect();
  const ratio = dpi / 96;
  const width = Math.round(box.width * ratio);
  const height = Math.round(box.height * ratio);
  const source = serializeSvg(svg, { width, height });
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas indisponible'));
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Conversion PNG impossible'))), 'image/png');
    };
    img.onerror = () => reject(new Error('Rendu SVG impossible'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  });
}

export async function exportPng(svg: SVGSVGElement, filename: string, dpi = 150, background?: string) {
  const blob = await svgToPng(svg, dpi, background);
  downloadBlob(blob, filename);
}

/** Métadonnées communes à tous les exports : statut des données et version du moteur. */
export function exportMetadata(def: BasinDefinition, t?: TerrainModel) {
  if (def.source === 'imported' && def.imported) {
    const i = def.imported;
    return {
      application: 'HydroSphere (dépôt hydror)',
      version_moteur: ENGINE_VERSION,
      bassin_id: def.id,
      bassin: def.name,
      statut_donnees: 'mnt_importe',
      mnt: {
        fichier: i.fileName,
        importe_le: i.importedAt,
        source_declaree: i.declaredSource || null,
        licence_declaree: i.declaredLicence || null,
        crs: crsLabel(def),
        epsg: i.epsg,
      },
      avertissement:
        'Relief issu du MNT importé (source et licence déclarées par l’utilisateur, non vérifiées). Limite et réseau sont calculés ; ' +
        'coefficient de ruissellement, pluie de projet, débit de base et lit mineur sont des hypothèses saisies. Aucun résultat n’est validé par des observations.',
      ...(t ? { provenance: datasetCatalog(def, t).map(({ id, label, status, source }) => ({ id, label, statut: status, source })) } : {}),
    };
  }
  return {
    application: 'HydroSphere (dépôt hydror)',
    version_moteur: ENGINE_VERSION,
    bassin_id: def.id,
    bassin: def.name,
    statut_donnees: 'synthetique',
    avertissement:
      'Bassin de démonstration entièrement synthétique (MNT procédural). Aucune valeur n’est une observation ; ' +
      'les coordonnées sont ancrées sur un point fictif (0° N, 0° E) et ne désignent aucun lieu réel.',
  };
}

/**
 * Coordonnées d'un point de la grille d'analyse d'un MNT importé : lon/lat
 * WGS 84 pour un MNT géographique ou Web Mercator, unités du CRS sinon.
 */
function importedCoords(t: TerrainModel): { toXY: (x: number, y: number) => [number, number]; wgs84: boolean } {
  const g = t.georef!;
  const raw = (x: number, y: number): [number, number] => [g.originX + x * g.pixelX, g.originY - y * g.pixelY];
  if (g.kind === 'geographic') return { toXY: (x, y) => raw(x, y).map((v) => Number(v.toFixed(7))) as [number, number], wgs84: true };
  if (g.kind === 'web-mercator')
    return {
      toXY: (x, y) => {
        const [mx, my] = raw(x, y);
        return [Number(webMercatorXToLon(mx).toFixed(7)), Number(webMercatorYToLat(my).toFixed(7))];
      },
      wgs84: true,
    };
  return { toXY: (x, y) => raw(x, y).map((v) => Number(v.toFixed(2))) as [number, number], wgs84: false };
}

/**
 * Construit la FeatureCollection GeoJSON du bassin, du réseau et des stations.
 * Bassin synthétique ou MNT géographique : RFC 7946 (WGS 84). MNT projeté :
 * coordonnées dans le CRS du fichier, déclaré par un membre « crs » (hors RFC 7946,
 * faute de bibliothèque de projection).
 */
export function buildGeoJson(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  const imported = def.source === 'imported' && t.georef !== null;
  const ic = imported ? importedCoords(t) : null;
  const toLL = ic ? ic.toXY : (x: number, y: number) => gridToLonLat(t, DEMO_ANCHOR.lat, DEMO_ANCHOR.lon, x, y);
  const status = imported ? 'calcule (MNT importe)' : 'synthetique';
  const [outline] = contours().size([t.grid.w, t.grid.h]).thresholds([0.5])(Array.from(t.mask));
  const features: unknown[] = [];
  if (outline) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'bassin_versant',
        nom: def.name,
        code: def.code,
        statut: status,
        surface_km2: Number(t.stats.areaKm2.toFixed(1)),
        perimetre_km: Number(t.stats.perimeterKm.toFixed(1)),
        kc_gravelius: Number(t.stats.graveliusKc.toFixed(2)),
        integrale_hypsometrique: Number(t.stats.hypsometricIntegral.toFixed(2)),
        maille_m: Math.round(t.cellKm * 1000),
        ...(imported ? { cellules_au_bord: t.edgeContactCells, troncature_possible: t.edgeContactCells > 0 } : {}),
      },
      geometry: {
        type: 'MultiPolygon',
        coordinates: (outline.coordinates as number[][][][]).map((poly) => poly.map((ring) => ring.map(([x, y]) => toLL(x, y)))),
      },
    });
  }
  for (const chain of net.chains) {
    features.push({
      type: 'Feature',
      properties: { kind: 'cours_eau', ordre_strahler: chain.order, statut: status },
      geometry: { type: 'LineString', coordinates: chain.points.map(([x, y]) => toLL(x, y)) },
    });
  }
  for (const st of def.stations) {
    const p = t.stations.find((s) => s.role === st.role);
    if (!p) continue;
    features.push({
      type: 'Feature',
      properties: { kind: 'station', id: st.id, nom: st.name, type: st.type, statut: 'fictive', altitude_m: Math.round(t.elev[p.cell]) },
      geometry: { type: 'Point', coordinates: toLL(p.x + 0.5, p.y + 0.5) },
    });
  }
  const out: Record<string, unknown> = { type: 'FeatureCollection', name: `hydrosphere-${def.id}`, metadata: exportMetadata(def, t), features };
  if (ic && !ic.wgs84) {
    const epsg = t.georef!.epsg;
    out.crs = { type: 'name', properties: { name: epsg !== null ? `urn:ogc:def:crs:EPSG::${epsg}` : t.georef!.crsName } };
    (out.metadata as Record<string, unknown>).note_crs =
      `Coordonnées dans le système du MNT (${t.georef!.crsName}), non en WGS 84 : fichier hors RFC 7946, lisible par les SIG qui interprètent le membre « crs ».`;
  }
  return out;
}

export function exportGeoJson(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  const geojson = buildGeoJson(def, t, net);
  downloadBlob(
    new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' }),
    `hydrosphere-${def.id}-${def.source === 'imported' ? 'mnt' : 'demo'}.geojson`,
  );
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const toCsv = (rows: (string | number)[][]) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\n');

/** CSV de télémétrie : chaque ligne porte la mention « simulee ». */
export function buildTelemetryCsv(def: BasinDefinition, telemetry: StationLive[]) {
  const rows: (string | number)[][] = [['station_id', 'station', 'horodatage_utc', 'debit_m3s', 'hauteur_m', 'nature']];
  for (const live of telemetry) {
    const st = def.stations.find((s) => s.id === live.id);
    for (const r of live.history) {
      rows.push([live.id, st?.name ?? '', new Date(r.t).toISOString(), r.discharge.toFixed(2), r.gaugeHeight.toFixed(2), 'simulee']);
    }
  }
  // Séparateur « ; » et BOM UTF-8 pour une ouverture directe dans Excel (locale française)
  return toCsv(rows);
}

export function exportTelemetryCsv(def: BasinDefinition, telemetry: StationLive[]) {
  downloadBlob(new Blob([buildTelemetryCsv(def, telemetry)], { type: 'text/csv;charset=utf-8' }), `hydrosphere-${def.id}-telemetrie-simulee.csv`);
}

/** CSV morphométrique : distingue les paramètres d'entrée des grandeurs calculées. */
export function buildMorphometryCsv(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  const s = t.stats;
  if (def.source === 'imported') {
    const c = 'calcule (MNT importe)';
    const rows: [string, string | number, string, string][] = [
      ['Surface', s.areaKm2.toFixed(2), 'km²', c + (t.edgeContactCells > 0 ? ', bassin possiblement tronque par le bord du MNT' : '')],
      ['Maille d analyse', `${Math.round(t.grid.dxKm * 1000)} x ${Math.round(t.grid.dyKm * 1000)}`, 'm', 'MNT importe (agrege)'],
      ['Périmètre', s.perimeterKm.toFixed(1), 'km', c],
      ['Indice de compacité de Gravelius (Kc)', s.graveliusKc.toFixed(2), '-', c],
      ['Altitude minimale', s.minElevationM.toFixed(0), 'm', c],
      ['Altitude maximale', s.maxElevationM.toFixed(0), 'm', c],
      ['Altitude moyenne', s.meanElevationM.toFixed(0), 'm', c],
      ['Intégrale hypsométrique', s.hypsometricIntegral.toFixed(2), '-', c],
      ['Pente moyenne', s.meanSlopeDeg.toFixed(1), '°', c + ', dependante de la maille'],
      ['Longueur du talweg principal', s.mainChannelLengthKm.toFixed(1), 'km', c],
      ['Pente du talweg principal', (s.mainChannelSlope * 100).toFixed(2), '%', c],
      ['Temps de concentration (Giandotti)', s.concentrationTimeH.toFixed(1), 'h', c],
      ['Densité de drainage', net.drainageDensity.toFixed(2), 'km/km²', c + ', dependante du seuil de reseau'],
      ['Rapport de bifurcation moyen', net.bifurcationRatio.toFixed(2), '-', c],
      ['Ordre de Strahler maximal', net.maxOrder, '-', c],
      ['Coefficient de ruissellement', s.compositeC.toFixed(2), '-', 'hypothese saisie par l utilisateur'],
    ];
    return toCsv([['parametre', 'valeur', 'unite', 'origine'], ...rows]);
  }
  const calc = 'calcule (MNT synthetique)';
  const rows: [string, string | number, string, string][] = [
    ['Surface', s.areaKm2.toFixed(1), 'km²', 'parametre impose (fixe la taille de maille)'],
    ['Taille de maille', Math.round(t.cellKm * 1000), 'm', 'deduite de la surface'],
    ['Périmètre', s.perimeterKm.toFixed(1), 'km', calc],
    ['Indice de compacité de Gravelius (Kc)', s.graveliusKc.toFixed(2), '-', calc],
    ['Altitude minimale', s.minElevationM.toFixed(0), 'm', 'parametre impose'],
    ['Altitude maximale', s.maxElevationM.toFixed(0), 'm', 'parametre impose'],
    ['Altitude moyenne', s.meanElevationM.toFixed(0), 'm', calc],
    ['Intégrale hypsométrique', s.hypsometricIntegral.toFixed(2), '-', calc],
    ['Pente moyenne', s.meanSlopeDeg.toFixed(1), '°', calc + ', dependante de la maille'],
    ['Longueur du talweg principal', s.mainChannelLengthKm.toFixed(1), 'km', calc],
    ['Pente du talweg principal', (s.mainChannelSlope * 100).toFixed(2), '%', calc],
    ['Temps de concentration (Giandotti)', s.concentrationTimeH.toFixed(1), 'h', calc],
    ['Densité de drainage', net.drainageDensity.toFixed(2), 'km/km²', calc + ', dependante du seuil de reseau'],
    ['Rapport de bifurcation moyen', net.bifurcationRatio.toFixed(2), '-', calc],
    ['Ordre de Strahler maximal', net.maxOrder, '-', calc],
    ['Coefficient de ruissellement composite', s.compositeC.toFixed(2), '-', 'calcule (occupation du sol procedurale)'],
  ];
  return toCsv([['parametre', 'valeur', 'unite', 'origine'], ...rows]);
}

export function exportMorphometryCsv(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  downloadBlob(new Blob([buildMorphometryCsv(def, t, net)], { type: 'text/csv;charset=utf-8' }), `hydrosphere-${def.id}-morphometrie.csv`);
}

// ---------------------------------------------------------------------------
// Chroniques observées (V5.2) : une ligne par jour, statut par observation
// ---------------------------------------------------------------------------
const obsSlug = (s: ObsSeries) => `${s.provider}-${s.stationId}-${s.start}_${s.end}`.replace(/[^a-zA-Z0-9_.-]/g, '_');

export function buildObsSeriesCsv(s: ObsSeries) {
  const head: (string | number)[][] = [
    ['# station', `${s.stationName} (${s.stationId})`],
    ['# source', s.provenance.source],
    ['# licence', s.provenance.licence],
    ['# recupere_le', s.provenance.retrievedAt],
    ['# unite_source', `${s.provenance.sourceUnit} (×${s.provenance.toM3s} → m3/s)`],
    ...s.provenance.processing.map((p) => ['# traitement', p]),
    ...s.provenance.requests.map((r) => ['# requete', r]),
    ['date', 'debit_m3s', 'statut', 'validation', 'qualite_producteur'],
  ];
  const rows = s.points.map((p) => [p.date, p.q === null ? '' : Number(p.q.toPrecision(6)), p.q === null ? 'lacune' : (p.status ?? ''), p.validation ?? '', p.quality ?? '']);
  return toCsv([...head, ...rows]);
}

export function exportObsSeriesCsv(s: ObsSeries) {
  downloadBlob(new Blob([buildObsSeriesCsv(s)], { type: 'text/csv;charset=utf-8' }), `hydror-debits-${obsSlug(s)}.csv`);
}

export function exportObsSeriesJson(s: ObsSeries) {
  const doc = { format: 'hydror-serie-observee', version: 1, engineVersion: ENGINE_VERSION, ...s };
  downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), `hydror-debits-${obsSlug(s)}.json`);
}

// ---------------------------------------------------------------------------
// Simulation GR4J (V5.3)
// ---------------------------------------------------------------------------
const simSlug = (b: BasinDefinition, s: Gr4jSimulation) => `${b.id}-gr4j-${s.config.start}_${s.config.end}`.replace(/[^a-zA-Z0-9_.-]/g, '_');
const FORCING_LABEL = { importee: 'importé par l’utilisateur', synthetique: 'synthétique (démonstration, aucune observation)' } as const;

export function buildGr4jCsv(b: BasinDefinition, s: Gr4jSimulation) {
  const x = s.config.params;
  const sn = s.snow;
  const head: (string | number)[][] = [
    ['# modele', sn ? 'CemaNeige (Valéry et al., 2014) + GR4J (Perrin, Michel et Andréassian, 2003) — résultat calculé' : 'GR4J (Perrin, Michel et Andréassian, 2003) — résultat calculé'],
    ['# bassin', `${b.name} (${b.id})`],
    ['# surface_km2', Number(s.config.areaKm2.toPrecision(6))],
    ['# parametres', `X1=${x.x1} mm ; X2=${x.x2} mm/j ; X3=${x.x3} mm ; X4=${x.x4} j`],
    ...(sn
      ? [
          ['# neige', `CNX1=${sn.params.cnx1} ; CNX2=${sn.params.cnx2} mm/°C/j ; ${sn.nLayers} bande(s) à ${sn.zLayers.map((z) => Math.round(z)).join(', ')} m ; données à ${Math.round(sn.zInputs)} m ; neige tombée moyenne annuelle ${Number(sn.meanAnSolidPrecip.toPrecision(4))} mm`],
          ['# neige_etat_initial', 'manteau vide au début de la mise en route'],
        ]
      : []),
    ['# etat_initial', `S/X1=${s.config.s0Ratio} ; R/X3=${s.config.r0Ratio} ; mise en route ${s.warmupUsed} j`],
    ['# forcage', `${s.forcing.name} — ${FORCING_LABEL[s.forcing.source]} ; ETP ${s.forcing.petMethod === 'oudin' ? 'calculée (Oudin)' : 'importée'}`],
    ...s.forcing.notes.map((n) => ['# forcage_note', n]),
    ['# calcule_le', s.computedAt],
    ['# moteur', ENGINE_VERSION],
    ...s.warnings.map((w) => ['# avertissement', w]),
    ['# limite', 'Ne convient ni à une étude réglementaire, ni à l’alerte de crue, ni à une décision de sécurité.'],
    sn
      ? ['date', 'precipitation_mm', 'etp_mm', 'debit_simule_mm', 'debit_simule_m3s', 'neige_tombee_mm', 'fonte_mm', 'stock_neige_mm']
      : ['date', 'pluie_mm', 'etp_mm', 'debit_simule_mm', 'debit_simule_m3s'],
  ];
  const r6 = (v: number) => Number(v.toPrecision(6));
  const rows = s.dates.map((d, i) => {
    const base = [d, r6(s.p[i]), r6(s.e[i]), r6(s.qMm[i]), r6(s.qM3s[i])];
    return sn ? [...base, r6(sn.psol[i]), r6(sn.melt[i]), r6(sn.snowPack[i])] : base;
  });
  return toCsv([...head, ...rows]);
}

export function exportGr4jCsv(b: BasinDefinition, s: Gr4jSimulation) {
  downloadBlob(new Blob([buildGr4jCsv(b, s)], { type: 'text/csv;charset=utf-8' }), `hydror-${simSlug(b, s)}.csv`);
}

export function exportGr4jJson(b: BasinDefinition, s: Gr4jSimulation) {
  const doc = {
    format: 'hydror-simulation-gr4j',
    version: 1,
    engineVersion: ENGINE_VERSION,
    statut: 'calculee',
    basin: { id: b.id, name: b.name, source: b.source ?? 'synthetic' },
    hypotheses: GR4J_HYPOTHESES,
    limits: GR4J_LIMITS,
    ...s,
  };
  downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), `hydror-${simSlug(b, s)}.json`);
}

// ---------------------------------------------------------------------------
// Comparaison observé / simulé (V5.4)
// ---------------------------------------------------------------------------
export interface ComparisonExport {
  station: { provider: string; id: string; name: string };
  observedProvenance: ObsSeries['provenance'];
  pairs: { dates: string[]; obs: number[]; sim: number[]; days: number; missingObs: number; coverage: number };
  metrics: { ok: boolean; reason?: string; metrics?: Record<string, number> };
  benchmarkNse: number | null;
}

export function buildComparisonCsv(b: BasinDefinition, s: Gr4jSimulation, c: ComparisonExport) {
  const x = s.config.params;
  const m = c.metrics.ok && c.metrics.metrics ? c.metrics.metrics : null;
  const r4 = (v: number) => Number(v.toPrecision(4));
  const head: (string | number)[][] = [
    ['# comparaison', `Débit observé (${c.station.provider} ${c.station.id} ${c.station.name}) / débit simulé ${s.model} (calculé)`],
    ['# bassin', `${b.name} (${b.id}) ; surface de conversion ${Number(s.config.areaKm2.toPrecision(6))} km²`],
    ['# parametres', `X1=${x.x1} ; X2=${x.x2} ; X3=${x.x3} ; X4=${x.x4}${s.snow ? ` ; CNX1=${s.snow.params.cnx1} ; CNX2=${s.snow.params.cnx2} ; ${s.snow.nLayers} bande(s)` : ''}`],
    ['# periode', `${s.config.start} → ${s.config.end} ; ${c.pairs.dates.length} jours appariés sur ${c.pairs.days} (${(c.pairs.coverage * 100).toFixed(1)} %)`],
    ['# observations', `${c.observedProvenance.source} ; licence ${c.observedProvenance.licence} ; récupérées le ${c.observedProvenance.retrievedAt}`],
    ['# forcage', `${s.forcing.name} (${s.forcing.source})`],
    ...(m
      ? [
          ['# indicateurs', `NSE=${r4(m.nse)} ; KGE=${r4(m.kge)} (r=${r4(m.r)}, alpha=${r4(m.alpha)}, beta=${r4(m.beta)}) ; RMSE=${r4(m.rmse)} m3/s ; MAE=${r4(m.mae)} m3/s ; biais=${r4(m.bias)} m3/s ; PBIAS=${r4(m.pbias)} % (>0 = surestimation)`],
          ['# reference', `NSE du régime moyen observé sur la même période : ${c.benchmarkNse === null ? '—' : r4(c.benchmarkNse)}`],
        ]
      : [['# indicateurs', `non calculés : ${c.metrics.reason}`]]),
    ['# limite', 'Indicateurs descriptifs de la période ; ils ne valident pas le modèle hors de cette période ni pour d’autres usages.'],
    ['date', 'debit_observe_m3s', 'debit_simule_m3s', 'ecart_m3s'],
  ];
  const r6 = (v: number) => Number(v.toPrecision(6));
  const rows = c.pairs.dates.map((d, i) => [d, r6(c.pairs.obs[i]), r6(c.pairs.sim[i]), r6(c.pairs.sim[i] - c.pairs.obs[i])]);
  return toCsv([...head, ...rows]);
}

export function exportComparisonCsv(b: BasinDefinition, s: Gr4jSimulation, c: ComparisonExport) {
  downloadBlob(new Blob([buildComparisonCsv(b, s, c)], { type: 'text/csv;charset=utf-8' }), `hydror-${simSlug(b, s)}-comparaison-${c.station.id}.csv`);
}

export function exportComparisonJson(b: BasinDefinition, s: Gr4jSimulation, c: ComparisonExport) {
  const doc = {
    format: 'hydror-comparaison',
    version: 1,
    engineVersion: ENGINE_VERSION,
    basin: { id: b.id, name: b.name },
    simulation: { model: s.model, statut: 'calculee', config: s.config, warmupUsed: s.warmupUsed, forcing: s.forcing, computedAt: s.computedAt },
    observation: { statut: 'reelle', station: c.station, provenance: c.observedProvenance },
    ...c,
  };
  downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), `hydror-${simSlug(b, s)}-comparaison-${c.station.id}.json`);
}

// ---------------------------------------------------------------------------
// Scénarios GR4J (V5.6)
// ---------------------------------------------------------------------------
const scenSlug = (b: BasinDefinition) => `${b.id}-gr4j-scenarios-${new Date().toISOString().slice(0, 10)}`.replace(/[^a-zA-Z0-9_.-]/g, '_');
const inputsLabel = (s: Gr4jScenario) =>
  s.inputs.pFactor === 1 && s.inputs.eFactor === 1 ? 'données telles quelles' : `hypothèse : pluie × ${s.inputs.pFactor} ; ETP × ${s.inputs.eFactor}`;

/** Débits simulés des scénarios comparés, alignés par date (vide hors de la période d'un scénario). */
export function buildScenariosCsv(b: BasinDefinition, outcomes: ScenarioOutcome[], obs?: { label: string; byDate: Map<string, number> } | null) {
  const ok = outcomes.filter((o) => o.simulation);
  const head: (string | number)[][] = [
    ['# scenarios', `Comparaison de scénarios GR4J — résultats calculés (${b.name}, ${b.id})`],
    ...outcomes.map((o, i) => {
      const c = o.scenario.config;
      const x = c.params;
      const sn = c.snow ? ` CNX1=${c.snow.params.cnx1} CNX2=${c.snow.params.cnx2} (${c.snow.hypso ? (c.snow.nLayers ?? 5) : 1} bande(s))` : '';
      return [
        `# scenario_${i + 1}`,
        `${o.scenario.name} ; X1=${x.x1} X2=${x.x2} X3=${x.x3} X4=${x.x4}${sn} ; ${c.start} → ${c.end} ; surface ${Number(c.areaKm2.toPrecision(6))} km² ; ${inputsLabel(o.scenario)} ; forçage ${o.scenario.forcing.name}` +
          (o.error ? ` ; NON CALCULÉ : ${o.error}` : ''),
      ];
    }),
    ...(obs ? [['# observation', obs.label]] : []),
    ['# moteur', ENGINE_VERSION],
    ['# limite', 'Les facteurs pluie / ETP sont des hypothèses de l’utilisateur, ni des projections climatiques ni des probabilités.'],
    ['date', ...ok.map((o) => `scenario_${outcomes.indexOf(o) + 1}_m3s`), ...(obs ? ['debit_observe_m3s'] : [])],
  ];
  const dates = [...new Set(ok.flatMap((o) => o.simulation!.dates))].sort();
  const maps = ok.map((o) => new Map(o.simulation!.dates.map((d, i) => [d, o.simulation!.qM3s[i]])));
  const r6 = (v: number | undefined) => (v === undefined ? '' : Number(v.toPrecision(6)));
  const rows = dates.map((d) => [d, ...maps.map((m) => r6(m.get(d))), ...(obs ? [r6(obs.byDate.get(d))] : [])]);
  return toCsv([...head, ...rows]);
}

export function exportScenariosCsv(b: BasinDefinition, outcomes: ScenarioOutcome[], obs?: { label: string; byDate: Map<string, number> } | null) {
  downloadBlob(new Blob([buildScenariosCsv(b, outcomes, obs)], { type: 'text/csv;charset=utf-8' }), `hydror-${scenSlug(b)}.csv`);
}

/** Définitions de tous les scénarios du bassin et résumé de ceux qui sont comparés. */
export function buildScenariosJson(b: BasinDefinition, scenarios: Gr4jScenario[], outcomes: ScenarioOutcome[]) {
  return {
    format: 'hydror-scenarios-gr4j',
    version: 1,
    engineVersion: ENGINE_VERSION,
    basin: { id: b.id, name: b.name, source: b.source ?? 'synthetic' },
    note: 'Définitions de scénarios (paramètres, période, hypothèses d’entrée). Les résultats sont calculés ; les facteurs pluie / ETP différents de 1 sont des hypothèses.',
    scenarios: scenarios.map((s) => ({ ...s, statutEntrees: s.inputs.pFactor === 1 && s.inputs.eFactor === 1 ? 'donnees' : 'hypothese' })),
    compared: outcomes.map((o) => ({
      id: o.scenario.id,
      name: o.scenario.name,
      statut: o.simulation ? 'calculee' : 'indisponible',
      error: o.error,
      peak: o.simulation?.peak ?? null,
      volumeHm3: o.simulation?.volumeHm3 ?? null,
      runoffMm: o.simulation?.runoffMm ?? null,
      meanQM3s: o.simulation?.meanQM3s ?? null,
      kge: o.kge,
      nse: o.nse,
      pbias: o.pbias,
      metricsReason: o.metricsReason,
      warnings: o.simulation?.warnings ?? [],
    })),
  };
}

export function exportScenariosJson(b: BasinDefinition, scenarios: Gr4jScenario[], outcomes: ScenarioOutcome[]) {
  downloadBlob(new Blob([JSON.stringify(buildScenariosJson(b, scenarios, outcomes), null, 2)], { type: 'application/json' }), `hydror-${scenSlug(b)}.json`);
}
