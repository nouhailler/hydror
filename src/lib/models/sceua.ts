/**
 * Optimisation globale par la méthode SCE-UA (Shuffled Complex Evolution,
 * University of Arizona ; Duan, Sorooshian et Gupta, 1992, 1994).
 *
 * Une population de points tirés uniformément dans l'espace des paramètres
 * est partagée en complexes ; chaque complexe évolue par des pas de simplexe
 * (réflexion, contraction, mutation aléatoire) appliqués à des
 * sous-complexes tirés avec une probabilité trapézoïdale ; les complexes sont
 * ensuite remélangés (« shuffling ») pour partager l'information.
 *
 * Mise en œuvre conforme à Duan et al. (1994, J. Hydrol. 158, p. 265–284) :
 * m = 2n + 1 points par complexe, q = n + 1 points par sous-complexe,
 * α = 1, β = 2n + 1 ; un point hors bornes, ou une contraction sans
 * amélioration, est remplacé par un point tiré dans le plus petit hypercube
 * contenant le complexe. Générateur pseudo-aléatoire initialisé par une
 * graine : deux appels avec la même graine donnent le même résultat.
 *
 * Arrêt : plafond d'évaluations ; ou meilleur score amélioré de moins de
 * `tolerance` (relatif) sur `stallLoops` brassages ; ou population resserrée
 * (étendue géométrique normalisée < `minSpread`).
 *
 * Une méthode globale réduit le risque de s'arrêter sur un optimum local ;
 * elle ne le supprime pas, et ne dit rien de l'incertitude des paramètres.
 */

export interface SceUaOptions {
  /** Bornes basses et hautes, dans l'espace où la recherche est faite */
  lower: number[];
  upper: number[];
  /** Nombre de complexes p (défaut : max(2, n)) */
  complexes?: number;
  /** Plafond d'évaluations de la fonction (défaut : 10 000) */
  maxEvaluations?: number;
  /** Graine du générateur pseudo-aléatoire (défaut : 1) */
  seed?: number;
  /** Nombre de brassages sans progrès avant l’arrêt (défaut : 10, comme Duan et al., 1994) */
  stallLoops?: number;
  /** Progrès relatif minimal du meilleur score sur `stallLoops` brassages (défaut : 1e-5) */
  tolerance?: number;
  /** Étendue géométrique normalisée de la population en dessous de laquelle on s'arrête (défaut : 1e-4) */
  minSpread?: number;
}

export type SceUaStop = 'evaluations' | 'stagnation' | 'population';

export interface SceUaResult {
  /** Meilleur point trouvé et sa valeur (minimisée) */
  x: number[];
  f: number;
  evaluations: number;
  /** Nombre de brassages (boucles d'évolution des complexes) */
  loops: number;
  stop: SceUaStop;
  /** Meilleure valeur après chaque brassage */
  history: number[];
}

/** Générateur pseudo-aléatoire mulberry32 (32 bits), reproductible. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Pt {
  x: number[];
  f: number;
}

/** Minimise `fn` sur l'hyperrectangle [lower, upper] par SCE-UA. */
export function sceUa(fn: (x: number[]) => number, opts: SceUaOptions): SceUaResult {
  const { lower: lo, upper: hi } = opts;
  const n = lo.length;
  if (n === 0 || hi.length !== n || lo.some((l, i) => !(hi[i] > l))) throw new Error('SCE-UA : bornes invalides');
  const p = Math.max(1, Math.round(opts.complexes ?? Math.max(2, n)));
  const m = 2 * n + 1;
  const q = n + 1;
  const beta = 2 * n + 1;
  const maxEval = opts.maxEvaluations ?? 10000;
  const stallLoops = opts.stallLoops ?? 10;
  const tol = opts.tolerance ?? 1e-5;
  const minSpread = opts.minSpread ?? 1e-4;
  const rnd = mulberry32(opts.seed ?? 1);
  const range = hi.map((h, i) => h - lo[i]);

  let evaluations = 0;
  const f = (x: number[]) => {
    evaluations++;
    const v = fn(x);
    // Une valeur non finie (critère non calculable) est classée en dernier
    return Number.isFinite(v) ? v : Number.MAX_VALUE;
  };
  const byF = (a: Pt, b: Pt) => a.f - b.f;
  const inside = (x: number[]) => x.every((v, i) => v >= lo[i] && v <= hi[i]);
  /** Point uniforme dans le plus petit hypercube contenant `pts` */
  const randomIn = (pts: Pt[]) => {
    const x: number[] = [];
    for (let j = 0; j < n; j++) {
      let a = Infinity;
      let b = -Infinity;
      for (const pt of pts) {
        if (pt.x[j] < a) a = pt.x[j];
        if (pt.x[j] > b) b = pt.x[j];
      }
      x.push(a + rnd() * (b - a));
    }
    return x;
  };

  // Population initiale : p × m points uniformes dans le domaine
  let pop: Pt[] = [];
  for (let k = 0; k < p * m && evaluations < maxEval; k++) {
    const x = lo.map((l, j) => l + rnd() * range[j]);
    pop.push({ x, f: f(x) });
  }
  pop.sort(byF);
  const history: number[] = [pop[0].f];
  let stop: SceUaStop = 'evaluations';
  let loops = 0;

  // Probabilités trapézoïdales de sélection dans un complexe trié (rang 1 = meilleur)
  const weights = Array.from({ length: m }, (_, i) => (2 * (m - i)) / (m * (m + 1)));

  while (evaluations < maxEval && pop.length === p * m) {
    // Partage en complexes : le complexe k reçoit les points de rang k, k + p, k + 2p…
    const complexes: Pt[][] = Array.from({ length: p }, (_, k) => Array.from({ length: m }, (_, j) => pop[k + p * j]));
    for (const cx of complexes) {
      for (let it = 0; it < beta && evaluations < maxEval; it++) {
        cx.sort(byF);
        // Tirage de q rangs distincts selon la loi trapézoïdale
        const chosen: number[] = [];
        while (chosen.length < q) {
          let u = rnd();
          let r = 0;
          while (r < m - 1 && u > weights[r]) u -= weights[r++];
          if (!chosen.includes(r)) chosen.push(r);
        }
        chosen.sort((a, b) => a - b);
        const sub = chosen.map((r) => cx[r]);
        const worst = sub[q - 1];
        const c = Array.from({ length: n }, (_, j) => sub.slice(0, q - 1).reduce((s, pt) => s + pt.x[j], 0) / (q - 1));
        // Réflexion du pire point par rapport au centre de gravité des autres
        let xNew = c.map((cj, j) => 2 * cj - worst.x[j]);
        let fNew: number;
        if (!inside(xNew)) {
          xNew = randomIn(cx);
          fNew = f(xNew);
        } else {
          fNew = f(xNew);
          if (fNew > worst.f) {
            // Contraction, puis mutation si elle n'améliore pas
            xNew = c.map((cj, j) => (cj + worst.x[j]) / 2);
            fNew = f(xNew);
            if (fNew > worst.f) {
              xNew = randomIn(cx);
              fNew = f(xNew);
            }
          }
        }
        cx[chosen[q - 1]] = { x: xNew, f: fNew };
      }
    }
    // Brassage : réunion des complexes et tri
    pop = complexes.flat().sort(byF);
    loops++;
    history.push(pop[0].f);
    // Critères d'arrêt
    if (history.length > stallLoops) {
      const recent = history.slice(-stallLoops - 1);
      const prev = recent[0];
      const gain = prev - recent[recent.length - 1];
      if (gain <= tol * Math.max(Math.abs(prev), 1e-10)) {
        stop = 'stagnation';
        break;
      }
    }
    let logSpread = 0;
    for (let j = 0; j < n; j++) {
      let a = Infinity;
      let b = -Infinity;
      for (const pt of pop) {
        if (pt.x[j] < a) a = pt.x[j];
        if (pt.x[j] > b) b = pt.x[j];
      }
      logSpread += Math.log(Math.max((b - a) / range[j], 1e-300));
    }
    if (Math.exp(logSpread / n) < minSpread) {
      stop = 'population';
      break;
    }
  }
  return { x: [...pop[0].x], f: pop[0].f, evaluations, loops, stop, history };
}
