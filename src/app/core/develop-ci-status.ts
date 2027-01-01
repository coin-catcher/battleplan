/** GitHub Actions "Test develop" workflow snapshot for Needs attention (P1-18 UI). */
export type DevelopCiAttentionStatus = 'unknown' | 'pending' | 'red' | 'green';

export interface DevelopCiAttentionState {
  status: DevelopCiAttentionStatus;
  checked_at?: string;
  workflow_run_url?: string;
  workflow_run_id?: number;
  conclusion?: string;
  workflow_name?: string;
}

export const DEFAULT_DEVELOP_CI_WORKFLOW_NAME = 'Test develop';

export function developCiNeedsAttention(state: DevelopCiAttentionState | undefined): boolean {
  return state?.status === 'red';
}