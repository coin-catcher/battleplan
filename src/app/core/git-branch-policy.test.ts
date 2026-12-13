import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  currentWorkingBranchProject,
  currentWorkingBranchTask,
  defaultWorkingBranchName,
  mergeProjectGitPolicy,
  sourceBranch,
  targetBranch,
} from './git-branch-policy';

const project = (partial?: Partial<Project>): Project => ({
  project_id: 'p1',
  title: 'Battle Plan',
  initial_prompt: '',
  cursor_chat_link: '',
  created_at: '',
  updated_at: '',
  ...partial,
});

const task = (partial?: Partial<ProjectTask>): ProjectTask => ({
  task_id: 't1',
  project_id: 'p1',
  title: 'My Task',
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: '',
  updated_at: '',
  ...partial,
});

describe('git-branch-policy', () => {
  it('resolves source and target from git block', () => {
    const docGit = { source_branch: 'develop', target_branch: 'main' };
    expect(sourceBranch(project(), docGit)).toBe('develop');
    expect(targetBranch(project(), docGit)).toBe('main');
  });

  it('falls back to legacy project fields', () => {
    expect(sourceBranch(project({ release_source_ref: 'integration' }))).toBe('integration');
    expect(sourceBranch(project({ starting_ref: 'feature/x' }))).toBe('feature/x');
    expect(sourceBranch(project({ starting_ref: 'main' }))).toBe('develop');
    expect(targetBranch(project({ release_target_ref: 'production' }))).toBe('production');
  });

  it('merges doc git over legacy release_version_branch for working branch', () => {
    const policy = mergeProjectGitPolicy(
      project({ release_version_branch: 'release/1.0.1' }),
      { project_working_branch: 'cursor/foo' },
    );
    expect(policy.project_working_branch).toBe('cursor/foo');
    expect(currentWorkingBranchProject(project({ release_version_branch: 'release/1.0.1' }), {
      project_working_branch: 'cursor/foo',
    })).toBe('cursor/foo');
  });

  it('uses brief git working branch for tasks', () => {
    const t = task({
      brief: {
        goal: 'g',
        scope: 's',
        context: 'c',
        acceptance: 'a',
        verify: 'v',
        timebox: 't',
        forbidden: 'f',
        report: 'r',
        standing: 's',
        git: { working_branch: 'cursor/task-branch' },
      },
    });
    expect(currentWorkingBranchTask(t, project())).toBe('cursor/task-branch');
  });

  it('generates default working branch names', () => {
    const t = task({ discovery_task_slug: 'add-auth' });
    expect(defaultWorkingBranchName({ kind: 'task', task: t, project: project() })).toMatch(/^cursor\/add-auth-/);
    expect(defaultWorkingBranchName({ kind: 'project', project: project() })).toMatch(/^cursor\/battle-plan-/);
  });
});