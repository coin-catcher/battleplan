import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import {
  accidentalDependencyCycleTitleLines,
  accidentalDependencyCycles,
  canonicalTaskGraphEdges,
  taskGraphValidationIssues,
  taskGraphValidationOptionsForProject,
  replaceTaskTreeParent,
  ensureCritiqueBackEdges,
  wouldTreeParentCreateCycle,
  mergeLegacyTreeOrderingIntoGraph,
  mnemosyneDefaultRelativePath,
  rebuildGraphEdgesFromLegacy,
  repairProjectTaskGraph,
  prerequisitesMet,
  validateTaskGraphEdges,
} from './task-graph';
import type { Project } from './models';

function task(id: string, partial: Partial<ProjectTask> = {}): ProjectTask {
  return {
    task_id: id,
    project_id: 'p1',
    title: id,
    prompt: '',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '',
    updated_at: '',
    ...partial,
  };
}

describe('task-graph', () => {
  it('rebuilds tree and ordering edges from legacy fields', () => {
    const parent = task('p', { dependencies: ['c'] });
    const child = task('c', { sibling_dependencies: ['x'] });
    const x = task('x');
    const edges = rebuildGraphEdgesFromLegacy([parent, child, x]);
    expect(edges.some((edge) => edge.kind === 'tree' && edge.from_task_id === 'p')).toBe(true);
    expect(edges.some((edge) => edge.kind === 'ordering' && edge.from_task_id === 'x' && edge.to_task_id === 'c')).toBe(true);
  });

  it('requires break_condition on cycle edges', () => {
    const ids = new Set(['a', 'b']);
    expect(() => validateTaskGraphEdges([
      { edge_id: '1', from_task_id: 'a', to_task_id: 'b', kind: 'cycle' },
    ], ids)).toThrow(/break_condition/i);
  });

  it('allows intentional rework loop when only cycle edges lack break on non-cycle edges in the loop', () => {
    const ids = new Set(['a', 'b', 'c']);
    expect(() => validateTaskGraphEdges([
      { edge_id: 'o1', from_task_id: 'a', to_task_id: 'b', kind: 'ordering' },
      { edge_id: 'c1', from_task_id: 'c', to_task_id: 'a', kind: 'cycle', break_condition: 'human:REVIEW' },
    ], ids)).not.toThrow();
  });

  it('defaults mnemosyne path per project', () => {
    expect(mnemosyneDefaultRelativePath('abc')).toBe('mnemosyne/abc');
  });

  it('preserves fork/join/cycle edges when re-syncing legacy tree/ordering', () => {
    const parent = task('p', { dependencies: ['c'] });
    const child = task('c');
    const cycle = {
      edge_id: 'cycle:c->p',
      from_task_id: 'c',
      to_task_id: 'p',
      kind: 'cycle' as const,
      break_condition: 'human:REVIEW',
    };
    const fork = {
      edge_id: 'fork:p->x',
      from_task_id: 'p',
      to_task_id: 'x',
      kind: 'fork' as const,
    };
    const merged = mergeLegacyTreeOrderingIntoGraph([cycle, fork], [parent, child, task('x')]);
    expect(merged.some((edge) => edge.kind === 'tree')).toBe(true);
    expect(merged.some((edge) => edge.kind === 'cycle')).toBe(true);
    expect(merged.some((edge) => edge.kind === 'fork')).toBe(true);
  });

  it('adds a critique back-edge when forward link exists without a cycle', () => {
    const work = task('work');
    const critique = task('critique', { output_type: 'research', node_kind: 'critique' });
    const base = [
      {
        edge_id: 'tree:work->critique',
        from_task_id: 'work',
        to_task_id: 'critique',
        kind: 'tree' as const,
      },
    ];
    const next = ensureCritiqueBackEdges([work, critique], base);
    expect(next).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          from_task_id: 'critique',
          to_task_id: 'work',
          kind: 'cycle',
          break_condition: 'human:REVIEW',
        }),
      ]),
    );
  });

  it('repairs critique graphs with an inferred rework cycle edge', () => {
    const work = task('work', { dependencies: ['critique'] });
    const critique = task('critique', { output_type: 'research', node_kind: 'critique' });
    const project: Project = {
      project_id: 'p1',
      title: 'P',
      initial_prompt: '',
      cursor_chat_link: '',
      dar: '',
      status: 'TODO',
      created_at: '',
      updated_at: '',
      task_graph_edges: [
        {
          edge_id: 'tree:work->critique',
          from_task_id: 'work',
          to_task_id: 'critique',
          kind: 'tree',
        },
      ],
    };
    const repaired = repairProjectTaskGraph(project, [work, critique]);
    expect(repaired.project.task_graph_edges?.some(
      (edge) => edge.kind === 'cycle' && edge.from_task_id === 'critique' && edge.to_task_id === 'work',
    )).toBe(true);
  });

  it('drops orphan graph edges and legacy references on repair', () => {
    const live = task('a', { dependencies: ['ghost'] });
    const project: Project = {
      project_id: 'p1',
      title: 'P',
      initial_prompt: '',
      cursor_chat_link: '',
      dar: '',
      status: 'TODO',
      created_at: '',
      updated_at: '',
      task_graph_edges: [
        {
          edge_id: 'tree:a->ghost',
          from_task_id: 'a',
          to_task_id: 'ghost',
          kind: 'tree',
        },
        {
          edge_id: 'tree:ghost->a',
          from_task_id: 'ghost',
          to_task_id: 'a',
          kind: 'tree',
        },
      ],
    };
    const repaired = repairProjectTaskGraph(project, [live]);
    expect(repaired.changed).toBe(true);
    expect(repaired.project.task_graph_edges?.some((edge) => edge.to_task_id === 'ghost')).toBe(false);
    expect(repaired.tasks[0]!.dependencies).not.toContain('ghost');
  });

  it('canonicalTaskGraphEdges merges legacy tree with stored fork edges', () => {
    const parent = task('parent', { dependencies: ['child'] });
    const child = task('child');
    const project: Project = {
      project_id: 'p1',
      title: 'P',
      initial_prompt: '',
      cursor_chat_link: '',
      dar: '',
      status: 'TODO',
      created_at: '',
      updated_at: '',
      task_graph_edges: [
        {
          edge_id: 'fork:parent->fan',
          from_task_id: 'parent',
          to_task_id: 'fan',
          kind: 'fork',
        },
      ],
    };
    const fan = task('fan');
    const edges = canonicalTaskGraphEdges(project, [parent, child, fan]);
    expect(edges.some((edge) => edge.kind === 'tree' && edge.from_task_id === 'parent' && edge.to_task_id === 'child')).toBe(true);
    expect(edges.some((edge) => edge.kind === 'fork')).toBe(true);
  });

  it('replaceTaskTreeParent swaps tree parent', () => {
    const base = [
      { edge_id: 'tree:a->t', from_task_id: 'a', to_task_id: 't', kind: 'tree' as const },
    ];
    const next = replaceTaskTreeParent(base, 't', 'b');
    expect(next.some((edge) => edge.from_task_id === 'b' && edge.to_task_id === 't')).toBe(true);
    expect(next.some((edge) => edge.from_task_id === 'a' && edge.to_task_id === 't')).toBe(false);
  });

  it('accidentalDependencyCycles lists task titles for warnings', () => {
    const edges = [
      { edge_id: 'tree:a->b', from_task_id: 'a', to_task_id: 'b', kind: 'tree' as const },
      { edge_id: 'tree:b->c', from_task_id: 'b', to_task_id: 'c', kind: 'tree' as const },
      { edge_id: 'tree:c->a', from_task_id: 'c', to_task_id: 'a', kind: 'tree' as const },
    ];
    const cycles = accidentalDependencyCycles(edges);
    expect(cycles).toHaveLength(1);
    const lines = accidentalDependencyCycleTitleLines(cycles, [
      task('a', { title: 'Alpha' }),
      task('b', { title: 'Beta' }),
      task('c', { title: 'Gamma' }),
    ]);
    expect(lines[0]).toContain('Alpha');
    expect(lines[0]).toContain('Beta');
    expect(lines[0]).toContain('Gamma');
    const ids = new Set(['a', 'b', 'c']);
    expect(() => validateTaskGraphEdges(edges, ids)).toThrow(/Accidental dependency cycle/i);
    expect(() => validateTaskGraphEdges(edges, ids, { allowAccidentalDependencyCycles: true })).not.toThrow();
    expect(taskGraphValidationIssues(edges, ids)).toHaveLength(1);
    expect(taskGraphValidationIssues(edges, ids, { allowAccidentalDependencyCycles: true })).toHaveLength(0);
    expect(
      taskGraphValidationIssues(edges, ids, taskGraphValidationOptionsForProject({
        task_graph_allow_accidental_cycles: true,
      } as Project)),
    ).toHaveLength(0);
  });

  it('wouldTreeParentCreateCycle detects descendant parent', () => {
    const edges = [
      { edge_id: 'tree:p->c', from_task_id: 'p', to_task_id: 'c', kind: 'tree' as const },
      { edge_id: 'tree:c->g', from_task_id: 'c', to_task_id: 'g', kind: 'tree' as const },
    ];
    expect(wouldTreeParentCreateCycle(edges, 'g', 'p')).toBe(true);
    expect(wouldTreeParentCreateCycle(edges, 'p', 'g')).toBe(false);
  });

  it('prerequisitesMet can ignore incoming cycle edges for orchestration execute', () => {
    const work = task('work');
    const critique = task('critique', { status: 'TODO', node_kind: 'critique' });
    const edges = [
      {
        edge_id: 'cycle:critique->work',
        from_task_id: 'critique',
        to_task_id: 'work',
        kind: 'cycle' as const,
        break_condition: 'pass',
      },
    ];
    expect(prerequisitesMet(work, [work, critique], edges, { includeTree: false })).toBe(false);
    expect(prerequisitesMet(work, [work, critique], edges, { includeTree: false, excludeCycle: true })).toBe(true);
  });
});
