import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  isOrchestrationDispatchCandidate,
  newGraphOrchestrationRun,
  orchestrationDispatchBatch,
} from './graph-orchestration';
import {
  orchestrationTaskDispatchDiagnostics,
  orchestrationUnmetDependencies,
} from './orchestration-dispatch-diagnostics';
import type { TaskGraphEdge } from './task-graph';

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

describe('orchestration-dispatch-diagnostics', () => {
  it('blocks rooted subgraph tasks on cross-graph upstream until approved', () => {
    const upstream = task({ task_id: 'up', title: 'Upstream', status: 'TODO' });
    const root = task({ task_id: 'root', title: 'Root', initial_prompt: 'go', status: 'TODO', order: 1 });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'ordering:up->root', from_task_id: 'up', to_task_id: 'root', kind: 'ordering' },
    ];
    const run = newGraphOrchestrationRun('root', 'run-1', '2020-01-01T00:00:00.000Z');
    expect(isOrchestrationDispatchCandidate(root, [upstream, root], edges, run)).toBe(false);
    const diag = orchestrationTaskDispatchDiagnostics(root, [upstream, root], edges, run);
    expect(diag.pending_cross_graph_approvals).toHaveLength(1);
    expect(diag.pending_cross_graph_approvals[0]?.from_task_id).toBe('up');

    run.approved_external_prereq_ids = ['up'];
    expect(isOrchestrationDispatchCandidate(root, [upstream, root], edges, run)).toBe(true);
    expect(orchestrationDispatchBatch([upstream, root], edges, run).map((item) => item.task_id)).toEqual(['root']);
  });

  it('still blocks child tasks on in-scope parent/child edges', () => {
    const root = task({ task_id: 'root', title: 'Root', initial_prompt: 'go', status: 'TODO', order: 1 });
    const child = task({ task_id: 'child', title: 'Child', initial_prompt: 'go', order: 2 });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'tree:root->child', from_task_id: 'root', to_task_id: 'child', kind: 'tree' },
    ];
    const run = newGraphOrchestrationRun('root', 'run-1', '2020-01-01T00:00:00.000Z');
    expect(orchestrationUnmetDependencies(child, [root, child], edges, run)).toHaveLength(1);
    expect(orchestrationUnmetDependencies(child, [root, child], edges, run)[0]?.block_kind).toBe('parent_child');
    expect(isOrchestrationDispatchCandidate(child, [root, child], edges, run)).toBe(false);
  });

  it('does not block Spec onsite redeploy when DevOps critique cycle is still TODO', () => {
    const queue = task({
      task_id: 'queue',
      title: 'Spec redeploy queue',
      status: 'DONE',
      dependencies: ['onsite'],
      order: 89,
    });
    const onsite = task({
      task_id: 'onsite',
      title: 'Spec onsite redeploy agent',
      initial_prompt: 'go',
      order: 90,
    });
    const redeploy = task({ task_id: 'redeploy', title: 'Redeploy message standard', order: 91 });
    const critique = task({
      task_id: 'critique',
      title: 'DevOps readiness critique',
      node_kind: 'critique',
      order: 94,
    });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'tree:queue->onsite', from_task_id: 'queue', to_task_id: 'onsite', kind: 'tree' },
      { edge_id: 'tree:onsite->redeploy', from_task_id: 'onsite', to_task_id: 'redeploy', kind: 'tree' },
      {
        edge_id: 'cycle:critique->onsite',
        from_task_id: 'critique',
        to_task_id: 'onsite',
        kind: 'cycle',
        break_condition: 'critique_pass',
      },
    ];
    const tasks = [queue, onsite, redeploy, critique];
    const run = newGraphOrchestrationRun('queue', 'run-1', '2020-01-01T00:00:00.000Z');
    expect(orchestrationUnmetDependencies(onsite, tasks, edges, run)).toHaveLength(0);
    expect(isOrchestrationDispatchCandidate(onsite, tasks, edges, run)).toBe(true);
  });

  it('does not block forward dispatch on critique return-path cycle edges', () => {
    const work = task({ task_id: 'work', title: 'Work', initial_prompt: 'go', order: 1 });
    const critique = task({
      task_id: 'critique',
      title: 'Critique',
      initial_prompt: 'review',
      order: 2,
      node_kind: 'critique',
    });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'tree:work->critique', from_task_id: 'work', to_task_id: 'critique', kind: 'tree' },
      {
        edge_id: 'cycle:critique->work',
        from_task_id: 'critique',
        to_task_id: 'work',
        kind: 'cycle',
        break_condition: 'critique_pass',
      },
    ];
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    expect(orchestrationUnmetDependencies(work, [work, critique], edges, run)).toHaveLength(0);
    expect(isOrchestrationDispatchCandidate(work, [work, critique], edges, run)).toBe(true);
  });

  it('treats ordering edges across graph_id partitions as cross-graph', () => {
    const a = task({
      task_id: 'a',
      title: 'Partition A',
      graph_id: 'g-a',
      initial_prompt: 'go',
      order: 1,
    });
    const b = task({
      task_id: 'b',
      title: 'Partition B',
      graph_id: 'g-b',
      initial_prompt: 'go',
      order: 2,
    });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'ordering:a->b', from_task_id: 'a', to_task_id: 'b', kind: 'ordering' },
    ];
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    const unmet = orchestrationUnmetDependencies(b, [a, b], edges, run);
    expect(unmet).toHaveLength(1);
    expect(unmet[0]?.block_kind).toBe('cross_graph');
  });
});