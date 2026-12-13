import { describe, expect, it } from 'vitest';
import type { Project } from './models';
import { TASK_GRAPHS_GIT_POLICY_VERSION } from './task-graphs-document';
import { buildProjectContextBundle } from './project-context';

const baseProject = (): Project => ({
  project_id: 'p1',
  title: 'Plan',
  initial_prompt: 'Plan',
  cursor_chat_link: 'https://cursor.com/agents/a1',
  task_graphs_format_version: TASK_GRAPHS_GIT_POLICY_VERSION,
  created_at: '2026-10-03T00:00:00.000Z',
  updated_at: '2026-10-03T00:00:00.000Z',
});

describe('buildProjectContextBundle', () => {
  it('merges repository and branches from task_graphs git when project row omits them', () => {
    const bundle = buildProjectContextBundle(baseProject(), {
      project_id: 'p1',
      version: TASK_GRAPHS_GIT_POLICY_VERSION,
      updated_at: '2026-10-03T00:00:00.000Z',
      mindmap: {},
      task_graph_edges: [],
      nodes: [],
      git: {
        repository_url: 'https://github.com/coin-catcher/battleplan',
        source_branch: 'develop',
        target_branch: 'main',
      },
    });
    expect(bundle.policy.repository_url).toBe('https://github.com/coin-catcher/battleplan');
    expect(bundle.policy.source_branch).toBe('develop');
    expect(bundle.policy.target_branch).toBe('main');
    expect(bundle.project.repo_url).toBeUndefined();
  });
});