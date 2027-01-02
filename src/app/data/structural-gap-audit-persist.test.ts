import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { newGraphOrchestrationRun } from '../core/graph-orchestration';
import { emptyTaskBrief } from '../core/task-brief';
import type { ProjectTask } from '../core/models';
import {
  approveStructuralGapAuditProposalPure,
  rejectStructuralGapAuditProposalPure,
} from './structural-gap-audit-persist';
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

describe('structural-gap-audit-persist', () => {
  it('does not import Cursor clients or LocalEngine', () => {
    const src = readFileSync(path.join(process.cwd(), 'src/app/data/structural-gap-audit-persist.ts'), 'utf8');
    expect(src).not.toMatch(/cursor-browser|LocalEngine|CursorClient/);
    const mainSrc = readFileSync(path.join(process.cwd(), 'electron/structural-gap-audit-main.ts'), 'utf8');
    expect(mainSrc).not.toMatch(/local-engine|cursor-browser|LocalEngine|CursorClient/);
  });

  it('applies pending structural proposal idempotently', async () => {
    const repo = new MemoryRepository();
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

    const deps = { newTaskId: () => 'task-new-1', now: () => '2026-01-01T00:00:01.000Z' };
    const first = await approveStructuralGapAuditProposalPure(repo, 'p1', undefined, deps);
    expect(first.alreadyApplied).toBe(false);
    const second = await approveStructuralGapAuditProposalPure(repo, 'p1', undefined, deps);
    expect(second.alreadyApplied).toBe(true);
    const tasks = await repo.listTasks('p1');
    expect(tasks.filter((row) => row.title === 'Live orchestration task')).toHaveLength(1);
  });

  it('serializes concurrent approve via main mutex wrapper', async () => {
    const { runStructuralApproveInMain } = await import('../../../electron/structural-gap-audit-main');
    const repo = new MemoryRepository();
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
        proposal_id: 'prop-concurrent',
        audit_id: 'audit-concurrent',
        created_at: '2026-01-01T00:00:00.000Z',
        status: 'pending',
        proposal: {
          proposal_id: 'prop-concurrent',
          source: 'runtime_proposal',
          created_at: '2026-01-01T00:00:00.000Z',
          ops: [
            {
              op: 'add_node',
              temp_id: 'temp-new',
              draft: { title: 'Concurrent task', prompt: 'x', output_type: 'research' },
            },
          ],
        },
      },
    };
    await repo.saveProject(project);

    const [a, b] = await Promise.all([
      runStructuralApproveInMain(repo, 'p1'),
      runStructuralApproveInMain(repo, 'p1'),
    ]);
    const applied = [a, b].filter((row) => !row.alreadyApplied);
    expect(applied).toHaveLength(1);
    expect([a.alreadyApplied, b.alreadyApplied].filter(Boolean)).toHaveLength(1);
  });

  it('rejects structural proposal idempotently', async () => {
    const repo = new MemoryRepository();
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
        proposal_id: 'prop-reject',
        audit_id: 'audit-reject',
        created_at: '2026-01-01T00:00:00.000Z',
        status: 'pending',
        proposal: {
          proposal_id: 'prop-reject',
          source: 'runtime_proposal',
          created_at: '2026-01-01T00:00:00.000Z',
          ops: [],
        },
      },
    };
    await repo.saveProject(project);
    const deps = { newTaskId: () => 'id', now: () => '2026-01-01T00:00:01.000Z' };
    const first = await rejectStructuralGapAuditProposalPure(repo, 'p1', deps);
    expect(first.alreadyApplied).toBe(false);
    const second = await rejectStructuralGapAuditProposalPure(repo, 'p1', deps);
    expect(second.alreadyApplied).toBe(true);
  });
});