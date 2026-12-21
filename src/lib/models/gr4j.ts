/**
 * GR4J — modèle pluie–débit journalier global à 4 paramètres
 * (Perrin, Michel et Andréassian, 2003, Journal of Hydrology 279, 275–289).
 *
 * Implémentation écrite à partir des équations publiées (et de leur forme
 * numérique décrite dans la documentation du package airGR, INRAE) :
 *   - réservoir de production S (capacité X1, mm), neutralisation P/E,
 *     percolation S·(1 − (1 + (4/9 · S/X1)^4)^(−1/4)) ;
 *   - 90 % de la pluie efficace via l'hydrogramme unitaire HU1 (base X4),
 *     10 % via HU2 (base 2·X4) ;
 *   - échange souterrain F = X2 · (R/X3)^3,5 (gain si X2 > 0, perte sinon) ;
 *   - réservoir de routage R (capacité X3, mm), vidange
 *     R·(1 − (1 + (R/X3)^4)^(−1/4)).
 *
 * Unités : pluie P, évapotranspiration potentielle E et débit Q en mm/jour
 * (lame d'eau sur le bassin). La conversion en m³/s demande la surface.
 *
 * Le module est pur : aucune donnée n'est inventée, une entrée manquante
 * ou négative est refusée explicitement. Le bilan hydrique est calculé
 * à chaque pas et rendu (contrôle de conservation de la masse).
 */

export interface Gr4jParams {
  /** Capacité du réservoir de production (mm), > 0 */
  x1: number;
  /** Coefficient d'échange souterrain (mm/j) : > 0 gain, < 0 perte */
  x2: number;
  /** Capacité à un jour du réservoir de routage (mm), > 0 */
  x3: number;
  /** Temps de base de l'hydrogramme unitaire HU1 (jours), ≥ 0,5 */
  x4: number;
}

/** Intervalles à 80 % des paramètres calés publiés par Perrin et al. (2003), échantillon de 429 bassins : repères, pas des bornes. */
export const GR4J_TYPICAL_RANGES: Record<keyof Gr4jParams, [number, number]> = {
  x1: [100, 1200],
  x2: [-5, 3],
  x3: [20, 300],
  x4: [1.1, 2.9],
};

/** Valeurs médianes publiées (Perrin et al., 2003) : jeu de départ, non calé. */
export const GR4J_MEDIAN_PARAMS: Gr4jParams = { x1: 350, x2: 0, x3: 90, x4: 1.7 };

export interface Gr4jState {
  /** Niveau du réservoir de production (mm) */
  s: number;
  /** Niveau du réservoir de routage (mm) */
  r: number;
  /** Contenu en attente de HU1 (mm de pluie efficace × ordonnées), longueur = ordonnées HU1 */
  uh1: number[];
  /** Contenu en attente de HU2 */
  uh2: number[];
}

export interface Gr4jOptions {
  /** Taux de remplissage initial S/X1 (défaut 0,3, valeur par défaut d'airGR) */
  s0Ratio?: number;
  /** Taux de remplissage initial R/X3 (défaut 0,5, valeur par défaut d'airGR) */
  r0Ratio?: number;
  /** État initial complet (remplace s0Ratio, r0Ratio ; HU vides sinon) */
  state?: Gr4jState;
}

export interface Gr4jBalance {
  /** Cumuls sur la période (mm) */
  precipitation: number;
  actualEvapotranspiration: number;
  /** Échange effectif (après bornage à zéro des réservoirs), mm ; > 0 apport */
  exchange: number;
  discharge: number;
  /** Variation du stock total (S + R + contenu des HU), mm */
  storageChange: number;
  /** P − ETR + échange − Q − ΔStock (mm) : doit être nul aux arrondis près */
  residual: number;
}

export interface Gr4jResult {
  /** Débit simulé à l'exutoire (mm/j) */
  q: Float64Array;
  /** Débit issu du réservoir de routage (mm/j) */
  qr: Float64Array;
  /** Débit direct (branche HU2, mm/j) */
  qd: Float64Array;
  /** Niveau du réservoir de production en fin de pas (mm) */
  s: Float64Array;
  /** Niveau du réservoir de routage en fin de pas (mm) */
  r: Float64Array;
  /** Évapotranspiration réelle (mm/j) */
  ae: Float64Array;
  /** Échange effectif (mm/j) */
  exch: Float64Array;
  finalState: Gr4jState;
  balance: Gr4jBalance;
}

export class Gr4jError extends Error {}

/** Courbe en S cumulée de HU1. */
function ss1(t: number, x4: number) {
  if (t <= 0) return 0;
  if (t < x4) return Math.pow(t / x4, 2.5);
  return 1;
}

/** Courbe en S cumulée de HU2. */
function ss2(t: number, x4: number) {
  if (t <= 0) return 0;
  if (t < x4) return 0.5 * Math.pow(t / x4, 2.5);
  if (t < 2 * x4) return 1 - 0.5 * Math.pow(2 - t / x4, 2.5);
  return 1;
}

/** Ordonnées des hydrogrammes unitaires (somme = 1 chacune). */
export function gr4jOrdinates(x4: number) {
  const n1 = Math.max(1, Math.ceil(x4));
  const n2 = Math.max(1, Math.ceil(2 * x4));
  const uh1 = new Array<number>(n1);
  const uh2 = new Array<number>(n2);
  for (let i = 1; i <= n1; i++) uh1[i - 1] = ss1(i, x4) - ss1(i - 1, x4);
  for (let i = 1; i <= n2; i++) uh2[i - 1] = ss2(i, x4) - ss2(i - 1, x4);
  return { uh1, uh2 };
}

/** Contrôle des paramètres : refus hors domaine mathématique, avertissement hors plage usuelle. */
export function checkGr4jParams(p: Gr4jParams): string[] {
  for (const k of ['x1', 'x2', 'x3', 'x4'] as const) {
    if (!Number.isFinite(p[k])) throw new Gr4jError(`Paramètre ${k.toUpperCase()} non numérique.`);
  }
  if (p.x1 <= 0) throw new Gr4jError('X1 doit être strictement positif (capacité du réservoir de production, mm).');
  if (p.x3 <= 0) throw new Gr4jError('X3 doit être strictement positif (capacité du réservoir de routage, mm).');
  if (p.x4 < 0.5) throw new Gr4jError('X4 doit être au moins égal à 0,5 jour.');
  if (p.x4 > 100) throw new Gr4jError('X4 supérieur à 100 jours : hors du domaine du modèle journalier.');
  const warnings: string[] = [];
  for (const k of ['x1', 'x2', 'x3', 'x4'] as const) {
    const [lo, hi] = GR4J_TYPICAL_RANGES[k];
    if (p[k] < lo || p[k] > hi) {
      warnings.push(`${k.toUpperCase()} = ${p[k]} hors de l'intervalle usuel [${lo} ; ${hi}] (Perrin et al., 2003).`);
    }
  }
  return warnings;
}

/** Exécute GR4J sur des séries complètes de pluie P et d'ETP E (mm/j). */
export function runGr4j(params: Gr4jParams, p: ArrayLike<number>, e: ArrayLike<number>, opt: Gr4jOptions = {}): Gr4jResult {
  checkGr4jParams(params);
  const n = p.length;
  if (e.length !== n) throw new Gr4jError(`Séries de longueurs différentes : pluie ${n} j, ETP ${e.length} j.`);
  if (n === 0) throw new Gr4jError('Série d’entrée vide.');
  for (let t = 0; t < n; t++) {
    if (!Number.isFinite(p[t]) || p[t] < 0) throw new Gr4jError(`Pluie manquante ou négative au pas ${t + 1}.`);
    if (!Number.isFinite(e[t]) || e[t] < 0) throw new Gr4jError(`ETP manquante ou négative au pas ${t + 1}.`);
  }
  const { x1, x2, x3, x4 } = params;
  const ord = gr4jOrdinates(x4);
  const n1 = ord.uh1.length;
  const n2 = ord.uh2.length;

  let S: number;
  let R: number;
  const st1 = new Float64Array(n1);
  const st2 = new Float64Array(n2);
  if (opt.state) {
    S = opt.state.s;
    R = opt.state.r;
    if (opt.state.uh1.length !== n1 || opt.state.uh2.length !== n2) {
      throw new Gr4jError('État initial incompatible avec X4 (longueurs des hydrogrammes unitaires).');
    }
    st1.set(opt.state.uh1);
    st2.set(opt.state.uh2);
  } else {
    const s0 = opt.s0Ratio ?? 0.3;
    const r0 = opt.r0Ratio ?? 0.5;
    if (!(s0 >= 0 && s0 <= 1 && r0 >= 0 && r0 <= 1)) throw new Gr4jError('Taux de remplissage initiaux attendus entre 0 et 1.');
    S = s0 * x1;
    R = r0 * x3;
  }
  const stock = () => {
    let u = 0;
    for (let k = 0; k < n1; k++) u += 0.9 * st1[k];
    for (let k = 0; k < n2; k++) u += 0.1 * st2[k];
    return S + R + u;
  };
  const stock0 = stock();

  const q = new Float64Array(n);
  const qr = new Float64Array(n);
  const qd = new Float64Array(n);
  const sOut = new Float64Array(n);
  const rOut = new Float64Array(n);
  const ae = new Float64Array(n);
  const ex = new Float64Array(n);
  let sumP = 0;
  let sumAE = 0;
  let sumEx = 0;
  let sumQ = 0;

  for (let t = 0; t < n; t++) {
    const P = p[t];
    const E = e[t];
    let pr: number;
    // Production : neutralisation de la pluie par l'ETP
    if (P <= E) {
      const en = E - P;
      const tws = Math.tanh(Math.min(13, en / x1));
      const sr = S / x1;
      const es = (S * (2 - sr) * tws) / (1 + (1 - sr) * tws);
      S -= es;
      ae[t] = es + P;
      pr = 0;
    } else {
      const pn = P - E;
      const tws = Math.tanh(Math.min(13, pn / x1));
      const sr = S / x1;
      const ps = (x1 * (1 - sr * sr) * tws) / (1 + sr * tws);
      S += ps;
      ae[t] = E;
      pr = pn - ps;
    }
    if (S < 0) S = 0;
    // Percolation : (4/9)^4 · (S/X1)^4 = (S/X1)^4 / 25,62890625
    const sr4 = Math.pow(S / x1, 4);
    const perc = S * (1 - 1 / Math.sqrt(Math.sqrt(1 + sr4 / 25.62890625)));
    S -= perc;
    pr += perc;

    // Hydrogrammes unitaires (convolution) : st[k] = pluie efficace en attente
    // qui sortira k pas après le pas courant.
    for (let k = 0; k < n1; k++) st1[k] += ord.uh1[k] * pr;
    for (let k = 0; k < n2; k++) st2[k] += ord.uh2[k] * pr;
    const q9 = st1[0] * 0.9;
    const q1 = st2[0] * 0.1;
    for (let k = 0; k < n1 - 1; k++) st1[k] = st1[k + 1];
    st1[n1 - 1] = 0;
    for (let k = 0; k < n2 - 1; k++) st2[k] = st2[k + 1];
    st2[n2 - 1] = 0;

    // Échange souterrain
    const rr = R / x3;
    const exch = x2 * rr * rr * rr * Math.sqrt(rr);
    let aex1 = exch;
    if (R + q9 + exch < 0) aex1 = -R - q9;
    R = Math.max(0, R + q9 + exch);
    // Routage
    const rr4 = Math.pow(R / x3, 4);
    const qrT = R * (1 - 1 / Math.sqrt(Math.sqrt(1 + rr4)));
    R -= qrT;
    // Écoulement direct
    let aex2 = exch;
    if (q1 + exch < 0) aex2 = -q1;
    const qdT = Math.max(0, q1 + exch);

    q[t] = qrT + qdT;
    qr[t] = qrT;
    qd[t] = qdT;
    sOut[t] = S;
    rOut[t] = R;
    ex[t] = aex1 + aex2;
    sumP += P;
    sumAE += ae[t];
    sumEx += ex[t];
    sumQ += q[t];
  }

  // État final : st[k] = ce qui sortira au pas n + k, forme directement réutilisable.
  const storageChange = stock() - stock0;
  return {
    q,
    qr,
    qd,
    s: sOut,
    r: rOut,
    ae,
    exch: ex,
    finalState: { s: S, r: R, uh1: Array.from(st1), uh2: Array.from(st2) },
    balance: {
      precipitation: sumP,
      actualEvapotranspiration: sumAE,
      exchange: sumEx,
      discharge: sumQ,
      storageChange,
      residual: sumP - sumAE + sumEx - sumQ - storageChange,
    },
  };
}

/** Conversion d'une lame d'eau journalière (mm/j) en débit (m³/s) pour une surface en km². */
export function mmPerDayToM3s(qmm: number, areaKm2: number) {
  return (qmm * areaKm2) / 86.4;
}

/** Conversion inverse (m³/s → mm/j). */
export function m3sToMmPerDay(q: number, areaKm2: number) {
  return (q * 86.4) / areaKm2;
}
