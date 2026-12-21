/**
 * Construction d'une série journalière continue : un point par jour entre les
 * bornes demandées, les jours sans valeur publiée étant des lacunes explicites
 * (q = null). Aucun comblement n'est fait par HydroR.
 */
import type { ObsPoint, ObsSeries } from './types';

const DAY = 86400000;

export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
export const parseDay = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`);

export function isValidDay(d: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(parseDay(d)) && isoDay(parseDay(d)) === d;
}

export interface DailyBuild {
  points: ObsPoint[];
  counts: ObsSeries['counts'];
  /** Dates publiées plusieurs fois avec des valeurs différentes (la première est gardée) */
  conflicts: string[];
  /** Valeurs hors des bornes demandées, ignorées */
  outside: number;
}

export function buildDaily(rows: ObsPoint[], start: string, end: string): DailyBuild {
  const t0 = parseDay(start), t1 = parseDay(end);
  if (!(t1 >= t0)) throw new Error(`Période invalide : ${start} → ${end}.`);
  const n = Math.round((t1 - t0) / DAY) + 1;
  const byDay = new Map<string, ObsPoint>();
  const conflicts: string[] = [];
  let outside = 0;
  for (const r of rows) {
    const t = parseDay(r.date);
    if (!Number.isFinite(t) || t < t0 || t > t1) {
      outside++;
      continue;
    }
    const k = isoDay(t);
    const prev = byDay.get(k);
    if (prev) {
      if (prev.q !== r.q) conflicts.push(k);
      continue;
    }
    byDay.set(k, { ...r, date: k });
  }
  const points: ObsPoint[] = new Array(n);
  const counts = { days: n, values: 0, missing: 0, reconstituee: 0, calculee: 0, provisoire: 0, brute: 0 };
  for (let i = 0; i < n; i++) {
    const d = isoDay(t0 + i * DAY);
    const p = byDay.get(d);
    if (p && p.q !== null && Number.isFinite(p.q)) {
      points[i] = p;
      counts.values++;
      if (p.status === 'reconstituee') counts.reconstituee++;
      if (p.status === 'calculee') counts.calculee++;
      if (p.validation === 'provisoire') counts.provisoire++;
      if (p.validation === 'brute') counts.brute++;
    } else {
      points[i] = { date: d, q: null, status: null, validation: null, quality: null };
      counts.missing++;
    }
  }
  return { points, counts, conflicts, outside };
}

/** Lacunes contiguës (jours sans valeur), de la plus longue à la plus courte. */
export function gaps(points: ObsPoint[]): { start: string; end: string; days: number }[] {
  const out: { start: string; end: string; days: number }[] = [];
  let i = 0;
  while (i < points.length) {
    if (points[i].q !== null) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < points.length && points[j + 1].q === null) j++;
    out.push({ start: points[i].date, end: points[j].date, days: j - i + 1 });
    i = j + 1;
  }
  return out.sort((a, b) => b.days - a.days);
}

/**
 * Période proposée par défaut : les `years` dernières années civiles complètes,
 * bornées par la période publiée de la série si elle est connue.
 */
export function defaultPeriod(period: { begin: string; end: string | null } | null, now: Date, years = 10): { start: string; end: string } {
  const lastFull = `${now.getUTCFullYear() - 1}-12-31`;
  let end = lastFull;
  if (period?.end && isValidDay(period.end) && period.end < end) end = period.end;
  const e = new Date(parseDay(end));
  let start = isoDay(Date.UTC(e.getUTCFullYear() - years, e.getUTCMonth(), e.getUTCDate()) + DAY);
  if (period?.begin && isValidDay(period.begin) && period.begin > start) start = period.begin;
  if (start > end) start = end;
  return { start, end };
}
