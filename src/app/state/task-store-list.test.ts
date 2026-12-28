import { describe, expect, it } from 'vitest';
import type { ProjectTask } from '../core/models';
import { upsertProjectTaskInList } from './task-store-list';

function row(overrides: Partial<ProjectTask>): ProjectTask {
  return {
    task_id: 't1',
    project_id: 'p1',
    title: 'Task',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('upsertProjectTaskInList', () => {
  it('replaces an existing task row by task_id', () => {
    const list = [row({ task_id: 't1', status: 'TODO' }), row({ task_id: 't2', order: 1 })];
    const next = upsertProjectTaskInList(list, row({ task_id: 't1', status: 'DONE' }));
    expect(next).toHaveLength(2);
    expect(next.find((item) => item.task_id === 't1')?.status).toBe('DONE');
  });

  it('appends and sorts by order', () => {
    const list = [row({ task_id: 't2', order: 2 })];
    const next = upsertProjectTaskInList(list, row({ task_id: 't1', order: 0 }));
    expect(next.map((item) => item.task_id)).toEqual(['t1', 't2']);
  });
});