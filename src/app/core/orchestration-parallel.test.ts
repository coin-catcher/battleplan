import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';
import {
  newGraphOrchestrationRun,
  orchestrationDispatchBatch,
  orchestrationExecutableTasks,
  orchestrationParallelLimitWaitingLabel,
  orchestrationParallelSnapshot,
  orchestrationDispatchContext,
} from './graph-orchestration';
import { orchestrationGlobalDispatchBlocked, setGapAuditInFlightForGraph, defaultOrchestrationGapAuditState } from './orchestration-gap-audit';
import { structuralProposalBlockedTaskIds } from './orchestration-structural-blocks';
import type { GraphDeltaProposal } from './graph-delta';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id' | 'title'>): ProjectTask {
  return {
    project_id: 'p1',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    initial_prompt: 'go',
    order: 0,
    created_at: 't',
    updated_at: 't',
    ...partial,
  };
}

describe('orchestration parallel dispatch', () => {
  it('dispatches five independent ready tasks when limit is five', () => {
    const tasks = [1, 2, 3, 4, 5].map((n) => task({ task_id: `t${n}`, title: `T${n}`, order: n }));
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    const batch = orchestrationDispatchBatch(tasks, [], run, { maxParallelTasks: 5 });
    expect(batch.map((t) => t.task_id).sort()).toEqual(['t1', 't2', 't3', 't4', 't5']);
  });

  it('dispatches only two when parallel limit is two', () => {
    const tasks = [1, 2, 3].map((n) => task({ task_id: `t${n}`, title: `T${n}`, order: n }));
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    const batch = orchestrationDispatchBatch(tasks, [], run, { maxParallelTasks: 2 });
    expect(batch.map((t) => t.task_id)).toEqual(['t1', 't2']);
  });

  it('backfills as slots free while other tasks are in flight', () => {
    const doing = task({ task_id: 'd1', title: 'D1', status: 'DOING', order: 0 });
    const doing2 = task({ task_id: 'd2', title: 'D2', status: 'DOING', order: 1 });
    const ready = [1, 2, 3].map((n) => task({ task_id: `t${n}`, title: `T${n}`, order: n }));
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    const batch = orchestrationDispatchBatch([doing, ...ready], [], run, { maxParallelTasks: 2 });
    expect(batch.map((t) => t.task_id)).toEqual(['t1']);
    const fullSnap = orchestrationParallelSnapshot([doing, doing2, ...ready], [], run, 2);
    expect(orchestrationParallelLimitWaitingLabel(fullSnap)).toBe('at parallel limit (2/2)');
  });

  it('keeps dependency chains serial', () => {
    const root = task({ task_id: 'root', title: 'Root', initial_prompt: 'go', order: 1 });
    const child = task({ task_id: 'child', title: 'Child', initial_prompt: 'go', order: 2 });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'e', from_task_id: 'root', to_task_id: 'child', kind: 'ordering' },
    ];
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    expect(orchestrationDispatchBatch([root, child], edges, run, { maxParallelTasks: 5 }).map((t) => t.task_id)).toEqual(['root']);
    const doneRoot = task({ task_id: 'root', title: 'Root', status: 'DONE', order: 1 });
    expect(orchestrationDispatchBatch([doneRoot, child], edges, run, { maxParallelTasks: 5 }).map((t) => t.task_id)).toEqual(['child']);
  });

  it('does not globally block dispatch when a gap audit is in flight', () => {
    let run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    run = {
      ...run,
      gap_audit: setGapAuditInFlightForGraph(defaultOrchestrationGapAuditState(), 'g1', {
        audit_id: 'a1',
        host_task_id: 'host',
        started_at: 't',
        trigger_task_ids: ['host'],
        graph_key: 'g1',
      }),
    };
    expect(orchestrationGlobalDispatchBlocked()).toBe(false);
    const ready = task({ task_id: 'x', title: 'X', initial_prompt: 'go' });
    expect(orchestrationExecutableTasks([ready], [], run).map((t) => t.task_id)).toEqual(['x']);
  });

  it('blocks only structural target endpoints and downstream', () => {
    const a = task({ task_id: 'a', title: 'A' });
    const b = task({ task_id: 'b', title: 'B' });
    const c = task({ task_id: 'c', title: 'C' });
    const edges: TaskGraphEdge[] = [
      { edge_id: 'e', from_task_id: 'a', to_task_id: 'b', kind: 'ordering' },
    ];
    const proposal: GraphDeltaProposal = {
      proposal_id: 'p1',
      source: 'orchestration_auto_gap_audit',
      created_at: 't',
      ops: [{ op: 'add_edge', from: 'a', to: 'c', edge_kind: 'ordering' }],
    };
    const scope = new Set(['a', 'b', 'c']);
    const blocked = structuralProposalBlockedTaskIds(proposal, 'pending', [a, b, c], edges, scope);
    expect(blocked.has('a')).toBe(true);
    expect(blocked.has('b')).toBe(true);
    expect(blocked.has('c')).toBe(true);
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2020-01-01T00:00:00.000Z');
    run.gap_audit = {
      ...defaultOrchestrationGapAuditState(),
      pending_structural: {
        proposal_id: 'p1',
        audit_id: 'a1',
        created_at: 't',
        proposal,
        status: 'pending',
      },
    };
    const d = task({ task_id: 'd', title: 'D', initial_prompt: 'go', order: 9 });
    const ctx = orchestrationDispatchContext(undefined, [a, b, c, d], edges, run);
    expect(orchestrationExecutableTasks([a, b, c, d], edges, run, ctx).map((t) => t.task_id)).toEqual(['d']);
  });
});