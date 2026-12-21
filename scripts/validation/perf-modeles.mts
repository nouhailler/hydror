/**
 * Mesure du temps de calcul des modules V5 de modélisation (Node, fil unique) :
 * lecture d'un CSV de forçage, simulation GR4J, indicateurs, calage,
 * sensibilité, comparaison de scénarios, sur des séries de 10 à 100 ans.
 *   npx tsx scripts/validation/perf-modeles.mts
 * Médiane de plusieurs exécutions (après une exécution d'échauffement).
 * Résultats consignés dans reports/v5/AUDIT_PERFORMANCES.md.
 */
import { parseForcingCsv, syntheticForcing } from '../../src/lib/models/forcing';
import { simulateGr4j } from '../../src/lib/models/simulation';
import { alignSeries, computeMetrics } from '../../src/lib/models/metrics';
import { calibrateGr4j } from '../../src/lib/models/calibration';
import { sensitivityGr4j } from '../../src/lib/models/sensitivity';
import { compareScenarios, createScenario, forcingFingerprint } from '../../src/lib/models/scenarios';

function time<T>(fn: () => T, runs = 5): { ms: number; out: T } {
  let out = fn();
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    out = fn();
    t.push(performance.now() - t0);
  }
  t.sort((a, b) => a - b);
  return { ms: t[Math.floor(t.length / 2)], out };
}
const params = { x1: 480, x2: -0.7, x3: 65, x4: 2.4 };
const rows: string[] = ['| Opération | Série | Temps (médiane) | Remarque |', '|---|---|---|---|'];
const add = (op: string, serie: string, ms: number, rem = '') => rows.push(`| ${op} | ${serie} | ${ms < 10 ? ms.toFixed(2) : ms.toFixed(0)} ms | ${rem} |`);

for (const years of [10, 50, 100]) {
  const f = syntheticForcing(47, years, 1920, 7);
  const n = f.dates.length;
  const label = `${years} ans (${n} j)`;
  const csv = ['date;pluie;etp', ...f.dates.map((d, i) => `${d};${f.p[i]!.toFixed(1)};${f.e[i]!.toFixed(2)}`)].join('\n');
  const parsed = time(() => parseForcingCsv(csv, { name: 'perf.csv' }), 3);
  add('Lecture CSV de forçage', label, parsed.ms, `${(csv.length / 1e6).toFixed(1)} Mo de texte`);
  const cfg = { params, areaKm2: 300, start: f.dates[365], end: f.dates[n - 1], warmupDays: 365 };
  const sim = time(() => simulateGr4j(f, cfg));
  add('Simulation GR4J (avec bilan)', label, sim.ms);
  const obs = { dates: sim.out.dates, values: sim.out.qM3s.map((q, i) => q * (1 + 0.1 * Math.sin(i))) };
  const met = time(() => computeMetrics(alignSeries({ dates: sim.out.dates, values: sim.out.qM3s }, obs)));
  add('Appariement + indicateurs', label, met.ms);
  add('Empreinte du forçage (scénarios)', label, time(() => forcingFingerprint(f)).ms);
  if (years <= 50) {
    const cal = time(() => calibrateGr4j(f, obs, { areaKm2: 300, start: cfg.start, end: cfg.end, warmupDays: 365 }), 1);
    add('Calage (KGE)', label, cal.ms, `${cal.out.evaluations} simulations`);
    add('Sensibilité (15 simulations)', label, time(() => sensitivityGr4j(f, cfg, obs), 3).ms);
  }
  const scs = [0.9, 1, 1.1, 1.2].map((k, i) =>
    createScenario(f, { name: `s${i}`, note: '', origin: 'saisi', config: { ...cfg, areaSource: 'mnt', s0Ratio: 0.3, r0Ratio: 0.5 }, inputs: { pFactor: k, eFactor: 1 } }),
  );
  add('Comparaison de 4 scénarios', label, time(() => compareScenarios(f, scs, obs), 3).ms);
}
console.log(`Node ${process.version}, ${process.platform}`);
console.log(rows.join('\n'));
