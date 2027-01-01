import type { OrchestrationGapAuditState } from './orchestration-gap-audit';
import type { ProjectTask, TaskAnalyzePhase } from './models';

/** ANALYZE does not satisfy dependency edges; only DONE / ABANDONED do (see `edgeBlocksExecution`). */
export function taskStatusSatisfiesDependency(status: ProjectTask['status']): boolean {
  return status === 'DONE' || status === 'ABANDONED';
}

export function orchestrationCountsTaskAsInFlight(status: ProjectTask['status']): boolean {
  return status === 'DOING' || status === 'REVIEW' || status === 'ANALYZE';
}

export function taskAnalyzeAwaitingStructural(
  task: ProjectTask,
  gap?: OrchestrationGapAuditState,
): boolean {
  if (task.status !== 'ANALYZE') return false;
  if (task.analyze_state?.phase === 'awaiting_structural') return true;
  return gap?.pending_structural?.status === 'pending'
    && Boolean(gap.pending_structural.audit_id && task.analyze_state?.audit_id === gap.pending_structural.audit_id);
}

export function appendDeferredAnalyzeTaskId(
  gap: OrchestrationGapAuditState,
  taskId: string,
): OrchestrationGapAuditState {
  const existing = gap.deferred_analyze_task_ids ?? [];
  if (existing.includes(taskId)) return gap;
  return { ...gap, deferred_analyze_task_ids: [...existing, taskId] };
}

export function shiftDeferredAnalyzeTaskId(
  gap: OrchestrationGapAuditState,
): { gap: OrchestrationGapAuditState; taskId?: string } {
  const queue = [...(gap.deferred_analyze_task_ids ?? [])];
  const taskId = queue.shift();
  return {
    gap: { ...gap, deferred_analyze_task_ids: queue.length ? queue : undefined },
    taskId,
  };
}