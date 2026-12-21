/**
 * Non-régression de GR4J par recoupement avec airGR (INRAE), version 1.7.9 (V6).
 *
 * L'extrait fixtures/airgr/gr4j-airgr-1.7.9.json a été produit par
 * scripts/validation/airgr-reference.R : RunModel_GR4J d'airGR exécuté sur
 * deux ans de forçage public (NOAA GHCN-Daily, Rennes-Saint-Jacques ; ETP
 * d'Oudin), un an de mise en route puis un an restitué, pour quatre jeux de
 * paramètres et d'états initiaux. Le recoupement complet (14 cas sur 22 à
 * 29 ans) est décrit dans reports/v6/RECOUPEMENT_AIRGR.md.
 *
 * Écart attendu : airGR déclare le coefficient de partage 0,9 par un littéral
 * Fortran simple précision (B=0.9 → 0,899999976…), HydroR utilise 0,9 exact ;
 * les écarts mesurés sont de l'ordre de 1e-7 relatif. La tolérance retenue
 * (1e-5 mm/j en absolu, 1e-5 en relatif) laisse passer cet écart connu et
 * arrête toute modification réelle des équations.
 */
import { describe, expect, it } from 'vitest';
import { runGr4j } from '../lib/models/gr4j';
import ref from './fixtures/airgr/gr4j-airgr-1.7.9.json';

const TOL = 1e-5;

function maxDiff(h: ArrayLike<number>, a: number[], off: number) {
  let abs = 0;
  let rel = 0;
  for (let t = 0; t < a.length; t++) {
    const d = Math.abs(h[off + t] - a[t]);
    abs = Math.max(abs, d);
    if (Math.abs(a[t]) > 0.01) rel = Math.max(rel, d / Math.abs(a[t]));
  }
  return { abs, rel };
}

describe('GR4J — recoupement avec airGR 1.7.9', () => {
  it('extrait cohérent (2 ans de forçage, 1 an de mise en route, 1 an restitué)', () => {
    expect(ref.source).toMatch(/^airGR 1\.7\.9/);
    expect(ref.p.length).toBe(730);
    expect(ref.e.length).toBe(730);
    expect(ref.warmupDays).toBe(365);
    expect(ref.cases.length).toBe(4);
    for (const c of ref.cases) expect(c.q.length).toBe(730 - ref.warmupDays);
  });

  for (const c of ref.cases) {
    it(`${c.id} : débit, réservoirs et échange identiques à airGR aux arrondis près`, () => {
      const out = runGr4j(c.params, ref.p, ref.e, { s0Ratio: c.s0Ratio, r0Ratio: c.r0Ratio });
      const off = ref.warmupDays;
      for (const [key, a] of [
        ['q', c.q],
        ['s', c.s],
        ['r', c.r],
        ['exch', c.exch],
      ] as const) {
        const d = maxDiff(out[key], a, off);
        expect(d.abs, `${key} écart absolu`).toBeLessThan(TOL);
        expect(d.rel, `${key} écart relatif`).toBeLessThan(TOL);
      }
      // Le bilan HydroR reste fermé sur toute la série
      expect(Math.abs(out.balance.residual)).toBeLessThan(1e-8);
    });
  }

  it('la tolérance détecte une modification des équations (X2 décalé de 1 %)', () => {
    const c = ref.cases.find((k) => k.params.x2 !== 0)!;
    const out = runGr4j({ ...c.params, x2: c.params.x2 * 1.01 }, ref.p, ref.e, { s0Ratio: c.s0Ratio, r0Ratio: c.r0Ratio });
    expect(maxDiff(out.q, c.q, ref.warmupDays).abs).toBeGreaterThan(TOL);
  });
});
