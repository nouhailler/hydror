/**
 * Web Worker d'import et d'analyse des MNT : la lecture GeoTIFF, l'agrégation
 * et l'analyse hydrologique (comblement, D8, accumulation…) ne bloquent pas
 * l'interface. Le fichier ouvert est conservé entre l'inspection et l'import.
 */
import { analyzeDem, type DemAnalysisInput } from '../hydro';
import { DemImportError, openDem, previewDem, readDem, type OpenedDem } from './reader';
import { planImport, type PlanOptions } from './plan';
import type { WorkerRequest, WorkerResponse } from './protocol';

let current: { file: Blob; opened: OpenedDem } | null = null;

const post = (m: WorkerResponse, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

async function handle(req: WorkerRequest) {
  const progress = (stage: string, fraction: number) => post({ id: req.id, kind: 'progress', stage, fraction });
  switch (req.type) {
    case 'inspect': {
      const opened = await openDem(req.file);
      current = { file: req.file, opened };
      const preview = opened.meta && !opened.issues.some((i) => i.level === 'error') ? await previewDem(opened, 320) : null;
      post({ id: req.id, kind: 'result', value: { meta: opened.meta, issues: opened.issues, preview } }, preview ? [preview.data.buffer] : []);
      return;
    }
    case 'import': {
      if (!current || current.file !== req.file) current = { file: req.file, opened: await openDem(req.file) };
      const opened = current.opened;
      if (!opened.meta) throw new DemImportError('Métadonnées inexploitables', opened.issues);
      const plan = planImport(opened.meta, req.plan as PlanOptions);
      const read = await readDem(opened, { plan, verticalScale: req.verticalScale, onProgress: (f) => progress('Lecture et agrégation', f * 0.7) });
      progress('Analyse hydrologique', 0.75);
      const terrain = analyzeDem({ ...req.analysis, elev: read.elev, grid: read.grid, georef: read.georef });
      progress('Terminé', 1);
      post({ id: req.id, kind: 'result', value: { read, plan, terrain } });
      return;
    }
    case 'analyze': {
      progress('Analyse hydrologique', 0.1);
      const terrain = analyzeDem(req.input as DemAnalysisInput);
      post({ id: req.id, kind: 'result', value: terrain });
      return;
    }
  }
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  handle(e.data).catch((err: unknown) => {
    const issues = err instanceof DemImportError ? err.issues : [];
    post({ id: e.data.id, kind: 'error', message: err instanceof Error ? err.message : String(err), issues });
  });
};
