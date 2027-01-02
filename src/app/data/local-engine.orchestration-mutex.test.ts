import { describe, expect, it } from 'vitest';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';

describe('orchestrationProjectMutex', () => {
  it('serializes concurrent advanceGraphOrchestration calls per project', async () => {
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
      advanceGraphOrchestration: (projectId: string) => Promise<void>;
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
      graph_orchestration: {
        run_id: 'run-1',
        root_task_id: 'root',
        status: 'running',
        started_at: 't',
        updated_at: 't',
        paused_task_ids: [],
        active_task_ids: [],
        approved_external_prereq_ids: [],
        last_agent_runs: [],
        transitions: [],
      },
    });
    let inFlight = 0;
    let maxInFlight = 0;
    const original = (engine as unknown as { advanceGraphOrchestrationUnlocked: (id: string) => Promise<void> })
      .advanceGraphOrchestrationUnlocked.bind(engine);
    (engine as unknown as { advanceGraphOrchestrationUnlocked: (id: string) => Promise<void> })
      .advanceGraphOrchestrationUnlocked = async (projectId: string) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 15));
        inFlight -= 1;
        await original(projectId);
      };
    await Promise.all([
      inner.advanceGraphOrchestration('p1'),
      inner.advanceGraphOrchestration('p1'),
      inner.advanceGraphOrchestration('p1'),
    ]);
    expect(maxInFlight).toBe(1);
  });
});