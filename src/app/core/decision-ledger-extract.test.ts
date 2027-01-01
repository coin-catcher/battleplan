import { describe, expect, it } from 'vitest';
import type { ChatMessage } from './models';
import type { ProjectTask } from './models';
import { extractDecisionsFromTranscript, inferDecisionFromGrillingPair } from './decision-ledger-extract';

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

describe('decision-ledger-extract (Gap 2 / 22-A)', () => {
  it('extracts BATTLEPLAN_DECISION from assistant transcript', () => {
    const messages: ChatMessage[] = [{
      message_id: 'm1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: [
        'BATTLEPLAN_DECISION',
        'QUESTION: Use Postgres?',
        'CHOSEN_OPTION: Yes',
        'RULE_TYPE: project',
        'SCOPE: project',
        'DECISION_ID: d1',
        'DECIDED_BY: human',
      ].join('\n'),
      created_at: '2026-01-01T00:00:00.000Z',
    }];
    const entries = extractDecisionsFromTranscript(messages, task, { at: '2026-01-01T00:00:00.000Z' });
    expect(entries).toHaveLength(1);
    expect(entries[0]!.decision_id).toBe('d1');
  });

  it('scores system-inferred grilling pairs', () => {
    const entry = inferDecisionFromGrillingPair(
      'Should we defer Google SSO until launch?',
      'Yes, hold Google until after launch.',
      task,
      '2026-01-01T00:00:00.000Z',
    );
    expect(entry?.decided_by).toBe('system');
    expect(entry?.tags?.some((t) => t.startsWith('blast_radius:'))).toBe(true);
  });
});