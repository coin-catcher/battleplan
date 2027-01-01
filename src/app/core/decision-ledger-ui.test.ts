import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  ledgerEntriesForTaskAnalyze,
  ledgerEntryForGrillingQuestion,
  ledgerEntryProvenanceLabel,
} from './decision-ledger-ui';
import type { DecisionLedgerEntry } from './decision-ledger';

const task = (partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id'>): ProjectTask => ({
  task_id: partial.task_id,
  project_id: 'p1',
  title: partial.title ?? partial.task_id,
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: '',
  updated_at: '',
  graph_id: partial.graph_id,
});

const baseEntry = (overrides: Partial<DecisionLedgerEntry>): DecisionLedgerEntry => ({
  decision_id: 'G1',
  question: 'Use cookies?',
  chosen_option: 'Yes',
  decided_by: 'human',
  decided_at: '2026-01-01T00:00:00.000Z',
  source_task_id: 'task-a',
  scope: { kind: 'graph', graph_id: 'g1' },
  status: 'active',
  ...overrides,
});

const project = (): Project => ({
  project_id: 'p1',
  title: 'P',
  initial_prompt: 'x',
  cursor_chat_link: 'https://cursor.com/agents/a',
  created_at: '',
  updated_at: '',
});

describe('decision-ledger-ui', () => {
  it('filters Analyze rows to graph + project scope via applicable-rules', () => {
    const entries = [
      baseEntry({ decision_id: 'graph-g1', scope: { kind: 'graph', graph_id: 'g1' }, source_task_id: 'task-a' }),
      baseEntry({ decision_id: 'graph-g2', scope: { kind: 'graph', graph_id: 'g2' }, source_task_id: 'task-c' }),
      baseEntry({ decision_id: 'proj', scope: { kind: 'project' }, source_task_id: 'task-a' }),
    ];
    const forB = ledgerEntriesForTaskAnalyze(entries, task({ task_id: 'task-b', graph_id: 'g1' }), project());
    const ids = forB.map((e) => e.decision_id).sort();
    expect(ids).toContain('graph-g1');
    expect(ids).toContain('proj');
    expect(ids).not.toContain('graph-g2');
  });

  it('matches grilling questions to ledger rows by id or dedupe key', () => {
    const entries = [baseEntry({ decision_id: 'Q1', question: 'Session storage\nCookies or headers?' })];
    const row = ledgerEntryForGrillingQuestion(
      entries,
      task({ task_id: 'task-b', graph_id: 'g1' }),
      { id: 'Q1', title: 'Session storage', body: 'Cookies or headers?' },
    );
    expect(row?.decision_id).toBe('Q1');
  });

  it('formats graph provenance label', () => {
    const label = ledgerEntryProvenanceLabel(
      baseEntry({ source_task_id: 'task-a' }),
      new Map([['task-a', 'Upstream auth']]),
    );
    expect(label).toBe('Graph decision · from task Upstream auth');
  });
});