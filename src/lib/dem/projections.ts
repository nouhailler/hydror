/**
 * Projections cartographiques nécessaires pour situer des points WGS 84
 * (stations hydrométriques) sur un MNT projeté, et inversement pour
 * calculer l'emprise en longitude/latitude d'un MNT projeté.
 *
 * Trois méthodes, d'après EPSG Guidance Note 7-2 et Snyder (1987),
 * « Map Projections — A Working Manual » (USGS PP 1395) :
 *   - Lambert conique conforme à deux parallèles (EPSG 9802) ;
 *   - Mercator transverse, série de Krüger (EPSG 9807) ;
 *   - Albers conique équivalente (EPSG 9822).
 *
 * Seuls les CRS listés dans `projectionForEpsg` sont reconnus. Le changement
 * de datum n'est pas traité : RGF93, ETRS89 et NAD83 sont confondus avec
 * WGS 84 (écart de l'ordre du mètre, négligeable devant une maille de MNT).
 * Les CRS dont le datum s'écarte nettement de WGS 84 (NTF, NAD27…) ne sont
 * volontairement pas pris en charge.
 */

export interface Ellipsoid {
  a: number;
  /** aplatissement */
  f: number;
}

export const GRS80: Ellipsoid = { a: 6378137, f: 1 / 298.257222101 };
export const WGS84: Ellipsoid = { a: 6378137, f: 1 / 298.257223563 };

export interface Projection {
  /** Libellé de la méthode */
  method: 'Lambert conique conforme' | 'Mercator transverse' | 'Albers équivalente';
  /** (lon, lat) en degrés → (x, y) en mètres */
  forward(lon: number, lat: number): [number, number];
  /** (x, y) en mètres → (lon, lat) en degrés */
  inverse(x: number, y: number): [number, number];
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

function ecc(el: Ellipsoid) {
  const e2 = el.f * (2 - el.f);
  return { e2, e: Math.sqrt(e2) };
}

/** Lambert conique conforme 2SP (EPSG 9802). Angles en degrés. */
export function lambertConformal2SP(
  el: Ellipsoid,
  p: { latOrigin: number; lonOrigin: number; lat1: number; lat2: number; falseE: number; falseN: number },
): Projection {
  const { e2, e } = ecc(el);
  const m = (phi: number) => Math.cos(phi) / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const t = (phi: number) => {
    const s = Math.sin(phi);
    return Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - e * s) / (1 + e * s), e / 2);
  };
  const p1 = p.lat1 * D2R, p2 = p.lat2 * D2R, pF = p.latOrigin * D2R, lF = p.lonOrigin * D2R;
  const m1 = m(p1), m2 = m(p2), t1 = t(p1), t2 = t(p2);
  const n = Math.abs(p1 - p2) < 1e-12 ? Math.sin(p1) : (Math.log(m1) - Math.log(m2)) / (Math.log(t1) - Math.log(t2));
  const F = m1 / (n * Math.pow(t1, n));
  const r0 = el.a * F * Math.pow(t(pF), n);
  return {
    method: 'Lambert conique conforme',
    forward(lon, lat) {
      const r = el.a * F * Math.pow(t(lat * D2R), n);
      const th = n * (lon * D2R - lF);
      return [p.falseE + r * Math.sin(th), p.falseN + r0 - r * Math.cos(th)];
    },
    inverse(x, y) {
      const dx = x - p.falseE, dy = r0 - (y - p.falseN);
      const r = Math.sign(n) * Math.hypot(dx, dy);
      const th = n > 0 ? Math.atan2(dx, dy) : Math.atan2(-dx, -dy);
      const tt = Math.pow(r / (el.a * F), 1 / n);
      let phi = Math.PI / 2 - 2 * Math.atan(tt);
      for (let i = 0; i < 15; i++) {
        const s = Math.sin(phi);
        const next = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - e * s) / (1 + e * s), e / 2));
        if (Math.abs(next - phi) < 1e-14) { phi = next; break; }
        phi = next;
      }
      return [(th / n + lF) * R2D, phi * R2D];
    },
  };
}

/** Mercator transverse, formulation de Krüger à l'ordre n⁴ (EPSG 9807, GN 7-2). */
export function transverseMercator(
  el: Ellipsoid,
  p: { latOrigin: number; lonOrigin: number; k0: number; falseE: number; falseN: number },
): Projection {
  const { e } = ecc(el);
  const n = el.f / (2 - el.f);
  const n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  const B = (el.a / (1 + n)) * (1 + n2 / 4 + n4 / 64);
  const h = [n / 2 - (2 / 3) * n2 + (5 / 16) * n3 + (41 / 180) * n4, (13 / 48) * n2 - (3 / 5) * n3 + (557 / 1440) * n4, (61 / 240) * n3 - (103 / 140) * n4, (49561 / 161280) * n4];
  const hi = [n / 2 - (2 / 3) * n2 + (37 / 96) * n3 - (1 / 360) * n4, (1 / 48) * n2 + (1 / 15) * n3 - (437 / 1440) * n4, (17 / 480) * n3 - (37 / 840) * n4, (4397 / 161280) * n4];
  const l0 = p.lonOrigin * D2R;
  const conformalLat = (phi: number) => Math.atan(Math.sinh(Math.asinh(Math.tan(phi)) - e * Math.atanh(e * Math.sin(phi))));
  const phi0 = p.latOrigin * D2R;
  let M0 = 0;
  if (phi0 !== 0) {
    const xi0 = Math.asin(Math.sin(conformalLat(phi0)));
    let xi = xi0;
    for (let k = 0; k < 4; k++) xi += h[k] * Math.sin(2 * (k + 1) * xi0);
    M0 = B * xi;
  }
  return {
    method: 'Mercator transverse',
    forward(lon, lat) {
      const beta = conformalLat(lat * D2R);
      const eta0 = Math.atanh(Math.cos(beta) * Math.sin(lon * D2R - l0));
      const xi0 = Math.asin(Math.sin(beta) * Math.cosh(eta0));
      let xi = xi0, eta = eta0;
      for (let k = 0; k < 4; k++) {
        const j = 2 * (k + 1);
        xi += h[k] * Math.sin(j * xi0) * Math.cosh(j * eta0);
        eta += h[k] * Math.cos(j * xi0) * Math.sinh(j * eta0);
      }
      return [p.falseE + p.k0 * B * eta, p.falseN + p.k0 * (B * xi - M0)];
    },
    inverse(x, y) {
      const eta1 = (x - p.falseE) / (B * p.k0);
      const xi1 = (y - p.falseN + p.k0 * M0) / (B * p.k0);
      let xi0 = xi1, eta0 = eta1;
      for (let k = 0; k < 4; k++) {
        const j = 2 * (k + 1);
        xi0 -= hi[k] * Math.sin(j * xi1) * Math.cosh(j * eta1);
        eta0 -= hi[k] * Math.cos(j * xi1) * Math.sinh(j * eta1);
      }
      const beta = Math.asin(Math.sin(xi0) / Math.cosh(eta0));
      const Q1 = Math.asinh(Math.tan(beta));
      let Q = Q1;
      for (let i = 0; i < 20; i++) {
        const next = Q1 + e * Math.atanh(e * Math.tanh(Q));
        if (Math.abs(next - Q) < 1e-14) { Q = next; break; }
        Q = next;
      }
      return [(l0 + Math.asin(Math.tanh(eta0) / Math.cos(beta))) * R2D, Math.atan(Math.sinh(Q)) * R2D];
    },
  };
}

/** Albers conique équivalente (EPSG 9822, Snyder § 14). */
export function albersEqualArea(
  el: Ellipsoid,
  p: { latOrigin: number; lonOrigin: number; lat1: number; lat2: number; falseE: number; falseN: number },
): Projection {
  const { e2, e } = ecc(el);
  const q = (phi: number) => {
    const s = Math.sin(phi);
    return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)));
  };
  const m = (phi: number) => Math.cos(phi) / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const p1 = p.lat1 * D2R, p2 = p.lat2 * D2R, l0 = p.lonOrigin * D2R;
  const m1 = m(p1), m2 = m(p2), q1 = q(p1), q2 = q(p2);
  const n = (m1 * m1 - m2 * m2) / (q2 - q1);
  const C = m1 * m1 + n * q1;
  const rho0 = (el.a * Math.sqrt(C - n * q(p.latOrigin * D2R))) / n;
  return {
    method: 'Albers équivalente',
    forward(lon, lat) {
      const rho = (el.a * Math.sqrt(C - n * q(lat * D2R))) / n;
      const th = n * (lon * D2R - l0);
      return [p.falseE + rho * Math.sin(th), p.falseN + rho0 - rho * Math.cos(th)];
    },
    inverse(x, y) {
      const dx = x - p.falseE, dy = rho0 - (y - p.falseN);
      const rho = Math.hypot(dx, dy);
      const th = Math.atan2(dx, dy);
      const qq = (C - (rho * rho * n * n) / (el.a * el.a)) / n;
      let phi = Math.asin(Math.max(-1, Math.min(1, qq / 2)));
      for (let i = 0; i < 25; i++) {
        const s = Math.sin(phi), c = Math.cos(phi);
        const d = ((1 - e2 * s * s) ** 2 / (2 * c)) * (qq / (1 - e2) - s / (1 - e2 * s * s) + (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)));
        phi += d;
        if (Math.abs(d) < 1e-14) break;
      }
      return [(l0 + th / n) * R2D, phi * R2D];
    },
  };
}

/** UTM d'un fuseau donné (hémisphère nord ou sud). */
function utm(el: Ellipsoid, zone: number, south: boolean) {
  return transverseMercator(el, { latOrigin: 0, lonOrigin: zone * 6 - 183, k0: 0.9996, falseE: 500000, falseN: south ? 10000000 : 0 });
}

/**
 * Projection associée à un code EPSG, ou `null` si le CRS n'est pas pris en
 * charge. Couvre les CRS les plus fréquents pour des MNT de France et des
 * États-Unis.
 */
export function projectionForEpsg(epsg: number): Projection | null {
  if (epsg === 2154 || epsg === 9794)
    return lambertConformal2SP(GRS80, { latOrigin: 46.5, lonOrigin: 3, lat1: 49, lat2: 44, falseE: 700000, falseN: 6600000 });
  if (epsg >= 3942 && epsg <= 3950) {
    const z = epsg - 3900; // CC42 … CC50
    return lambertConformal2SP(GRS80, { latOrigin: z, lonOrigin: 3, lat1: z - 0.75, lat2: z + 0.75, falseE: 1700000, falseN: 1200000 + (z - 42) * 1000000 });
  }
  if (epsg >= 32601 && epsg <= 32660) return utm(WGS84, epsg - 32600, false);
  if (epsg >= 32701 && epsg <= 32760) return utm(WGS84, epsg - 32700, true);
  if (epsg >= 25828 && epsg <= 25838) return utm(GRS80, epsg - 25800, false);
  if (epsg >= 26901 && epsg <= 26923) return utm(GRS80, epsg - 26900, false);
  if (epsg === 5070) return albersEqualArea(GRS80, { latOrigin: 23, lonOrigin: -96, lat1: 29.5, lat2: 45.5, falseE: 0, falseN: 0 });
  return null;
}
