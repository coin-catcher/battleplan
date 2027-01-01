import { describe, expect, it } from 'vitest';
import type { GraphDeltaProposal } from './graph-delta';
import type { ProjectTask } from './models';
import { classifyGraphDeltaOps } from './graph-delta-classify';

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
});