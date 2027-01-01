/** Decision 7 gate: impact analysis required before planning commit on working branch. */
export type ImpactAnalysisAttentionStatus = 'pending' | 'cleared';

export interface ImpactAnalysisAttentionState {
  status: ImpactAnalysisAttentionStatus;
  summary: string;
  source_task_id?: string;
  at: string;
  review_branch_hint?: string;
}

export function impactAnalysisNeedsAttention(state: ImpactAnalysisAttentionState | undefined): boolean {
  return state?.status === 'pending';
}