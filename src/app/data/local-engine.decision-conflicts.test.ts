import { describe, expect, it } from 'vitest';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import type { CursorClient } from './cursor-browser';

function client(): CursorClient {
  return {
    async createAgent() {
      return {
        agent: { id: 'a1', name: 'A', status: 'RUNNING', url: 'https://cursor.com/agents/a1' },
        run: { id: 'r1', agentId: 'a1', status: 'RUNNING' },
      };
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
    async downloadArtifact() { return { url: 'https://example.test', expiresAt: '2099-01-01T00:00:00.000Z' }; },
  };
}

describe('local-engine decision conflicts (9-RC)', () => {
  it('queues BATTLEPLAN_RULE_CONFLICT from assistant text', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, client(), () => '2026-01-01T00:00:00.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'P',
      initial_prompt: 'P',
      cursor_chat_link: 'https://cursor.com/agents/a1',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    const content = [
      'BATTLEPLAN_RULE_CONFLICT',
      'REVIEW_BRANCH: cursor/demo--bp-decisions-review-1',
      'CONFLICT: dec_a vs dec_b — mismatch',
    ].join('\n');
    await engine.recordDecisionConflictsFromAssistant('p1', 't1', content, 'm1');
    const project = await repo.getProject('p1');
    expect(project?.decision_conflicts_pending).toHaveLength(1);
    expect(project?.decision_conflicts_pending?.[0]?.review_branch).toContain('review-1');
  });
});