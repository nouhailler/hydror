/**
 * Non-régression de CemaNeige-GR4J par recoupement avec airGR (INRAE), version 1.7.9 (V6.4).
 *
 * L'extrait fixtures/airgr/cemaneige-gr4j-airgr-1.7.9.json a été produit par
 * scripts/validation/airgr-cemaneige-reference.R : RunModel_CemaNeigeGR4J
 * d'airGR exécuté sur trois ans de forçage ERA5-Land (bassin CAMELS 06280300,
 * moyennes Caravan-MultiMet ; ETP PE_Oudin), un an de mise en route puis deux
 * ans restitués, pour quatre configurations (1, 3, 5 et 10 bandes
 * d'altitude). La courbe hypsométrique de l'extrait est SYNTHÉTIQUE : elle
 * sert à exercer l'extrapolation par bandes, sans lien avec ce bassin.
 * Le recoupement complet est décrit dans reports/v6/CEMANEIGE.md.
 *
 * Écart attendu : airGR déclare des constantes par des littéraux Fortran
 * simple précision (0,9 pour HU1 et le seuil de fonte, 0,1 pour la vitesse
 * minimale de fonte) ; HydroR utilise les valeurs exactes. La tolérance
 * (1e-5 relatif, 1e-4 mm en absolu sur le stock de neige) laisse passer ces
 * écarts connus et arrête toute modification réelle des équations.
 */
import { describe, expect, it } from 'vitest';
import { meanAnnualSolidPrecip, runCemaNeige, snowLayers } from '../lib/models/cemaneige';
import { runGr4j } from '../lib/models/gr4j';
import ref from './fixtures/airgr/cemaneige-gr4j-airgr-1.7.9.json';

const dates: string[] = [];
for (let i = 0; i < ref.p.length; i++) dates.push(new Date(Date.parse(`${ref.start}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));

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

describe('CemaNeige-GR4J — recoupement avec airGR 1.7.9', () => {
  it('extrait cohérent (3 ans de forçage, 1 an de mise en route, 2 ans restitués)', () => {
    expect(ref.source).toMatch(/^airGR 1\.7\.9/);
    expect(ref.p.length).toBe(1095);
    expect(ref.hypso.length).toBe(101);
    expect(ref.hypsoNote).toMatch(/SYNTHÉTIQUE/);
    for (const c of ref.cases) expect(c.q.length).toBe(1095 - ref.warmupDays);
  });

  for (const c of ref.cases) {
    it(`${c.id} : bandes, seuil de fonte, stock de neige, fonte et débit identiques à airGR aux arrondis près`, () => {
      const layers = snowLayers(dates, ref.p, ref.t, { hypso: c.hypso ? ref.hypso : null, zInputs: c.zInputs, nLayers: c.nLayers });
      if (c.zLayers) {
        expect(layers.zLayers.length).toBe(c.nLayers);
        layers.zLayers.forEach((z, i) => expect(z).toBeCloseTo((c.zLayers as number[])[i], 9));
      }
      const masp = meanAnnualSolidPrecip(layers);
      expect(Math.abs(masp - c.meanAnSolidPrecip) / c.meanAnSolidPrecip).toBeLessThan(1e-9);
      const sn = runCemaNeige({ cnx1: c.params.cnx1, cnx2: c.params.cnx2 }, layers, { meanAnSolidPrecip: masp });
      const off = ref.warmupDays;
      const dPm = maxDiff(sn.pliqAndMelt, c.pliqAndMelt, off);
      expect(dPm.rel, 'pluie liquide + fonte, écart relatif').toBeLessThan(1e-5);
      const dG = maxDiff(sn.snowPack, c.snowPack, off);
      expect(dG.abs, 'stock de neige, écart absolu (mm)').toBeLessThan(1e-4);
      const out = runGr4j({ x1: c.params.x1, x2: c.params.x2, x3: c.params.x3, x4: c.params.x4 }, sn.pliqAndMelt, ref.e);
      const dQ = maxDiff(out.q, c.q, off);
      expect(dQ.abs, 'débit, écart absolu (mm/j)').toBeLessThan(1e-5);
      expect(dQ.rel, 'débit, écart relatif').toBeLessThan(1e-5);
    });
  }
});
