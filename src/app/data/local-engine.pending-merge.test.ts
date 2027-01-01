import { describe, expect, it } from 'vitest';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';

describe('local-engine pending merge recovery', () => {
  it('prepareApprove sets DOING with pending_action merge and reuses approve message on retry', async () => {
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
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      repo_url: 'https://github.com/o/r',
      github_pat: 'pat',
      starting_ref: 'develop',
      cursor_chat_link: 'https://cursor.com/agents/a1',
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
      status: 'REVIEW',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
    });
    await repo.saveCodeOutput({
      task_id: 't1',
      repo: 'https://github.com/o/r',
      branch: 'cursor/task-t1',
      pr_message: 'Feature',
      pr_link: '',
    });
    const first = await engine.prepareApprove('t1');
    expect(first.task.status).toBe('DOING');
    expect(first.task.pending_action).toBe('merge');
    expect(first.task.merge_recovery?.phase).toBe('merge_requested');
    const second = await engine.prepareApprove('t1');
    expect(second.message.message_id).toBe(first.message.message_id);
  });
});