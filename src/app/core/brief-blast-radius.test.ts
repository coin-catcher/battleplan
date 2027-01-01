import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  combineBlastRadiusTiers,
  deterministicBlastRadiusScore,
  scoreBriefFieldChange,
  tierFromDeterministicScore,
} from './brief-blast-radius';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id'>): ProjectTask {
  return {
    project_id: 'p1',
    title: partial.title ?? partial.task_id,
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: 't',
    updated_at: 't',
    ...partial,
  };
}

describe('brief-blast-radius', () => {
  it('scores leaf clarify edits as low', () => {
    const leaf = task({ task_id: 'leaf', status: 'TODO' });
    const score = deterministicBlastRadiusScore({
      patched: leaf,
      field: 'goal',
      before: 'Implement login API',
      after: 'Implement login API per spec',
      tasks: [leaf],
      edges: [],
    });
    expect(score).toBeLessThanOrEqual(25);
    expect(tierFromDeterministicScore(score)).not.toBe('high');
  });

  it('bumps tier when DONE with many dependents', () => {
    const mid = task({ task_id: 'mid', status: 'DONE', graph_id: 'g1' });
    const deps = ['d1', 'd2', 'd3', 'd4', 'd5'].map((id) => task({ task_id: id, dependencies: ['mid'], graph_id: 'g1' }));
    const edges = deps.map((d) => ({
      edge_id: `o:mid->${d.task_id}`,
      from_task_id: 'mid',
      to_task_id: d.task_id,
      kind: 'ordering' as const,
    }));
    const score = deterministicBlastRadiusScore({
      patched: mid,
      field: 'goal',
      before: 'Spike Hermes connector',
      after: 'Ship production Hermes connector with SLA dashboards',
      tasks: [mid, ...deps],
      edges,
    });
    expect(tierFromDeterministicScore(score)).toBe('high');
  });

  it('uses max tier when LLM disagrees', () => {
    expect(combineBlastRadiusTiers('medium', 'high')).toBe('high');
    const scored = scoreBriefFieldChange(
      task({ task_id: 't1', status: 'DOING' }),
      'scope',
      'frontend only',
      'frontend and faas/',
      [task({ task_id: 't2', dependencies: ['t1'] })],
      [{ edge_id: 'e', from_task_id: 't1', to_task_id: 't2', kind: 'ordering' }],
      undefined,
      'high',
    );
    expect(scored.tier).toBe('high');
  });
});