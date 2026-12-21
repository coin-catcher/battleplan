import { normalizeAgentRunStatus } from './agent-run-completion';
import { isTerminalAgentRunStatus } from './agent-run-response';
import type { TaskStatus } from './models';

/** What persisted workflow reconciliation should do for the latest Cursor run. */
export type TaskWorkflowReconcileAction =
  | 'none'
  | 'promote_todo_to_doing'
  | 'apply_finished_run';

/**
 * Plans agent-driven status reconciliation for a task's `latest_run_id`.
 * Status must not move backward (REVIEW/DONE → DOING) based on sync alone.
 */
export function planTaskWorkflowReconcile(input: {
  status: TaskStatus;
  pendingAction?: string;
  runStatus: string;
  terminalReply: boolean;
}): TaskWorkflowReconcileAction {
  if (input.status === 'ABANDONED') return 'none';
  if (input.status === 'DOING' && input.pendingAction === 'merge') return 'none';

  const runStatus = normalizeAgentRunStatus(input.runStatus);
  const runTerminal = isTerminalAgentRunStatus(runStatus);

  if (!runTerminal) {
    if (input.status === 'TODO') return 'promote_todo_to_doing';
    return 'none';
  }

  if (!input.terminalReply) return 'none';

  if (runStatus === 'FINISHED' && input.status === 'DOING') {
    return 'apply_finished_run';
  }

  return 'none';
}