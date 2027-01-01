import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const engineSource = readFileSync(
  path.join(process.cwd(), 'src/app/data/local-engine.ts'),
  'utf8',
);

describe('task-scoped Cursor prompt routing (local-engine)', () => {
  it('centralizes decision injection on taskAgentDecisionExtras / compose helpers', () => {
    expect(engineSource).toContain('wrapTaskScopedCursorPrompt');
    expect(engineSource).toContain('dispatchTaskScopedCursorRun');
    expect(engineSource).toContain('taskAgentDecisionExtras');
    expect(engineSource).toContain('composeTaskAgentMessageBody');
  });

  it('routes known task dispatch paths through dispatchTaskScopedCursorRun or wrapTaskScopedCursorPrompt', () => {
    const routed = [
      'async repairGenerateTasksJson(',
      'async generateLayeredTaskTasks(',
      'async generateTaskTasks(',
      'async reExecuteOrchestrationTask(',
      'async sendOrchestrationGapAuditMessage(',
      'async dispatchMergeConflictRecovery(',
      'async steerBranchRefreshForProject(',
    ];
    for (const fn of routed) {
      const at = engineSource.indexOf(fn);
      expect(at, `missing ${fn}`).toBeGreaterThan(-1);
      const slice = engineSource.slice(at, at + 2500);
      expect(
        slice.includes('dispatchTaskScopedCursorRun')
          || slice.includes('wrapTaskScopedCursorPrompt'),
        `expected ${fn} to use task decision prompt builder`,
      ).toBe(true);
    }
  });

  it('rebuilds queued task runs with fresh decisions at flush', () => {
    expect(engineSource).toContain('item.rawBody');
    expect(engineSource).toMatch(/flushQueuedCursorRuns[\s\S]*wrapTaskScopedCursorPrompt/);
  });
});