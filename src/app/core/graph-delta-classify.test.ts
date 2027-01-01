import { describe, expect, it } from 'vitest';
import type { GraphDeltaProposal } from './graph-delta';
import type { ProjectTask } from './models';
import { classifyGraphDeltaOps, enforceAnalyzePhaseAmendRules } from './graph-delta-classify';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id'>): ProjectTask {
  return {
    project_id: 'p1',
    title: 'T',
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: 't',
    updated_at: 't',
    brief: {
      goal: 'g',
      scope: 's',
      context: '',
      acceptance: '',
      verify: '',
      timebox: '',
      forbidden: '',
      report: '',
      standing: '',
    },
    ...partial,
  };
}

describe('graph-delta-classify', () => {
  it('routes title changes to structural', () => {
    const proposal: GraphDeltaProposal = {
      proposal_id: 'p',
      source: 'runtime_proposal',
      created_at: 't',
      ops: [{ op: 'patch_node', task_id: 't1', patch: { title: 'New title' } }],
    };
    const result = classifyGraphDeltaOps(proposal, [task({ task_id: 't1' })], []);
    expect(result.autoAmendments).toHaveLength(0);
    expect(result.structuralOps).toHaveLength(1);
  });

  it('auto-classifies brief-only patch_node on TODO leaf', () => {
    const proposal: GraphDeltaProposal = {
      proposal_id: 'p',
      source: 'runtime_proposal',
      created_at: 't',
      ops: [{
        op: 'patch_node',
        task_id: 'leaf',
        patch: { brief: { timebox: '2h' } },
      }],
    };
    const result = classifyGraphDeltaOps(proposal, [task({ task_id: 'leaf' })], []);
    expect(result.autoAmendments).toHaveLength(1);
    expect(result.autoAmendments[0]!.tier).not.toBe('high');
  });

  it('routes DONE brief patches to structural', () => {
    const proposal: GraphDeltaProposal = {
      proposal_id: 'p',
      source: 'runtime_proposal',
      created_at: 't',
      ops: [{
        op: 'patch_node',
        task_id: 'done',
        patch: { brief: { timebox: '1h' } },
      }],
    };
    const result = classifyGraphDeltaOps(proposal, [task({ task_id: 'done', status: 'DONE' })], []);
    expect(result.autoAmendments).toHaveLength(0);
    expect(result.structuralOps).toHaveLength(1);
  });

  it('enforceAnalyzePhaseAmendRules keeps only amend-eligible task ids', () => {
    const proposal: GraphDeltaProposal = {
      proposal_id: 'p',
      source: 'runtime_proposal',
      created_at: 't',
      ops: [
        { op: 'patch_node', task_id: 'todo', patch: { brief: { timebox: '1h' } } },
        { op: 'patch_node', task_id: 'done', patch: { brief: { timebox: '2h' } } },
      ],
    };
    const tasks = [
      task({ task_id: 'todo', status: 'TODO' }),
      task({ task_id: 'done', status: 'DONE' }),
    ];
    const classified = classifyGraphDeltaOps(proposal, tasks, []);
    const enforced = enforceAnalyzePhaseAmendRules(classified, tasks, new Set(['todo']));
    expect(enforced.autoAmendments).toHaveLength(1);
    expect(enforced.autoAmendments[0]!.op.task_id).toBe('todo');
    expect(enforced.structuralOps.length).toBeGreaterThanOrEqual(1);
  });
});