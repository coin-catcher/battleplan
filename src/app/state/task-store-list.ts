import type { ProjectTask } from '../core/models';

/** Insert or replace one task row in the in-memory project task list (sorted by order). */
export function upsertProjectTaskInList(tasks: ProjectTask[], task: ProjectTask): ProjectTask[] {
  const exists = tasks.some((item) => item.task_id === task.task_id);
  const next = exists
    ? tasks.map((item) => (item.task_id === task.task_id ? task : item))
    : [...tasks, task];
  return next.slice().sort((left, right) => left.order - right.order);
}