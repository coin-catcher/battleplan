import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  tryParseBattleplanDecisionConfirmRequestFromAssistant,
  tryParseBattleplanDecisionFromAssistant,
  tryParseBattleplanRuleConflictFromAssistant,
} from './decision-plain-line-parse';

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

describe('decision-plain-line-parse (D3)', () => {
  it('parses BATTLEPLAN_DECISION blocks', () => {
    const content = [
      'Done.',
      'BATTLEPLAN_DECISION',
      'QUESTION: Hold Google SSO?',
      'CHOSEN_OPTION: Yes — hold until launch.',
      'RULE_TYPE: project',
      'SCOPE: project',
      'DECISION_ID: G4',
      'DECIDED_BY: human',
    ].join('\n');
    const entries = tryParseBattleplanDecisionFromAssistant(content, {
      task,
      at: '2026-01-01T00:00:00.000Z',
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]!.decision_id).toBe('G4');
    expect(entries[0]!.chosen_option).toContain('hold');
    expect(entries[0]!.decided_by).toBe('human');
  });

  it('parses BATTLEPLAN_DECISION_CONFIRM_REQUEST', () => {
    const content = [
      'BATTLEPLAN_DECISION_CONFIRM_REQUEST',
      'RULE: No Google sign-in until launch.',
      'RULE_TYPE: project',
      'SCOPE: project',
    ].join('\n');
    const request = tryParseBattleplanDecisionConfirmRequestFromAssistant(content);
    expect(request?.rule).toContain('Google');
    expect(request?.rule_type).toBe('project');
  });

  it('parses BATTLEPLAN_RULE_CONFLICT', () => {
    const content = [
      'BATTLEPLAN_RULE_CONFLICT',
      'REVIEW_BRANCH: cursor/demo--bp-decisions-review-1',
      'CONFLICT: dec_a vs dec_b — database mismatch',
      'CONFLICT: dec_no_google vs task — planned work adds Google sign-in',
    ].join('\n');
    const report = tryParseBattleplanRuleConflictFromAssistant(content);
    expect(report?.review_branch).toContain('review-1');
    expect(report?.conflicts).toHaveLength(2);
    expect(report?.conflicts[1]!.id_b).toBe('task');
  });
});