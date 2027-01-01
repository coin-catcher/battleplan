import { describe, expect, it } from 'vitest';
import {
  MERGE_SYNC_RETRY_CHAT_NOTICE,
  mergeRecoveryBackoffMs,
  mergeRecoveryNeedsAttentionReason,
  mergeSyncSteerPrompt,
  TASK_MERGE_RECOVERY_MAX_ATTEMPTS,
  initialTaskMergeRecoveryState,
} from './task-merge-recovery';

describe('task-merge-recovery', () => {
  it('initializes merge_requested state', () => {
    const state = initialTaskMergeRecoveryState({
      intent: 'no_human_review',
      sourceBranch: 'develop',
      workingBranch: 'cursor/t1',
      at: '2026-01-01T00:00:00.000Z',
    });
    expect(state.phase).toBe('merge_requested');
    expect(state.attempt_count).toBe(0);
  });

  it('documents auto-retry chat notice for clean sync path', () => {
    expect(MERGE_SYNC_RETRY_CHAT_NOTICE).toBe('Branches synced — retrying merge automatically');
  });

  it('backs off across retry attempts', () => {
    expect(mergeRecoveryBackoffMs(0)).toBe(0);
    expect(mergeRecoveryBackoffMs(1)).toBe(1500);
    expect(mergeRecoveryBackoffMs(3)).toBe(4000);
  });

  it('builds conflict steer with NO_HUMAN_REVIEW_NEEDED', () => {
    const text = mergeSyncSteerPrompt('develop', 'cursor/w1', true);
    expect(text).toContain('NO_HUMAN_REVIEW_NEEDED');
    expect(text.toLowerCase()).toContain('conflict');
  });

  it('formats needs attention reason with attempt cap', () => {
    const reason = mergeRecoveryNeedsAttentionReason({
      phase: 'needs_attention',
      intent: 'approve_merge',
      source_branch: 'develop',
      working_branch: 'cursor/w1',
      attempt_count: TASK_MERGE_RECOVERY_MAX_ATTEMPTS,
      updated_at: 't',
      last_error: 'stuck',
    });
    expect(reason).toContain(String(TASK_MERGE_RECOVERY_MAX_ATTEMPTS));
    expect(reason).toContain('stuck');
  });
});