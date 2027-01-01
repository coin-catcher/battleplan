import type { BattleplanRuleConflictReport } from './decision-plain-line-parse';

export const DECISION_CONFLICTS_PENDING_CAP = 50;

export type DecisionConflictQueueStatus = 'pending' | 'resolved' | 'dismissed';

export interface DecisionConflictQueueItem {
  kind: 'rule_conflict';
  conflict_id: string;
  review_branch: string;
  conflict_pairs: Array<{ id_a: string; id_b: string; reason: string }>;
  source_task_id: string;
  source_message_id?: string;
  created_at: string;
  status: DecisionConflictQueueStatus;
}

export function decisionConflictsBlockDispatch(pending: DecisionConflictQueueItem[] | undefined): boolean {
  return (pending?.filter((item) => item.status === 'pending').length ?? 0) >= DECISION_CONFLICTS_PENDING_CAP;
}

export function queueItemsFromRuleConflictReport(
  report: BattleplanRuleConflictReport,
  input: { conflict_id: string; source_task_id: string; source_message_id?: string; at: string },
): DecisionConflictQueueItem {
  return {
    kind: 'rule_conflict',
    conflict_id: input.conflict_id,
    review_branch: report.review_branch,
    conflict_pairs: report.conflicts,
    source_task_id: input.source_task_id,
    source_message_id: input.source_message_id,
    created_at: input.at,
    status: 'pending',
  };
}

export function withheldDecisionIdsFromConflicts(pending: DecisionConflictQueueItem[] | undefined): string[] {
  const ids = new Set<string>();
  for (const item of pending ?? []) {
    if (item.status !== 'pending') continue;
    for (const pair of item.conflict_pairs) {
      if (pair.id_a !== 'task') ids.add(pair.id_a);
      if (pair.id_b !== 'task') ids.add(pair.id_b);
    }
  }
  return [...ids];
}