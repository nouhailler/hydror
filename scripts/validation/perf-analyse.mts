/**
 * Mesure du temps et de la mémoire de l’analyse hydrologique (analyzeDem +
 * computeNetwork) sur des MNT synthétiques de tailles croissantes.
 *   npx tsx --expose-gc scripts/validation/perf-analyse.mts 256 512 1024
 * Résultats consignés dans reports/v5/AUDIT_PERFORMANCES.md.
 */
import { analyzeDem, computeNetwork } from '../../src/lib/hydro';
import { BYTES_PER_ANALYSIS_CELL } from '../../src/lib/dem/plan';
// MNT de test : relief fractal déterministe (somme de sinus) + pente régionale
function dem(n: number) {
  const e = new Float64Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n;
    let z = 800 * (1 - v) + 120 * Math.abs(u - 0.5);
    for (let k = 1; k <= 6; k++) z += (60 / k) * Math.sin(k * 7.3 * u + k * k) * Math.cos(k * 5.1 * v + k);
    e[y * n + x] = z;
  }
  return e;
}
function bytesOf(o: unknown, seen = new Set<unknown>()): number {
  if (!o || typeof o !== 'object' || seen.has(o)) return 0;
  seen.add(o);
  if (ArrayBuffer.isView(o)) return (o as ArrayBufferView).byteLength;
  let s = 0;
  for (const v of Object.values(o as Record<string, unknown>)) s += bytesOf(v, seen);
  return s;
}
const gc = (globalThis as { gc?: () => void }).gc;
for (const n of process.argv.slice(2).map(Number)) {
  const e = dem(n);
  gc?.();
  const before = process.memoryUsage();
  const t0 = performance.now();
  const t = analyzeDem({ id: 'p', elev: e, grid: { w: n, h: n, dxKm: 0.03, dyKm: 0.03 }, runoffC: 0.3 });
  const t1 = performance.now();
  const net = computeNetwork(t, Math.round(1 / t.cellAreaKm2));
  const t2 = performance.now();
  const after = process.memoryUsage();
  const model = bytesOf(t);
  console.log(JSON.stringify({ n, cells: n * n, analyseMs: Math.round(t1 - t0), reseauMs: Math.round(t2 - t1), modeleOctetsParCellule: +(model / (n * n)).toFixed(1), estimation: BYTES_PER_ANALYSIS_CELL, deltaRssMo: Math.round((after.rss - before.rss) / 1e6), deltaArrayBuffersMo: Math.round((after.arrayBuffers - before.arrayBuffers) / 1e6), bassinCellules: t.maskCount }));
}
// Cas limite : grille non carrée 2048 × 512 dont 40 % de NoData (bande gauche).
{
  const w = 2048, h = 512, e = new Float64Array(w * h);
  const src = dem(2048);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) e[y * w + x] = x < w * 0.4 ? NaN : src[y * 4 * 2048 + x];
  const t0 = performance.now();
  const t = analyzeDem({ id: 'nd', elev: e, grid: { w, h, dxKm: 0.03, dyKm: 0.03 }, runoffC: 0.3 });
  console.log(JSON.stringify({ cas: '2048x512, 40 % NoData', analyseMs: Math.round(performance.now() - t0), bassinCellules: t.maskCount, contactBord: t.edgeContactCells }));
}
