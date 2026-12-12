import { describe, expect, it } from 'vitest';
import { projectNeedsTaskGraphsFormatUpgrade } from './task-graphs-migrate';
import type { Project } from './models';

describe('projectNeedsTaskGraphsFormatUpgrade', () => {
  const base = (): Project =>
    ({
      id: 'p1',
      name: 'P',
      kind: 'project',
      icon: '📋',
      phase: 'discovery',
      envs: [],
      task_graph_ids: [],
      task_edges: [],
      task_graphs: null,
      children: [],
      created_at: 1,
      updated_at: 1,
    }) as Project;

  const opts = (taskGraphsFileExists: boolean) => ({ taskGraphsFileExists });

  it('returns false when format version is already set', () => {
    expect(
      projectNeedsTaskGraphsFormatUpgrade({ ...base(), task_graphs_format_version: 1 }, opts(false)),
    ).toBe(false);
  });

  it('returns false when task_graphs file exists', () => {
    expect(projectNeedsTaskGraphsFormatUpgrade(base(), opts(true))).toBe(false);
  });

  it('returns true when inline task_graph_edges without task_graphs file', () => {
    expect(
      projectNeedsTaskGraphsFormatUpgrade(
        { ...base(), task_graph_edges: [{ from: 'a', to: 'b' }] },
        opts(false),
      ),
    ).toBe(true);
  });
});