import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import { newGraphOrchestrationRun } from './graph-orchestration';
import { gapAuditPartitionsForOrchestration, resolveGapAuditHostTask } from './gap-audit-host';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id' | 'title'>): ProjectTask {
  return {
    project_id: 'p1',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'research',
    node_kind: 'brainstorm',
    order: 0,
    created_at: 't',
    updated_at: 't',
    ...partial,
  };
}

describe('gap-audit-host', () => {
  it('prefers orchestration root when eligible', () => {
    const root = task({ task_id: 'root', title: 'Root', node_kind: 'brainstorm' });
    const other = task({ task_id: 'other', title: 'Other', node_kind: 'brainstorm' });
    const project = { project_id: 'p1' } as Project;
    const run = newGraphOrchestrationRun('root', 'run-1', '2026-01-01T00:00:00.000Z');
    expect(resolveGapAuditHostTask(project, [other, root], run)?.task_id).toBe('root');
  });

  it('limits partitions to orchestration scope intersection', () => {
    const host = task({ task_id: 'host', title: 'Host' });
    const scoped = task({ task_id: 'a', title: 'A', graph_id: 'g1', status: 'TODO' });
    const outside = task({ task_id: 'b', title: 'B', graph_id: 'g2', status: 'TODO' });
    const project = { project_id: 'p1' } as Project;
    const run = newGraphOrchestrationRun('a', 'run-1', '2026-01-01T00:00:00.000Z');
    const { searchGraphIds } = gapAuditPartitionsForOrchestration(project, [host, scoped, outside], run, host);
    expect(searchGraphIds).toContain('g1');
    expect(searchGraphIds).not.toContain('g2');
  });
});