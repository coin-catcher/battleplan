import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import { applyGraphDeltaToProject } from './graph-delta-apply';

const project = (): Project => ({
  project_id: 'p1',
  title: 'Demo',
  initial_prompt: '',
  cursor_chat_link: '',
  created_at: '',
  updated_at: '',
});

const baseTask = (): ProjectTask => ({
  task_id: 'existing',
  project_id: 'p1',
  title: 'Existing',
  prompt: 'do work',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: '',
  updated_at: '',
});

describe('graph-delta-apply', () => {
  it('patches node brief and adds nodes', () => {
    const result = applyGraphDeltaToProject(project(), [baseTask()], {
      proposal_id: 'p1',
      source: 'grill_session',
      created_at: '2026-01-01T00:00:00.000Z',
      ops: [
        {
          op: 'patch_node',
          task_id: 'existing',
          patch: { title: 'Existing (revised)' },
        },
        {
          op: 'add_node',
          temp_id: 'gap-1',
          draft: {
            title: 'Close GAP-1',
            prompt: 'Implement missing surface',
            output_type: 'code',
          },
        },
      ],
    }, { newTaskId: () => 'new-task-1', now: () => '2026-01-02T00:00:00.000Z' });
    expect(result.issues).toEqual([]);
    expect(result.tasks.find((task) => task.task_id === 'existing')?.title).toBe('Existing (revised)');
    expect(result.tasks.some((task) => task.task_id === 'new-task-1')).toBe(true);
  });
});