import { describe, expect, it } from 'vitest';
import { edgeKey } from '../core/task-graph';
import { defaultGraphScopeForTask } from '../core/decision-ledger';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';

function cursor(): CursorClient & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    async createAgent(input) {
      prompts.push(input.prompt);
      return {
        agent: { id: 'agent-b', name: 'Downstream', status: 'RUNNING', url: 'https://cursor.com/agents/agent-b' },
        run: { id: 'run-b', agentId: 'agent-b', status: 'RUNNING' },
      };
    },
    async getAgent() { return { id: 'agent-b', name: 'Agent', status: 'IDLE', url: 'https://cursor.com/agents/agent-b', mode: 'agent' as const }; },
    async updateAgent() { return true; },
    async archiveAgent() {},
    async createRun() { return { id: 'run-2', agentId: 'agent-b', status: 'RUNNING' }; },
    async listRuns() { return []; },
    async getRun() { return { id: 'run-b', agentId: 'agent-b', status: 'RUNNING' }; },
    async streamRunText() { return undefined; },
    async streamRunSnapshot() { return undefined; },
    async listArtifacts() { return []; },
    async downloadArtifact() { return { url: 'https://example.test/file', expiresAt: '2099-01-01T00:00:00.000Z' }; },
  };
}

describe('decision propagation (local-engine)', () => {
  it('includes an upstream decision in a dependent task execute prompt', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-12-31T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-12-31T00:00:00.000Z',
      updated_at: '2026-12-31T00:00:00.000Z',
    });
    const stored = (await repo.listProjects())[0]!;
    const taskA = await engine.createTask('p1', { title: 'Upstream auth', output_type: 'code' });
    const taskB = await engine.createTask('p1', {
      title: 'Downstream UI',
      output_type: 'code',
      initial_prompt: 'Build login UI.',
    });
    const taskARefreshed = await engine.updateTask('p1', taskA.task_id, { graph_id: 'g1' });
    await engine.updateTask('p1', taskB.task_id, { graph_id: 'g1' });
    await engine.updateProjectTaskGraph('p1', [{
      edge_id: edgeKey(taskA.task_id, taskB.task_id, 'ordering'),
      from_task_id: taskA.task_id,
      to_task_id: taskB.task_id,
      kind: 'ordering',
    }]);
    const scope = defaultGraphScopeForTask(taskARefreshed);
    const ledgerBefore = await engine.listDecisionLedgerEntries('p1');
    expect(ledgerBefore.length).toBe(0);
    await engine.recordDecisionEntries('p1', [{
      decision_id: 'G4',
      question: 'Where to store session tokens?',
      chosen_option: 'HttpOnly cookies',
      decided_by: 'human',
      decided_at: '2026-12-31T00:00:00.000Z',
      source_task_id: taskA.task_id,
      scope,
      status: 'active',
    }]);
    expect((await engine.listDecisionLedgerEntries('p1')).map((e) => e.decision_id)).toContain('G4');
    await engine.transition('p1', taskARefreshed.task_id, 'DONE', true);
    await engine.executeTask(taskB.task_id);
    const prompt = client.prompts[0] ?? '';
    expect(prompt).toContain('Decisions already made');
    expect(prompt).toContain('G4');
    expect(prompt).toContain('HttpOnly cookies');
    expect(prompt).toContain('do not re-ask');
    const refreshed = await repo.getTask(taskB.task_id);
    expect(refreshed?.last_dispatch_decision_ids).toContain('G4');
  });

  it('includes a same-graph decision in task B execute prompt without a graph edge', async () => {
    const repo = new MemoryRepository();
    const client = cursor();
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-12-31T00:00:1${tick++}.000Z`, () => `id-par-${tick}`);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/agent-1',
      repo_url: 'https://github.com/coin-catcher/custom',
      starting_ref: 'main',
      created_at: '2026-12-31T00:00:00.000Z',
      updated_at: '2026-12-31T00:00:00.000Z',
    });
    const taskA = await engine.createTask('p1', { title: 'Task A', output_type: 'code', initial_prompt: 'Work A' });
    const taskB = await engine.createTask('p1', { title: 'Task B', output_type: 'code', initial_prompt: 'Work B' });
    await engine.updateTask('p1', taskA.task_id, { graph_id: 'g-shared' });
    await engine.updateTask('p1', taskB.task_id, { graph_id: 'g-shared' });
    const scope = defaultGraphScopeForTask({ ...taskA, graph_id: 'g-shared' });
    await engine.recordDecisionEntries('p1', [{
      decision_id: 'G-par',
      question: 'Shared auth approach?',
      chosen_option: 'OAuth only',
      decided_by: 'agent',
      decided_at: '2026-12-31T00:00:00.000Z',
      source_task_id: taskA.task_id,
      scope,
      status: 'active',
    }]);
    await engine.executeTask(taskB.task_id);
    const prompt = client.prompts[0] ?? '';
    expect(prompt).toContain('G-par');
    expect(prompt).toContain('Graph decision');
  });
});