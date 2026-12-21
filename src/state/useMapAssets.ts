import { useMemo } from 'react';
import { BaseLayer } from '../types';
import { TerrainModel } from '../lib/hydro';
import {
  contourInterval,
  contourLines,
  ContourLine,
  maskOutline,
  renderAccumulation,
  renderLandCover,
  renderRelief,
  renderSlope,
} from '../lib/render';

interface Assets {
  rasters: Partial<Record<BaseLayer, string>>;
  contours?: ContourLine[];
  boundary?: string;
  zones?: { natura2000: string; znieff: string; trameBleue: string };
}

const cache = new WeakMap<TerrainModel, Assets>();

function assetsFor(t: TerrainModel): Assets {
  let a = cache.get(t);
  if (!a) {
    a = { rasters: {} };
    cache.set(t, a);
  }
  return a;
}

export function getBaseRaster(t: TerrainModel, base: BaseLayer) {
  const a = assetsFor(t);
  if (!a.rasters[base]) {
    a.rasters[base] =
      base === 'relief'
        ? renderRelief(t)
        : base === 'slope'
          ? renderSlope(t)
          : base === 'landcover'
            ? renderLandCover(t, t.landCover)
            : renderAccumulation(t);
  }
  return a.rasters[base]!;
}

export function getContours(t: TerrainModel) {
  const a = assetsFor(t);
  if (!a.contours) a.contours = contourLines(t, t.source === 'synthetic' ? (t.stats.reliefM > 1800 ? 100 : 80) : contourInterval(t.stats.reliefM));
  return a.contours;
}

export function getBoundary(t: TerrainModel) {
  const a = assetsFor(t);
  if (!a.boundary) a.boundary = maskOutline(t.mask, t.grid);
  return a.boundary;
}

export function getZoneOutlines(t: TerrainModel) {
  const a = assetsFor(t);
  if (!a.zones) {
    a.zones = {
      natura2000: maskOutline(t.zones.natura2000, t.grid),
      znieff: maskOutline(t.zones.znieff, t.grid),
      trameBleue: maskOutline(t.zones.trameBleue, t.grid),
    };
  }
  return a.zones;
}

export function useBaseRaster(t: TerrainModel, base: BaseLayer) {
  return useMemo(() => getBaseRaster(t, base), [t, base]);
}
