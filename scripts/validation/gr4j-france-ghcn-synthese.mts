/**
 * Synthèse de scripts/validation/gr4j-france-ghcn.mts : comparaison appariée,
 * sur les mêmes bassins, de la pluie de la station la plus proche (« mono »)
 * et de la pluie moyennée sur plusieurs stations (« multi »).
 * Test du signe (binomial exact, bilatéral) sur les différences de KGE.
 *
 *   npx tsx scripts/validation/gr4j-france-ghcn-synthese.mts <resultats.json>
 */
import { readFileSync } from 'node:fs';
import type { LigneFr } from './gr4j-france-ghcn.mts';

const L = JSON.parse(readFileSync(process.argv[2], 'utf8')) as LigneFr[];
const ok = L.filter((l) => l.statut === 'ok');
const q = (v: number[], p: number) => {
  const s = [...v].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
const f2 = (v: number) => v.toFixed(2);
const binom = (k: number, n: number) => {
  // P(X ≤ k) pour X ~ B(n, 1/2), bilatéral
  let c = 1;
  let s = 0;
  const lim = Math.min(k, n - k);
  for (let i = 0; i <= lim; i++) {
    s += c;
    c = (c * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * s) / 2 ** n);
};

console.log(`Sites retenus : ${L.length} ; calés avec les deux forçages : ${ok.length}`);
const raisons = new Map<string, number>();
for (const l of L.filter((x) => x.statut !== 'ok')) {
  const r = (l.raison ?? '?').replace(/\d+(?:[.,]\d+)?/g, 'n').slice(0, 110);
  raisons.set(r, (raisons.get(r) ?? 0) + 1);
}
for (const [r, n] of raisons) console.log(`- ${n} × ${r}`);

const v = (m: 'mono' | 'multi', f: (x: NonNullable<LigneFr['mono']>) => number) => ok.map((l) => f(l[m]!));
console.log('\n| Indicateur (contrôle 2013–2023) | Station la plus proche | Plusieurs stations |');
console.log('|---|---|---|');
const row = (nom: string, f: (x: NonNullable<LigneFr['mono']>) => number, fmt = f2) => {
  const a = v('mono', f);
  const b = v('multi', f);
  console.log(`| ${nom} | ${fmt(q(a, 0.5))} (q25 ${fmt(q(a, 0.25))}, q75 ${fmt(q(a, 0.75))}) | ${fmt(q(b, 0.5))} (q25 ${fmt(q(b, 0.25))}, q75 ${fmt(q(b, 0.75))}) |`);
};
row('KGE de contrôle, médiane', (x) => x.ctrl!.kge);
row('NSE de contrôle, médiane', (x) => x.ctrl!.nse);
row('KGE de calage, médiane', (x) => x.cal!.kge);
row('PBIAS signé de contrôle, médiane (%)', (x) => x.ctrl!.pbias, (n) => n.toFixed(1));
row('|PBIAS| de contrôle, médiane (%)', (x) => Math.abs(x.ctrl!.pbias), (n) => n.toFixed(1));
row('r (corrélation), médiane', (x) => x.ctrl!.r);
row('β (rapport des moyennes), médiane', (x) => x.ctrl!.beta);
row('Pluie moyenne 2001–2023 (mm/j), médiane', (x) => x.pMean);
for (const [nom, f] of [
  ['KGE ≥ 0,5', (x: NonNullable<LigneFr['mono']>) => x.ctrl!.kge >= 0.5],
  ['NSE > référence « régime »', (x: NonNullable<LigneFr['mono']>) => x.ctrl!.bench !== null && x.ctrl!.nse > x.ctrl!.bench],
] as const) {
  console.log(`| ${nom} | ${v('mono', (x) => (f(x) ? 1 : 0)).reduce((a, b) => a + b, 0)} / ${ok.length} | ${v('multi', (x) => (f(x) ? 1 : 0)).reduce((a, b) => a + b, 0)} / ${ok.length} |`);
}

const d = ok.map((l) => l.multi!.ctrl!.kge - l.mono!.ctrl!.kge);
const nPos = d.filter((x) => x > 0).length;
const nNeg = d.filter((x) => x < 0).length;
console.log(
  `\nDifférence de KGE de contrôle (multi − mono) : médiane ${f2(q(d, 0.5))}, q25 ${f2(q(d, 0.25))}, q75 ${f2(q(d, 0.75))} ; multi meilleur sur ${nPos} bassins, moins bon sur ${nNeg} ; test du signe p = ${binom(Math.min(nPos, nNeg), nPos + nNeg).toFixed(3)}`,
);
const dp = ok.map((l) => Math.abs(l.multi!.ctrl!.pbias) - Math.abs(l.mono!.ctrl!.pbias));
const pPos = dp.filter((x) => x < 0).length;
const pNeg = dp.filter((x) => x > 0).length;
console.log(`|PBIAS| de contrôle (multi − mono) : médiane ${q(dp, 0.5).toFixed(1)} points ; plus faible avec multi sur ${pPos} bassins, plus fort sur ${pNeg} ; test du signe p = ${binom(Math.min(pPos, pNeg), pPos + pNeg).toFixed(3)}`);
const rp = ok.map((l) => l.multi!.pMean / l.mono!.pMean);
console.log(`Pluie moyenne multi / mono : médiane ${f2(q(rp, 0.5))}, min ${f2(Math.min(...rp))}, max ${f2(Math.max(...rp))}`);
const sub = ok.map((l) => [l.mono!.subst, l.multi!.subst, l.mono!.tFill]);
console.log(`Jours substitués (sur 8 401) : mono médiane ${q(sub.map((s) => s[0]), 0.5)}, max ${Math.max(...sub.map((s) => s[0]))} ; multi médiane ${q(sub.map((s) => s[1]), 0.5)}, max ${Math.max(...sub.map((s) => s[1]))} ; température remplacée : médiane ${q(sub.map((s) => s[2]), 0.5)}, max ${Math.max(...sub.map((s) => s[2]))}`);
const st = ok.map((l) => l.nInR);
console.log(`Stations dans le rayon : ${[2, 3, 4, 5].map((k) => `${k} → ${st.filter((x) => (k === 5 ? x >= 5 : x === k)).length}`).join(', ')} ; station la plus proche : médiane ${q(ok.map((l) => l.nearestKm), 0.5).toFixed(1)} km`);
const ar = ok.map((l) => l.areaKm2);
console.log(`Surfaces : min ${Math.min(...ar)} km², médiane ${q(ar, 0.5)} km², max ${Math.max(...ar)} km²`);
const regions = new Map<string, number>();
for (const l of ok) regions.set(l.id[0], (regions.get(l.id[0]) ?? 0) + 1);
console.log(`Bassins par lettre de zone hydrographique : ${[...regions].sort().map(([k, n]) => `${k} ${n}`).join(', ')}`);

console.log('\n| Site | Nom | km² | Stations dans R | Station la plus proche (km) | KGE contrôle mono / multi | PBIAS mono / multi | X1 / X2 / X3 / X4 (multi) |');
console.log('|---|---|---|---|---|---|---|---|');
for (const l of [...ok].sort((a, b) => a.id.localeCompare(b.id))) {
  const p = l.multi!.cal!.params;
  console.log(
    `| ${l.id} | ${l.name} | ${l.areaKm2} | ${l.nInR} | ${l.nearestKm.toFixed(0)} | ${f2(l.mono!.ctrl!.kge)} / ${f2(l.multi!.ctrl!.kge)} | ${l.mono!.ctrl!.pbias.toFixed(0)} % / ${l.multi!.ctrl!.pbias.toFixed(0)} % | ${p.x1.toPrecision(3)} / ${p.x2.toPrecision(2)} / ${p.x3.toPrecision(3)} / ${p.x4.toPrecision(3)} |`,
  );
}
