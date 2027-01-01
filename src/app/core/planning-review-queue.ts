/** Pending E-review sub-branches (6-T) awaiting human merge or reject. */
export const PLANNING_REVIEWS_PENDING_CAP = 20;

export type PlanningReviewQueueStatus = 'pending' | 'merged' | 'rejected' | 'stale' | 'dismissed';

export interface PlanningReviewQueueItem {
  review_id: string;
  review_branch: string;
  kind: 'graph' | 'decisions' | 'unknown';
  summary?: string;
  source_task_id: string;
  source_message_id?: string;
  working_branch: string;
  base_sha_at_propose?: string;
  created_at: string;
  status: PlanningReviewQueueStatus;
}

export function inferReviewBranchKind(branch: string): PlanningReviewQueueItem['kind'] {
  if (/--bp-decisions-review-\d+/.test(branch)) return 'decisions';
  if (/--bp-graph-review-\d+/.test(branch)) return 'graph';
  return 'unknown';
}

export function prunePlanningReviewsForNewItem(
  pending: PlanningReviewQueueItem[],
  incoming: PlanningReviewQueueItem,
): PlanningReviewQueueItem[] {
  const keep = pending.map((row) => {
    if (row.status !== 'pending') return row;
    if (row.kind !== 'unknown' && row.kind === incoming.kind) {
      return { ...row, status: 'dismissed' as const };
    }
    return row;
  });
  return [...keep, incoming].slice(-PLANNING_REVIEWS_PENDING_CAP);
}

export function pendingPlanningReviews(pending: PlanningReviewQueueItem[] | undefined): PlanningReviewQueueItem[] {
  return (pending ?? []).filter((row) => row.status === 'pending');
}