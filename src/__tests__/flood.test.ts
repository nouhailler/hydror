/**
 * Tests de la chaîne de crue (flood.ts) : valeurs de référence calculées à la
 * main, bornes, monotonies mathématiquement garanties et conservation du volume.
 */
import { describe, expect, it } from 'vitest';
import { buildTerrain } from '../lib/hydro';
import {
  arealReduction,
  buildHydrograph,
  floodExtent,
  gammaShapeIntegral,
  HYDROGRAPH_SHAPE_M,
  manningStage,
  peakDischarge,
  rainfallIntensity,
} from '../lib/flood';
import { BASINS } from '../data/basins';
import { BasinDefinition } from '../types';

const def = BASINS[0];
const t = buildTerrain(def);

describe('Pluie de projet (Montana)', () => {
  it('i = a · ratio(T) · t^-b, avec plancher de durée à 15 min', () => {
    const d: BasinDefinition = { ...def, montanaA100: 40, montanaB: 0.5 };
    expect(rainfallIntensity(d, 100, 4)).toBeCloseTo(20, 10);
    expect(rainfallIntensity(d, 10, 4)).toBeCloseTo(20 * 0.64, 10);
    expect(rainfallIntensity(d, 30, 4)).toBeCloseTo(20 * 0.8, 10);
    expect(rainfallIntensity(d, 100, 0.01)).toBeCloseTo(rainfallIntensity(d, 100, 0.25), 10);
  });

  it("l'intensité décroît avec la durée et croît avec T", () => {
    expect(rainfallIntensity(def, 100, 2)).toBeGreaterThan(rainfallIntensity(def, 100, 6));
    expect(rainfallIntensity(def, 100, 6)).toBeGreaterThan(rainfallIntensity(def, 30, 6));
    expect(rainfallIntensity(def, 30, 6)).toBeGreaterThan(rainfallIntensity(def, 10, 6));
  });
});

describe('Abattement spatial (ARF)', () => {
  it('vaut 1 pour A = 0 et reste dans [0, 1]', () => {
    expect(arealReduction(0, 1)).toBe(1);
    for (const a of [1, 10, 100, 1000, 1e5]) for (const h of [0.1, 1, 6, 24]) {
      const r = arealReduction(a, h);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
    }
  });

  it('valeur de référence : A = 1000 km², d = 1 h ⇒ 0,646', () => {
    expect(arealReduction(1000, 1)).toBeCloseTo(1 - 0.3549 * (1 - Math.exp(-5.792)), 10);
    expect(arealReduction(1000, 1)).toBeCloseTo(0.646, 3);
  });

  it('décroît avec la surface, croît avec la durée', () => {
    expect(arealReduction(500, 6)).toBeGreaterThan(arealReduction(1500, 6));
    expect(arealReduction(1000, 24)).toBeGreaterThan(arealReduction(1000, 1));
  });
});

describe('Méthode rationnelle', () => {
  it('Q = C · i · A · ARF / 3,6 (référence : C 0,5, i 20 mm/h, A 10 km², ARF 1 ⇒ 27,78 m³/s)', () => {
    expect((0.5 * 20 * 10 * 1) / 3.6).toBeCloseTo(27.78, 2);
    const p = peakDischarge(def, t, 0.5, 100);
    expect(p.q).toBeCloseTo((0.5 * p.intensity * t.stats.areaKm2 * p.arf) / 3.6, 8);
    expect(p.rainDepthMm).toBeCloseTo(p.intensity * p.tc, 8);
  });

  it('signale l’usage hors domaine (> 10 km²) pour tous les bassins de démonstration', () => {
    expect(peakDischarge(def, t, 0.3, 100).outOfDomain).toBe(true);
  });

  it('Q nul pour C = 0, jamais négatif, croissant en C et en T', () => {
    expect(peakDischarge(def, t, 0, 100).q).toBe(0);
    expect(peakDischarge(def, t, -0.2, 100).q).toBe(0);
    expect(peakDischarge(def, t, 0.6, 100).q).toBeGreaterThan(peakDischarge(def, t, 0.3, 100).q);
    const q = [10, 30, 100].map((T) => peakDischarge(def, t, t.stats.compositeC, T).q);
    expect(q[0]).toBeLessThan(q[1]);
    expect(q[1]).toBeLessThan(q[2]);
  });
});

describe('Hydrogramme synthétique', () => {
  it('K(m) = e^m Γ(m+1) / m^(m+1) ; pour m = 1, K = e/1 · 1 = e', () => {
    expect(gammaShapeIntegral(1)).toBeCloseTo(Math.E, 10);
    expect(gammaShapeIntegral(HYDROGRAPH_SHAPE_M)).toBeCloseTo(1.333, 2);
  });

  const qr = 800;
  const base = 25;
  const tc = 9;
  const h = buildHydrograph(qr, base, tc);

  it('pointe totale = débit de base + pointe de ruissellement, atteinte à tp', () => {
    expect(h.peak).toBe(base + qr);
    expect(h.at(h.timeToPeakH)).toBeCloseTo(base + qr, 8);
    expect(h.at(h.timeToPeakH * 0.9)).toBeLessThan(h.peak);
    expect(h.at(h.timeToPeakH * 1.1)).toBeLessThan(h.peak);
    expect(h.at(0)).toBe(base);
  });

  it('conserve le volume de la méthode rationnelle (Qr · tc · 3600) à 1 % près', () => {
    const expected = (qr * tc * 3600) / 1e6;
    expect(h.volumeHm3).toBeCloseTo(expected, 8);
    // Intégration numérique (trapèzes, pas de 1 min, sur 20 tp)
    let v = 0;
    const dt = 1 / 60;
    for (let x = 0; x < h.timeToPeakH * 20; x += dt) v += ((h.at(x) - base + h.at(x + dt) - base) / 2) * dt * 3600;
    expect(Math.abs(v / 1e6 - expected) / expected).toBeLessThan(0.01);
  });

  it('jamais en dessous du débit de base, ruissellement négatif ramené à 0', () => {
    for (let x = 0; x <= h.durationH; x += 0.5) expect(h.at(x)).toBeGreaterThanOrEqual(base);
    const neg = buildHydrograph(-50, base, tc);
    expect(neg.peak).toBe(base);
    expect(neg.volumeHm3).toBe(0);
  });
});

describe('Manning (section rectangulaire large)', () => {
  it('référence : Q 100 m³/s, B 50 m, n 0,035, S 0,001 ⇒ h = (100·0,035 / (50·√0,001))^0,6', () => {
    const h = manningStage(100, 50, 0.035, 0.001);
    expect(h).toBeCloseTo(Math.pow((100 * 0.035) / (50 * Math.sqrt(0.001)), 0.6), 10);
    // Vérification inverse : Q = B h^(5/3) √S / n
    expect((50 * Math.pow(h, 5 / 3) * Math.sqrt(0.001)) / 0.035).toBeCloseTo(100, 6);
  });

  it('renvoie 0 pour des entrées nulles, négatives ou non finies', () => {
    expect(manningStage(0, 50, 0.035, 0.001)).toBe(0);
    expect(manningStage(-5, 50, 0.035, 0.001)).toBe(0);
    expect(manningStage(100, 0, 0.035, 0.001)).toBe(0);
    expect(manningStage(100, 50, 0.035, 0)).toBe(0);
    expect(manningStage(NaN, 50, 0.035, 0.001)).toBe(0);
  });
});

describe('Zones potentiellement inondables (HAND)', () => {
  const qb = def.baseflowM3s;

  it('aucune emprise au débit de base', () => {
    const f = floodExtent(t, def, qb, qb);
    expect(f.areaKm2).toBe(0);
    expect(f.outletRiseM).toBe(0);
  });

  it('emprise croissante avec le débit, hauteurs finies et positives', () => {
    const areas = [qb + 100, qb + 400, qb + 1000, qb + 3000].map((q) => floodExtent(t, def, q, qb));
    for (let k = 1; k < areas.length; k++) {
      expect(areas[k].areaKm2).toBeGreaterThanOrEqual(areas[k - 1].areaKm2);
      expect(areas[k].outletRiseM).toBeGreaterThan(areas[k - 1].outletRiseM);
    }
    const f = areas[3];
    expect(f.areaKm2).toBeGreaterThan(0);
    expect(f.urbanKm2).toBeLessThanOrEqual(f.areaKm2 + 1e-9);
    for (let i = 0; i < f.depth.length; i++) {
      expect(Number.isFinite(f.depth[i])).toBe(true);
      expect(f.depth[i]).toBeGreaterThanOrEqual(0);
    }
  });

  it('la surface reste une petite fraction du bassin (ordre de grandeur plausible)', () => {
    const p = peakDischarge(def, t, t.stats.compositeC, 100);
    const h = buildHydrograph(p.q, qb, p.tc);
    const f = floodExtent(t, def, h.peak, qb);
    expect(f.areaKm2 / t.stats.areaKm2).toBeLessThan(0.05);
  });
});
