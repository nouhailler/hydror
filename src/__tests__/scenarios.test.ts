/**
 * Scénarios de référence (phase 3 du cahier V4) : petit / grand bassin, relief
 * plat / raide, pluie faible / intense / nulle, sol imperméable / perméable.
 * On vérifie des propriétés physiques (positivité, finitude, sens de variation
 * lorsqu'il est mathématiquement garanti, reproductibilité), pas des valeurs
 * « vraies » : aucun de ces bassins n'est réel.
 */
import { describe, expect, it } from 'vitest';
import { BASINS } from '../data/basins';
import { buildTerrain } from '../lib/hydro';
import { buildHydrograph, floodExtent, peakDischarge } from '../lib/flood';
import { BasinDefinition } from '../types';

const base = BASINS[0];
const run = (def: BasinDefinition, C?: number, T = 100) => {
  const t = buildTerrain(def);
  const p = peakDischarge(def, t, C ?? t.stats.compositeC, T);
  const h = buildHydrograph(p.q, def.baseflowM3s, p.tc);
  const f = floodExtent(t, def, h.peak, def.baseflowM3s);
  return { t, p, h, f };
};
const finitePositive = (r: ReturnType<typeof run>) => {
  for (const v of [r.p.q, r.p.intensity, r.p.arf, r.p.tc, r.h.peak, r.h.volumeHm3, r.f.areaKm2, r.f.outletRiseM]) {
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeGreaterThanOrEqual(0);
  }
};

describe('Scénarios de référence', () => {
  const ref = run(base);
  const small = run({ ...base, targetAreaKm2: 8 });
  const large = run({ ...base, targetAreaKm2: 3000 });
  const flat = run({ ...base, maxElevationM: base.minElevationM + 80 });
  const steep = run({ ...base, maxElevationM: base.minElevationM + 3500 });

  it('tous les scénarios donnent des valeurs finies et positives', () => {
    for (const r of [ref, small, large, flat, steep]) finitePositive(r);
  });

  it('petit bassin (8 km²) : domaine de la méthode rationnelle, tc court, débit plus faible', () => {
    expect(small.p.outOfDomain).toBe(false);
    expect(small.p.tc).toBeLessThan(ref.p.tc);
    expect(small.p.q).toBeLessThan(ref.p.q);
    expect(small.p.arf).toBeGreaterThan(ref.p.arf);
  });

  it('grand bassin (3000 km²) : hors domaine, tc plus long, débit plus fort', () => {
    expect(large.p.outOfDomain).toBe(true);
    expect(large.p.tc).toBeGreaterThan(ref.p.tc);
    expect(large.p.q).toBeGreaterThan(ref.p.q);
    // L'ARF n'est PAS monotone en surface ici : la durée de pluie (= tc) croît
    // avec la surface et l'abattement diminue avec la durée. À durée égale, il
    // décroît bien avec la surface (voir flood.test.ts).
    expect(large.p.arf).toBeGreaterThan(0.8);
  });

  it('relief plat : tc (Giandotti) plus long et pointe plus faible que le relief raide', () => {
    expect(flat.p.tc).toBeGreaterThan(steep.p.tc);
    expect(flat.p.q).toBeLessThan(steep.p.q);
  });

  it('pluie nulle (a = 0) : aucun ruissellement, hydrogramme = débit de base, aucune emprise', () => {
    const dry = run({ ...base, montanaA100: 0 });
    expect(dry.p.q).toBe(0);
    expect(dry.h.peak).toBe(base.baseflowM3s);
    expect(dry.h.volumeHm3).toBe(0);
    expect(dry.f.areaKm2).toBe(0);
  });

  it('pluie faible < pluie de référence < pluie intense (Q, volume, emprise)', () => {
    const weak = run({ ...base, montanaA100: base.montanaA100 / 3 });
    const intense = run({ ...base, montanaA100: base.montanaA100 * 2 });
    expect(weak.p.q).toBeLessThan(ref.p.q);
    expect(intense.p.q).toBeGreaterThan(ref.p.q);
    expect(weak.h.volumeHm3).toBeLessThan(intense.h.volumeHm3);
    expect(weak.f.areaKm2).toBeLessThanOrEqual(ref.f.areaKm2);
    expect(intense.f.areaKm2).toBeGreaterThanOrEqual(ref.f.areaKm2);
  });

  it('sol imperméable (C = 0,9) > sol perméable (C = 0,1) : Q proportionnel à C', () => {
    const imp = run(base, 0.9);
    const perm = run(base, 0.1);
    expect(imp.p.q / perm.p.q).toBeCloseTo(9, 8);
    expect(imp.f.areaKm2).toBeGreaterThanOrEqual(perm.f.areaKm2);
  });

  it('crue : la pointe totale dépasse le débit de base, la décrue revient vers la base', () => {
    expect(ref.h.peak).toBeGreaterThan(base.baseflowM3s);
    expect(ref.h.at(ref.h.durationH * 3)).toBeLessThan(base.baseflowM3s * 1.01);
  });

  it('reproductibilité : deux exécutions identiques', () => {
    const again = run(base);
    expect(again.p.q).toBe(ref.p.q);
    expect(again.f.areaKm2).toBe(ref.f.areaKm2);
  });
});
