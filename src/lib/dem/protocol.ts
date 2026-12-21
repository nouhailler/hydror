/** Messages échangés avec le Worker d'import de MNT. */
import type { DemAnalysisInput, TerrainModel } from '../hydro';
import type { DemIssue, DemMetadata } from './metadata';
import type { ImportPlan, PlanOptions } from './plan';
import type { DemPreview, ReadDemResult } from './reader';

export type AnalysisParams = Omit<DemAnalysisInput, 'elev' | 'grid' | 'georef'>;

export type WorkerRequest =
  | { id: number; type: 'inspect'; file: Blob }
  | { id: number; type: 'import'; file: Blob; plan: PlanOptions; verticalScale: number; analysis: AnalysisParams }
  | { id: number; type: 'analyze'; input: DemAnalysisInput };

export interface InspectResult {
  meta: DemMetadata | null;
  issues: DemIssue[];
  preview: DemPreview | null;
}

export interface ImportResult {
  read: ReadDemResult;
  plan: ImportPlan;
  terrain: TerrainModel;
}

export type WorkerResponse =
  | { id: number; kind: 'progress'; stage: string; fraction: number }
  | { id: number; kind: 'result'; value: unknown }
  | { id: number; kind: 'error'; message: string; issues: DemIssue[] };
