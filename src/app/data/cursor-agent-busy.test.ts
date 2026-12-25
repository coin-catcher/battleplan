import { describe, expect, it } from 'vitest';
import { CursorAgentBusyError, isCursorAgentBusyError, isCursorAgentBusyMessage } from './cursor-agent-busy';

describe('cursor-agent-busy', () => {
  it('detects busy messages', () => {
    expect(isCursorAgentBusyMessage('409 agent_busy')).toBe(true);
    expect(isCursorAgentBusyMessage('Agent busy')).toBe(true);
    expect(isCursorAgentBusyMessage('not found')).toBe(false);
  });

  it('identifies CursorAgentBusyError', () => {
    const error = new CursorAgentBusyError('agent-1');
    expect(isCursorAgentBusyError(error)).toBe(true);
    expect(isCursorAgentBusyError(new Error('x'))).toBe(false);
  });
});