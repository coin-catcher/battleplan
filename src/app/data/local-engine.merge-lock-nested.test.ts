import { describe, expect, it, vi } from 'vitest';
import type { MergeSourceBranchLockHandle } from './merge-source-branch-lock';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';

describe('merge source-branch lock handle', () => {
  it('allows nested calls with the held token without deadlocking', async () => {
    const repo = new MemoryRepository();
    const client = {
      async createAgent() {
        return { agent: { id: 'a1', name: 'A', status: 'IDLE', url: 'u' }, run: { id: 'r1', agentId: 'a1', status: 'RUNNING' } };
      },
      async getAgent() { return { id: 'a1', name: 'A', status: 'IDLE', url: 'u' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'r1', agentId: 'a1', status: 'RUNNING' }; },
      async listRuns() { return []; },
      async getRun() { return { id: 'r1', agentId: 'a1', status: 'FINISHED' }; },
      async streamRunText() { return undefined; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'u', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    } satisfies CursorClient;
    const engine = new LocalEngine(repo, client, () => 't', () => 'id');
    const inner = engine as unknown as {
      withTaskMergeBySourceBranchLock: <T>(
        taskId: string,
        fn: (held: MergeSourceBranchLockHandle) => Promise<T>,
        held?: MergeSourceBranchLockHandle,
      ) => Promise<T>;
    };
    await repo.saveProject({
      project_id: 'p1',
      title: 'P',
      initial_prompt: 'x',
      repo_url: 'https://github.com/o/r',
      github_pat: 'pat',
      starting_ref: 'develop',
      created_at: 't',
      updated_at: 't',
    });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't1',
      title: 'T',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
    });
    let nested = false;
    await inner.withTaskMergeBySourceBranchLock('t1', async (outer) => {
      await inner.withTaskMergeBySourceBranchLock('t1', async (innerHeld) => {
        nested = true;
        expect(innerHeld.token).toBe(outer.token);
        expect(innerHeld.branchKey).toBe(outer.branchKey);
      }, outer);
    });
    expect(nested).toBe(true);
  });

  it('blocks an independent caller while the merge lock is held', async () => {
    const repo = new MemoryRepository();
    const client = {
      async createAgent() {
        return { agent: { id: 'a1', name: 'A', status: 'IDLE', url: 'u' }, run: { id: 'r1', agentId: 'a1', status: 'RUNNING' } };
      },
      async getAgent() { return { id: 'a1', name: 'A', status: 'IDLE', url: 'u' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'r1', agentId: 'a1', status: 'RUNNING' }; },
      async listRuns() { return []; },
      async getRun() { return { id: 'r1', agentId: 'a1', status: 'FINISHED' }; },
      async streamRunText() { return undefined; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'u', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    } satisfies CursorClient;
    const engine = new LocalEngine(repo, client, () => 't', () => 'id');
    const inner = engine as unknown as {
      withTaskMergeBySourceBranchLock: <T>(
        taskId: string,
        fn: (held: MergeSourceBranchLockHandle) => Promise<T>,
        held?: MergeSourceBranchLockHandle,
      ) => Promise<T>;
    };
    await repo.saveProject({
      project_id: 'p1',
      title: 'P',
      initial_prompt: 'x',
      repo_url: 'https://github.com/o/r',
      github_pat: 'pat',
      starting_ref: 'develop',
      created_at: 't',
      updated_at: 't',
    });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't1',
      title: 'T',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
    });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't2',
      title: 'T2',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 1,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
    });
    let inFlight = 0;
    let maxInFlight = 0;
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = inner.withTaskMergeBySourceBranchLock('t1', async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await gate;
      inFlight -= 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = inner.withTaskMergeBySourceBranchLock('t2', async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      inFlight -= 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(maxInFlight).toBe(1);
    releaseFirst();
    await Promise.all([first, second]);
    expect(maxInFlight).toBe(1);
  });
});