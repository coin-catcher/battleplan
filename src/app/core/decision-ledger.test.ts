import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  decisionDedupeKey,
  decisionsForTask,
  upsertDecisionEntry,
  type DecisionLedgerEntry,
} from './decision-ledger';

const task = (partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id' | 'title'>): ProjectTask => ({
  task_id: partial.task_id,
  project_id: 'p1',
  title: partial.title,
  prompt: '',
  dependencies: partial.dependencies ?? [],
  status: partial.status ?? 'TODO',
  output_type: partial.output_type ?? 'code',
  order: partial.order ?? 0,
  created_at: '',
  updated_at: '',
  graph_id: partial.graph_id,
});

const baseEntry = (overrides: Partial<DecisionLedgerEntry>): DecisionLedgerEntry => ({
  decision_id: 'dec-1',
  question: 'Auth token storage?',
  chosen_option: 'HttpOnly cookies',
  decided_by: 'human',
  decided_at: '2026-01-01T00:00:00.000Z',
  source_task_id: 'task-a',
  scope: { kind: 'graph', graph_id: 'g1' },
  status: 'active',
  ...overrides,
});

describe('decision-ledger', () => {
  it('dedupes by scope and normalized question', () => {
    const key = decisionDedupeKey({ kind: 'graph', graph_id: 'g1' }, 'Auth token storage?');
    expect(key).toContain('graph:g1');
    expect(key).toContain('auth token storage?');
  });

  it('rolls decisions to dependent task via upstream link', () => {
    const tasks = [
      task({ task_id: 'task-a', title: 'A', graph_id: 'g1', status: 'DONE' }),
      task({ task_id: 'task-b', title: 'B', graph_id: 'g1' }),
    ];
    const edges = [{ edge_id: 'e1', from_task_id: 'task-a', to_task_id: 'task-b', kind: 'ordering' as const }];
    const entries = [baseEntry({ source_task_id: 'task-a' })];
    const forB = decisionsForTask(tasks[1], tasks, edges, entries);
    expect(forB.map((e) => e.decision_id)).toEqual(['dec-1']);
  });

  it('includes graph-scoped decisions for all tasks in the same graph without edges', () => {
    const tasks = [
      task({ task_id: 'task-a', title: 'A', graph_id: 'g1' }),
      task({ task_id: 'task-b', title: 'B', graph_id: 'g1' }),
    ];
    const entries = [baseEntry({ source_task_id: 'task-a' })];
    const forB = decisionsForTask(tasks[1], tasks, [], entries);
    expect(forB.map((e) => e.decision_id)).toEqual(['dec-1']);
  });

  it('supersedes same dedupe key on upsert', () => {
    const first = baseEntry({ decision_id: 'dec-old' });
    const second = baseEntry({
      decision_id: 'dec-new',
      chosen_option: 'JWT in memory only',
      question: first.question,
    });
    const list = upsertDecisionEntry([first], second);
    expect(list.find((e) => e.decision_id === 'dec-old')?.status).toBe('superseded');
    expect(list.find((e) => e.decision_id === 'dec-new')?.status).toBe('active');
  });
});