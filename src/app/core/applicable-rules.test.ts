import { describe, expect, it } from 'vitest';
import type { DecisionLedgerEntry } from './decision-ledger';
import { applicableRulesFromLedger } from './applicable-rules';
import type { ProjectTask } from './models';

const task: ProjectTask = {
  task_id: 't1',
  project_id: 'p1',
  title: 'T',
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  graph_id: 'g1',
  order: 0,
  created_at: 't',
  updated_at: 't',
};

function entry(partial: Partial<DecisionLedgerEntry> & Pick<DecisionLedgerEntry, 'decision_id'>): DecisionLedgerEntry {
  return {
    question: 'Q',
    chosen_option: 'A',
    decided_by: 'human',
    decided_at: '2026-01-01T00:00:00.000Z',
    source_task_id: 't0',
    scope: { kind: 'graph', graph_id: 'g1' },
    status: 'active',
    ...partial,
  };
}

describe('applicable-rules (9 F′)', () => {
  it('returns stable sorted binding rules and excludes withheld ids', () => {
    const entries = [
      entry({ decision_id: 'b-rule', chosen_option: 'B' }),
      entry({ decision_id: 'a-rule', chosen_option: 'A' }),
      entry({ decision_id: 'other-graph', scope: { kind: 'graph', graph_id: 'g2' } }),
    ];
    const result = applicableRulesFromLedger({
      entries,
      task,
      context: { project_id: 'p1', graph_id: 'g1', task_id: 't1', withheld_decision_ids: ['b-rule'] },
    });
    expect(result.binding_rules.map((e) => e.decision_id)).toEqual(['a-rule']);
    expect(result.excluded_counts['withheld']).toBe(1);
  });
});