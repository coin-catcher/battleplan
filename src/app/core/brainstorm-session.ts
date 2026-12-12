import type { Project, ProjectTask } from './models';
import { isDiscoveryRootTask } from './task-generate-eligibility';

export function isBrainstormRootTask(task: ProjectTask | undefined): boolean {
  return Boolean(task && task.node_kind === 'brainstorm' && isDiscoveryRootTask(task));
}

export function isBrainstormingAbandoned(task: ProjectTask | undefined): boolean {
  return Boolean(task?.brainstorming_abandoned);
}

/** Finished or abandoned: the next user message should restart the grilling workflow. */
export function shouldRestartBrainstormSession(
  task: ProjectTask,
  project: Project | null,
): boolean {
  if (!isBrainstormRootTask(task)) return false;
  if (task.brainstorming_abandoned) return true;
  if (task.status === 'DONE') return true;
  if (project?.discovery_session?.source_task_id === task.task_id) return false;
  return false;
}

/** Opening a task panel must not auto-resume discovery when brainstorming was abandoned. */
export function canAutoResumeDiscoveryOnOpen(task: ProjectTask | undefined): boolean {
  if (!task || isBrainstormingAbandoned(task)) return false;
  return isDiscoveryRootTask(task);
}