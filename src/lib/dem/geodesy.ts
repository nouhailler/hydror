/**
 * Géodésie minimale pour l'import de MNT (ellipsoïde WGS 84).
 * Pas de bibliothèque de projection : seules les conversions nécessaires
 * pour obtenir des distances métriques correctes sont implémentées.
 */
const A = 6378137; // demi-grand axe (m)
const F = 1 / 298.257223563;
const E2 = F * (2 - F); // excentricité au carré

const rad = (d: number) => (d * Math.PI) / 180;

/** Longueur d'un degré de longitude (m) à la latitude donnée (rayon du parallèle). */
export function metresPerDegreeLon(latDeg: number) {
  const s = Math.sin(rad(latDeg));
  const n = A / Math.sqrt(1 - E2 * s * s);
  return (Math.PI / 180) * n * Math.cos(rad(latDeg));
}

/** Longueur d'un degré de latitude (m) à la latitude donnée (rayon de courbure méridien). */
export function metresPerDegreeLat(latDeg: number) {
  const s = Math.sin(rad(latDeg));
  const m = (A * (1 - E2)) / Math.pow(1 - E2 * s * s, 1.5);
  return (Math.PI / 180) * m;
}

/** Latitude (°) d'une ordonnée Web Mercator (EPSG:3857, sphère de rayon A). */
export function webMercatorYToLat(y: number) {
  return (Math.atan(Math.sinh(y / A)) * 180) / Math.PI;
}

/** Longitude (°) d'une abscisse Web Mercator. */
export function webMercatorXToLon(x: number) {
  return (x / A) * (180 / Math.PI);
}
