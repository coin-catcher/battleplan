import { describe, expect, it, vi } from 'vitest';
import type { Project } from './models';
import * as github from './task-graphs-github';

vi.mock('./task-graphs-github', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./task-graphs-github')>();
  return {
    ...actual,
    upsertGithubRepositoryFile: vi.fn(async () => ({ commitSha: 'abc' })),
  };
});

vi.mock('./github-client', () => ({
  requireProjectGithubPat: () => 'token',
  repoSlugFromProject: () => ({ owner: 'o', repo: 'r' }),
}));

describe('planning-git-push (P1/R1)', () => {
  it('pushes decision and battleplan files in separate commits', async () => {
    const { pushPlanningFilesToBranch } = await import('./planning-git-push');
    const project: Project = {
      project_id: 'p1',
      title: 'p',
      initial_prompt: 'p',
      cursor_chat_link: 'x',
      github_pat: 't',
      repo_url: 'https://github.com/o/r',
      starting_ref: 'develop',
      created_at: 't',
      updated_at: 't',
    };
    const result = await pushPlanningFilesToBranch(
      project,
      'develop',
      { decisionLedgerUtf8: '{}', taskGraphsUtf8: '{}' },
      'Battleplan: flush',
      ['Battleplan-Planning: decision', 'Battleplan-Planning: battleplan'],
    );
    expect(result.paths).toHaveLength(2);
    expect(vi.mocked(github.upsertGithubRepositoryFile)).toHaveBeenCalledTimes(2);
  });
});