import { describe, expect, it } from 'vitest';
import {
  formatGraphOrchestrationTrace,
  GraphOrchestrationTraceLog,
  truncateTraceText,
} from './graph-orchestration-trace';

describe('graph-orchestration-trace', () => {
  it('formats entries as copy-friendly lines', () => {
    const text = formatGraphOrchestrationTrace([
      {
        at: '2026-01-01T00:00:00.000Z',
        kind: 'handoff',
        fn: 'advanceGraphOrchestration',
        detail: '→ executeTask',
        task_id: 't1',
        orchestration_run_id: 'run-1',
        meta: { title: 'Root' },
      },
    ]);
    expect(text).toContain('Battleplan Task Graph Orchestration trace');
    expect(text).toContain('[handoff]');
    expect(text).toContain('task=t1');
    expect(text).toContain('orch=run-1');
  });

  it('caps ring buffer size per project', () => {
    const log = new GraphOrchestrationTraceLog();
    for (let index = 0; index < 5; index += 1) {
      log.append('p1', { kind: 'event', fn: `step-${index}` }, () => `t-${index}`);
    }
    expect(log.list('p1')).toHaveLength(5);
    log.clear('p1');
    expect(log.list('p1')).toHaveLength(0);
  });

  it('truncates long prompt previews', () => {
    expect(truncateTraceText('x'.repeat(300), 50)).toContain('(300 chars)');
  });
});