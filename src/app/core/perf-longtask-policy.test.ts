import { describe, expect, it } from 'vitest';
import { LONG_TASK_FAIL_MS, LONG_TASK_WARN_MS, longTaskSeverity } from './perf-longtask-policy';

describe('perf longtask policy (H10)', () => {
  it('flags warn and fail thresholds', () => {
    expect(longTaskSeverity(10)).toBe('ok');
    expect(longTaskSeverity(LONG_TASK_WARN_MS + 1)).toBe('warn');
    expect(longTaskSeverity(LONG_TASK_FAIL_MS + 1)).toBe('fail');
  });
});