import { describe, expect, it } from 'vitest';
import { newGraphOrchestrationRun } from './graph-orchestration';
import type { Project, ProjectTask } from './models';
import {
  analyzePhaseGraphTaskIds,
  buildAnalyzePhaseGapAuditScope,
} from './gap-audit-analyze-phase';
import { buildAnalyzePhaseOrchestrationGapAuditMarkdown } from './brainstorm-frontier-probe';
import type { TaskGraphEdge } from './task-graph';
import { edgeKey } from './task-graph';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id' | 'title'>): ProjectTask {
  return {
    project_id: 'p1',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: 't',
    updated_at: 't',
    ...partial,
  };
}

describe('gap-audit-analyze-phase', () => {
  it('includes all scoped graph tasks in search and splits amend vs completed', () => {
    const root = task({
      task_id: 'root',
      title: 'Root',
      node_kind: 'brainstorm',
      output_type: 'research',
      dependencies: ['a', 'b'],
    });
    const done = task({ task_id: 'a', title: 'A', status: 'DONE', graph_id: 'g1' });
    const todo = task({ task_id: 'b', title: 'B', status: 'TODO', graph_id: 'g1', dependencies: ['c'] });
    const review = task({ task_id: 'c', title: 'C', status: 'REVIEW', graph_id: 'g1' });
    const tasks = [root, done, todo, review];
    const edges: TaskGraphEdge[] = [
      { edge_id: edgeKey('root', 'a', 'tree'), from_task_id: 'root', to_task_id: 'a', kind: 'tree' },
      { edge_id: edgeKey('root', 'b', 'tree'), from_task_id: 'root', to_task_id: 'b', kind: 'tree' },
      { edge_id: edgeKey('b', 'c', 'ordering'), from_task_id: 'b', to_task_id: 'c', kind: 'ordering' },
    ];
    const project = { project_id: 'p1' } as Project;
    const run = newGraphOrchestrationRun('root', 'run-1', '2026-01-01T00:00:00.000Z');
    const scope = buildAnalyzePhaseGapAuditScope(project, tasks, edges, run, 'b');
    expect(scope).not.toBeNull();
    expect(scope!.searchTaskIds.sort()).toEqual(['a', 'b', 'c', 'root'].sort());
    expect(scope!.amendTaskIds).toEqual(expect.arrayContaining(['b', 'c', 'root']));
    expect(scope!.amendTaskIds).not.toContain('a');
    expect(scope!.completedTaskIds).toContain('a');
    expect(scope!.downstreamOfTriggerIds.has('c')).toBe(true);
  });

  it('audit prompt lists all nodes with changeable vs completed sections', () => {
    const markdown = buildAnalyzePhaseOrchestrationGapAuditMarkdown({
      gitTaskGraphsPath: 'battleplan/p1/task_graphs.json',
      sourceBranch: 'develop',
      graphRootTaskId: 'root',
      triggerTaskId: 'b',
      changeableTaskLines: '- b | B | TODO | graph g1 · amend-eligible',
      completedTaskLines: '- a | A | DONE | graph g1 · fix-forward-only',
      orchestrationAppendix: '### Orchestration context',
    });
    expect(markdown).toContain('Changeable tasks — full critique');
    expect(markdown).toContain('Completed tasks — context, light critique, fix-forward only');
    expect(markdown).toContain('- b | B | TODO');
    expect(markdown).toContain('- a | A | DONE');
    expect(markdown).toContain('Graph root (coordinator):** root');
    expect(markdown).toContain('**Triggering task (just accepted):** b');
    expect(markdown).toContain('Triggering task');
    expect(markdown).not.toContain('SEARCH_GRAPH_IDS');
  });

  it('uses orchestration root subtree for search set', () => {
    const root = task({ task_id: 'root', title: 'Root', dependencies: ['c'] });
    const child = task({ task_id: 'c', title: 'Child', dependencies: [] });
    const outside = task({ task_id: 'x', title: 'Outside' });
    const run = newGraphOrchestrationRun('root', 'run-1', '2026-01-01T00:00:00.000Z');
    const ids = analyzePhaseGraphTaskIds([root, child, outside], run, root);
    expect(ids).toContain('root');
    expect(ids).toContain('c');
    expect(ids).not.toContain('x');
  });
});