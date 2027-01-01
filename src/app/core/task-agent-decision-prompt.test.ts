import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import { composeTaskAgentMessageBody, taskAgentDecisionExtras } from './task-agent-decision-prompt';
import type { DecisionLedgerEntry } from './decision-ledger';
import { DECISION_LEDGER_AGENT_CONTRACT } from './decision-propagate';

const project = (): Project => ({
  project_id: 'p1',
  title: 'P',
  initial_prompt: 'x',
  cursor_chat_link: 'https://cursor.com/agents/a',
  created_at: '',
  updated_at: '',
});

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

const entry = (overrides: Partial<DecisionLedgerEntry> & Pick<DecisionLedgerEntry, 'decision_id'>): DecisionLedgerEntry => ({
  decision_id: overrides.decision_id,
  question: overrides.question ?? 'Q?',
  chosen_option: overrides.chosen_option ?? 'Yes',
  decided_by: 'human',
  decided_at: '2026-01-01T00:00:00.000Z',
  source_task_id: overrides.source_task_id ?? 'task-a',
  scope: overrides.scope ?? { kind: 'graph', graph_id: 'g1' },
  status: 'active',
  ...overrides,
});

describe('taskAgentDecisionExtras', () => {
  it('includes same-graph ledger rows without upstream edges', () => {
    const entries = [
      entry({ decision_id: 'G-same', scope: { kind: 'graph', graph_id: 'g1' }, source_task_id: 'task-a' }),
      entry({ decision_id: 'G-other', scope: { kind: 'graph', graph_id: 'g2' }, source_task_id: 'task-c' }),
      entry({ decision_id: 'P-wide', scope: { kind: 'project' }, source_task_id: 'task-a' }),
    ];
    const extras = taskAgentDecisionExtras(entries, task({ task_id: 'task-b', graph_id: 'g1' }), project());
    expect(extras.ids).toContain('G-same');
    expect(extras.ids).toContain('P-wide');
    expect(extras.ids).not.toContain('G-other');
  });
});

describe('composeTaskAgentMessageBody', () => {
  it('prepends block and contract', () => {
    const composed = composeTaskAgentMessageBody('Continue work.', { block: '## Decisions already made' });
    expect(composed).toContain('## Decisions already made');
    expect(composed).toContain(DECISION_LEDGER_AGENT_CONTRACT);
    expect(composed).toContain('Continue work.');
  });
});