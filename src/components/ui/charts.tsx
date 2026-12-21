import React, { useId, useMemo, useRef, useState } from 'react';
import { fmt } from './ui';

// ---------------------------------------------------------------------------
// Mini-courbe
// ---------------------------------------------------------------------------
export function Sparkline({
  values,
  color = '#22d3ee',
  height = 36,
  className,
}: {
  values: number[];
  color?: string;
  height?: number;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const w = 120;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, height - 3 - ((v - min) / span) * (height - 8)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={className} style={{ height }}>
      <defs>
        <linearGradient id={`sg-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line}L${w} ${height}L0 ${height}Z`} fill={`url(#sg-${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.4" fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Graphique linéaire générique avec info-bulle
// ---------------------------------------------------------------------------
export interface Series {
  points: { x: number; y: number }[];
  color: string;
  fill?: boolean;
  dashed?: boolean;
  width?: number;
  label?: string;
}

export interface LineChartProps {
  series: Series[];
  xDomain: [number, number];
  yDomain: [number, number];
  height?: number;
  xTicks: number[];
  yTicks: number[];
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  xLabel?: string;
  yLabel?: string;
  marker?: { x?: number; y?: number; color: string; label?: string };
  tooltip?: (x: number) => React.ReactNode;
  onScrub?: (x: number) => void;
  svgRef?: React.Ref<SVGSVGElement>;
  className?: string;
  theme?: 'dark' | 'light';
}

export function LineChart({
  series,
  xDomain,
  yDomain,
  height = 260,
  xTicks,
  yTicks,
  formatX = (v) => fmt(v, 1),
  formatY = (v) => fmt(v),
  xLabel,
  yLabel,
  marker,
  tooltip,
  onScrub,
  svgRef,
  className,
  theme = 'dark',
}: LineChartProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const W = 640;
  const H = height;
  const pad = { l: 52, r: 16, t: 14, b: xLabel ? 42 : 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const sx = (x: number) => pad.l + ((x - xDomain[0]) / (xDomain[1] - xDomain[0])) * iw;
  const sy = (y: number) => pad.t + ih - ((y - yDomain[0]) / (yDomain[1] - yDomain[0])) * ih;
  const [hoverX, setHoverX] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const grid = theme === 'dark' ? 'rgb(148 180 220 / 0.1)' : '#e2e8f0';
  const tick = theme === 'dark' ? '#7b8fae' : '#64748b';

  const paths = useMemo(
    () =>
      series.map((s) => {
        // Valeurs non finies : lacunes (le tracé est interrompu, rien n'est interpolé).
        let pen = false;
        const d = s.points
          .map((p) => {
            if (!Number.isFinite(p.y)) {
              pen = false;
              return '';
            }
            const seg = `${pen ? 'L' : 'M'}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`;
            pen = true;
            return seg;
          })
          .join('');
        const area = s.fill
          ? `${d}L${sx(s.points[s.points.length - 1].x).toFixed(1)} ${sy(yDomain[0])}L${sx(s.points[0].x).toFixed(1)} ${sy(yDomain[0])}Z`
          : null;
        return { d, area };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, xDomain[0], xDomain[1], yDomain[0], yDomain[1], H],
  );

  const toDataX = (clientX: number) => {
    const el = wrap.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    const x = xDomain[0] + ((px - pad.l) / iw) * (xDomain[1] - xDomain[0]);
    return Math.max(xDomain[0], Math.min(xDomain[1], x));
  };

  return (
    <div
      ref={wrap}
      className={`relative select-none ${className ?? ''}`}
      onPointerMove={(e) => {
        const x = toDataX(e.clientX);
        setHoverX(x);
        if (x !== null && onScrub && e.buttons === 1) onScrub(x);
      }}
      onPointerDown={(e) => {
        const x = toDataX(e.clientX);
        if (x !== null && onScrub) onScrub(x);
      }}
      onPointerLeave={() => setHoverX(null)}
    >
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" xmlns="http://www.w3.org/2000/svg">
        <defs>
          {series.map((s, k) => (
            <linearGradient key={k} id={`lc-${id}-${k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.38" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>
        {yTicks.map((v) => (
          <g key={`y${v}`}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={grid} strokeDasharray="3 4" />
            <text x={pad.l - 8} y={sy(v) + 3.5} textAnchor="end" fontSize="10.5" fill={tick} fontFamily="JetBrains Mono Variable, monospace">
              {formatY(v)}
            </text>
          </g>
        ))}
        {xTicks.map((v) => (
          <text key={`x${v}`} x={sx(v)} y={H - pad.b + 17} textAnchor="middle" fontSize="10.5" fill={tick} fontFamily="JetBrains Mono Variable, monospace">
            {formatX(v)}
          </text>
        ))}
        {xLabel && (
          <text x={pad.l + iw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill={tick} fontFamily="Inter Variable, sans-serif">
            {xLabel}
          </text>
        )}
        {yLabel && (
          <text
            transform={`translate(12 ${pad.t + ih / 2}) rotate(-90)`}
            textAnchor="middle"
            fontSize="11"
            fill={tick}
            fontFamily="Inter Variable, sans-serif"
          >
            {yLabel}
          </text>
        )}
        {paths.map((p, k) => (
          <g key={k}>
            {p.area && <path d={p.area} fill={`url(#lc-${id}-${k})`} />}
            <path
              d={p.d}
              fill="none"
              stroke={series[k].color}
              strokeWidth={series[k].width ?? 2.4}
              strokeDasharray={series[k].dashed ? '5 5' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </g>
        ))}
        {marker?.x !== undefined && (
          <line x1={sx(marker.x)} x2={sx(marker.x)} y1={pad.t} y2={pad.t + ih} stroke={marker.color} strokeWidth="1.5" strokeDasharray="4 3" />
        )}
        {marker?.y !== undefined && (
          <line x1={pad.l} x2={W - pad.r} y1={sy(marker.y)} y2={sy(marker.y)} stroke={marker.color} strokeWidth="1.5" strokeDasharray="4 3" />
        )}
        {hoverX !== null && tooltip && (
          <line x1={sx(hoverX)} x2={sx(hoverX)} y1={pad.t} y2={pad.t + ih} stroke="rgb(241 247 255 / 0.35)" strokeWidth="1" />
        )}
      </svg>
      {hoverX !== null && tooltip && (
        <div
          className="pointer-events-none absolute top-2 z-10 glass rounded-xl px-3 py-2 text-xs text-ink-100 min-w-[150px]"
          style={{
            left: `${(sx(hoverX) / W) * 100}%`,
            transform: sx(hoverX) > W * 0.6 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
          }}
        >
          {tooltip(hoverX)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Anneau de répartition
// ---------------------------------------------------------------------------
export function Donut({
  parts,
  size = 140,
  thickness = 16,
  center,
  svgRef,
}: {
  parts: { value: number; color: string; label: string }[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
  svgRef?: React.Ref<SVGSVGElement>;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  let offset = 0;
  const gap = parts.filter((p) => p.value > 0).length > 1 ? 2 : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg ref={svgRef} width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" xmlns="http://www.w3.org/2000/svg">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(148 180 220 / 0.08)" strokeWidth={thickness} />
        {parts.map((p) => {
          const len = (p.value / total) * c;
          const el = (
            <circle
              key={p.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={thickness}
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`}
              strokeDashoffset={-offset}
              style={{ transition: 'stroke-dasharray 0.5s, stroke-dashoffset 0.5s' }}
            >
              <title>{p.label}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
      </svg>
      {center && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>}
    </div>
  );
}

export const niceTicks = (min: number, max: number, count = 5) => {
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
};
