/** Long-task thresholds for H10 (renderer). */
export const LONG_TASK_WARN_MS = 50;
export const LONG_TASK_FAIL_MS = 200;

export function longTaskSeverity(durationMs: number): 'ok' | 'warn' | 'fail' {
  if (durationMs > LONG_TASK_FAIL_MS) return 'fail';
  if (durationMs > LONG_TASK_WARN_MS) return 'warn';
  return 'ok';
}