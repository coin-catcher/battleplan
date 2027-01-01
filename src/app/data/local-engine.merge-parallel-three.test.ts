import { describe, expect, it, vi } from 'vitest';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';

/** Three tasks racing merge on the same Source branch must serialize (per-branch mutex). */
describe('local-engine parallel merge serialization', () => {
  it('runs executeApproveMerge calls one at a time per source branch', async () => {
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
      executeApproveMergeSerial: (taskId: string) => Promise<unknown>;
    };
    const original = inner.executeApproveMergeSerial.bind(engine);
    vi.spyOn(inner, 'executeApproveMergeSerial').mockImplementation(async (taskId: string) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return original(taskId);
    });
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
        status: 'REVIEW',
        output_type: 'code',
        order: 0,
        created_at: 't',
        updated_at: 't',
        brief: emptyTaskBrief(),
      });
      await repo.saveCodeOutput({
        task_id: taskId,
        repo: 'https://github.com/o/r',
        branch: `cursor/${taskId}`,
        pr_message: 'x',
        pr_link: '',
      });
    }
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ahead_by: 2,
      behind_by: 0,
      status: 'ahead',
      commits: [{ sha: 'abc1234567890abcdef1234567890abcdef12345678' }],
    }), { status: 200 })));
    await Promise.allSettled(taskIds.map((taskId) => engine.executeApproveMerge(taskId)));
    expect(maxInFlight).toBe(1);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});