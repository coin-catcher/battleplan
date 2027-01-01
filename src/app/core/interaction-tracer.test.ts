import { describe, expect, it } from 'vitest';
import { InteractionTracer } from './interaction-tracer';

describe('InteractionTracer', () => {
  it('records duration on markFeedback', () => {
    const tracer = new InteractionTracer();
    tracer.startAction('project-open');
    tracer.markFeedback('project-open');
    const log = tracer.exportLog();
    expect(log.entries).toHaveLength(1);
    expect(log.entries[0].action_id).toBe('project-open');
    expect(log.entries[0].duration_ms).toBeTypeOf('number');
    expect(log.entries[0].duration_ms!).toBeGreaterThanOrEqual(0);
  });
});