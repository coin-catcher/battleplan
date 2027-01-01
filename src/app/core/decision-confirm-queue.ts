import type { DecisionConfirmRequest } from './decision-plain-line-parse';

export const DECISION_CONFIRMS_PENDING_CAP = 50;

export type DecisionConfirmQueueStatus = 'pending' | 'confirmed' | 'rejected' | 'dismissed';

export interface DecisionConfirmQueueItem {
  confirm_id: string;
  request: DecisionConfirmRequest;
  source_task_id: string;
  source_message_id?: string;
  created_at: string;
  status: DecisionConfirmQueueStatus;
}

export function queueItemFromConfirmRequest(
  request: DecisionConfirmRequest,
  input: { confirm_id: string; source_task_id: string; source_message_id?: string; at: string },
): DecisionConfirmQueueItem {
  return {
    confirm_id: input.confirm_id,
    request,
    source_task_id: input.source_task_id,
    source_message_id: input.source_message_id,
    created_at: input.at,
    status: 'pending',
  };
}

export function pendingDecisionConfirms(pending: DecisionConfirmQueueItem[] | undefined): DecisionConfirmQueueItem[] {
  return (pending ?? []).filter((row) => row.status === 'pending');
}