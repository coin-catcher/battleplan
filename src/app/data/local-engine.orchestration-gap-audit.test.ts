import { describe, expect, it, vi } from 'vitest';
import { newGraphOrchestrationRun } from '../core/graph-orchestration';
import { emptyTaskBrief } from '../core/task-brief';
import type { ProjectTask } from '../core/models';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id' | 'title'>): ProjectTask {
  return {
    project_id: 'p1',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: 't',
    updated_at: 't',
    brief: emptyTaskBrief(),
    initial_prompt: 'go',
    ...partial,
  };
}

describe('local-engine orchestration gap audit (Gap 4)', () => {
  it('applies auto-amendments and queues structural approval from gap-audit reply', async () => {
    const repo = new MemoryRepository();
    const client: CursorClient = {
      async createAgent() {
        return {
          agent: { id: 'a1', name: 'Host', status: 'RUNNING', url: 'https://cursor.com/agents/a1' },
          run: { id: 'run-1', agentId: 'a1', status: 'RUNNING' },
        };
      },
      async getAgent() { return { id: 'a1', name: 'Host', status: 'IDLE', url: 'https://cursor.com/agents/a1' }; },
      async updateAgent() { return true; },
      async archiveAgent() {},
      async createRun() { return { id: 'run-1', agentId: 'a1', status: 'RUNNING' }; },
      async listRuns() { return []; },
      async getRun() { return { id: 'run-1', agentId: 'a1', status: 'FINISHED' }; },
      async streamRunText() { return undefined; },
      async streamRunSnapshot() { return undefined; },
      async listArtifacts() { return []; },
      async downloadArtifact() { return { url: 'https://example.test/x', expiresAt: '2099-01-01T00:00:00.000Z' }; },
    };
    let tick = 0;
    const engine = new LocalEngine(repo, client, () => `2026-01-01T00:00:0${tick++}.000Z`, () => `id-${tick}`);
    const project = {
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      cursor_chat_link: 'https://cursor.com/agents/a1',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      graph_orchestration: newGraphOrchestrationRun(undefined, 'run-1', '2026-01-01T00:00:00.000Z'),
    };
    project.graph_orchestration!.gap_audit = {
      ...project.graph_orchestration!.gap_audit!,
      in_flight: {
        audit_id: 'audit-1',
        host_task_id: 'host',
        started_at: '2026-01-01T00:00:00.000Z',
        trigger_task_ids: ['a'],
      },
    };
    await repo.saveProject(project);
    await repo.saveTask(task({ task_id: 'host', title: 'Host', status: 'DOING', graph_id: 'g1' }));
    await repo.saveTask(task({ task_id: 'a', title: 'A', status: 'DONE', graph_id: 'g1' }));

    const reply = [
      '```structural-proposal',
      JSON.stringify({
        proposal_id: 'p-struct',
        source: 'runtime_proposal',
        created_at: '2026-01-01T00:00:00.000Z',
        ops: [{ op: 'add_edge', from: 'a', to: 'b', kind: 'ordering' }],
      }),
      '```',
    ].join('\n');

    await engine.completeOrchestrationGapAuditReply('p1', reply);
    const saved = (await repo.getProject('p1'))!;
    expect(saved.graph_orchestration?.gap_audit?.in_flight).toBeUndefined();
    expect(saved.graph_orchestration?.gap_audit?.pending_structural?.status).toBe('pending');
    expect(saved.gap_audit_history_by_graph?.['g1']?.length).toBe(1);
  });

  it('approveOrchestrationStructuralProposal persists new tasks from pending proposal', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, undefined, () => '2026-01-01T00:00:00.000Z', () => 'task-new-1');
    const project = {
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      graph_orchestration: newGraphOrchestrationRun(undefined, 'run-1', '2026-01-01T00:00:00.000Z'),
    };
    project.graph_orchestration!.gap_audit = {
      ...project.graph_orchestration!.gap_audit!,
      pending_structural: {
        proposal_id: 'prop-live',
        audit_id: 'audit-live',
        created_at: '2026-01-01T00:00:00.000Z',
        status: 'pending',
        proposal: {
          proposal_id: 'prop-live',
          source: 'runtime_proposal',
          created_at: '2026-01-01T00:00:00.000Z',
          ops: [
            {
              op: 'add_node',
              temp_id: 'temp-new',
              draft: {
                title: 'Live orchestration task',
                prompt: 'Added by gap-audit e2e',
                output_type: 'research',
              },
            },
            { op: 'add_edge', from: 'code-a', to: 'temp-new', edge_kind: 'tree' },
          ],
        },
      },
    };
    await repo.saveProject(project);
    await repo.saveTask(task({ task_id: 'code-a', title: 'Code A' }));
    await engine.approveOrchestrationStructuralProposal('p1');
    const tasks = await repo.listTasks('p1');
    expect(tasks.some((row) => row.title === 'Live orchestration task')).toBe(true);
    const saved = (await repo.getProject('p1'))!;
    expect(saved.graph_orchestration?.gap_audit?.pending_structural).toBeUndefined();
  });

  it('approveOrchestrationStructuralProposal still runs follow-up for stale already-applied pending', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, undefined, () => '2026-01-01T00:00:02.000Z', () => 'id');
    const project = {
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      graph_orchestration: newGraphOrchestrationRun(undefined, 'run-1', '2026-01-01T00:00:00.000Z'),
    };
    project.graph_orchestration!.transitions.push({
      kind: 'gap_audit_apply_structural',
      at: '2026-01-01T00:00:01.000Z',
      detail: 'prop-live',
    });
    project.graph_orchestration!.gap_audit = {
      ...project.graph_orchestration!.gap_audit!,
      pending_structural: {
        proposal_id: 'prop-live',
        audit_id: 'audit-live',
        created_at: '2026-01-01T00:00:00.000Z',
        status: 'pending',
        proposal: {
          proposal_id: 'prop-live',
          source: 'runtime_proposal',
          created_at: '2026-01-01T00:00:00.000Z',
          ops: [],
        },
      },
    };
    await repo.saveProject(project);
    const followUp = vi.spyOn(engine, 'followUpAfterStructuralGapAuditDecision').mockResolvedValue();
    await engine.approveOrchestrationStructuralProposal('p1');
    expect(followUp).toHaveBeenCalledWith('p1', 'audit-live');
    followUp.mockRestore();
  });

  it('approveOrchestrationStructuralProposal throws when nothing is pending', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo);
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      graph_orchestration: newGraphOrchestrationRun(undefined, 'run-1', '2026-01-01T00:00:00.000Z'),
    });
    await expect(engine.approveOrchestrationStructuralProposal('p1')).rejects.toThrow(
      /No pending structural gap-audit proposal/,
    );
  });
});