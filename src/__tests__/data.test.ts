/**
 * Télémétrie simulée, exports, persistance et qualification des données.
 * Lancés avec TZ=UTC (script npm test) : le cycle journalier utilise l'heure locale.
 */
import { describe, expect, it } from 'vitest';
import { BASINS } from '../data/basins';
import { buildTerrain, computeNetwork } from '../lib/hydro';
import { advanceTelemetry, HISTORY_POINTS, initialTelemetry, simulatedDischarge, STEP_MS } from '../state/telemetry';
import { buildGeoJson, buildMorphometryCsv, buildTelemetryCsv } from '../lib/export';
import { datasetCatalog, DEMO_ANCHOR, ENGINE_VERSION, gridToLocalKm } from '../data/provenance';
import { sanitizeLayers, sanitizeReports, sanitizeThreshold, DEFAULT_LAYERS, STREAM_THRESHOLD_RANGE } from '../state/AppState';
import { buildReportJson, computeReportData } from '../lib/reportData';

const def = BASINS[0];
const t = buildTerrain(def);
const NOW = Date.UTC(2026, 5, 15, 12, 7, 0);

describe('Données de démonstration (pas d’identifiants réels)', () => {
  const text = JSON.stringify(BASINS);
  it("ne contient ni code Natura 2000 (FR…), ni identifiant USGS/HUC/SNOTEL, ni coordonnées réelles", () => {
    expect(text).not.toMatch(/FR\d{7}/);
    // (« snotel » subsiste comme clé interne de type de station, pas comme identifiant)
    expect(text).not.toMatch(/USGS|HUC|SNOTEL|Idaho|Clearwater|Lochsa|3DEP|EPSG/);
    for (const b of BASINS) {
      expect(b).not.toHaveProperty('centerLat');
      expect(b).not.toHaveProperty('hucCode');
    }
  });
  it('tous les zonages et stations sont déclarés fictifs ou simulés', () => {
    for (const b of BASINS) {
      for (const z of b.zones) expect(z.status).toBe('Fictif');
      for (const s of b.stations) expect(s.name).toMatch(/simulé/i);
      expect(b.description).toMatch(/synthétique/i);
    }
  });
});

describe('Catalogue de provenance', () => {
  const cat = datasetCatalog(def, t);
  it('aucun jeu de données n’est déclaré « réel » ou « importé »', () => {
    expect(cat.length).toBeGreaterThanOrEqual(8);
    for (const d of cat) expect(['synthetique', 'procedurale', 'indisponible', 'non_verifiee']).toContain(d.status);
  });
  it('chaque jeu porte source, unité, CRS et transformations', () => {
    for (const d of cat) {
      expect(d.source.length).toBeGreaterThan(0);
      expect(d.unit.length).toBeGreaterThan(0);
      expect(d.crs.length).toBeGreaterThan(0);
      expect(Array.isArray(d.transformations)).toBe(true);
    }
    expect(cat.find((d) => d.id === 'telemetry')?.status).toBe('synthetique');
    expect(cat.find((d) => d.id === 'soils')?.status).toBe('indisponible');
  });
  it('repère local : (0, GRID) ⇒ origine (0 km, 0 km)', () => {
    expect(gridToLocalKm(t, 0, 144)).toEqual([0, 0]);
    const [x, y] = gridToLocalKm(t, 10, 0);
    expect(x).toBeCloseTo(10 * t.cellKm, 10);
    expect(y).toBeCloseTo(144 * t.cellKm, 10);
  });
});

describe('Télémétrie simulée', () => {
  it('est déterministe : même station et même horodatage ⇒ même débit', () => {
    expect(simulatedDischarge(def, 'outlet', 30, NOW, 0)).toBe(simulatedDischarge(def, 'outlet', 30, NOW, 0));
    const a = initialTelemetry(def, t, NOW);
    const b = initialTelemetry(def, t, NOW);
    expect(a.map((s) => s.history.map((r) => r.discharge))).toEqual(b.map((s) => s.history.map((r) => r.discharge)));
  });

  it('reste dans ±(amplitude de fonte + 2 %) autour du débit de référence', () => {
    for (let h = 0; h < 48; h++) {
      const q = simulatedDischarge(def, 'headwater', 10, NOW + h * 3600e3, 2);
      expect(q).toBeGreaterThan(10 * (1 - 0.32 - 0.02) - 1e-9);
      expect(q).toBeLessThan(10 * (1 + 0.32 + 0.02) + 1e-9);
    }
  });

  it('historique de 24 h au pas de 15 min, valeurs positives', () => {
    for (const s of initialTelemetry(def, t, NOW)) {
      expect(s.history).toHaveLength(HISTORY_POINTS);
      for (let k = 1; k < s.history.length; k++) expect(s.history[k].t - s.history[k - 1].t).toBe(STEP_MS);
      for (const r of s.history) {
        expect(r.discharge).toBeGreaterThan(0);
        expect(r.gaugeHeight).toBeGreaterThan(0);
      }
    }
  });

  it('rattrape les pas manqués : après 5 h, l’historique reste continu et identique à un calcul direct', () => {
    const start = initialTelemetry(def, t, NOW);
    const later = NOW + 5 * 3600e3;
    const adv = advanceTelemetry(def, t, start, later);
    const fresh = initialTelemetry(def, t, later);
    for (let k = 0; k < adv.length; k++) {
      const h = adv[k].history;
      expect(h).toHaveLength(HISTORY_POINTS);
      for (let p = 1; p < h.length; p++) expect(h[p].t - h[p - 1].t).toBe(STEP_MS);
      expect(h.map((r) => r.t)).toEqual(fresh[k].history.map((r) => r.t));
      expect(h.map((r) => r.discharge)).toEqual(fresh[k].history.map((r) => r.discharge));
    }
  });
});

describe('Exports', () => {
  const net = computeNetwork(t, 20);
  it('GeoJSON : FeatureCollection valide, ancrée sur le point fictif, avec métadonnées de statut', () => {
    const g = buildGeoJson(def, t, net) as { type: string; metadata: Record<string, unknown>; features: { geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> }[] };
    expect(g.type).toBe('FeatureCollection');
    expect(g.metadata.statut_donnees).toBe('synthetique');
    expect(g.metadata.version_moteur).toBe(ENGINE_VERSION);
    const kinds = new Set(g.features.map((f) => f.properties.kind));
    expect(kinds).toEqual(new Set(['bassin_versant', 'cours_eau', 'station']));
    const flat = JSON.stringify(g.features.map((f) => f.geometry.coordinates)).match(/-?\d+\.?\d*(e-?\d+)?/g)!.map(Number);
    for (const v of flat) expect(Math.abs(v)).toBeLessThan(5); // à quelques degrés de (0, 0)
    expect(DEMO_ANCHOR).toEqual({ lat: 0, lon: 0 });
    for (const f of g.features) expect(['synthetique', 'fictive']).toContain(f.properties.statut);
  });

  it('CSV télémétrie : en-tête, séparateur « ; », nature « simulee » sur chaque ligne', () => {
    const csv = buildTelemetryCsv(def, initialTelemetry(def, t, NOW));
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\n');
    expect(lines[0]).toBe('station_id;station;horodatage_utc;debit_m3s;hauteur_m;nature');
    expect(lines).toHaveLength(1 + 3 * HISTORY_POINTS);
    for (const l of lines.slice(1)) expect(l.endsWith(';simulee')).toBe(true);
  });

  it('CSV morphométrie : la surface est signalée comme paramètre imposé', () => {
    const csv = buildMorphometryCsv(def, t, net);
    expect(csv).toMatch(/parametre impose/);
  });

  it('JSON du rapport : non géoréférencé, statut des données et méthode explicites', () => {
    const report = { id: 'r1', basinId: def.id, createdAt: new Date(NOW).toISOString(), config: { title: 'x' } as never, streamThresholdKm2: 8, floodReturnPeriod: 100 };
    const data = computeReportData(report, undefined, NOW);
    const json = buildReportJson(report, data) as Record<string, any>;
    expect(json.basin.georeferenced).toBe(false);
    expect(json.dataStatus.datasets.length).toBeGreaterThan(0);
    expect(json.flood.rationalMethodOutOfDomain).toBe(true);
    expect(data.hydrograph.peak).toBeCloseTo(data.peak.q + def.baseflowM3s, 8);
  });
});

describe('Persistance (validation des données relues)', () => {
  it('couches : valeurs inconnues remplacées par les valeurs par défaut', () => {
    expect(sanitizeLayers(null)).toEqual(DEFAULT_LAYERS);
    expect(sanitizeLayers({ base: 'satellite', flood: 'oui', zones: true })).toEqual({ ...DEFAULT_LAYERS, zones: true });
  });
  it('seuil : borné et remplacé si invalide', () => {
    expect(sanitizeThreshold('abc')).toBe(STREAM_THRESHOLD_RANGE.default);
    expect(sanitizeThreshold(1e6)).toBe(STREAM_THRESHOLD_RANGE.max);
    expect(sanitizeThreshold(-3)).toBe(STREAM_THRESHOLD_RANGE.min);
    expect(sanitizeThreshold(12)).toBe(12);
  });
  it('rapports : entrées corrompues ou bassin inconnu écartés, configuration complétée', () => {
    const ok = { id: 'a', basinId: def.id, createdAt: '2026-01-01T00:00:00Z', config: { title: 'T' }, streamThresholdKm2: 8, floodReturnPeriod: 30 };
    const out = sanitizeReports([ok, { ...ok, basinId: 'inconnu' }, { ...ok, floodReturnPeriod: 50 }, null, 'x', { ...ok, createdAt: 'pas une date' }]);
    expect(out).toHaveLength(1);
    expect(out[0].config.includeStations).toBeDefined();
    expect(sanitizeReports({})).toEqual([]);
  });
});
