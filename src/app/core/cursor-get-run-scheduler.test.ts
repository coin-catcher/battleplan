import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isCursorRateLimitError,
  resetCursorGetRunSchedulerForTests,
  scheduleCursorGetRun,
} from './cursor-get-run-scheduler';

describe('scheduleCursorGetRun', () => {
  afterEach(() => {
    resetCursorGetRunSchedulerForTests();
    vi.useRealTimers();
  });

  it('dedupes concurrent requests for the same run', async () => {
    const load = vi.fn(async () => 'ok');
    const [a, b] = await Promise.all([
      scheduleCursorGetRun('agent:run', load),
      scheduleCursorGetRun('agent:run', load),
    ]);
    expect(a).toBe('ok');
    expect(b).toBe('ok');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('detects rate limit errors', () => {
    expect(isCursorRateLimitError(new Error('rate_limit_exceeded'))).toBe(true);
  });
});