/**
 * Écriture minimale de GeoTIFF pour les tests (petit-boutiste, une bande,
 * en bandes de lignes, compression aucune ou Deflate). Permet de fabriquer
 * des fichiers aux métadonnées contrôlées : CRS, unités, NoData, erreurs.
 */
import { deflateSync } from 'node:zlib';

export interface TiffSpec {
  width: number;
  height: number;
  data: ArrayLike<number>;
  type?: 'float32' | 'int16' | 'uint8';
  compression?: 'none' | 'deflate';
  rowsPerStrip?: number;
  pixelScale?: [number, number];
  tiepoint?: [number, number]; // X, Y du coin haut-gauche
  transformation?: number[]; // 16 valeurs
  /** Clés GeoTIFF : identifiant → valeur (SHORT) */
  geoKeys?: Record<number, number>;
  noData?: string;
  bands?: number;
}

export const GK = {
  GTModelType: 1024,
  GTRasterType: 1025,
  GeographicType: 2048,
  GeogAngularUnits: 2054,
  ProjectedCSType: 3072,
  ProjLinearUnits: 3076,
  VerticalUnits: 4099,
} as const;

type Entry = { tag: number; type: number; values: number[] | string };
const TYPE_SIZE: Record<number, number> = { 2: 1, 3: 2, 4: 4, 12: 8 };

export function writeTiff(s: TiffSpec): ArrayBuffer {
  const type = s.type ?? 'float32';
  const bands = s.bands ?? 1;
  const bps = type === 'float32' ? 4 : type === 'int16' ? 2 : 1;
  const rps = s.rowsPerStrip ?? Math.max(1, Math.floor(8192 / (s.width * bps * bands)));
  const strips: Uint8Array[] = [];
  for (let y0 = 0; y0 < s.height; y0 += rps) {
    const rows = Math.min(rps, s.height - y0);
    const buf = new ArrayBuffer(rows * s.width * bps * bands);
    const dv = new DataView(buf);
    for (let i = 0; i < rows * s.width; i++) {
      const v = s.data[y0 * s.width + i];
      for (let b = 0; b < bands; b++) {
        const o = (i * bands + b) * bps;
        const vb = b === 0 ? v : 0;
        if (type === 'float32') dv.setFloat32(o, vb, true);
        else if (type === 'int16') dv.setInt16(o, vb, true);
        else dv.setUint8(o, vb);
      }
    }
    const raw = new Uint8Array(buf);
    strips.push(s.compression === 'deflate' ? new Uint8Array(deflateSync(raw)) : raw);
  }
  const entries: Entry[] = [
    { tag: 256, type: 4, values: [s.width] },
    { tag: 257, type: 4, values: [s.height] },
    { tag: 258, type: 3, values: new Array(bands).fill(bps * 8) },
    { tag: 259, type: 3, values: [s.compression === 'deflate' ? 8 : 1] },
    { tag: 262, type: 3, values: [1] },
    { tag: 273, type: 4, values: strips.map(() => 0) },
    { tag: 277, type: 3, values: [bands] },
    { tag: 278, type: 4, values: [rps] },
    { tag: 279, type: 4, values: strips.map((b) => b.length) },
    { tag: 284, type: 3, values: [1] },
    { tag: 339, type: 3, values: new Array(bands).fill(type === 'float32' ? 3 : type === 'int16' ? 2 : 1) },
  ];
  if (s.pixelScale) entries.push({ tag: 33550, type: 12, values: [s.pixelScale[0], s.pixelScale[1], 0] });
  if (s.tiepoint) entries.push({ tag: 33922, type: 12, values: [0, 0, 0, s.tiepoint[0], s.tiepoint[1], 0] });
  if (s.transformation) entries.push({ tag: 34264, type: 12, values: s.transformation });
  if (s.geoKeys) {
    const keys = Object.entries(s.geoKeys).map(([k, v]) => [Number(k), v] as const).sort((a, b) => a[0] - b[0]);
    const dir = [1, 1, 0, keys.length];
    for (const [k, v] of keys) dir.push(k, 0, 1, v);
    entries.push({ tag: 34735, type: 3, values: dir });
  }
  if (s.noData !== undefined) entries.push({ tag: 42113, type: 2, values: s.noData + '\0' });
  entries.sort((a, b) => a.tag - b.tag);

  const count = (e: Entry) => (typeof e.values === 'string' ? e.values.length : e.values.length);
  const ifdSize = 2 + entries.length * 12 + 4;
  let extra = 8 + ifdSize;
  const extraOffsets = new Map<Entry, number>();
  for (const e of entries) {
    const n = count(e) * TYPE_SIZE[e.type];
    if (n > 4) {
      extraOffsets.set(e, extra);
      extra += n + (n % 2);
    }
  }
  let dataOff = extra;
  const stripOffsets = strips.map((b) => {
    const o = dataOff;
    dataOff += b.length;
    return o;
  });
  (entries.find((e) => e.tag === 273)!.values as number[]).splice(0, strips.length, ...stripOffsets);

  const out = new ArrayBuffer(dataOff);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);
  dv.setUint8(0, 0x49);
  dv.setUint8(1, 0x49);
  dv.setUint16(2, 42, true);
  dv.setUint32(4, 8, true);
  dv.setUint16(8, entries.length, true);
  const writeVals = (e: Entry, at: number) => {
    if (typeof e.values === 'string') {
      for (let i = 0; i < e.values.length; i++) dv.setUint8(at + i, e.values.charCodeAt(i));
      return;
    }
    e.values.forEach((v, i) => {
      if (e.type === 3) dv.setUint16(at + i * 2, v, true);
      else if (e.type === 4) dv.setUint32(at + i * 4, v, true);
      else if (e.type === 12) dv.setFloat64(at + i * 8, v, true);
    });
  };
  entries.forEach((e, k) => {
    const p = 10 + k * 12;
    dv.setUint16(p, e.tag, true);
    dv.setUint16(p + 2, e.type, true);
    dv.setUint32(p + 4, count(e), true);
    const off = extraOffsets.get(e);
    if (off !== undefined) {
      dv.setUint32(p + 8, off, true);
      writeVals(e, off);
    } else writeVals(e, p + 8);
  });
  dv.setUint32(10 + entries.length * 12, 0, true);
  strips.forEach((b, i) => u8.set(b, stripOffsets[i]));
  return out;
}
