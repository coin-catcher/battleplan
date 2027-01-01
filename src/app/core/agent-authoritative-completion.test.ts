import { describe, expect, it } from 'vitest';
import { authoritativeWorkflowMayComplete } from './agent-authoritative-completion';

describe('authoritativeWorkflowMayComplete', () => {
  it('rejects RUNNING runs regardless of transcript length', () => {
    expect(authoritativeWorkflowMayComplete(
      'A long answer that must not complete early. '.repeat(10),
      { status: 'RUNNING', result: 'done' },
    )).toBe(false);
  });

  it('accepts FINISHED runs with substantive result', () => {
    expect(authoritativeWorkflowMayComplete('Shipped feature complete.', {
      status: 'FINISHED',
      result: 'Shipped feature complete.',
    })).toBe(true);
  });

  it('rejects when a newer non-terminal run exists', () => {
    expect(authoritativeWorkflowMayComplete('Done.', {
      status: 'FINISHED',
      result: 'Done.',
    }, { agentHasNewerNonTerminalRun: true })).toBe(false);
  });
});