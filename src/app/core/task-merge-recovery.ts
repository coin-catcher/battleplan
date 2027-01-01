export const TASK_MERGE_RECOVERY_MAX_ATTEMPTS = 3;
export const MERGE_SYNC_RETRY_CHAT_NOTICE = 'Branches synced — retrying merge automatically';
export const MERGE_NEEDS_ATTENTION_PREFIX = 'Merge recovery needs attention';

export type TaskMergeRecoveryPhase =
  | 'merge_requested'
  | 'syncing'
  | 'merge_retry'
  | 'needs_attention';

export type TaskMergeRecoveryIntent = 'no_human_review' | 'approve_merge';

/** Persisted on `ProjectTask` while Battleplan owns the approve / auto-merge loop. */
export interface TaskMergeRecoveryState {
  phase: TaskMergeRecoveryPhase;
  intent: TaskMergeRecoveryIntent;
  source_branch: string;
  working_branch: string;
  attempt_count: number;
  updated_at: string;
  last_error?: string;
  /** Cursor run id for an in-flight sync / conflict steer. */
  awaiting_run_id?: string;
}

export function initialTaskMergeRecoveryState(input: {
  intent: TaskMergeRecoveryIntent;
  sourceBranch: string;
  workingBranch: string;
  at: string;
}): TaskMergeRecoveryState {
  return {
    phase: 'merge_requested',
    intent: input.intent,
    source_branch: input.sourceBranch.trim(),
    working_branch: input.workingBranch.trim(),
    attempt_count: 0,
    updated_at: input.at,
  };
}

export function mergeRecoveryBackoffMs(attemptCount: number): number {
  const steps = [0, 1500, 4000];
  return steps[Math.min(attemptCount, steps.length - 1)] ?? 4000;
}

export function mergeSyncSteerPrompt(sourceBranch: string, workingBranch: string, conflict: boolean): string {
  const base = sourceBranch.trim() || 'develop';
  const working = workingBranch.trim();
  if (conflict) {
    return [
      `Battleplan could not merge into \`${base}\` because the working branch has conflicts after syncing.`,
      `Resolve conflicts from syncing \`${base}\` into \`${working}\`.`,
      'Run tests on the merged result, push your working branch, then reply with NO_HUMAN_REVIEW_NEEDED on its own line.',
      'Do not open or merge pull requests.',
    ].join('\n\n');
  }
  return [
    `Battleplan needs your working branch \`${working}\` to include the latest \`${base}\` before merge.`,
    `Merge \`${base}\` into \`${working}\`, resolve any conflicts, push, then reply with NO_HUMAN_REVIEW_NEEDED on its own line.`,
    'Do not open or merge pull requests.',
  ].join('\n\n');
}

export function mergeRecoveryNeedsAttentionReason(state: TaskMergeRecoveryState): string {
  return `${MERGE_NEEDS_ATTENTION_PREFIX}: ${state.last_error ?? 'Merge could not complete after automatic sync retries.'} `
    + `(attempts ${state.attempt_count}/${TASK_MERGE_RECOVERY_MAX_ATTEMPTS})`;
}