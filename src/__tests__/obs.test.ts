/**
 * Connecteurs Hub'Eau et USGS : analyse de réponses réelles (fixtures),
 * choix de série, conversions d'unités, lacunes, pagination et erreurs.
 * Le réseau n'est pas utilisé : `fetch` est simulé.
 */
import { describe, expect, it } from 'vitest';
import { buildDaily, gaps } from '../lib/obs/daily';
import { getJson, ObsError, type FetchLike } from '../lib/obs/http';
import { fetchHubeauDaily, hubeauPoints, parseHubeauSites, searchHubeau, selectHubeauSeries, type HubObsElab } from '../lib/obs/hubeau';
import { FT3S_TO_M3S, fetchUsgsDaily, parseUsgsStations, SQMI_TO_KM2, usgsPoints } from '../lib/obs/usgs';
import referentiel from './fixtures/obs/hubeau_referentiel.json';
import obsSite from './fixtures/obs/hubeau_obs_elab_site.json';
import obs3 from './fixtures/obs/hubeau_obs_elab_3series.json';
import usgsStations from './fixtures/obs/usgs_stations.json';
import usgsDaily from './fixtures/obs/usgs_daily.json';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** fetch simulé : répond selon le préfixe de l'URL et journalise les appels. */
function mockFetch(routes: [string | RegExp, (url: string) => Response][]) {
  const calls: string[] = [];
  const f: FetchLike = async (url) => {
    calls.push(url);
    for (const [k, h] of routes) if (typeof k === 'string' ? url.includes(k) : k.test(url)) return h(url);
    throw new TypeError('route inconnue ' + url);
  };
  return { f, calls };
}

describe('Hub’Eau — référentiel', () => {
  it('sites de l’emprise : sites ponctuels écartés, surface et état de service repris', () => {
    const st = parseHubeauSites(referentiel.sites.data as never, referentiel.stations.data as never);
    expect(st.map((s) => s.id)).toEqual(['V5014010', 'V5014030', 'V5015210']);
    const vogue = st[0];
    expect(vogue.name).toBe("L'Ardèche à Vogüé");
    expect(vogue.areaKm2).toBe(623);
    expect(vogue.active).toBe(true); // V501401001 en service, V501401002 fermée
    expect(vogue.lon).toBeCloseTo(4.40978, 4);
    expect(vogue.seriesRef).toBe('V5014010');
  });

  it('recherche : deux requêtes (sites, stations) avec l’emprise en WGS 84', async () => {
    const { f, calls } = mockFetch([
      ['/referentiel/sites', () => json(referentiel.sites)],
      ['/referentiel/stations', () => json(referentiel.stations)],
    ]);
    const r = await searchHubeau({ west: 4.3, south: 44.5, east: 4.5, north: 44.7 }, { fetchImpl: f });
    expect(r.stations).toHaveLength(3);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('bbox=4.30000,44.50000,4.50000,44.70000');
  });
});

describe('Hub’Eau — débits journaliers', () => {
  it('la série du site est retenue, celles des stations écartées (réponse réelle mêlant les deux)', () => {
    const sel = selectHubeauSeries(obsSite.page.data as HubObsElab[]);
    expect(sel.rows).toHaveLength(5);
    expect(sel.rows.every((r) => r.code_station === null)).toBe(true);
    expect(sel.note).toContain('V501401001');
  });

  it('séries contradictoires (V501401002 ≈ 10 × le site) : jamais additionnées ni mêlées', () => {
    const sel = selectHubeauSeries(obs3.rows as HubObsElab[]);
    const pts = hubeauPoints(sel.rows);
    expect(pts.map((p) => p.date)).toEqual(['1990-01-01', '1990-01-02', '1990-01-03']);
    expect(pts[0].q).toBeCloseTo(11.303, 6); // 11 303 l/s → m³/s, et non 109,7
    expect(sel.note).toMatch(/V501401001.*V501401002|V501401002.*V501401001/);
  });

  it('sans série de site : station demandée, sinon la plus fournie', () => {
    const rows = (obs3.rows as HubObsElab[]).filter((r) => r.code_station !== null);
    const auto = selectHubeauSeries(rows);
    expect(new Set(auto.rows.map((r) => r.code_station)).size).toBe(1); // jamais deux stations mêlées
    expect(auto.note).toContain('Pas de série au niveau du site');
    const pick2 = selectHubeauSeries(rows, 'V501401002');
    expect(pick2.rows.every((r) => r.code_station === 'V501401002')).toBe(true);
    expect(selectHubeauSeries([]).rows).toHaveLength(0);
  });

  it('statuts par observation : validation et méthode du producteur', () => {
    const base = { code_site: 'X', code_station: null, date_obs_elab: '2020-01-01', resultat_obs_elab: 1000 };
    const p = hubeauPoints([
      { ...base, code_statut: 16, libelle_statut: 'Donnée validée', libelle_methode: 'Expertisée', libelle_qualification: 'Bonne' },
      { ...base, code_statut: 12, libelle_statut: 'Donnée pré-validée', libelle_methode: 'Reconstituée' },
      { ...base, code_statut: 4, libelle_statut: 'Donnée brute', libelle_methode: 'Calculée' },
      { ...base, resultat_obs_elab: null },
    ]);
    expect(p.map((x) => [x.status, x.validation])).toEqual([
      ['reelle', 'validee'],
      ['reconstituee', 'provisoire'],
      ['calculee', 'brute'],
      ['reelle', 'brute'],
    ]);
    expect(p[0].quality).toBe('Donnée validée · Bonne · Expertisée');
    expect(p[0].q).toBe(1);
    expect(p[3].q).toBeNull();
  });

  it('téléchargement : conversion l/s → m³/s, lacunes explicites, provenance complète', async () => {
    const { f, calls } = mockFetch([['/obs_elab', () => json({ ...obsSite.page, next: null }, 206)]]);
    const s = await fetchHubeauDaily({ id: 'V5014010', name: "L'Ardèche à Vogüé", seriesRef: 'V5014010' }, '2024-01-01', '2024-01-07', { fetchImpl: f });
    expect(calls[0]).toContain('code_entite=V5014010');
    expect(calls[0]).toContain('grandeur_hydro_elab=QmnJ');
    expect(s.points).toHaveLength(7);
    expect(s.points[0].q).toBeCloseTo(9.746, 6);
    expect(s.points[5].q).toBeNull();
    expect(s.counts).toMatchObject({ days: 7, values: 5, missing: 2 });
    expect(s.provenance.sourceUnit).toBe('l/s');
    expect(s.provenance.toM3s).toBe(0.001);
    expect(s.provenance.requests).toEqual(calls);
    expect(s.provenance.processing.join(' ')).toContain('Série du site retenue');
    expect(s.provenance.licence).toContain('Etalab');
  });

  it('pagination par curseur : arrêt sur le nombre annoncé malgré un lien next sur la dernière page', async () => {
    const rows = obsSite.page.data;
    const { f, calls } = mockFetch([
      [/cursor=B/, () => json({ count: 10, next: 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?cursor=C', data: rows.slice(6) }, 206)],
      ['/obs_elab', () => json({ count: 10, next: 'https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?cursor=B', data: rows.slice(0, 6) }, 206)],
    ]);
    const s = await fetchHubeauDaily({ id: 'V5014010', name: 'V', seriesRef: 'V5014010' }, '2024-01-01', '2024-01-05', { fetchImpl: f });
    expect(calls).toHaveLength(2);
    expect(s.counts.values).toBe(5);
  });
});

describe('USGS — OGC API', () => {
  it('stations : surface drainée convertie de mi² en km², période et série retenue', () => {
    const st = parseUsgsStations(usgsStations.series.features as never, usgsStations.locations.features as never);
    expect(st).toHaveLength(5);
    const selway = st.find((s) => s.id === 'USGS-13336000')!;
    expect(selway.name).toBe('SELWAY RIVER AB MEADOW CREEK NR LOWELL ID');
    expect(selway.areaKm2).toBeCloseTo(1551 * SQMI_TO_KM2, 6);
    expect(selway.areaKm2).toBeCloseTo(4017.03, 1);
    expect(selway.period).toEqual({ begin: '1944-10-01', end: '1949-10-05' });
    expect(selway.active).toBe(false);
    expect(st.find((s) => s.id === 'USGS-13336200')?.areaKm2 ?? null).toBeNull();
  });

  it('plusieurs séries au même point : la série « Primary » est retenue', () => {
    const f0 = usgsStations.series.features[0];
    const second = { ...f0, id: 'autre', properties: { ...f0.properties, primary: null, end: '2030-01-01T00:00:00+00:00' } };
    const st = parseUsgsStations([second, f0] as never, usgsStations.locations.features as never);
    const s = st.find((x) => x.id === f0.properties.monitoring_location_id)!;
    expect(s.seriesRef).toBe(f0.id);
    expect(s.notes[0]).toContain('2 séries');
  });

  it('valeurs : chaînes converties, ft³/s → m³/s, ESTIMATED → reconstituée, Provisional → provisoire', () => {
    const p = usgsPoints(usgsDaily.features.map((f) => f.properties) as never);
    expect(p[0]).toMatchObject({ date: '2015-01-02', status: 'reconstituee', validation: 'validee' });
    expect(p[0].q).toBeCloseTo(1300 * FT3S_TO_M3S, 9);
    expect(p[0].quality).toBe('Approved · ESTIMATED');
    expect(p[5]).toMatchObject({ date: '2015-01-07', status: 'reelle' });
    expect(p[10].validation).toBe('provisoire');
  });

  it('unité inattendue : erreur explicite plutôt qu’une conversion fausse', () => {
    expect(() => usgsPoints([{ time: '2020-01-01', value: '3', unit_of_measure: 'm^3/s' }])).toThrow(/Unité USGS inattendue/);
  });

  it('téléchargement paginé (lien next) avec série identifiée par time_series_id', async () => {
    const feats = usgsDaily.features.slice(0, 10);
    const { f, calls } = mockFetch([
      [/offset=6/, () => json({ features: feats.slice(6), links: [] })],
      ['/daily/items', () => json({ features: feats.slice(0, 6), links: [{ rel: 'next', href: 'https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily/items?offset=6' }] })],
    ]);
    const s = await fetchUsgsDaily({ id: 'USGS-13337000', name: 'LOCHSA', seriesRef: '8eb87637d31b482aacba65daa19f6161' }, '2015-01-01', '2015-01-11', { fetchImpl: f });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('time_series_id=8eb87637d31b482aacba65daa19f6161');
    expect(calls[0]).toContain('time=2015-01-01/2015-01-11');
    expect(s.counts).toMatchObject({ days: 11, values: 10, missing: 1, reconstituee: 5 });
    expect(s.points[0].q).toBeNull(); // 2015-01-01 absent de la réponse
    expect(s.provenance.sourceUnit).toBe('ft³/s');
  });

  it('le lien next qui perd « properties » est complété', async () => {
    const { f, calls } = mockFetch([
      [/cursor=X/, () => json({ features: [], links: [] })],
      ['/monitoring-locations/items', () => json({ features: usgsStations.locations.features, links: [{ rel: 'next', href: 'https://api.waterdata.usgs.gov/ogcapi/v1/collections/monitoring-locations/items?cursor=X&limit=5' }] })],
      ['/time-series-metadata/items', () => json({ features: usgsStations.series.features, links: [] })],
    ]);
    const { searchUsgs } = await import('../lib/obs/usgs');
    const r = await searchUsgs({ west: -115.6, south: 46, east: -115.2, north: 46.3 }, { fetchImpl: f });
    expect(r.stations).toHaveLength(5);
    const nextCall = calls.find((c) => c.includes('cursor=X'))!;
    expect(nextCall).toContain('properties=monitoring_location_name,drainage_area,site_type_code');
  });
});

describe('séries journalières', () => {
  const pt = (date: string, q: number | null) => ({ date, q, status: 'reelle' as const, validation: 'validee' as const, quality: null });

  it('un point par jour, lacunes explicites, doublons contradictoires signalés, valeurs hors période ignorées', () => {
    const d = buildDaily([pt('2020-02-27', 1), pt('2020-03-01', 3), pt('2020-03-01', 4), pt('2020-03-05', 9), pt('2020-02-28', 2)], '2020-02-27', '2020-03-02');
    expect(d.points.map((p) => p.date)).toEqual(['2020-02-27', '2020-02-28', '2020-02-29', '2020-03-01', '2020-03-02']);
    expect(d.points.map((p) => p.q)).toEqual([1, 2, null, 3, null]);
    expect(d.conflicts).toEqual(['2020-03-01']);
    expect(d.outside).toBe(1);
    expect(d.counts).toMatchObject({ days: 5, values: 3, missing: 2 });
    expect(gaps(d.points)).toEqual([
      { start: '2020-02-29', end: '2020-02-29', days: 1 },
      { start: '2020-03-02', end: '2020-03-02', days: 1 },
    ]);
  });

  it('période inversée : erreur', () => {
    expect(() => buildDaily([], '2020-01-02', '2020-01-01')).toThrow(/Période invalide/);
  });
});

describe('erreurs réseau explicites', () => {
  it('HTTP 429 → limite ; 500 → http ; panne → hors-ligne ; JSON invalide → format ; délai → delai', async () => {
    const r = (status: number, body = '{}') => async () => new Response(body, { status });
    await expect(getJson('https://x.test/a', { fetchImpl: r(429) })).rejects.toMatchObject({ kind: 'limite' });
    await expect(getJson('https://x.test/a', { fetchImpl: r(500, 'erreur interne') })).rejects.toMatchObject({ kind: 'http', status: 500 });
    await expect(getJson('https://x.test/a', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } })).rejects.toMatchObject({ kind: 'hors-ligne' });
    await expect(getJson('https://x.test/a', { fetchImpl: r(200, 'pas du json') })).rejects.toMatchObject({ kind: 'format' });
    const hang: FetchLike = (_u, init) => new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))));
    await expect(getJson('https://x.test/a', { fetchImpl: hang, timeoutMs: 20 })).rejects.toMatchObject({ kind: 'delai' });
    const ctl = new AbortController();
    const p = getJson('https://x.test/a', { fetchImpl: hang, signal: ctl.signal });
    ctl.abort();
    await expect(p).rejects.toBeInstanceOf(ObsError);
    await expect(p).rejects.toMatchObject({ kind: 'annule' });
  });
});

describe('période par défaut', () => {
  it('10 dernières années civiles complètes, bornées par la période publiée', async () => {
    const { defaultPeriod } = await import('../lib/obs/daily');
    const now = new Date('2026-12-21T10:00:00Z');
    expect(defaultPeriod(null, now)).toEqual({ start: '2016-01-01', end: '2025-12-31' });
    expect(defaultPeriod({ begin: '1944-10-01', end: '1949-10-05' }, now)).toEqual({ start: '1944-10-01', end: '1949-10-05' });
    expect(defaultPeriod({ begin: '2020-03-01', end: null }, now)).toEqual({ start: '2020-03-01', end: '2025-12-31' });
  });
});
