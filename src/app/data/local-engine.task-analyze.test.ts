import { describe, expect, it } from 'vitest';
import { newGraphOrchestrationRun } from '../core/graph-orchestration';
import { prerequisitesMet } from '../core/task-graph';
import { edgeKey } from '../core/task-graph';
import { emptyTaskBrief } from '../core/task-brief';
import type { ProjectTask } from '../core/models';
import type { CursorClient } from './cursor-browser';
import { LocalEngine } from './local-engine';
import { MemoryRepository } from './memory-repository';
import { formatOrchestrationUnmetDependency } from '../core/orchestration-dispatch-diagnostics';
import type { OrchestrationUnmetDependency } from '../core/orchestration-dispatch-diagnostics';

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

function stubClient(): CursorClient {
  return {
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
}

describe('local-engine task ANALYZE lifecycle', () => {
  it('auto-completes ANALYZE to DONE when gap audit is disabled on the project', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, stubClient(), () => '2026-01-01T00:00:01.000Z', () => 'id-1');
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    const work = task({ task_id: 'w', title: 'Work', status: 'REVIEW' });
    await repo.saveTask(work);
    await (engine as unknown as { transitionTaskToAnalyzePhase(
      t: ProjectTask,
      trigger: 'approve_merge' | 'enter_analyze',
    ): Promise<void> }).transitionTaskToAnalyzePhase(work, 'approve_merge');
    const saved = await repo.getTask('w');
    expect(saved?.status).toBe('DONE');
    expect(saved?.analyze_state).toBeUndefined();
    expect(saved?.decision_fallback_scanned_at).toBeTruthy();
  });

  it('holds ANALYZE until structural proposal is rejected, then moves to DONE', async () => {
    const repo = new MemoryRepository();
    const engine = new LocalEngine(repo, stubClient(), () => '2026-01-01T00:00:02.000Z', () => 'id-2');
    const run = newGraphOrchestrationRun(undefined, 'run-1', '2026-01-01T00:00:00.000Z');
    run.gap_audit = {
      ...run.gap_audit!,
      in_flight: {
        audit_id: 'audit-1',
        host_task_id: 'host',
        started_at: '2026-01-01T00:00:00.000Z',
        trigger_task_ids: ['w'],
      },
    };
    await repo.saveProject({
      project_id: 'p1',
      title: 'Plan',
      initial_prompt: 'Plan',
      graph_orchestration: run,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
    await repo.saveTask(task({ task_id: 'host', title: 'Host', status: 'DOING', graph_id: 'g1', cursor_agent_id: 'a1' }));
    const work = task({
      task_id: 'w',
      title: 'Work',
      status: 'ANALYZE',
      graph_id: 'g1',
      analyze_state: { started_at: '2026-01-01T00:00:01.000Z', phase: 'audit_in_flight' },
    });
    await repo.saveTask(work);

    const reply = [
      '```structural-proposal',
      JSON.stringify({
        proposal_id: 'p-struct',
        source: 'runtime_proposal',
        created_at: '2026-01-01T00:00:00.000Z',
        ops: [{ op: 'add_edge', from: 'w', to: 'n', kind: 'ordering' }],
      }),
      '```',
    ].join('\n');
    await engine.completeOrchestrationGapAuditReply('p1', reply);
    let saved = await repo.getTask('w');
    expect(saved?.status).toBe('ANALYZE');
    expect(saved?.analyze_state?.phase).toBe('awaiting_structural');

    await engine.rejectOrchestrationStructuralProposal('p1');
    saved = await repo.getTask('w');
    expect(saved?.status).toBe('DONE');
  });

  it('blocks dependents until upstream reaches DONE (ANALYZE still blocks)', () => {
    const a = task({ task_id: 'a', title: 'A', status: 'ANALYZE', order: 1 });
    const b = task({ task_id: 'b', title: 'B', status: 'TODO', order: 2 });
    const edges = [{
      edge_id: edgeKey('a', 'b', 'ordering'),
      from_task_id: 'a',
      to_task_id: 'b',
      kind: 'ordering' as const,
    }];
    expect(prerequisitesMet(b, [a, b], edges)).toBe(false);
    a.status = 'DONE';
    expect(prerequisitesMet(b, [a, b], edges)).toBe(true);
    const dep: OrchestrationUnmetDependency = {
      edge_id: edges[0]!.edge_id,
      edge_kind: 'ordering',
      edge_kind_label: 'Ordering',
      from_task_id: 'a',
      from_title: 'A',
      from_status: 'ANALYZE',
      to_task_id: 'b',
      block_kind: 'ordering',
      needs_approval: false,
    };
    expect(formatOrchestrationUnmetDependency(dep)).toContain('gap analysis');
  });
});