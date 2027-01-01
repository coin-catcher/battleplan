import { describe, expect, it } from 'vitest';
import { agentLivePhaseFromSseEvent, parseCursorAgentSseDataLine } from './cursor-agent-sse';

describe('cursor-agent-sse', () => {
  it('parses status events', () => {
    const event = parseCursorAgentSseDataLine('data: {"type":"status","status":"RUNNING"}');
    expect(event?.kind).toBe('status');
    expect(agentLivePhaseFromSseEvent(event!)).toBe('running');
  });

  it('resumes with last event id semantics (parse only)', () => {
    const finished = parseCursorAgentSseDataLine('data: {"type":"status","status":"FINISHED"}');
    expect(agentLivePhaseFromSseEvent(finished!)).toBe('finished');
  });
});