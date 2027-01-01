import { describe, expect, it } from 'vitest';
import type { GrillingQuestion } from './agent-interaction-prompt';
import {
  buildGrillingFullDetailsSteerMessage,
  grillingQuestionHasFullFormat,
  mergeGrillingQuestionFields,
} from './grilling-format-contract';

describe('grilling-format-contract', () => {
  it('detects missing fields', () => {
    const q: GrillingQuestion = { id: 'q1', title: 'Auth', body: 'Pick auth', recommendedAnswer: 'OAuth' };
    expect(grillingQuestionHasFullFormat(q)).toBe(false);
  });

  it('merges token fields from assistant block', () => {
    const base: GrillingQuestion = { id: 'q1', title: 'Auth', body: '' };
    const merged = mergeGrillingQuestionFields(base, [
      'DESCRIPTION: Session storage affects security.',
      'OPTION: Cookies',
      'PROS: HttpOnly',
      'CONS: CSRF care',
      'OPTION: Local storage',
      'PROS: Simple',
      'CONS: XSS risk',
      'RECOMMENDED: Cookies',
      'RATIONALE: Safer default.',
      'SCENARIO: XSS cannot read HttpOnly cookies.',
    ].join('\n'));
    expect(grillingQuestionHasFullFormat(merged)).toBe(true);
  });

  it('builds steer message for incomplete questions', () => {
    const message = buildGrillingFullDetailsSteerMessage({ id: 'q2', title: 'DB', body: 'x' });
    expect(message).toContain('DB');
    expect(message).toContain('BATTLEPLAN_GRILLING_FORMAT');
  });
});