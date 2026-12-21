/**
 * Évapotranspiration potentielle journalière par la formule d'Oudin
 * (Oudin et al., 2005, Journal of Hydrology 303, 290–306), conçue pour
 * alimenter les modèles pluie–débit globaux comme GR4J :
 *
 *   ETP = Re / (λ·ρ) · (T + 5) / 100   si T + 5 > 0, sinon 0
 *
 * avec Re le rayonnement extraterrestre (MJ m⁻² j⁻¹), λ = 2,45 MJ kg⁻¹,
 * ρ = 1000 kg m⁻³ ; ETP en mm/j, T température moyenne de l'air (°C).
 *
 * Re suit FAO-56 (Allen et al., 1998, équations 21 à 25). Ne demande que
 * la température et la latitude : c'est une ETP de modélisation, pas une
 * mesure, et elle est marquée « calculée ».
 */

const GSC = 0.082; // constante solaire, MJ m⁻² min⁻¹
const LAMBDA = 2.45; // chaleur latente de vaporisation, MJ kg⁻¹

/** Rang du jour dans l'année (1 à 365 ou 366) d'une date ISO AAAA-MM-JJ. */
export function dayOfYear(iso: string) {
  const t = Date.parse(iso + 'T00:00:00Z');
  const y = Date.UTC(Number(iso.slice(0, 4)), 0, 1);
  return Math.round((t - y) / 86400000) + 1;
}

/** Rayonnement extraterrestre journalier (MJ m⁻² j⁻¹), FAO-56 éq. 21. */
export function extraterrestrialRadiation(latDeg: number, doy: number) {
  const phi = (latDeg * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos(((2 * Math.PI) / 365) * doy);
  const delta = 0.409 * Math.sin(((2 * Math.PI) / 365) * doy - 1.39);
  // Bornage pour les latitudes polaires (nuit ou jour polaire)
  const x = Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(delta)));
  const ws = Math.acos(x);
  const ra =
    ((24 * 60) / Math.PI) * GSC * dr * (ws * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(ws));
  return Math.max(0, ra);
}

/** ETP d'Oudin (mm/j) pour une température moyenne journalière (°C). */
export function oudinPet(tempC: number, latDeg: number, doy: number) {
  if (!Number.isFinite(tempC)) return NaN;
  if (tempC + 5 <= 0) return 0;
  return (extraterrestrialRadiation(latDeg, doy) / LAMBDA) * ((tempC + 5) / 100);
}

/** ETP d'Oudin pour une série datée. */
export function oudinSeries(dates: string[], tempC: ArrayLike<number>, latDeg: number) {
  if (!(latDeg >= -90 && latDeg <= 90)) throw new Error('Latitude invalide pour le calcul de l’ETP.');
  const out = new Float64Array(dates.length);
  for (let i = 0; i < dates.length; i++) out[i] = oudinPet(tempC[i], latDeg, dayOfYear(dates[i]));
  return out;
}
