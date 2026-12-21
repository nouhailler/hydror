/**
 * Exports : SVG/PNG de figures, GeoJSON du bassin et du réseau, CSV de télémétrie.
 */
import { BasinDefinition, StationLive } from '../types';
import { StreamNetwork, TerrainModel } from './hydro';
import { gridToLonLat } from './render';
import { DEMO_ANCHOR, ENGINE_VERSION } from '../data/provenance';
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
export function exportMetadata(def: BasinDefinition) {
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

/** Construit la FeatureCollection GeoJSON (RFC 7946, WGS 84) du bassin, du réseau et des stations. */
export function buildGeoJson(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  const toLL = (x: number, y: number) => gridToLonLat(t, DEMO_ANCHOR.lat, DEMO_ANCHOR.lon, x, y);
  const [outline] = contours().size([t.grid.w, t.grid.h]).thresholds([0.5])(Array.from(t.mask));
  const features: unknown[] = [];
  if (outline) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'bassin_versant',
        nom: def.name,
        code: def.code,
        statut: 'synthetique',
        surface_km2: Number(t.stats.areaKm2.toFixed(1)),
        perimetre_km: Number(t.stats.perimeterKm.toFixed(1)),
        kc_gravelius: Number(t.stats.graveliusKc.toFixed(2)),
        integrale_hypsometrique: Number(t.stats.hypsometricIntegral.toFixed(2)),
        maille_m: Math.round(t.cellKm * 1000),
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
      properties: { kind: 'cours_eau', ordre_strahler: chain.order, statut: 'synthetique' },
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
  return { type: 'FeatureCollection', name: `hydrosphere-${def.id}`, metadata: exportMetadata(def), features };
}

export function exportGeoJson(def: BasinDefinition, t: TerrainModel, net: StreamNetwork) {
  const geojson = buildGeoJson(def, t, net);
  downloadBlob(new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' }), `hydrosphere-${def.id}-demo.geojson`);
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
