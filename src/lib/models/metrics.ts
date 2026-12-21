/**
 * Comparaison d'un débit simulé à un débit observé (même unité, m³/s, au pas
 * journalier) : alignement par date, traitement des lacunes, indicateurs
 * NSE, KGE, RMSE, MAE, biais, PBIAS, pointes, volumes, régime mensuel.
 *
 * Les indicateurs ne sont calculés que si la comparaison est valide
 * (conditions minimales ci-dessous) ; sinon la raison est rendue.
 */

export interface DatedSeries {
  dates: string[];
  values: (number | null)[];
}

export interface AlignedPairs {
  dates: string[];
  obs: number[];
  sim: number[];
  /** Jours de la période simulée */
  days: number;
  /** Jours où l'observation manque (ou est hors de la chronique observée) */
  missingObs: number;
  /** Part des jours simulés disposant d'une observation */
  coverage: number;
}

/** Seuils retenus par HydroR (choix documentés, pas des normes). */
export const MIN_PAIRS = 365;
export const MIN_COVERAGE = 0.7;

/** Appariement jour par jour ; aucune valeur n'est interpolée. */
export function alignSeries(sim: DatedSeries, obs: DatedSeries): AlignedPairs {
  const byDay = new Map<string, number>();
  for (let i = 0; i < obs.dates.length; i++) {
    const v = obs.values[i];
    if (v !== null && Number.isFinite(v)) byDay.set(obs.dates[i], v);
  }
  const dates: string[] = [];
  const o: number[] = [];
  const s: number[] = [];
  for (let i = 0; i < sim.dates.length; i++) {
    const sv = sim.values[i];
    const ov = byDay.get(sim.dates[i]);
    if (ov === undefined || sv === null || !Number.isFinite(sv)) continue;
    dates.push(sim.dates[i]);
    o.push(ov);
    s.push(sv);
  }
  const days = sim.dates.length;
  return { dates, obs: o, sim: s, days, missingObs: days - dates.length, coverage: days ? dates.length / days : 0 };
}

export interface Metrics {
  n: number;
  nse: number;
  kge: number;
  /** Composantes du KGE (Gupta et al., 2009) */
  r: number;
  alpha: number;
  beta: number;
  rmse: number;
  mae: number;
  /** Biais moyen (sim − obs), m³/s */
  bias: number;
  /** 100 · Σ(sim − obs) / Σobs (%) ; > 0 = surestimation */
  pbias: number;
  meanObs: number;
  meanSim: number;
}

export type MetricsResult = { ok: true; metrics: Metrics; reason?: undefined } | { ok: false; reason: string; metrics?: undefined };

/** Indicateurs sur des couples déjà alignés, avec conditions minimales. */
export function computeMetrics(p: Pick<AlignedPairs, 'obs' | 'sim'> & Partial<Pick<AlignedPairs, 'coverage'>>, minPairs = MIN_PAIRS, minCoverage = MIN_COVERAGE): MetricsResult {
  const n = p.obs.length;
  if (n !== p.sim.length) return { ok: false, reason: 'Séries non alignées.' };
  if (n < minPairs) return { ok: false, reason: `${n} jour(s) avec observation et simulation : au moins ${minPairs} sont requis.` };
  if (p.coverage !== undefined && p.coverage < minCoverage) {
    return { ok: false, reason: `Observations disponibles sur ${(p.coverage * 100).toFixed(0)} % des jours simulés : au moins ${(minCoverage * 100).toFixed(0)} % sont requis.` };
  }
  let so = 0;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    so += p.obs[i];
    ss += p.sim[i];
  }
  const mo = so / n;
  const ms = ss / n;
  let num = 0;
  let den = 0;
  let abs = 0;
  let vo = 0;
  let vs = 0;
  let cov = 0;
  for (let i = 0; i < n; i++) {
    const d = p.sim[i] - p.obs[i];
    num += d * d;
    abs += Math.abs(d);
    const a = p.obs[i] - mo;
    const b = p.sim[i] - ms;
    den += a * a;
    vo += a * a;
    vs += b * b;
    cov += a * b;
  }
  if (!(den > 0)) return { ok: false, reason: 'Débit observé constant sur la période : NSE et KGE ne sont pas définis.' };
  if (!(mo > 0)) return { ok: false, reason: 'Débit observé moyen nul : biais relatif et KGE non définis.' };
  const so_ = Math.sqrt(vo / n);
  const ss_ = Math.sqrt(vs / n);
  const r = ss_ > 0 ? cov / n / (so_ * ss_) : 0;
  const alpha = ss_ / so_;
  const beta = ms / mo;
  return {
    ok: true,
    metrics: {
      n,
      nse: 1 - num / den,
      kge: 1 - Math.sqrt((r - 1) ** 2 + (alpha - 1) ** 2 + (beta - 1) ** 2),
      r,
      alpha,
      beta,
      rmse: Math.sqrt(num / n),
      mae: abs / n,
      bias: ms - mo,
      pbias: (100 * (ss - so)) / so,
      meanObs: mo,
      meanSim: ms,
    },
  };
}

/**
 * NSE d'un modèle de référence « régime moyen » : chaque jour reçoit la
 * moyenne observée du même jour calendaire sur la période (Schaefli et
 * Gupta, 2007). Un modèle qui ne fait pas mieux n'apporte rien au-delà de
 * la saisonnalité. Calculé sur les mêmes couples, il est un peu optimiste
 * (la référence voit les observations qu'elle prévoit).
 */
export function seasonalBenchmarkNse(p: Pick<AlignedPairs, 'dates' | 'obs'>) {
  const sum = new Map<string, { s: number; n: number }>();
  for (let i = 0; i < p.dates.length; i++) {
    const k = p.dates[i].slice(5, 10);
    const e = sum.get(k) ?? { s: 0, n: 0 };
    e.s += p.obs[i];
    e.n++;
    sum.set(k, e);
  }
  const bench = p.dates.map((d) => {
    const e = sum.get(d.slice(5, 10))!;
    return e.s / e.n;
  });
  const r = computeMetrics({ obs: p.obs, sim: bench }, 1);
  return r.ok ? r.metrics.nse : null;
}

export interface PeakComparison {
  year: number;
  obs: { date: string; q: number };
  sim: { date: string; q: number };
  /** Écart relatif (sim/obs − 1) */
  relErr: number;
  /** Décalage (jours, sim − obs) */
  lagDays: number;
}

/** Maximums annuels (années civiles avec au moins `minDays` couples). */
export function annualPeaks(p: Pick<AlignedPairs, 'dates' | 'obs' | 'sim'>, minDays = 330): PeakComparison[] {
  const years = new Map<number, number[]>();
  for (let i = 0; i < p.dates.length; i++) {
    const y = Number(p.dates[i].slice(0, 4));
    (years.get(y) ?? years.set(y, []).get(y)!).push(i);
  }
  const out: PeakComparison[] = [];
  for (const [year, idx] of [...years.entries()].sort((a, b) => a[0] - b[0])) {
    if (idx.length < minDays) continue;
    let io = idx[0];
    let is = idx[0];
    for (const i of idx) {
      if (p.obs[i] > p.obs[io]) io = i;
      if (p.sim[i] > p.sim[is]) is = i;
    }
    out.push({
      year,
      obs: { date: p.dates[io], q: p.obs[io] },
      sim: { date: p.dates[is], q: p.sim[is] },
      relErr: p.obs[io] > 0 ? p.sim[is] / p.obs[io] - 1 : NaN,
      lagDays: Math.round((Date.parse(p.dates[is]) - Date.parse(p.dates[io])) / 86400000),
    });
  }
  return out;
}

/** Volumes sur les jours appariés (hm³) et régime mensuel moyen (m³/s). */
export function volumesAndRegime(p: Pick<AlignedPairs, 'dates' | 'obs' | 'sim'>) {
  let vo = 0;
  let vs = 0;
  const mo = new Array(12).fill(0);
  const ms = new Array(12).fill(0);
  const mn = new Array(12).fill(0);
  for (let i = 0; i < p.dates.length; i++) {
    vo += p.obs[i] * 0.0864;
    vs += p.sim[i] * 0.0864;
    const m = Number(p.dates[i].slice(5, 7)) - 1;
    mo[m] += p.obs[i];
    ms[m] += p.sim[i];
    mn[m]++;
  }
  return {
    volumeObsHm3: vo,
    volumeSimHm3: vs,
    volumeRatio: vo > 0 ? vs / vo : NaN,
    monthly: mo.map((_, m) => ({ month: m + 1, obs: mn[m] ? mo[m] / mn[m] : null, sim: mn[m] ? ms[m] / mn[m] : null, days: mn[m] })),
  };
}

/** Définitions et lecture des indicateurs, affichées dans l'interface et le rapport. */
export const METRIC_DOCS: Record<'nse' | 'kge' | 'rmse' | 'mae' | 'bias' | 'pbias', { name: string; formula: string; reading: string; caution: string }> = {
  nse: {
    name: 'NSE (Nash et Sutcliffe, 1970)',
    formula: '1 − Σ(Qs − Qo)² / Σ(Qo − moy(Qo))²',
    reading: '1 = parfait ; 0 = pas mieux que la moyenne observée ; < 0 = pire que la moyenne.',
    caution: 'Dominé par les forts débits (erreurs au carré) ; élevé sur un régime très saisonnier même pour un modèle médiocre : le comparer à la référence « régime moyen ».',
  },
  kge: {
    name: 'KGE (Gupta et al., 2009)',
    formula: '1 − √((r − 1)² + (α − 1)² + (β − 1)²), α = σs/σo, β = moy(Qs)/moy(Qo)',
    reading: '1 = parfait ; −0,41 = valeur d’un modèle qui prédirait la moyenne observée (Knoben et al., 2019). Ses composantes (corrélation r, variabilité α, biais β) se lisent séparément.',
    caution: 'Ne pas comparer directement un KGE à un NSE : les deux échelles diffèrent.',
  },
  rmse: { name: 'RMSE', formula: '√(moy((Qs − Qo)²))', reading: 'Erreur quadratique moyenne en m³/s.', caution: 'Dépend de la taille du bassin : ne pas comparer entre bassins.' },
  mae: { name: 'MAE', formula: 'moy(|Qs − Qo|)', reading: 'Erreur absolue moyenne en m³/s.', caution: 'Moins sensible aux pointes que la RMSE ; dépend aussi de la taille du bassin.' },
  bias: { name: 'Biais', formula: 'moy(Qs) − moy(Qo)', reading: 'En m³/s ; > 0 = surestimation moyenne.', caution: 'Des erreurs de signes opposés peuvent se compenser.' },
  pbias: {
    name: 'PBIAS',
    formula: '100 · Σ(Qs − Qo) / ΣQo',
    reading: 'Écart de volume en % ; > 0 = surestimation.',
    caution: 'Convention de signe inverse de celle de Moriasi et al. (2007), où > 0 signifie sous-estimation.',
  },
};
