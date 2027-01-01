import { describe, expect, it } from 'vitest';
import {
  appendDeferredAnalyzeTaskId,
  orchestrationCountsTaskAsInFlight,
  shiftDeferredAnalyzeTaskId,
  taskStatusSatisfiesDependency,
} from './task-analyze-lifecycle';
import { defaultOrchestrationGapAuditState } from './orchestration-gap-audit';

describe('task-analyze-lifecycle', () => {
  it('treats ANALYZE as in-flight for orchestration but not as satisfying dependencies', () => {
    expect(taskStatusSatisfiesDependency('ANALYZE')).toBe(false);
    expect(taskStatusSatisfiesDependency('DONE')).toBe(true);
    expect(orchestrationCountsTaskAsInFlight('ANALYZE')).toBe(true);
    expect(orchestrationCountsTaskAsInFlight('TODO')).toBe(false);
  });

  it('queues deferred analyze task ids on the gap audit state', () => {
    let gap = defaultOrchestrationGapAuditState();
    gap = appendDeferredAnalyzeTaskId(gap, 't1');
    gap = appendDeferredAnalyzeTaskId(gap, 't1');
    gap = appendDeferredAnalyzeTaskId(gap, 't2');
    expect(gap.deferred_analyze_task_ids).toEqual(['t1', 't2']);
    const first = shiftDeferredAnalyzeTaskId(gap);
    expect(first.taskId).toBe('t1');
    expect(first.gap.deferred_analyze_task_ids).toEqual(['t2']);
  });
});