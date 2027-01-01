import type { ProjectTask, TaskStatus } from './models';

/** How a status change was initiated (automatic workflow vs user override in the mindmap). */
export type TaskTransitionTrigger =
  | 'manual'
  | 'execute_or_send'
  | 'agent_finished'
  | 'approve_start'
  | 'approve_merge'
  | 'enter_analyze'
  | 'analyze_complete';

const AUTOMATIC_TRANSITIONS: Partial<Record<TaskStatus, Partial<Record<TaskStatus, TaskTransitionTrigger[]>>>> = {
  TODO: { DOING: ['execute_or_send'] },
  DOING: {
    REVIEW: ['agent_finished'],
    ANALYZE: ['approve_merge'],
  },
  REVIEW: {
    DOING: ['execute_or_send', 'approve_start'],
    ANALYZE: ['approve_merge', 'enter_analyze'],
  },
  ANALYZE: {
    DONE: ['analyze_complete'],
  },
};

export function assertTaskTransition(from: TaskStatus, to: TaskStatus, trigger: TaskTransitionTrigger): void {
  if (from === to) return;
  if (trigger === 'manual') return;
  const allowed = AUTOMATIC_TRANSITIONS[from]?.[to];
  if (!allowed?.includes(trigger)) {
    throw new Error(`Cannot move a task from ${from} to ${to} via ${trigger}.`);
  }
}

/** Applies a validated transition and clears merge pending state when leaving DOING. */
export function applyTaskStatusTransition(
  task: ProjectTask,
  to: TaskStatus,
  trigger: TaskTransitionTrigger,
): void {
  assertTaskTransition(task.status, to, trigger);
  if (task.status === to) return;
  task.status = to;
  if (to !== 'DOING') task.pending_action = undefined;
}

/** True while the UI should poll Cursor for an in-flight agent run on this task. */
export function taskNeedsDoingBackgroundPoll(
  task: ProjectTask,
  subprojectCursorAgentId: string | undefined,
): boolean {
  if (task.status !== 'DOING') return false;
  if (task.output_type === 'subproject') {
    return Boolean(subprojectCursorAgentId);
  }
  return Boolean(task.cursor_agent_id);
}
