/**
 * Forçages climatiques d'un modèle pluie–débit journalier : pluie de bassin
 * P (mm/j) et évapotranspiration potentielle E (mm/j), importées d'un CSV
 * ou, à défaut d'ETP, calculées par la formule d'Oudin à partir d'une
 * température moyenne journalière (°C).
 *
 * Aucune lacune n'est comblée : les jours manquants restent vides et la
 * simulation est refusée sur une période qui en contient.
 */
import { isoDay, isValidDay, parseDay } from '../obs/daily';
import { oudinSeries } from './oudin';

export type ForcingSource = 'importee' | 'synthetique';
export type PetMethod = 'importee' | 'oudin';

export interface Forcing {
  /** Nom du fichier ou libellé */
  name: string;
  source: ForcingSource;
  /** Date d'import ou de génération (ISO) */
  createdAt: string;
  /** Jours consécutifs (AAAA-MM-JJ) */
  dates: string[];
  /** Pluie de bassin (mm/j), null = lacune */
  p: (number | null)[];
  /** ETP (mm/j), null = lacune */
  e: (number | null)[];
  /** Température (°C) si fournie */
  t?: (number | null)[];
  petMethod: PetMethod;
  /** Latitude utilisée pour Oudin (degrés) */
  latitudeDeg?: number;
  /** Lignes de commentaire du fichier (#…) et traitements appliqués */
  notes: string[];
  counts: { days: number; missingP: number; missingE: number; duplicates: number; ignoredLines: number };
}

export class ForcingError extends Error {}

const COLS = {
  date: ['date', 'jour', 'day', 'time', 'datetime'],
  p: ['p', 'pluie', 'precip', 'precipitation', 'precipitations', 'rr', 'ptot', 'pluie_mm', 'p_mm', 'precip_mm'],
  e: ['e', 'etp', 'pet', 'pe', 'evap', 'etp_mm', 'pet_mm', 'e_mm', 'eto', 'et0'],
  t: ['t', 'tm', 'tmoy', 'tmean', 'temp', 'temperature', 'tavg', 't_c', 'tm_c'],
};

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*\(.*\)\s*$/, '')
    .replace(/[^a-z0-9_]/g, '');

/** Date d'une cellule : AAAA-MM-JJ, AAAAMMJJ, JJ/MM/AAAA (éventuellement suivie d'une heure). */
export function parseForcingDate(raw: string): string | null {
  const s = raw.trim().replace(/^"|"$/g, '');
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  let d: string | null = null;
  if (m) d = `${m[1]}-${m[2]}-${m[3]}`;
  else if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) d = `${m[1]}-${m[2]}-${m[3]}`;
  else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s))) d = `${m[3]}-${m[2]}-${m[1]}`;
  return d && isValidDay(d) ? d : null;
}

function parseNum(raw: string | undefined, decimalComma: boolean): number | null {
  if (raw === undefined) return null;
  let s = raw.trim().replace(/^"|"$/g, '');
  if (s === '' || /^(na|nan|null|-|—)$/i.test(s)) return null;
  if (decimalComma) s = s.replace(',', '.');
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

export interface ParseForcingOptions {
  name: string;
  /** Latitude du bassin, nécessaire si l'ETP doit être calculée */
  latitudeDeg?: number;
  now?: Date;
}

/** Lecture d'un CSV de forçages (en-tête obligatoire). */
export function parseForcingCsv(text: string, opt: ParseForcingOptions): Forcing {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const notes: string[] = [];
  let header: string[] | null = null;
  let sep = ';';
  let ignored = 0;
  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      notes.push(line.replace(/^#\s?/, '').trim());
      continue;
    }
    if (!header) {
      sep = line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',';
      header = line.split(sep).map(norm);
      continue;
    }
    rows.push(line.split(sep));
  }
  if (!header) throw new ForcingError('Fichier vide : une ligne d’en-tête est attendue (date;pluie;etp ou date;pluie;temperature).');
  const find = (names: string[]) => header!.findIndex((h) => names.includes(h));
  const iDate = find(COLS.date);
  const iP = find(COLS.p);
  const iE = find(COLS.e);
  const iT = find(COLS.t);
  if (iDate < 0) throw new ForcingError('Colonne de date introuvable (en-têtes reconnus : date, jour).');
  if (iP < 0) throw new ForcingError('Colonne de pluie introuvable (en-têtes reconnus : pluie, p, precip, rr).');
  if (iE < 0 && iT < 0) throw new ForcingError('Ni ETP (etp, pet, e) ni température (t, tmoy, temperature) : l’ETP ne peut pas être déterminée.');
  const petMethod: PetMethod = iE >= 0 ? 'importee' : 'oudin';
  if (petMethod === 'oudin' && (opt.latitudeDeg === undefined || !Number.isFinite(opt.latitudeDeg))) {
    throw new ForcingError('ETP à calculer par Oudin : la latitude du bassin est inconnue.');
  }
  const decimalComma = sep === ';';

  const byDay = new Map<string, { p: number | null; e: number | null; t: number | null } | 'conflict'>();
  let duplicates = 0;
  for (const r of rows) {
    const d = parseForcingDate(r[iDate] ?? '');
    if (!d) {
      ignored++;
      continue;
    }
    const v = {
      p: parseNum(r[iP], decimalComma),
      e: iE >= 0 ? parseNum(r[iE], decimalComma) : null,
      t: iT >= 0 ? parseNum(r[iT], decimalComma) : null,
    };
    if (v.p !== null && v.p < 0) throw new ForcingError(`Pluie négative le ${d} (${v.p}).`);
    if (v.e !== null && v.e < 0) throw new ForcingError(`ETP négative le ${d} (${v.e}).`);
    if (v.t !== null && (v.t < -60 || v.t > 60)) throw new ForcingError(`Température invraisemblable le ${d} (${v.t} °C) : unité attendue °C.`);
    if (v.p !== null && v.p > 1000) throw new ForcingError(`Pluie de ${v.p} mm le ${d} : unité attendue mm/j.`);
    if (byDay.has(d)) {
      duplicates++;
      byDay.set(d, 'conflict');
    } else byDay.set(d, v);
  }
  if (byDay.size === 0) throw new ForcingError('Aucune ligne datée lisible.');
  const days = [...byDay.keys()].sort();
  const start = parseDay(days[0]);
  const end = parseDay(days[days.length - 1]);
  const n = Math.round((end - start) / 86400000) + 1;
  if (n > 200 * 366) throw new ForcingError('Période supérieure à 200 ans : refusée.');
  const dates: string[] = new Array(n);
  const p: (number | null)[] = new Array(n);
  const e: (number | null)[] = new Array(n);
  const t: (number | null)[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const d = isoDay(start + i * 86400000);
    dates[i] = d;
    const v = byDay.get(d);
    const ok = v && v !== 'conflict' ? v : null;
    p[i] = ok?.p ?? null;
    e[i] = ok?.e ?? null;
    t[i] = ok?.t ?? null;
  }
  const processing: string[] = [];
  if (petMethod === 'oudin') {
    const tt = t.map((x) => (x === null ? NaN : x));
    const pet = oudinSeries(dates, tt, opt.latitudeDeg!);
    for (let i = 0; i < n; i++) e[i] = Number.isFinite(pet[i]) ? pet[i] : null;
    processing.push(`ETP calculée par la formule d’Oudin (2005) à partir de la température, latitude ${opt.latitudeDeg!.toFixed(3)}°.`);
  }
  if (duplicates) processing.push(`${duplicates} date(s) en double : valeurs écartées (lacunes).`);
  if (ignored) processing.push(`${ignored} ligne(s) sans date lisible ignorée(s).`);
  processing.push('Jours absents conservés comme lacunes (aucun comblement).');
  return {
    name: opt.name,
    source: 'importee',
    createdAt: (opt.now ?? new Date()).toISOString(),
    dates,
    p,
    e,
    t: iT >= 0 ? t : undefined,
    petMethod,
    latitudeDeg: petMethod === 'oudin' ? opt.latitudeDeg : undefined,
    notes: [...notes.map((x) => `Fichier : ${x}`), ...processing],
    counts: {
      days: n,
      missingP: p.filter((x) => x === null).length,
      missingE: e.filter((x) => x === null).length,
      duplicates,
      ignoredLines: ignored,
    },
  };
}

/**
 * Forçage synthétique de démonstration (générateur reproductible) : pluies
 * intermittentes et température saisonnière, ETP d'Oudin. Il permet
 * d'essayer le modèle sans fichier ; il n'est **pas** une observation.
 */
export function syntheticForcing(latitudeDeg: number, years = 6, startYear = 2018, seed = 42): Forcing {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const start = Date.UTC(startYear, 0, 1);
  const end = Date.UTC(startYear + years, 0, 1);
  const n = Math.round((end - start) / 86400000);
  const dates: string[] = [];
  const p: number[] = [];
  const t: number[] = [];
  let wet = false;
  for (let i = 0; i < n; i++) {
    const d = isoDay(start + i * 86400000);
    dates.push(d);
    const phase = (2 * Math.PI * (i % 365.25)) / 365.25;
    // Chaîne de Markov à deux états : jours pluvieux groupés, plus fréquents en saison froide
    const pw = wet ? 0.62 : 0.25 + 0.08 * Math.cos(phase);
    wet = rnd() < pw;
    p.push(wet ? Math.round(-7 * Math.log(1 - rnd() * 0.999) * 10) / 10 : 0);
    t.push(Math.round((11 - 9 * Math.cos(phase - 0.35) + (rnd() - 0.5) * 6) * 10) / 10);
  }
  const e = Array.from(oudinSeries(dates, t, latitudeDeg), (v) => Math.round(v * 100) / 100);
  return {
    name: 'Forçage synthétique de démonstration',
    source: 'synthetique',
    createdAt: new Date().toISOString(),
    dates,
    p,
    e,
    t,
    petMethod: 'oudin',
    latitudeDeg,
    notes: [
      `Pluie et température générées (chaîne de Markov et loi exponentielle, graine ${seed}) : aucune observation.`,
      `ETP calculée par la formule d’Oudin (2005), latitude ${latitudeDeg.toFixed(3)}°.`,
    ],
    counts: { days: n, missingP: 0, missingE: 0, duplicates: 0, ignoredLines: 0 },
  };
}

/** Lacunes de P ou de E (et de T si `withT`, pour le module neige) dans [i0, i1]. */
export function forcingGaps(f: Forcing, i0 = 0, i1 = f.dates.length - 1, withT = false) {
  const gaps: { start: string; end: string; days: number }[] = [];
  let g = -1;
  for (let i = i0; i <= i1 + 1; i++) {
    const miss = i <= i1 && (f.p[i] === null || f.e[i] === null || (withT && (f.t?.[i] ?? null) === null));
    if (miss && g < 0) g = i;
    if (!miss && g >= 0) {
      gaps.push({ start: f.dates[g], end: f.dates[i - 1], days: i - g });
      g = -1;
    }
  }
  return gaps;
}
