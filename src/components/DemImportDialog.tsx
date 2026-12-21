import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CircleX, Crop, FileUp, Info, Mountain, RotateCcw } from 'lucide-react';
import { useAppState } from '../state/AppState';
import { IMPORTED_DEFAULTS } from '../data/basins';
import { hypsoColor } from '../lib/render';
import { inspectDemFile, importDemFile, DemTaskError } from '../lib/dem/client';
import type { InspectResult } from '../lib/dem/protocol';
import type { DemIssue } from '../lib/dem/metadata';
import { MAX_ANALYSIS_CELLS, planImport, type ImportPlan, type PixelWindow } from '../lib/dem/plan';
import { createImportedBasin, type HydroParams } from '../lib/dem/importedBasins';
import { Badge, Button, CloseButton, cx, fmt, Modal, ProgressBar } from './ui/ui';

const UNITS = [
  { id: 'm', label: 'Mètres (ou unité déclarée)', scale: 1 },
  { id: 'dm', label: 'Décimètres', scale: 0.1 },
  { id: 'cm', label: 'Centimètres', scale: 0.01 },
  { id: 'ft', label: 'Pieds (non déclarés)', scale: 0.3048 },
] as const;

const input =
  'h-9 px-3 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/10 text-sm text-ink-50 placeholder:text-ink-500 focus:outline-none focus:ring-cyan-300/50 w-full';

const fmtBytes = (b: number) => (b > 1e6 ? `${fmt(b / 1e6, 1)} Mo` : `${fmt(b / 1e3, 0)} ko`);

function IssueList({ issues }: { issues: DemIssue[] }) {
  if (!issues.length) return null;
  const order = { error: 0, warning: 1, info: 2 } as const;
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Contrôles du fichier">
      {[...issues]
        .sort((a, b) => order[a.level] - order[b.level])
        .map((i, k) => (
          <li
            key={k}
            className={cx(
              'flex gap-2 text-[12px] leading-snug rounded-xl px-3 py-2 ring-1 ring-inset',
              i.level === 'error' && 'bg-rose-400/[0.08] ring-rose-300/25 text-rose-100',
              i.level === 'warning' && 'bg-amber-300/[0.07] ring-amber-200/20 text-amber-100',
              i.level === 'info' && 'bg-white/[0.03] ring-white/[0.06] text-ink-300',
            )}
          >
            {i.level === 'error' ? <CircleX className="w-4 h-4 shrink-0 mt-px" /> : i.level === 'warning' ? <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> : <Info className="w-4 h-4 shrink-0 mt-px" />}
            <span>{i.message}</span>
          </li>
        ))}
    </ul>
  );
}

/** Aperçu ombré du MNT avec sélection d'une zone de découpage à la souris. */
function Preview({
  result,
  win,
  onWindow,
}: {
  result: InspectResult;
  win: PixelWindow | null;
  onWindow: (w: PixelWindow | null) => void;
}) {
  const p = result.preview!;
  const meta = result.meta!;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = p.w;
    c.height = p.h;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(p.w, p.h);
    const range = Math.max(1, p.max - p.min);
    const z = (x: number, y: number) => p.data[Math.min(p.h - 1, Math.max(0, y)) * p.w + Math.min(p.w - 1, Math.max(0, x))];
    // Ombrage approché (pas de l'aperçu en mètres)
    const sx = (meta.pixelXm * meta.width) / p.w;
    const sy = (meta.pixelYm * meta.height) / p.h;
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        const v = z(x, y);
        const o = (y * p.w + x) * 4;
        if (v !== v) {
          img.data[o + 3] = 0;
          continue;
        }
        const dzdx = (z(x + 1, y) - z(x - 1, y)) / (2 * sx) || 0;
        const dzdy = (z(x, y + 1) - z(x, y - 1)) / (2 * sy) || 0;
        const shade = Math.max(0.35, Math.min(1.15, 0.85 - (dzdx - dzdy) * 1.6));
        const [r, g, b] = hypsoColor((v - p.min) / range);
        img.data[o] = r * shade;
        img.data[o + 1] = g * shade;
        img.data[o + 2] = b * shade;
        img.data[o + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  }, [p, meta]);

  // Coordonnées : fraction de l'aperçu → pixels source
  const toFrac = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const rect = drag
    ? { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) }
    : win
      ? { x: win[0] / meta.width, y: win[1] / meta.height, w: (win[2] - win[0]) / meta.width, h: (win[3] - win[1]) / meta.height }
      : null;
  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative rounded-2xl overflow-hidden ring-1 ring-inset ring-white/10 bg-[repeating-conic-gradient(#0f1c30_0%_25%,#0b1626_0%_50%)] bg-[length:14px_14px] touch-none cursor-crosshair select-none"
        style={{ aspectRatio: `${meta.width * meta.pixelXm} / ${meta.height * meta.pixelYm}` }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          const f = toFrac(e);
          setDrag({ x0: f.x, y0: f.y, x1: f.x, y1: f.y });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const f = toFrac(e);
          setDrag({ ...drag, x1: f.x, y1: f.y });
        }}
        onPointerUp={() => {
          if (!drag) return;
          const x0 = Math.floor(Math.min(drag.x0, drag.x1) * meta.width);
          const x1 = Math.ceil(Math.max(drag.x0, drag.x1) * meta.width);
          const y0 = Math.floor(Math.min(drag.y0, drag.y1) * meta.height);
          const y1 = Math.ceil(Math.max(drag.y0, drag.y1) * meta.height);
          setDrag(null);
          if (x1 - x0 >= 16 && y1 - y0 >= 16) onWindow([x0, y0, x1, y1]);
        }}
        aria-label="Aperçu du MNT : faire glisser pour découper une zone"
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ imageRendering: 'pixelated' }} />
        {rect && (
          <div
            className="absolute ring-2 ring-cyan-300 bg-cyan-300/10 shadow-[0_0_0_9999px_rgba(3,10,20,0.45)]"
            style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
          />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-400">
        <span className="flex items-center gap-1.5">
          <Crop className="w-3.5 h-3.5" />
          {win ? `Découpage : ${win[2] - win[0]} × ${win[3] - win[1]} pixels` : 'Faire glisser sur l’aperçu pour découper une zone (facultatif)'}
        </span>
        {win && (
          <button onClick={() => onWindow(null)} className="flex items-center gap-1 text-cyan-200 hover:text-cyan-100">
            <RotateCcw className="w-3 h-3" /> Emprise entière
          </button>
        )}
      </div>
      <div className="text-[11px] text-ink-400">
        Aperçu sous-échantillonné ({p.w} × {p.h}) : altitudes {fmt(p.min)} – {fmt(p.max)} m
        {p.noDataFraction > 0 && <> · {fmt(p.noDataFraction * 100, 1)} % NoData</>}
      </div>
    </div>
  );
}

function NumberField({ label, value, onChange, step, min, max, hint }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; hint?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-ink-300">{label}</span>
      <input
        type="number"
        className={input}
        value={Number.isFinite(value) ? value : ''}
        step={step}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <span className="text-[10px] text-ink-500">{hint}</span>}
    </label>
  );
}

export function DemImportDialog() {
  const { demImportOpen, setDemImportOpen, addImportedBasin, notify } = useAppState();
  const [file, setFile] = useState<File | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [result, setResult] = useState<InspectResult | null>(null);
  const [error, setError] = useState<{ message: string; issues: DemIssue[] } | null>(null);
  const [name, setName] = useState('');
  const [declaredSource, setDeclaredSource] = useState('');
  const [declaredLicence, setDeclaredLicence] = useState('');
  const [unit, setUnit] = useState<(typeof UNITS)[number]['id']>('m');
  const [cellMode, setCellMode] = useState<'auto' | 'custom'>('auto');
  const [cellM, setCellM] = useState(50);
  const [win, setWin] = useState<PixelWindow | null>(null);
  const [params, setParams] = useState<HydroParams>({ ...IMPORTED_DEFAULTS });
  const [progress, setProgress] = useState<{ stage: string; fraction: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setFile(null);
    setResult(null);
    setError(null);
    setWin(null);
    setProgress(null);
    setUnit('m');
    setCellMode('auto');
  };
  const close = () => {
    if (progress) return;
    setDemImportOpen(false);
    reset();
  };

  const pick = async (f: File) => {
    reset();
    setFile(f);
    setName(f.name.replace(/\.(tiff?|gtiff)$/i, ''));
    if (!/\.(tiff?|gtiff)$/i.test(f.name)) {
      setError({ message: 'Seuls les fichiers GeoTIFF (.tif, .tiff) sont pris en charge.', issues: [] });
      return;
    }
    setInspecting(true);
    try {
      setResult(await inspectDemFile(f));
    } catch (e) {
      setError({ message: (e as Error).message, issues: e instanceof DemTaskError ? e.issues : [] });
    } finally {
      setInspecting(false);
    }
  };

  const blocking = result?.issues.some((i) => i.level === 'error') ?? false;
  const plan = useMemo<{ plan: ImportPlan | null; error: string | null }>(() => {
    if (!result?.meta || blocking) return { plan: null, error: null };
    try {
      return { plan: planImport(result.meta, { window: win ?? undefined, targetCellM: cellMode === 'custom' ? cellM : undefined }), error: null };
    } catch (e) {
      return { plan: null, error: (e as Error).message };
    }
  }, [result, blocking, win, cellMode, cellM]);

  const paramsValid =
    params.runoffC > 0 && params.runoffC <= 1 && params.montanaA100 > 0 && params.montanaB > 0 && params.montanaB < 1 && params.baseflowM3s >= 0 && params.manningN > 0 && params.channelWidthM > 0;

  const run = async () => {
    if (!file || !result?.meta || !plan.plan) return;
    const meta = result.meta;
    const scale = UNITS.find((u) => u.id === unit)!.scale;
    setError(null);
    setProgress({ stage: 'Lecture du fichier', fraction: 0 });
    try {
      const res = await importDemFile(
        file,
        { window: win ?? undefined, targetCellM: cellMode === 'custom' ? cellM : undefined },
        scale,
        { id: 'import', runoffC: params.runoffC },
        (stage, fraction) => setProgress({ stage, fraction }),
      );
      const pixel =
        meta.crsKind === 'geographic'
          ? `${fmt(meta.pixelX * 3600, 2)}″ × ${fmt(meta.pixelY * 3600, 2)}″ (≈ ${fmt(meta.pixelXm, 1)} × ${fmt(meta.pixelYm, 1)} m)`
          : `${fmt(meta.pixelXm, 2)} × ${fmt(meta.pixelYm, 2)} m`;
      const { def, persisted } = await createImportedBasin(
        res,
        {
          crsName: meta.crsName,
          epsg: meta.epsg,
          crsKind: meta.crsKind,
          width: meta.width,
          height: meta.height,
          pixelLabel: pixel,
          compression: meta.compression,
          dataType: meta.dataType,
          verticalUnit: unit === 'm' ? meta.verticalUnit : UNITS.find((u) => u.id === unit)!.label,
          noData: meta.noData,
        },
        { name, fileName: file.name, fileBytes: file.size, declaredSource, declaredLicence, verticalScale: scale, params },
      );
      addImportedBasin(def);
      if (!persisted) notify('MNT analysé mais non enregistré localement (stockage indisponible ou plein) : il sera perdu au rechargement.', 'warning');
      setDemImportOpen(false);
      reset();
    } catch (e) {
      setProgress(null);
      setError({ message: (e as Error).message, issues: e instanceof DemTaskError ? e.issues.filter((i) => i.level !== 'info') : [] });
    }
  };

  const meta = result?.meta;
  return (
    <Modal open={demImportOpen} onClose={close} className="sm:max-w-4xl" labelledBy="dem-import-title">
      <div className="flex items-start justify-between gap-4 p-5 sm:p-6 border-b border-white/[0.06]">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-300/25 to-cyan-300/5 ring-1 ring-inset ring-sky-200/20 flex items-center justify-center text-sky-200">
            <Mountain className="w-5 h-5" />
          </div>
          <div>
            <h2 id="dem-import-title" className="font-display text-lg font-semibold text-ink-50">
              Importer un modèle numérique de terrain
            </h2>
            <p className="text-xs text-ink-400 mt-0.5">GeoTIFF projeté ou géographique · analysé localement, aucune donnée n’est envoyée</p>
          </div>
        </div>
        <CloseButton onClick={close} />
      </div>

      <div className="overflow-y-auto p-5 sm:p-6 flex flex-col gap-5 [&>*]:shrink-0">
        <input
          ref={fileInput}
          type="file"
          accept=".tif,.tiff,image/tiff"
          className="hidden"
          data-testid="dem-file-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pick(f);
            e.target.value = '';
          }}
        />
        {!file && (
          <button
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) pick(f);
            }}
            className="flex flex-col items-center justify-center gap-2 h-44 rounded-2xl border border-dashed border-white/15 hover:border-cyan-300/40 hover:bg-cyan-300/[0.03] text-ink-300 transition-colors"
          >
            <FileUp className="w-7 h-7 text-cyan-200" />
            <span className="text-sm text-ink-100">Déposer un fichier GeoTIFF ou cliquer pour le choisir</span>
            <span className="text-[11px] text-ink-400">
              Compressions LZW, Deflate, ZSTD, LERC · grille d’analyse limitée à {fmt(MAX_ANALYSIS_CELLS)} cellules (agrégation proposée au-delà)
            </span>
          </button>
        )}

        {file && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink-100">
              {file.name} <span className="text-ink-400">· {fmtBytes(file.size)}</span>
            </span>
            {!progress && (
              <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
                Changer de fichier
              </Button>
            )}
          </div>
        )}
        {inspecting && <div className="text-sm text-ink-300">Lecture des métadonnées…</div>}
        {error && (
          <div role="alert" className="flex flex-col gap-2">
            <IssueList issues={[{ level: 'error', code: 'import', message: error.message }]} />
            <IssueList issues={error.issues} />
          </div>
        )}

        {result && !meta && <IssueList issues={result.issues} />}

        {result && meta && (
          <div className="grid lg:grid-cols-[1fr_1.05fr] gap-5">
            <div className="flex flex-col gap-4 min-w-0">
              {result.preview && <Preview result={result} win={win} onWindow={setWin} />}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]" aria-label="Métadonnées du fichier">
                <dt className="text-ink-400">Dimensions</dt>
                <dd className="text-ink-100 font-mono">
                  {fmt(meta.width)} × {fmt(meta.height)} px · {meta.bands} bande{meta.bands > 1 ? 's' : ''}
                </dd>
                <dt className="text-ink-400">Type / compression</dt>
                <dd className="text-ink-100">
                  {meta.dataType} · {meta.compression} · {meta.layout}
                </dd>
                <dt className="text-ink-400">Système</dt>
                <dd className="text-ink-100">
                  {meta.crsName} {meta.epsg !== null && <span className="text-ink-400">(EPSG:{meta.epsg})</span>}
                </dd>
                <dt className="text-ink-400">Pixel</dt>
                <dd className="text-ink-100 font-mono">
                  {meta.crsKind === 'geographic' ? `${fmt(meta.pixelX * 3600, 2)}″ × ${fmt(meta.pixelY * 3600, 2)}″ ≈ ` : ''}
                  {fmt(meta.pixelXm, 1)} × {fmt(meta.pixelYm, 1)} m
                </dd>
                {meta.bboxLonLat && (
                  <>
                    <dt className="text-ink-400">Emprise</dt>
                    <dd className="text-ink-100 font-mono">
                      {fmt(meta.bboxLonLat.west, 3)}° → {fmt(meta.bboxLonLat.east, 3)}° E · {fmt(meta.bboxLonLat.south, 3)}° → {fmt(meta.bboxLonLat.north, 3)}° N
                    </dd>
                  </>
                )}
                <dt className="text-ink-400">Altitudes</dt>
                <dd className="text-ink-100">unité {meta.verticalUnit} · NoData {meta.noData ?? 'non déclaré'}</dd>
              </dl>
              <IssueList issues={result.issues} />
            </div>

            <div className="flex flex-col gap-4 min-w-0">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[11px] font-medium text-ink-300">Nom du bassin</span>
                  <input className={input} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-ink-300">Source déclarée</span>
                  <input className={input} value={declaredSource} placeholder="p. ex. IGN RGE ALTI, Copernicus DEM" onChange={(e) => setDeclaredSource(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-ink-300">Licence déclarée</span>
                  <input className={input} value={declaredLicence} placeholder="p. ex. Licence Ouverte 2.0" onChange={(e) => setDeclaredLicence(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-ink-300">Unité des altitudes du fichier</span>
                  <select className={input} value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
                    {UNITS.map((u) => (
                      <option key={u.id} value={u.id} className="bg-abyss-900">
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-ink-300">Maille d’analyse</span>
                  <div className="flex gap-2">
                    <select className={input} value={cellMode} onChange={(e) => setCellMode(e.target.value as 'auto' | 'custom')}>
                      <option value="auto" className="bg-abyss-900">Automatique</option>
                      <option value="custom" className="bg-abyss-900">Imposée (m)</option>
                    </select>
                    {cellMode === 'custom' && <input type="number" className={cx(input, 'w-24')} value={cellM} min={1} step={5} onChange={(e) => setCellM(Number(e.target.value))} />}
                  </div>
                </label>
              </div>

              {plan.plan && (
                <div className="rounded-2xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.06] p-3 text-[12px] grid grid-cols-[auto_1fr] gap-x-3 gap-y-1" data-testid="dem-plan">
                  <span className="text-ink-400">Grille d’analyse</span>
                  <span className="text-ink-50 font-mono">
                    {fmt(plan.plan.outW)} × {fmt(plan.plan.outH)} = {fmt(plan.plan.cells)} cellules
                  </span>
                  <span className="text-ink-400">Maille</span>
                  <span className="text-ink-50 font-mono">
                    {fmt(plan.plan.dxKm * 1000, 1)} × {fmt(plan.plan.dyKm * 1000, 1)} m
                    {(plan.plan.fx > 1 || plan.plan.fy > 1) && <span className="text-ink-400"> (agrégation {plan.plan.fx} × {plan.plan.fy})</span>}
                  </span>
                  <span className="text-ink-400">Mémoire de calcul estimée</span>
                  <span className="text-ink-50 font-mono">
                    ≈ {fmt(plan.plan.analysisMB + plan.plan.bandMB)} Mo{' '}
                    <span className="text-ink-400">(analyse {fmt(plan.plan.analysisMB)} + lecture par bandes {fmt(plan.plan.bandMB)})</span>
                    <span className="block text-ink-400 font-sans">
                      Hors décodage des tuiles et rendu de la carte : le navigateur peut consommer 2 à 3 fois plus.
                    </span>
                  </span>
                </div>
              )}
              {plan.error && <IssueList issues={[{ level: 'error', code: 'plan', message: plan.error }]} />}

              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold text-ink-100">Paramètres hydrologiques</span>
                  <Badge tone="rose">Hypothèses</Badge>
                </div>
                <p className="text-[11px] text-ink-400 leading-snug">
                  Un MNT ne fournit ni occupation du sol, ni pluie, ni débit. Les valeurs ci-dessous sont des valeurs par défaut illustratives : remplacez-les par
                  des valeurs locales. Elles sont signalées comme hypothèses dans les fiches, rapports et exports, et modifiables après l’import.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <NumberField label="Coefficient C" value={params.runoffC} step={0.05} min={0.01} max={1} onChange={(v) => setParams({ ...params, runoffC: v })} />
                  <NumberField label="Montana a₁₀₀ (mm/h)" value={params.montanaA100} step={1} min={1} max={500} onChange={(v) => setParams({ ...params, montanaA100: v })} />
                  <NumberField label="Montana b" value={params.montanaB} step={0.01} min={0.05} max={0.95} onChange={(v) => setParams({ ...params, montanaB: v })} />
                  <NumberField label="Débit de base (m³/s)" value={params.baseflowM3s} step={0.5} min={0} max={100000} onChange={(v) => setParams({ ...params, baseflowM3s: v })} />
                  <NumberField label="Manning n" value={params.manningN} step={0.005} min={0.01} max={0.2} onChange={(v) => setParams({ ...params, manningN: v })} />
                  <NumberField label="Largeur du lit (m)" value={params.channelWidthM} step={1} min={1} max={5000} onChange={(v) => setParams({ ...params, channelWidthM: v })} />
                </div>
                {!paramsValid && <span className="text-[11px] text-rose-200">Paramètres hors bornes (0 &lt; C ≤ 1, 0 &lt; b &lt; 1, valeurs positives).</span>}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between p-5 sm:px-6 border-t border-white/[0.06]">
        <div className="flex-1 min-w-0">
          {progress ? (
            <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
              <span className="text-[12px] text-ink-300">
                {progress.stage} · {fmt(progress.fraction * 100)} %
              </span>
              <ProgressBar value={progress.fraction * 100} color="linear-gradient(90deg,#67e8f9,#38bdf8)" />
            </div>
          ) : (
            <span className="text-[11px] text-ink-400">Les altitudes du fichier ne sont ni lissées ni modifiées, hors comblement des dépressions pour l’écoulement.</span>
          )}
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={close} disabled={!!progress}>
            Annuler
          </Button>
          <Button variant="primary" onClick={run} disabled={!plan.plan || !paramsValid || !!progress || !name.trim()} icon={<Mountain className="w-4 h-4" />}>
            Importer et analyser
          </Button>
        </div>
      </div>
    </Modal>
  );
}
