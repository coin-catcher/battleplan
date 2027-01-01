import { describe, expect, it } from 'vitest';
import {
  DECISION_CONFLICTS_PENDING_CAP,
  decisionConflictsBlockDispatch,
  queueItemsFromRuleConflictReport,
  withheldDecisionIdsFromConflicts,
} from './decision-conflict-queue';

describe('decision-conflict-queue (9-RC)', () => {
  it('blocks dispatch at cap and withholds rule ids', () => {
    const pending = Array.from({ length: DECISION_CONFLICTS_PENDING_CAP }, (_, i) =>
      queueItemsFromRuleConflictReport(
        { review_branch: 'b', conflicts: [{ id_a: `dec_${i}`, id_b: 'task', reason: 'x' }] },
        { conflict_id: `c${i}`, source_task_id: 't1', at: '2026-01-01T00:00:00.000Z' },
      ),
    );
    expect(decisionConflictsBlockDispatch(pending)).toBe(true);
    expect(withheldDecisionIdsFromConflicts(pending).length).toBeGreaterThan(0);
  });
});