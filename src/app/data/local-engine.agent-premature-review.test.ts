import { describe, expect, it, vi } from 'vitest';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { emptyTaskBrief } from '../core/task-brief';

describe('local-engine premature REVIEW regression', () => {
  it('stays DOING when reconcile sees RUNNING run with partial assistant text', async () => {
    const repo = new MemoryRepository();
    const client: CursorClient = {
      async createAgent() {
        return { agent: { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }, run: { id: 'r1', agentId: 'a1', status: 'RUNNING' } };
      },
      async getAgent() { return { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'r1', agentId: 'a1', status: 'RUNNING' }; },
      async listRuns() { return [{ id: 'r1', agentId: 'a1', status: 'RUNNING' }]; },
      async getRun() { return { id: 'r1', agentId: 'a1', status: 'RUNNING', result: 'partial' }; },
      async streamRunText() { return undefined; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'https://example.test/x', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    };
    const engine = new LocalEngine(repo, client, () => '2026-01-02T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: 't',
      updated_at: 't',
    });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't1',
      title: 'Work',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
      cursor_agent_id: 'a1',
      latest_run_id: 'r1',
    });
    await repo.saveMessage({
      message_id: 'u1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'user',
      content: 'go',
      run_id: 'r1',
      created_at: 't',
    });
    await repo.saveMessage({
      message_id: 'a1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: 'Working on it with a long partial answer that used to flip REVIEW early.',
      run_id: 'r1',
      created_at: 't',
    });
    const page = await engine.listTaskMessages('t1', { syncAgent: false });
    expect(page.task.status).toBe('DOING');
  });

  it('moves to REVIEW after FINISHED run settles with substantive result', async () => {
    const repo = new MemoryRepository();
    const client: CursorClient = {
      async createAgent() {
        return { agent: { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }, run: { id: 'r1', agentId: 'a1', status: 'FINISHED' } };
      },
      async getAgent() { return { id: 'a1', name: 'A', status: 'IDLE', url: 'https://cursor.com/agents/a1' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'r1', agentId: 'a1', status: 'FINISHED' }; },
      async listRuns() { return [{ id: 'r1', agentId: 'a1', status: 'FINISHED' }]; },
      async getRun() {
        return { id: 'r1', agentId: 'a1', status: 'FINISHED', result: 'Feature complete and ready for review.' };
      },
      async streamRunText() { return 'Feature complete and ready for review.'; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'https://example.test/x', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    };
    const engine = new LocalEngine(repo, client, () => '2026-01-02T00:00:00.000Z', () => 'id-2');
    await repo.saveProject({ project_id: 'p1', title: 'Plan', initial_prompt: 'Plan', created_at: 't', updated_at: 't' });
    await repo.saveTask({
      project_id: 'p1',
      task_id: 't1',
      title: 'Work',
      prompt: '',
      initial_prompt: 'go',
      dependencies: [],
      status: 'DOING',
      output_type: 'code',
      order: 0,
      created_at: 't',
      updated_at: 't',
      brief: emptyTaskBrief(),
      cursor_agent_id: 'a1',
      latest_run_id: 'r1',
    });
    await repo.saveMessage({
      message_id: 'u1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'user',
      content: 'go',
      run_id: 'r1',
      created_at: 't',
    });
    await repo.saveMessage({
      message_id: 'a1',
      scope: 'task',
      project_id: 'p1',
      task_id: 't1',
      role: 'assistant',
      content: 'Feature complete and ready for review.',
      run_id: 'r1',
      created_at: 't',
    });
    const page = await engine.listTaskMessages('t1', { syncAgent: false });
    expect(page.task.status).toBe('REVIEW');
  });
});