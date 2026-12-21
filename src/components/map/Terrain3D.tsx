import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { StreamNetwork, TerrainModel } from '../../lib/hydro';
import { hypsoColor } from '../../lib/render';
import { LAND_COVER_CLASSES } from '../../data/basins';
import { BaseLayer } from '../../types';
import { Slider } from '../ui/ui';

/** Pas d'échantillonnage : 2 pour la grille synthétique 144², ~72 sommets par côté au-delà. */
const stepFor = (w: number, h: number) => Math.max(2, Math.ceil(Math.max(w, h) / 72));

/**
 * Vue 3D du MNT : rendu oblique par algorithme du peintre (quadrilatères
 * triés de l'arrière vers l'avant), ombrage lambertien, réseau drapé.
 */
export function Terrain3D({
  terrain,
  network,
  base,
  showStreams,
}: {
  terrain: TerrainModel;
  network: StreamNetwork;
  base: BaseLayer;
  showStreams: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [azimuth, setAzimuth] = useState(-0.5);
  const [exaggeration, setExaggeration] = useState(1.6);
  const [zoom, setZoom] = useState(1);
  const [spinning, setSpinning] = useState(true);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const drag = useRef<{ x: number; az: number } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!spinning) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      setAzimuth((a) => a + (now - last) * 0.00012);
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [spinning]);

  // Couleurs et normales précalculées par sommet
  const vertices = useMemo(() => {
    const { w: W, h: H, dxKm, dyKm } = terrain.grid;
    const STEP = stepFor(W, H);
    const cols = Math.floor((W - 1) / STEP) + 1;
    const rows = Math.floor((H - 1) / STEP) + 1;
    const colors: [number, number, number][] = [];
    const zs: number[] = [];
    const inside: boolean[] = [];
    const { minElevationM, reliefM } = terrain.stats;
    const dxM = dxKm * 1000;
    const dyM = dyKm * 1000;
    const z = (i: number) => terrain.elev[i];
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const x = Math.min(W - 1, gx * STEP);
        const y = Math.min(H - 1, gy * STEP);
        const i = y * W + x;
        const rel = (z(i) - minElevationM) / reliefM;
        let c: [number, number, number];
        if (base === 'landcover' && terrain.landCover[i] < LAND_COVER_CLASSES.length) {
          const hex = LAND_COVER_CLASSES[terrain.landCover[i]].color;
          c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
        } else c = hypsoColor(rel);
        // Ombrage
        const xl = Math.max(0, x - STEP);
        const xr = Math.min(W - 1, x + STEP);
        const yu = Math.max(0, y - STEP);
        const yd = Math.min(H - 1, y + STEP);
        // Pente nulle si un voisin est NoData (NaN)
        const dzdx = (z(y * W + xr) - z(y * W + xl)) / ((xr - xl) * dxM) || 0;
        const dzdy = (z(yd * W + x) - z(yu * W + x)) / ((yd - yu) * dyM) || 0;
        const len = Math.hypot(dzdx * 2.5, dzdy * 2.5, 1);
        const lambert = Math.max(0.15, (-dzdx * 2.5 * -0.55 + -dzdy * 2.5 * -0.55 + 0.63) / len);
        const k = 0.35 + 0.85 * lambert;
        colors.push([c[0] * k, c[1] * k, c[2] * k]);
        zs.push(z(i));
        inside.push(!!terrain.mask[i]);
      }
    }
    return { cols, rows, step: STEP, colors, zs, inside };
  }, [terrain, base]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);

    const { cols, rows, step: STEP, colors, zs, inside } = vertices;
    const { w: W, h: H, dxKm, dyKm } = terrain.grid;
    // Unités de projection : la maille moyenne ; x et y mis à l'échelle de dx et dy
    const ref = Math.sqrt(dxKm * dyKm);
    const kx = dxKm / ref;
    const ky = dyKm / ref;
    const span = Math.max(W * kx, H * ky);
    const cosA = Math.cos(azimuth);
    const sinA = Math.sin(azimuth);
    const tilt = 0.95;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const s = (Math.min(size.w, size.h * 1.35) / (span * 1.05)) * zoom;
    const zMid = terrain.stats.minElevationM + terrain.stats.reliefM / 2;
    const zScale = (exaggeration / (ref * 1000)) * 1.0;
    const cxp = (W * kx) / 2;
    const cyp = (H * ky) / 2;
    const project = (x: number, y: number, z: number) => {
      const px = x * kx - cxp;
      const py = y * ky - cyp;
      const xr = px * cosA - py * sinA;
      const yr = px * sinA + py * cosA;
      return {
        sx: size.w / 2 + xr * s,
        sy: size.h * 0.56 + yr * s * cosT - (z - zMid) * zScale * s * sinT,
        depth: yr,
      };
    };
    const pts = new Array(cols * rows);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const v = gy * cols + gx;
        pts[v] = project(Math.min(W - 1, gx * STEP), Math.min(H - 1, gy * STEP), zs[v]);
      }
    }
    const quads: number[] = [];
    for (let gy = 0; gy < rows - 1; gy++)
      for (let gx = 0; gx < cols - 1; gx++) {
        const v = gy * cols + gx;
        // Quadrilatères touchant une cellule NoData : non dessinés
        if (Number.isNaN(zs[v]) || Number.isNaN(zs[v + 1]) || Number.isNaN(zs[v + cols]) || Number.isNaN(zs[v + cols + 1])) continue;
        quads.push(v);
      }
    quads.sort((a, b) => pts[a].depth + pts[a + cols + 1].depth - (pts[b].depth + pts[b + cols + 1].depth));
    for (const v of quads) {
      const a = pts[v];
      const b = pts[v + 1];
      const d = pts[v + cols + 1];
      const e = pts[v + cols];
      const ca = colors[v];
      const cb = colors[v + cols + 1];
      const isIn = inside[v] || inside[v + cols + 1];
      const dim = isIn ? 1 : 0.42;
      const r = ((ca[0] + cb[0]) / 2) * dim;
      const g = ((ca[1] + cb[1]) / 2) * dim;
      const bl = ((ca[2] + cb[2]) / 2) * dim + (isIn ? 0 : 10);
      const fill = `rgb(${r | 0},${g | 0},${bl | 0})`;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.lineTo(e.sx, e.sy);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.6;
      ctx.fill();
      ctx.stroke();
    }
    if (showStreams) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const chain of network.chains) {
        if (chain.order < 2) continue;
        ctx.beginPath();
        chain.points.forEach(([x, y], k) => {
          const i = Math.min(H - 1, Math.floor(y)) * W + Math.min(W - 1, Math.floor(x));
          const p = project(x, y, (terrain.elev[i] || zMid) + 8);
          if (k) ctx.lineTo(p.sx, p.sy);
          else ctx.moveTo(p.sx, p.sy);
        });
        ctx.strokeStyle = chain.order >= network.maxOrder - 1 ? '#67e8f9' : '#7dd3fc';
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 0.6 + chain.order * 0.55;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }, [vertices, azimuth, exaggeration, zoom, size, terrain, network, showStreams]);

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0 cursor-grab active:cursor-grabbing"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, az: azimuth };
        setSpinning(false);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        setAzimuth(drag.current.az + (e.clientX - drag.current.x) * 0.008);
      }}
      onPointerUp={() => (drag.current = null)}
      onWheel={(e) => setZoom((z) => Math.min(3, Math.max(0.6, z * (e.deltaY < 0 ? 1.1 : 0.9))))}
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgb(30_64_110/0.45),transparent_70%)]" />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ width: size.w, height: size.h }} />
      <div
        className="absolute left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 glass rounded-2xl px-4 py-2.5 flex items-center gap-4 z-20"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => setSpinning((v) => !v)}
          className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/10 flex items-center justify-center text-ink-100"
          aria-label={spinning ? 'Arrêter la rotation' : 'Rotation automatique'}
        >
          {spinning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <label className="flex items-center gap-2 text-xs text-ink-300">
          <span className="whitespace-nowrap">Exagération ×{exaggeration.toFixed(1)}</span>
          <Slider label="Exagération verticale" value={exaggeration} min={0.6} max={4} step={0.1} onChange={setExaggeration} className="w-28" />
        </label>
        <button
          onClick={() => {
            setAzimuth(-0.5);
            setZoom(1);
            setExaggeration(1.6);
          }}
          className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/10 flex items-center justify-center text-ink-100"
          aria-label="Réinitialiser la vue 3D"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
