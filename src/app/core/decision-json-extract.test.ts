import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import { tryParseDecisionBlocksFromAssistant } from './decision-json-extract';

const task: ProjectTask = {
  task_id: 't1',
  project_id: 'p1',
  title: 'T',
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: 't',
  updated_at: 't',
};

describe('decision-json-extract', () => {
  it('parses decision fences', () => {
    const content = 'Ok.\n\n```decision\n{"decision_id":"G1","question":"Q?","chosen_option":"A"}\n```';
    const entries = tryParseDecisionBlocksFromAssistant(content, { task, at: '2026-01-01T00:00:00.000Z' });
    expect(entries).toHaveLength(1);
    expect(entries[0]!.decision_id).toBe('G1');
  });
});