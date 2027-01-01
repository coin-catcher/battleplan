import { describe, expect, it } from 'vitest';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';
import { initialTaskMergeRecoveryState } from '../core/task-merge-recovery';

function cursorClient(): CursorClient {
  return {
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
}

describe('local-engine merge recovery FSM', () => {
  it('retryTaskMergeRecovery requires needs_attention phase', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, cursorClient(), () => '2026-01-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/o/r',
      github_pat: 'pat',
      starting_ref: 'develop',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't1',
      title: 'Feature',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
      merge_recovery: initialTaskMergeRecoveryState({
        intent: 'approve_merge',
        sourceBranch: 'develop',
        workingBranch: 'cursor/t1',
        at: 't',
      }),
    });
    await expect(engine.retryTaskMergeRecovery('t1')).rejects.toThrow(/not waiting on merge recovery/);
  });
});