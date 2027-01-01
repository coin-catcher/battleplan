import { TASK_BRIEF_FIELDS, type TaskBrief, type TaskBriefField } from './task-brief';

export function taskBriefFieldsPresent(patch: Partial<TaskBrief>): TaskBriefField[] {
  return TASK_BRIEF_FIELDS.filter((field) => {
    const value = patch[field];
    return typeof value === 'string' && value.trim().length > 0;
  });
}

export function mergeTaskBriefFields(current: TaskBrief | undefined, patch: Partial<TaskBrief>): TaskBrief {
  const base = current ?? {
    goal: '',
    scope: '',
    context: '',
    acceptance: '',
    verify: '',
    timebox: '',
    forbidden: '',
    report: '',
    standing: '',
  };
  const next = { ...base };
  for (const field of taskBriefFieldsPresent(patch)) {
    next[field] = patch[field]!.trim();
  }
  return next;
}

export function briefFieldDiffs(before: TaskBrief, after: TaskBrief): TaskBriefField[] {
  return TASK_BRIEF_FIELDS.filter((field) => (before[field] ?? '').trim() !== (after[field] ?? '').trim());
}