/**
 * Synthèse de scripts/validation/gr4j-cemaneige-echantillon.mts (V6.4) :
 * comparaison appariée, bassin par bassin, des scores de contrôle
 * (2013–2023) de GR4J seul (V6.2) et de CemaNeige-GR4J, par classe de part
 * nivale ; test des signes ; paramètres de neige et bornes ; et, si un
 * second fichier est donné, comparaison 1 bande / 5 bandes sur les bassins
 * communs. Écrit aussi un CSV par bassin.
 *
 * Les classes de part nivale et le seuil d'écart « notable » (0,05 de KGE)
 * sont des choix de présentation, indiqués dans le rapport ; ce ne sont pas
 * des normes.
 *
 *   npx tsx scripts/validation/gr4j-cemaneige-synthese.mts <cn_1bande.json> <sortie.csv> [cn_5bandes.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { LigneNeige } from './gr4j-cemaneige-echantillon.mts';
import { CALIBRATION_BOUNDS } from '../../src/lib/models/calibration';

const [F1, CSV, F5] = process.argv.slice(2);
if (!F1 || !CSV) throw new Error('Usage : npx tsx scripts/validation/gr4j-cemaneige-synthese.mts <cn_1bande.json> <sortie.csv> [cn_5bandes.json]');
const L1 = JSON.parse(readFileSync(F1, 'utf8')) as LigneNeige[];
const L5 = F5 ? (JSON.parse(readFileSync(F5, 'utf8')) as LigneNeige[]) : [];
const ok = (L: LigneNeige[]) => L.filter((l) => l.statut === 'ok' && l.cn && l.gr4j);

const NOTABLE = 0.05;
const CLASSES: [string, number, number][] = [
  ['< 5 %', 0, 0.05],
  ['5–15 %', 0.05, 0.15],
  ['15–30 %', 0.15, 0.3],
  ['30–50 %', 0.3, 0.5],
  ['≥ 50 %', 0.5, 2],
];

const q = (v: number[], p: number) => {
  const s = [...v].filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const f3 = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—');
const pc = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)} %` : '—');

/** Test des signes bilatéral exact (loi binomiale de paramètre 1/2), ex æquo exclus. */
function signTest(diffs: number[]) {
  const pos = diffs.filter((d) => d > 0).length;
  const neg = diffs.filter((d) => d < 0).length;
  const n = pos + neg;
  if (!n) return { pos, neg, p: 1 };
  const lnf = (k: number) => {
    let s = 0;
    for (let i = 2; i <= k; i++) s += Math.log(i);
    return s;
  };
  const lnC = (k: number) => lnf(n) - lnf(k) - lnf(n - k);
  const k = Math.min(pos, neg);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(lnC(i) - n * Math.LN2);
  return { pos, neg, p: Math.min(1, 2 * tail) };
}
const fp = (p: number) => (p < 1e-4 ? '< 10⁻⁴' : p.toPrecision(2));

function tableComparaison(L: LigneNeige[], titre: string) {
  const out: string[] = [];
  out.push(`### ${titre}`, '');
  out.push(
    '| Part nivale | Bassins | KGE contrôle GR4J (médiane) | KGE contrôle CemaNeige-GR4J (médiane) | Gain médian | Gain Q25 / Q75 | Meilleur / moins bon | Gain ≥ 0,05 / perte ≥ 0,05 | Test des signes (p) | NSE > régime moyen GR4J → CN |',
  );
  out.push('|---|---|---|---|---|---|---|---|---|---|');
  const groups: [string, LigneNeige[]][] = [...CLASSES.map(([n, a, b]) => [n, L.filter((l) => l.snowFraction >= a && l.snowFraction < b)] as [string, LigneNeige[]]), ['Tous', L]];
  for (const [nom, g] of groups) {
    if (!g.length) continue;
    const d = g.map((l) => l.cn!.kgeCtrl - l.gr4j!.kgeCtrl);
    const st = signTest(d);
    const bG = g.filter((l) => l.gr4j!.bench !== null && l.gr4j!.nseCtrl > l.gr4j!.bench).length;
    const bC = g.filter((l) => l.cn!.bench !== null && l.cn!.nseCtrl > l.cn!.bench).length;
    out.push(
      `| ${nom} | ${g.length} | ${f2(q(g.map((l) => l.gr4j!.kgeCtrl), 0.5))} | ${f2(q(g.map((l) => l.cn!.kgeCtrl), 0.5))} | **${f3(q(d, 0.5))}** | ${f3(q(d, 0.25))} / ${f3(q(d, 0.75))} | ${st.pos} / ${st.neg} | ${g.filter((l) => l.cn!.kgeCtrl - l.gr4j!.kgeCtrl >= NOTABLE).length} / ${g.filter((l) => l.gr4j!.kgeCtrl - l.cn!.kgeCtrl >= NOTABLE).length} | ${fp(st.p)} | ${pc(bG, g.length)} → ${pc(bC, g.length)} |`,
    );
  }
  out.push('');
  return out;
}

function tableComposantes(L: LigneNeige[]) {
  const out: string[] = ['### Composantes du KGE de contrôle (médianes) et décrochage calage → contrôle', ''];
  out.push('| Part nivale | Bassins | r GR4J → CN | α GR4J → CN | β GR4J → CN | \\|PBIAS\\| GR4J → CN | KGE calage − contrôle GR4J → CN | X4 GR4J → CN (j) |');
  out.push('|---|---|---|---|---|---|---|---|');
  const groups: [string, LigneNeige[]][] = [...CLASSES.map(([n, a, b]) => [n, L.filter((l) => l.snowFraction >= a && l.snowFraction < b)] as [string, LigneNeige[]]), ['Tous', L]];
  for (const [nom, g] of groups) {
    if (!g.length) continue;
    const m = (f: (l: LigneNeige) => number) => f2(q(g.map(f), 0.5));
    out.push(
      `| ${nom} | ${g.length} | ${m((l) => l.gr4j!.r)} → ${m((l) => l.cn!.r)} | ${m((l) => l.gr4j!.alpha)} → ${m((l) => l.cn!.alpha)} | ${m((l) => l.gr4j!.beta)} → ${m((l) => l.cn!.beta)} | ${q(g.map((l) => Math.abs(l.gr4j!.pbias)), 0.5).toFixed(1)} → ${q(g.map((l) => Math.abs(l.cn!.pbias)), 0.5).toFixed(1)} % | ${m((l) => l.gr4j!.kgeCal - l.gr4j!.kgeCtrl)} → ${m((l) => l.cn!.kgeCal - l.cn!.kgeCtrl)} | ${m((l) => l.gr4j!.x4)} → ${m((l) => l.cn!.params.x4)} |`,
    );
  }
  out.push('');
  return out;
}

function tableParametres(L: LigneNeige[]) {
  const out: string[] = ['### Paramètres de neige calés et bornes', ''];
  out.push('| Part nivale | Bassins | CNX1 Q10 / médiane / Q90 | CNX2 Q10 / médiane / Q90 (mm/°C/j) | CNX1 en butée | CNX2 en butée | Un paramètre GR4J en butée | Évaluations (médiane) | Durée de calage (médiane) |');
  out.push('|---|---|---|---|---|---|---|---|---|');
  const groups: [string, LigneNeige[]][] = [...CLASSES.map(([n, a, b]) => [n, L.filter((l) => l.snowFraction >= a && l.snowFraction < b)] as [string, LigneNeige[]]), ['Tous', L]];
  for (const [nom, g] of groups) {
    if (!g.length) continue;
    const c1 = g.map((l) => l.cn!.snowParams.cnx1);
    const c2 = g.map((l) => l.cn!.snowParams.cnx2);
    out.push(
      `| ${nom} | ${g.length} | ${f2(q(c1, 0.1))} / ${f2(q(c1, 0.5))} / ${f2(q(c1, 0.9))} | ${f2(q(c2, 0.1))} / ${f2(q(c2, 0.5))} / ${f2(q(c2, 0.9))} | ${pc(g.filter((l) => l.cn!.atBound.includes('cnx1')).length, g.length)} | ${pc(g.filter((l) => l.cn!.atBound.includes('cnx2')).length, g.length)} | ${pc(g.filter((l) => l.cn!.atBound.some((k) => !k.startsWith('cnx'))).length, g.length)} | ${q(g.map((l) => l.cn!.evaluations), 0.5).toFixed(0)} | ${(q(g.map((l) => l.cn!.ms), 0.5) / 1000).toFixed(1)} s |`,
    );
  }
  out.push('', `Bornes de calage : CNX1 ${CALIBRATION_BOUNDS.cnx1.join('–')}, CNX2 ${CALIBRATION_BOUNDS.cnx2.join('–')} mm/°C/j.`, '');
  return out;
}

const A = ok(L1);
const lines: string[] = [];
lines.push(`## Une bande (sans courbe hypsométrique) — ${A.length} bassins calés sur ${L1.length}`, '');
const nonCales = L1.filter((l) => l.statut !== 'ok');
if (nonCales.length) lines.push(`Non calés : ${nonCales.map((l) => `${l.id} (${l.raison})`).join(' ; ')}`, '');
lines.push(...tableComparaison(A, 'KGE de contrôle 2013–2023, GR4J seul et CemaNeige-GR4J, mêmes bassins, mêmes données'));
lines.push(...tableComposantes(A));
lines.push(...tableParametres(A));

// Bassins où CemaNeige dégrade nettement
const pires = [...A].sort((a, b) => a.cn!.kgeCtrl - a.gr4j!.kgeCtrl - (b.cn!.kgeCtrl - b.gr4j!.kgeCtrl)).slice(0, 8);
lines.push('### Plus fortes pertes de KGE de contrôle', '', '| Station | Nom | Part nivale | KGE GR4J → CN | KGE calage GR4J → CN | CNX1 / CNX2 |', '|---|---|---|---|---|---|');
for (const l of pires)
  lines.push(
    `| ${l.id} | ${l.name} | ${(l.snowFraction * 100).toFixed(0)} % | ${f2(l.gr4j!.kgeCtrl)} → ${f2(l.cn!.kgeCtrl)} | ${f2(l.gr4j!.kgeCal)} → ${f2(l.cn!.kgeCal)} | ${l.cn!.snowParams.cnx1} / ${l.cn!.snowParams.cnx2} |`,
  );
lines.push('');

const B = ok(L5);
if (B.length) {
  const by1 = new Map(A.map((l) => [l.id, l]));
  const com = B.filter((l) => by1.has(l.id));
  lines.push(`## Cinq bandes (courbe hypsométrique du MNT) — ${B.length} bassins calés sur ${L5.length}, ${com.length} communs avec la variante à une bande`, '');
  lines.push(...tableComparaison(B, 'KGE de contrôle, GR4J seul et CemaNeige-GR4J à cinq bandes'));
  lines.push(...tableParametres(B));
  const d = com.map((l) => l.cn!.kgeCtrl - by1.get(l.id)!.cn!.kgeCtrl);
  const st = signTest(d);
  lines.push(
    '### Cinq bandes contre une bande (mêmes bassins)',
    '',
    '| Bassins | KGE contrôle 1 bande (médiane) | KGE contrôle 5 bandes (médiane) | Écart médian | Écart Q25 / Q75 | 5 bandes meilleur / moins bon | Test des signes (p) |',
    '|---|---|---|---|---|---|---|',
    `| ${com.length} | ${f2(q(com.map((l) => by1.get(l.id)!.cn!.kgeCtrl), 0.5))} | ${f2(q(com.map((l) => l.cn!.kgeCtrl), 0.5))} | **${f3(q(d, 0.5))}** | ${f3(q(d, 0.25))} / ${f3(q(d, 0.75))} | ${st.pos} / ${st.neg} | ${fp(st.p)} |`,
    '',
  );
}
console.log(lines.join('\n'));

// CSV par bassin
const by5 = new Map(B.map((l) => [l.id, l]));
const head = [
  'station',
  'nom',
  'surface_km2',
  'part_nivale',
  'kge_ctrl_gr4j',
  'kge_ctrl_cn_1bande',
  'nse_ctrl_gr4j',
  'nse_ctrl_cn_1bande',
  'pbias_ctrl_gr4j',
  'pbias_ctrl_cn_1bande',
  'x1',
  'x2',
  'x3',
  'x4',
  'cnx1',
  'cnx2',
  'butees_cn',
  'kge_ctrl_cn_5bandes',
  'cnx1_5bandes',
  'cnx2_5bandes',
];
const r3 = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '' : Number(v.toPrecision(4)));
const rows = L1.map((l) => {
  const c = l.cn;
  const b5 = by5.get(l.id)?.cn;
  return [
    l.id,
    `"${l.name.replace(/"/g, "'")}"`,
    r3(l.areaKm2),
    r3(l.snowFraction),
    r3(l.gr4j?.kgeCtrl),
    r3(c?.kgeCtrl),
    r3(l.gr4j?.nseCtrl),
    r3(c?.nseCtrl),
    r3(l.gr4j?.pbias),
    r3(c?.pbias),
    r3(c?.params.x1),
    r3(c?.params.x2),
    r3(c?.params.x3),
    r3(c?.params.x4),
    r3(c?.snowParams.cnx1),
    r3(c?.snowParams.cnx2),
    c?.atBound.join(' ') ?? '',
    r3(b5?.kgeCtrl),
    r3(b5?.snowParams.cnx1),
    r3(b5?.snowParams.cnx2),
  ].join(';');
});
writeFileSync(CSV, [`# CemaNeige-GR4J sur l'échantillon CAMELS (V6.4) : contrôle 2013–2023, calage KGE 2002–2012 ; résultats calculés`, head.join(';'), ...rows].join('\n') + '\n');
