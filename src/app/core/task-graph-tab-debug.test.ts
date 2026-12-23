import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import { summarizeTaskGraphDisposition } from './task-graph-tab-debug';
import { edgeKey } from './task-graph';

function task(id: string, partial: Partial<ProjectTask> = {}): ProjectTask {
  return {
    task_id: id,
    project_id: 'p1',
    title: id,
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '',
    updated_at: '',
    ...partial,
  };
}

describe('task-graph-tab-debug', () => {
  it('summarizeTaskGraphDisposition flags legacy vs graph parent mismatch', () => {
    const parent = task('parent', { dependencies: ['child'] });
    const child = task('child');
    const project: Project = {
      project_id: 'p1',
      title: 'P',
      initial_prompt: '',
      cursor_chat_link: '',
      dar: '',
      status: 'TODO',
      created_at: '',
      updated_at: '',
      task_graph_edges: [],
    };
    const summary = summarizeTaskGraphDisposition(project, [parent, child], { focusTaskId: 'child' });
    expect(summary.legacy_vs_canonical_same).toBe(true);
    expect(summary.focus?.legacy_primary_parent_id).toBe('parent');
    expect(summary.hierarchy_mismatches).toHaveLength(0);

    const forkOnly: Project = {
      ...project,
      task_graph_edges: [
        {
          edge_id: edgeKey('parent', 'child', 'fork'),
          from_task_id: 'parent',
          to_task_id: 'child',
          kind: 'fork',
        },
      ],
    };
    const withFork = summarizeTaskGraphDisposition(forkOnly, [parent, child], { focusTaskId: 'child' });
    expect(withFork.stored_edge_summary.fork).toBe(1);
    expect(withFork.stored_vs_canonical_same).toBe(false);
  });
});