/**
 * Synthèse de gr4j-sceua-echantillon.mts (V6.5) : méthode locale contre
 * SCE-UA, reproductibilité entre graines, équifinalité, paramètres en butée.
 * Écrit des tableaux Markdown sur la sortie standard et, si demandé, un CSV
 * par bassin.
 *
 *   npx tsx scripts/validation/gr4j-sceua-synthese.mts <sortie.csv | -> <resultats_1.json> [resultats_2.json …]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CALIBRATION_BOUNDS } from '../../src/lib/models/calibration';
import type { LigneSce } from './gr4j-sceua-echantillon.mts';

const [csvOut, ...files] = process.argv.slice(2);
if (!files.length) throw new Error('Usage : npx tsx scripts/validation/gr4j-sceua-synthese.mts <sortie.csv | -> <resultats.json> …');
const all = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')) as LigneSce[]);
const ok = all.filter((l) => l.statut === 'ok' && l.essais!.every((e) => e.kgeCtrl !== null));
const mode = ok[0]?.mode ?? 'gr4j';
const KEYS = mode === 'neige' ? ['x1', 'x2', 'x3', 'x4', 'cnx1', 'cnx2'] : ['x1', 'x2', 'x3', 'x4'];
const LOG = new Set(['x1', 'x3', 'x4', 'cnx2']);

const q = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
};
const med = (xs: number[]) => q(xs, 0.5);
const f = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
const cnt = (xs: boolean[]) => xs.filter(Boolean).length;
const out: string[] = [];
const p = (s = '') => out.push(s);

const loc = (l: LigneSce) => l.essais![0];
const sce = (l: LigneSce) => l.essais!.slice(1);
const best = (l: LigneSce) => sce(l).reduce((a, b) => (b.kgeCal > a.kgeCal ? b : a));
const s1 = (l: LigneSce) => sce(l)[0];
const domaine = (l: LigneSce) => l.snowFraction < 0.15 && l.areaKm2 >= 10 && l.areaKm2 <= 5000;

p(`# Synthèse SCE-UA — mode ${mode}`);
p();
p(`${all.length} bassins lus, ${ok.length} exploitables (contrôle calculable pour chaque calage) ; ${sce(ok[0]).length} graines SCE-UA par bassin.`);
p();

// 1. Score de calage
const dBest = ok.map((l) => best(l).kgeCal - loc(l).kgeCal);
const d1 = ok.map((l) => s1(l).kgeCal - loc(l).kgeCal);
p('## 1. KGE de calage : SCE-UA contre la méthode locale');
p();
p('| Comparaison | Médiane de l’écart | 10e centile | 90e centile | SCE meilleur de > 0,001 | > 0,01 | Locale meilleure de > 0,001 | > 0,01 |');
p('|---|---|---|---|---|---|---|---|');
for (const [lab, d] of [
  ['SCE-UA, graine 1', d1],
  [`SCE-UA, meilleure des ${sce(ok[0]).length} graines`, dBest],
] as const)
  p(`| ${lab} | ${f(med(d), 4)} | ${f(q(d, 0.1), 4)} | ${f(q(d, 0.9), 4)} | ${cnt(d.map((x) => x > 0.001))} | ${cnt(d.map((x) => x > 0.01))} | ${cnt(d.map((x) => x < -0.001))} | ${cnt(d.map((x) => x < -0.01))} |`);
p();
const bigGain = ok
  .map((l, i) => ({ l, d: dBest[i] }))
  .filter((x) => x.d > 0.01)
  .sort((a, b) => b.d - a.d);
if (bigGain.length) {
  p('Bassins où SCE-UA améliore le KGE de calage de plus de 0,01 :');
  p();
  p('| Bassin | Part nivale | Aridité | KGE cal. locale | KGE cal. SCE (meilleur) | Contrôle locale | Contrôle SCE | Paramètres locale | Paramètres SCE |');
  p('|---|---|---|---|---|---|---|---|---|');
  for (const { l } of bigGain.slice(0, 25)) {
    const b = best(l);
    p(
      `| ${l.id} | ${f(l.snowFraction, 2)} | ${l.aridityPm === null ? '—' : f(l.aridityPm, 2)} | ${f(loc(l).kgeCal)} | ${f(b.kgeCal)} | ${f(loc(l).kgeCtrl!)} | ${f(b.kgeCtrl!)} | ${loc(l).params.map((v) => +v.toPrecision(3)).join(' ; ')} | ${b.params.map((v) => +v.toPrecision(3)).join(' ; ')} |`,
    );
  }
  p();
}

// 2. Reproductibilité entre graines
const spread = ok.map((l) => Math.max(...sce(l).map((e) => e.kgeCal)) - Math.min(...sce(l).map((e) => e.kgeCal)));
p('## 2. Reproductibilité entre graines (écart max − min du KGE de calage)');
p();
p(`Médiane ${f(med(spread), 5)} ; 90e centile ${f(q(spread, 0.9), 4)} ; maximum ${f(Math.max(...spread), 4)} ; écart > 0,001 : ${cnt(spread.map((x) => x > 0.001))} bassins ; > 0,01 : ${cnt(spread.map((x) => x > 0.01))}.`);
p();

// 3. Équifinalité : optimums de calage presque égaux, paramètres et contrôles différents
p('## 3. Équifinalité entre les optimums (locale et graines SCE-UA)');
p();
const eq = ok.filter((l) => Math.max(...l.essais!.map((e) => e.kgeCal)) - Math.min(...l.essais!.map((e) => e.kgeCal)) < 0.005);
p(`${eq.length} bassins dont tous les optimums (locale et ${sce(ok[0]).length} graines) ont un KGE de calage à moins de 0,005 les uns des autres. Pour ces bassins :`);
p();
p('| Paramètre | Étendue médiane entre optimums | 90e centile | Bassins avec une étendue > 10 % du domaine |');
p('|---|---|---|---|');
KEYS.forEach((k, i) => {
  const [lo, hi] = CALIBRATION_BOUNDS[k as keyof typeof CALIBRATION_BOUNDS];
  const t = (v: number) => (LOG.has(k) ? Math.log(v) : v);
  const width = t(hi) - t(lo);
  const rel = eq.map((l) => {
    const vs = l.essais!.map((e) => t(e.params[i]));
    return (Math.max(...vs) - Math.min(...vs)) / width;
  });
  const raw = eq.map((l) => {
    const vs = l.essais!.map((e) => e.params[i]);
    return LOG.has(k) ? Math.max(...vs) / Math.min(...vs) : Math.max(...vs) - Math.min(...vs);
  });
  p(`| ${k.toUpperCase()} | ${LOG.has(k) ? `rapport max/min ${f(med(raw), 3)}` : `${f(med(raw), 3)}`} | ${LOG.has(k) ? `rapport ${f(q(raw, 0.9), 2)}` : f(q(raw, 0.9), 2)} | ${cnt(rel.map((x) => x > 0.1))} |`);
});
p();
const ctrlSpread = eq.map((l) => Math.max(...l.essais!.map((e) => e.kgeCtrl!)) - Math.min(...l.essais!.map((e) => e.kgeCtrl!)));
p(
  `KGE de contrôle de ces optimums presque équivalents en calage : écart max − min médian ${f(med(ctrlSpread), 4)}, 90e centile ${f(q(ctrlSpread, 0.9), 3)}, > 0,02 dans ${cnt(ctrlSpread.map((x) => x > 0.02))} bassins, > 0,05 dans ${cnt(ctrlSpread.map((x) => x > 0.05))}.`,
);
p();
// Jeux quasi optimaux évalués par SCE-UA (graine 1), étendue relative au domaine
p('Jeux évalués par SCE-UA (graine 1) à moins de 0,01 du meilleur KGE de calage : étendue rapportée au domaine de calage (espace transformé).');
p();
p('| Paramètre | Médiane | 90e centile | Bassins > 25 % du domaine |');
p('|---|---|---|---|');
KEYS.forEach((k) => {
  const [lo, hi] = CALIBRATION_BOUNDS[k as keyof typeof CALIBRATION_BOUNDS];
  const t = (v: number) => (LOG.has(k) ? Math.log(v) : v);
  const rel = ok.map((l) => {
    const r = s1(l).near.ranges[k];
    return r ? (t(r[1]) - t(r[0])) / (t(hi) - t(lo)) : NaN;
  });
  p(`| ${k.toUpperCase()} | ${f(med(rel), 3)} | ${f(q(rel, 0.9), 3)} | ${cnt(rel.map((x) => x > 0.25))} |`);
});
p();

// 4. Contrôle
p('## 4. KGE de contrôle (2013–2023)');
p();
p('| Groupe | Bassins | Locale | SCE-UA graine 1 | SCE-UA meilleur calage | Écart médian (graine 1 − locale) | Contrôle meilleur de > 0,02 / moins bon de > 0,02 |');
p('|---|---|---|---|---|---|---|');
const groups: [string, (l: LigneSce) => boolean][] = [
  ['Tous', () => true],
  ['Domaine visé (part nivale < 15 %, 10–5 000 km²)', domaine],
  ['Aride (aridité PM > 1)', (l) => (l.aridityPm ?? 0) > 1],
  ['Part nivale > 30 %', (l) => l.snowFraction > 0.3],
];
for (const [lab, g] of groups) {
  const s = ok.filter(g);
  if (!s.length) continue;
  const dd = s.map((l) => s1(l).kgeCtrl! - loc(l).kgeCtrl!);
  p(
    `| ${lab} | ${s.length} | ${f(med(s.map((l) => loc(l).kgeCtrl!)))} | ${f(med(s.map((l) => s1(l).kgeCtrl!)))} | ${f(med(s.map((l) => best(l).kgeCtrl!)))} | ${f(med(dd), 4)} | ${cnt(dd.map((x) => x > 0.02))} / ${cnt(dd.map((x) => x < -0.02))} |`,
  );
}
p();
const dPb = ok.map((l) => Math.abs(s1(l).pbiasCtrl!) - Math.abs(loc(l).pbiasCtrl!));
p(`|PBIAS| de contrôle : médiane locale ${f(med(ok.map((l) => Math.abs(loc(l).pbiasCtrl!))), 1)} %, SCE-UA ${f(med(ok.map((l) => Math.abs(s1(l).pbiasCtrl!))), 1)} % ; écart médian ${f(med(dPb), 2)} point.`);
p();

// 5. Butées
p('## 5. Paramètres en butée des bornes de calage');
p();
p('| Butée | Locale | SCE-UA graine 1 | Les deux | Toutes les graines SCE |');
p('|---|---|---|---|---|');
const near = (k: string, v: number, b: number) => (LOG.has(k) ? Math.abs(Math.log(v) - Math.log(b)) < 0.01 : Math.abs(v - b) < 0.01 * (k === 'x2' ? 20 : 1));
const butees: [string, string, number][] = [];
KEYS.forEach((k) => {
  const [lo, hi] = CALIBRATION_BOUNDS[k as keyof typeof CALIBRATION_BOUNDS];
  butees.push([k, 'basse', lo], [k, 'haute', hi]);
});
for (const [k, side, b] of butees) {
  const i = KEYS.indexOf(k);
  const a = ok.map((l) => near(k, loc(l).params[i], b));
  const s = ok.map((l) => near(k, s1(l).params[i], b));
  const allS = ok.map((l) => sce(l).every((e) => near(k, e.params[i], b)));
  if (!a.some(Boolean) && !s.some(Boolean)) continue;
  p(`| ${k.toUpperCase()} = ${String(b).replace('.', ',')} (${side}) | ${cnt(a)} | ${cnt(s)} | ${cnt(a.map((x, j) => x && s[j]))} | ${cnt(allS)} |`);
}
p();

// 6. Coût
p('## 6. Coût');
p();
p(
  `Évaluations médianes : locale ${f(med(ok.map((l) => loc(l).evaluations)), 0)}, SCE-UA ${f(med(ok.flatMap((l) => sce(l).map((e) => e.evaluations))), 0)} (90e centile ${f(q(ok.flatMap((l) => sce(l).map((e) => e.evaluations)), 0.9), 0)}). ` +
    `Durée médiane d’un calage (Node, 11 ans) : locale ${f(med(ok.map((l) => loc(l).ms)) / 1000, 2)} s, SCE-UA ${f(med(ok.flatMap((l) => sce(l).map((e) => e.ms))) / 1000, 2)} s. ` +
    `Arrêts SCE-UA : ${['stagnation', 'population', 'evaluations'].map((s) => `${s} ${cnt(ok.flatMap((l) => sce(l).map((e) => e.stop === s)))}`).join(', ')}.`,
);
console.log(out.join('\n'));

if (csvOut && csvOut !== '-') {
  const head = ['id', 'nom', 'surface_km2', 'part_nivale', 'aridite_pm', 'methode', 'graine', 'kge_cal', 'kge_ctrl', 'pbias_ctrl', ...KEYS, 'butees', 'evaluations', 'ms', 'arret'];
  const rows = ok.flatMap((l) =>
    l.essais!.map((e) =>
      [l.id, `"${l.name.replace(/"/g, "'")}"`, l.areaKm2.toFixed(1), l.snowFraction, l.aridityPm ?? '', e.method, e.seed ?? '', e.kgeCal.toFixed(5), e.kgeCtrl!.toFixed(5), e.pbiasCtrl!.toFixed(2), ...e.params, e.atBound.join(' '), e.evaluations, e.ms, e.stop ?? ''].join(','),
    ),
  );
  writeFileSync(csvOut, [head.join(','), ...rows].join('\n') + '\n');
  console.error(`CSV : ${csvOut} (${rows.length} lignes)`);
}
