/**
 * Accès au Worker d'import de MNT (une instance, créée à la demande).
 * Les fonctions appelées par le Worker (lib/dem/reader, plan, hydro.analyzeDem)
 * sont testées directement, sans Worker, par les tests unitaires.
 */
import type { DemAnalysisInput, TerrainModel } from '../hydro';
import type { DemIssue } from './metadata';
import type { PlanOptions } from './plan';
import type { AnalysisParams, ImportResult, InspectResult, WorkerRequest, WorkerResponse } from './protocol';

export type Progress = (stage: string, fraction: number) => void;

export class DemTaskError extends Error {
  constructor(
    message: string,
    public readonly issues: DemIssue[],
  ) {
    super(message);
    this.name = 'DemTaskError';
  }
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: Progress }>();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const m = e.data;
    const p = pending.get(m.id);
    if (!p) return;
    if (m.kind === 'progress') p.progress?.(m.stage, m.fraction);
    else {
      pending.delete(m.id);
      if (m.kind === 'result') p.resolve(m.value);
      else p.reject(new DemTaskError(m.message, m.issues));
    }
  };
  worker.onerror = (e) => {
    // Erreur fatale du Worker (mémoire insuffisante, script introuvable) : toutes les tâches échouent
    const msg = e.message || 'Le calcul a été interrompu (mémoire insuffisante ?)';
    for (const [, p] of pending) p.reject(new DemTaskError(msg, []));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

function call<T>(req: Req, progress?: Progress): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, progress });
    getWorker().postMessage({ ...req, id });
  });
}

export const inspectDemFile = (file: Blob) => call<InspectResult>({ type: 'inspect', file });

export const importDemFile = (
  file: Blob,
  plan: PlanOptions,
  verticalScale: number,
  analysis: AnalysisParams,
  progress?: Progress,
) => call<ImportResult>({ type: 'import', file, plan, verticalScale, analysis }, progress);

export const analyzeInWorker = (input: DemAnalysisInput, progress?: Progress) =>
  call<TerrainModel>({ type: 'analyze', input }, progress);
