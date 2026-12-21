/**
 * Synthèse des résultats de scripts/validation/gr4j-echantillon.mts :
 * distributions des indicateurs de contrôle (2013–2023), par domaine
 * d'application de GR4J seul, aridité, influence nivale, surface et partie
 * hydrographique USGS (deux premiers chiffres du numéro de station).
 * Les seuils de classes sont des choix de présentation, indiqués dans le
 * rapport ; ce ne sont pas des normes.
 *
 *   npx tsx scripts/validation/gr4j-echantillon-synthese.mts <resultats.json>
 */
import { readFileSync } from 'node:fs';
import type { Ligne } from './gr4j-echantillon.mts';
import { CALIBRATION_BOUNDS } from '../../src/lib/models/calibration';
import type { Gr4jParams } from '../../src/lib/models/gr4j';

const L = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Ligne[];
const ok = L.filter((l) => l.statut === 'ok' && l.ctrl && l.cal && l.med);

const NIVAL = 0.15; // part de la pluie tombée par température moyenne < 0 °C
const ARIDE = [0.8, 1.5]; // ETP Penman-Monteith / P
// Parties hydrographiques USGS : deux premiers chiffres du numéro de station
// (découpage des « Water-Supply Papers »), ce ne sont pas les régions HUC2.
const PARTIES: [string, string][] = [
  ['01', 'Atlantique Nord'],
  ['02', 'Atlantique Sud et Golfe Est'],
  ['03', 'Ohio'],
  ['04', 'Saint-Laurent et Grands Lacs'],
  ['05', 'Baie d’Hudson et Haut Mississippi'],
  ['06', 'Missouri'],
  ['07', 'Bas Mississippi'],
  ['08', 'Golfe Ouest'],
  ['09', 'Colorado'],
  ['10', 'Grand Bassin'],
  ['11', 'Californie, versant Pacifique'],
  ['12', 'Washington, versant Pacifique'],
  ['13', 'Snake'],
  ['14', 'Oregon et bas Columbia'],
];

const q = (v: number[], p: number) => {
  const s = [...v].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const pc = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : '—');
const classeArid = (l: Ligne) => (l.climat.aridityPm! < ARIDE[0] ? 'humide' : l.climat.aridityPm! <= ARIDE[1] ? 'intermédiaire' : 'aride');
const classeSurf = (a: number) => (a < 10 ? '< 10 km²' : a < 100 ? '10–100 km²' : a < 1000 ? '100–1 000 km²' : a <= 5000 ? '1 000–5 000 km²' : '> 5 000 km²');
const domaine = (l: Ligne) => l.climat.snowFraction < NIVAL && (l.areaKm2 ?? 0) >= 10 && (l.areaKm2 ?? 0) <= 5000;

function ligne(nom: string, g: Ligne[]) {
  const k = g.map((l) => l.ctrl!.kge);
  const n = g.map((l) => l.ctrl!.nse);
  const b = g.filter((l) => l.ctrl!.bench !== null && l.ctrl!.nse > l.ctrl!.bench).length;
  const pb = g.map((l) => Math.abs(l.ctrl!.pbias));
  const gain = g.map((l) => l.ctrl!.kge - l.med!.kge);
  const drop = g.map((l) => l.cal!.kge - l.ctrl!.kge);
  return `| ${nom} | ${g.length} | ${f2(q(k, 0.1))} / ${f2(q(k, 0.25))} / **${f2(q(k, 0.5))}** / ${f2(q(k, 0.75))} / ${f2(q(k, 0.9))} | ${pc(k.filter((v) => v >= 0.5).length, g.length)} | ${f2(q(n, 0.5))} | ${pc(b, g.length)} | ${q(pb, 0.5).toFixed(0)} % | ${f2(q(gain, 0.5))} | ${f2(q(drop, 0.5))} |`;
}
const HEAD = [
  '| Groupe | Bassins | KGE contrôle : q10 / q25 / **médiane** / q75 / q90 | KGE ≥ 0,5 | NSE médian | NSE > réf. « régime » | \\|PBIAS\\| médian | Gain KGE calé − médianes (médiane) | Perte KGE calage → contrôle (médiane) |',
  '|---|---|---|---|---|---|---|---|---|',
];
const table = (titre: string, groupes: [string, Ligne[]][]) => {
  console.log(`\n### ${titre}\n`);
  console.log(HEAD.join('\n'));
  for (const [n, g] of groupes) if (g.length) console.log(ligne(n, g));
};

console.log(`Bassins : ${L.length} ; calés et contrôlés : ${ok.length}`);
const raisons = new Map<string, number>();
for (const l of L.filter((x) => x.statut !== 'ok')) {
  const r = (l.raison ?? '?').replace(/\d+(?:[.,]\d+)?/g, 'n').slice(0, 120);
  raisons.set(r, (raisons.get(r) ?? 0) + 1);
}
console.log('\nNon calés, par motif :');
for (const [r, n] of [...raisons].sort((a, b) => b[1] - a[1])) console.log(`- ${n} × ${r}`);

table('Ensemble et domaine visé', [
  ['Tous les bassins calés', ok],
  [`Domaine visé (influence nivale < ${NIVAL * 100} %, 10–5 000 km²)`, ok.filter(domaine)],
  [`Influence nivale ≥ ${NIVAL * 100} % (hors domaine de GR4J seul)`, ok.filter((l) => l.climat.snowFraction >= NIVAL)],
]);
const dom = ok.filter(domaine);
table('Domaine visé, par aridité (ETP Penman-Monteith / P)', [
  [`humide (< ${ARIDE[0]})`, dom.filter((l) => classeArid(l) === 'humide')],
  [`intermédiaire (${ARIDE[0]}–${ARIDE[1]})`, dom.filter((l) => classeArid(l) === 'intermédiaire')],
  [`aride (> ${ARIDE[1]})`, dom.filter((l) => classeArid(l) === 'aride')],
]);
table('Tous les bassins calés, par influence nivale', [
  ['< 5 %', ok.filter((l) => l.climat.snowFraction < 0.05)],
  ['5–15 %', ok.filter((l) => l.climat.snowFraction >= 0.05 && l.climat.snowFraction < 0.15)],
  ['15–30 %', ok.filter((l) => l.climat.snowFraction >= 0.15 && l.climat.snowFraction < 0.3)],
  ['≥ 30 %', ok.filter((l) => l.climat.snowFraction >= 0.3)],
]);
table('Bassins sans influence nivale notable (< 15 %), par surface', ['< 10 km²', '10–100 km²', '100–1 000 km²', '1 000–5 000 km²', '> 5 000 km²'].map((c) => [c, ok.filter((l) => l.climat.snowFraction < NIVAL && classeSurf(l.areaKm2!) === c)] as [string, Ligne[]]));
table('Domaine visé, par partie hydrographique USGS (deux premiers chiffres du numéro)', PARTIES.map(([k, v]) => [`${k} ${v}`, dom.filter((l) => l.id.startsWith(k))] as [string, Ligne[]]));

// Paramètres et calage
const bound = new Map<string, number>();
for (const l of ok)
  for (const b of l.cal!.atBound) {
    const k = b as keyof Gr4jParams;
    const [lo, hi] = CALIBRATION_BOUNDS[k];
    const v = l.cal!.params[k];
    const lab = `${k} ${Math.abs(v - lo) <= Math.abs(v - hi) ? `borne basse (${lo})` : `borne haute (${hi})`}`;
    bound.set(lab, (bound.get(lab) ?? 0) + 1);
  }
console.log(`\nParamètres arrêtés sur une borne du calage (tous les bassins calés) : ${[...bound].map(([k, n]) => `${k} ${n}`).join(', ') || 'aucun'}`);
for (const k of ['x1', 'x2', 'x3', 'x4'] as const) {
  const v = dom.map((l) => l.cal!.params[k]);
  console.log(`${k} (domaine visé) : q10 ${q(v, 0.1).toPrecision(3)}, médiane ${q(v, 0.5).toPrecision(3)}, q90 ${q(v, 0.9).toPrecision(3)}`);
}
const ms = ok.map((l) => l.cal!.ms);
console.log(`Durée d'un calage (Node, fil unique) : médiane ${(q(ms, 0.5) / 1000).toFixed(2)} s, max ${(Math.max(...ms) / 1000).toFixed(2)} s ; évaluations médianes ${q(ok.map((l) => l.cal!.evaluations), 0.5)}`);
const comp = dom.map((l) => [l.ctrl!.r, l.ctrl!.alpha, l.ctrl!.beta]);
console.log(`Composantes du KGE de contrôle (domaine visé, médianes) : r ${f2(q(comp.map((c) => c[0]), 0.5))}, α ${f2(q(comp.map((c) => c[1]), 0.5))}, β ${f2(q(comp.map((c) => c[2]), 0.5))}`);
const pkm = dom.filter((l) => l.ctrl!.peakMedErr !== null).map((l) => l.ctrl!.peakMedErr!);
console.log(`Écart médian des pointes annuelles (domaine visé) : médiane des bassins ${(q(pkm, 0.5) * 100).toFixed(0)} % (q25 ${(q(pkm, 0.25) * 100).toFixed(0)} %, q75 ${(q(pkm, 0.75) * 100).toFixed(0)} %)`);
const ratio = ok.map((l) => l.petOudinMean! / l.climat.petPmMean);
console.log(`ETP Oudin (HydroR) / ETP Penman-Monteith (Caravan), 2002–2023 : q10 ${f2(q(ratio, 0.1))}, médiane ${f2(q(ratio, 0.5))}, q90 ${f2(q(ratio, 0.9))}`);
const ar = L.map((l) => l.areaKm2).filter((a): a is number => !!a);
console.log(`Surfaces (USGS) : min ${Math.min(...ar).toFixed(1)} km², médiane ${q(ar, 0.5).toFixed(0)} km², max ${Math.max(...ar).toFixed(0)} km²`);

// Pires et meilleurs du domaine visé
const tri = [...dom].sort((a, b) => a.ctrl!.kge - b.ctrl!.kge);
const fmt = (l: Ligne) =>
  `| ${l.id} | ${l.name} | ${l.areaKm2!.toFixed(0)} | ${f2(l.climat.aridityPm!)} | ${Math.round(l.climat.snowFraction * 100)} % | ${f2(l.cal!.kge)} | ${f2(l.ctrl!.kge)} | ${l.ctrl!.pbias.toFixed(0)} % | ${f2(l.ctrl!.r)} / ${f2(l.ctrl!.alpha)} / ${f2(l.ctrl!.beta)} |`;
console.log('\n### Domaine visé : 10 plus faibles KGE de contrôle\n');
console.log('| Station | Nom | km² | Aridité | Nival | KGE calage | KGE contrôle | PBIAS | r / α / β |\n|---|---|---|---|---|---|---|---|---|');
for (const l of tri.slice(0, 10)) console.log(fmt(l));
console.log('\n### Domaine visé : 5 plus forts KGE de contrôle\n');
console.log('| Station | Nom | km² | Aridité | Nival | KGE calage | KGE contrôle | PBIAS | r / α / β |\n|---|---|---|---|---|---|---|---|---|');
for (const l of tri.slice(-5).reverse()) console.log(fmt(l));

// Corrélation de rang KGE contrôle ~ aridité, surface (domaine visé)
const rank = (v: number[]) => {
  const o = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(v.length);
  o.forEach(([, i], k) => (r[i] = k));
  return r as number[];
};
const spearman = (a: number[], b: number[]) => {
  const ra = rank(a);
  const rb = rank(b);
  const n = a.length;
  const ma = (n - 1) / 2;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - ma);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - ma) ** 2;
  }
  return num / Math.sqrt(da * db);
};
const kd = dom.map((l) => l.ctrl!.kge);
console.log(
  `\nCorrélation de rang (Spearman, domaine visé) du KGE de contrôle avec : aridité ${f2(spearman(kd, dom.map((l) => l.climat.aridityPm!)))}, surface ${f2(spearman(kd, dom.map((l) => l.areaKm2!)))}, pluie moyenne ${f2(spearman(kd, dom.map((l) => l.climat.pMean)))}`,
);
