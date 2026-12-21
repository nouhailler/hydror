/**
 * Stations hydrométriques réelles (Hub'Eau, USGS) sur la carte d'un MNT
 * importé. Symbole distinct des stations fictives des bassins de démonstration.
 */
import React from 'react';
import { useObs } from '../../state/ObsState';

export const OBS_COLOR = '#c4b5fd';

export function ObsStationMarkers({ k }: { k: number }) {
  const { stations, selectedId, selectFromMap } = useObs();
  return (
    <g data-testid="obs-markers">
      {stations
        .filter((s) => s.col !== null)
        .map((s) => {
          const sel = s.id === selectedId;
          return (
            <g
              key={s.id}
              data-station={s.id}
              transform={`translate(${s.col! + 0.5} ${s.row! + 0.5}) scale(${0.6 / k})`}
              onClick={(e) => {
                e.stopPropagation();
                selectFromMap(s.id);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ cursor: 'pointer' }}
            >
              <path
                d="M0 -3.4 L3 2.1 L-3 2.1 Z"
                fill="#020617"
                stroke={OBS_COLOR}
                strokeWidth={sel ? 2 : 1.3}
                strokeLinejoin="round"
                opacity={s.active === false ? 0.6 : 1}
                transform={sel ? 'scale(1.3)' : undefined}
              />
              <circle r="1" cy="0.3" fill={s.inBasin ? OBS_COLOR : '#64748b'} />
              {sel && (
                <text y={-6} textAnchor="middle" fontSize="4.2" fontWeight="600" fill="#f1f5f9" stroke="#020617" strokeWidth="1.4" paintOrder="stroke" fontFamily="Inter Variable, sans-serif">
                  {s.name}
                </text>
              )}
              <title>{`${s.name} (${s.id})${s.areaKm2 ? ` · ${s.areaKm2.toFixed(0)} km² publiés` : ''}`}</title>
            </g>
          );
        })}
    </g>
  );
}
