/**
 * Contrôle des connecteurs sur les services réels (réseau requis).
 * N'est pas un test automatisé : résultats consignés dans
 * reports/v5/SOURCES_DONNEES_HYDROLOGIQUES.md.
 *
 *   npx tsx scripts/validation/connecteurs.mts
 *
 * Contrôles de cohérence, indépendants de HydroR :
 *   - Hub'Eau : moyenne mensuelle des débits journaliers retenus comparée aux
 *     débits moyens mensuels QmM publiés par le producteur ;
 *   - USGS : valeurs de l'OGC API comparées au service historique nwis/dv
 *     (tant qu'il fonctionne : arrêt annoncé le 22/02/2027).
 */
import { fetchHubeauDaily, searchHubeau, HUBEAU_BASE } from '../../src/lib/obs/hubeau';
import { fetchUsgsDaily, searchUsgs, FT3S_TO_M3S } from '../../src/lib/obs/usgs';
import { gaps } from '../../src/lib/obs/daily';
import { getJson, withQuery } from '../../src/lib/obs/http';

const t = () => performance.now();
const ms = (a: number) => `${Math.round(t() - a)} ms`;

// --- Hub'Eau : Ardèche ---
let a = t();
const h = await searchHubeau({ west: 4.0, south: 44.0, east: 5.0, north: 45.0 });
console.log(`Hub'Eau recherche 4–5° E × 44–45° N : ${h.stations.length} sites (${h.requests.length} requêtes, ${ms(a)}) ; en service : ${h.stations.filter((s) => s.active).length} ; avec surface : ${h.stations.filter((s) => s.areaKm2).length}`);
const vogue = h.stations.find((s) => s.id === 'V5014010')!;
a = t();
const sv = await fetchHubeauDaily(vogue, '2014-01-01', '2023-12-31');
console.log(`V5014010 2014–2023 : ${JSON.stringify(sv.counts)} (${sv.provenance.requests.length} requête(s), ${ms(a)})`);
console.log('  traitements :', sv.provenance.processing.join(' | '));
console.log('  plus longues lacunes :', JSON.stringify(gaps(sv.points).slice(0, 3)));
const qmm = await getJson<{ data: { date_obs_elab: string; resultat_obs_elab: number; code_station: string | null }[] }>(
  withQuery(`${HUBEAU_BASE}/obs_elab`, { code_entite: 'V5014010', grandeur_hydro_elab: 'QmM', date_debut_obs_elab: '2014-01-01', date_fin_obs_elab: '2023-12-31', size: 2000 }),
);
const monthly = qmm.data.filter((r) => r.code_station === null);
let n = 0, maxRel = 0, sumRel = 0, skipped = 0;
for (const m of monthly) {
  const ym = m.date_obs_elab.slice(0, 7);
  const days = sv.points.filter((p) => p.date.startsWith(ym));
  const vals = days.filter((p) => p.q !== null).map((p) => p.q!);
  if (vals.length < days.length) { skipped++; continue; }
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const rel = Math.abs(mean - m.resultat_obs_elab / 1000) / (m.resultat_obs_elab / 1000);
  n++; sumRel += rel; maxRel = Math.max(maxRel, rel);
}
console.log(`  QmM publiés (série du site) : ${monthly.length} mois ; comparés (mois complets) : ${n} ; écart relatif moyen ${(100 * sumRel / n).toFixed(3)} %, max ${(100 * maxRel).toFixed(3)} % ; mois incomplets ignorés : ${skipped}`);

// --- USGS : Lochsa ---
a = t();
const u = await searchUsgs({ west: -116.0, south: 46.0, east: -115.0, north: 46.5 });
console.log(`USGS recherche −116/−115 × 46/46,5 : ${u.stations.length} points avec débit journalier (${u.requests.length} requêtes, ${ms(a)}) ; actifs : ${u.stations.filter((s) => s.active).length}`);
const lochsa = u.stations.find((s) => s.id === 'USGS-13337000')!;
console.log(`  13337000 : surface ${lochsa.areaKm2?.toFixed(1)} km² (${lochsa.areaNote}) ; période ${JSON.stringify(lochsa.period)}`);
a = t();
const su = await fetchUsgsDaily(lochsa, '2014-01-01', '2023-12-31');
console.log(`  2014–2023 : ${JSON.stringify(su.counts)} (${su.provenance.requests.length} requête(s), ${ms(a)})`);
try {
  const dv = await getJson<{ value: { timeSeries: { values: { value: { value: string; dateTime: string }[] }[] }[] } }>(
    'https://waterservices.usgs.gov/nwis/dv/?format=json&sites=13337000&parameterCd=00060&statCd=00003&startDT=2014-01-01&endDT=2023-12-31',
  );
  const vals = dv.value.timeSeries[0].values[0].value;
  const byDay = new Map(su.points.map((p) => [p.date, p.q]));
  let same = 0, diff = 0, missing = 0;
  for (const v of vals) {
    const q = byDay.get(v.dateTime.slice(0, 10));
    if (q == null) { missing++; continue; }
    if (Math.abs(q - Number(v.value) * FT3S_TO_M3S) < 1e-9) same++;
    else diff++;
  }
  console.log(`  comparaison au service historique nwis/dv : ${vals.length} valeurs ; identiques ${same}, différentes ${diff}, absentes de l'OGC API ${missing}`);
} catch (e) {
  console.log('  service historique nwis/dv indisponible :', (e as Error).message);
}
