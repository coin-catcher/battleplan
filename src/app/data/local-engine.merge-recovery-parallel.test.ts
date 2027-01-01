import { describe, expect, it, vi } from 'vitest';

vi.mock('../core/task-merge-recovery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../core/task-merge-recovery')>();
  return { ...actual, mergeRecoveryBackoffMs: () => 0 };
});

import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';
import { NO_HUMAN_REVIEW_NEEDED_SENTINEL } from '../core/agent-run-response';
import type { ProjectTask } from '../core/models';

/** Three tasks auto-retrying merge after sync must share the per-source-branch merge lock. */
describe('local-engine merge recovery parallel retries', () => {
  it('serializes overlapping continueTaskMergeRecovery merge retries', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const repo = new MemoryRepository();
    const client: CursorClient = {
      async createAgent() {
        return { agent: { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }, run: { id: 'r1', agentId: 'a1', status: 'RUNNING' } };
      },
      async getAgent() { return { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'r1', agentId: 'a1', status: 'RUNNING' }; },
      async listRuns() { return []; },
      async getRun() { return { id: 'r1', agentId: 'a1', status: 'FINISHED' }; },
      async streamRunText() { return undefined; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'https://example.test/x', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    };
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-01-02T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    const inner = engine as unknown as {
      continueTaskMergeRecovery: (taskId: string, runId?: string) => Promise<void>;
      measureBranchAheadWithNotFoundRetry: (
        owner: string,
        repoName: string,
        base: string,
        head: string,
        token: string,
      ) => Promise<{ aheadBy: number; behindBy: number }>;
      executeApproveMergeWhilePending: (taskId: string) => Promise<ProjectTask>;
    };

    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/o/r',
      github_pat: 'pat',
      starting_ref: 'develop',
      created_at: 't',
      updated_at: 't',
    });

    const taskIds = ['t1', 't2', 't3'];
    for (const taskId of taskIds) {
      await repo.saveTask({
        project_id: 'p1',
        task_id: taskId,
        title: taskId,
        prompt: '',
        initial_prompt: 'go',
        dependencies: [],
        status: 'DOING',
        output_type: 'code',
        order: 0,
        created_at: 't',
        updated_at: 't',
        brief: emptyTaskBrief(),
        pending_action: 'merge',
        merge_recovery: {
          phase: 'merge_retry',
          intent: 'approve_merge',
          source_branch: 'develop',
          working_branch: `cursor/${taskId}`,
          attempt_count: 0,
          updated_at: 't',
        },
      });
      await repo.saveCodeOutput({
        task_id: taskId,
        repo: 'https://github.com/o/r',
        branch: `cursor/${taskId}`,
        pr_message: 'x',
        pr_link: '',
      });
      await repo.saveMessage({
        message_id: `m-${taskId}`,
        scope: 'task',
        project_id: 'p1',
        task_id: taskId,
        role: 'assistant',
        content: `Merged.\n${NO_HUMAN_REVIEW_NEEDED_SENTINEL}`,
        created_at: 't',
      });
    }

    vi.spyOn(inner, 'measureBranchAheadWithNotFoundRetry').mockResolvedValue({ aheadBy: 2, behindBy: 0 });
    vi.spyOn(inner, 'executeApproveMergeWhilePending').mockImplementation(async (taskId: string) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 10));
      inFlight -= 1;
      const task = await repo.getTask(taskId);
      if (!task) throw new Error('missing task');
      return task;
    });

    await Promise.all(taskIds.map((taskId) => inner.continueTaskMergeRecovery(taskId)));
    expect(maxInFlight).toBe(1);
    vi.restoreAllMocks();
  });
});