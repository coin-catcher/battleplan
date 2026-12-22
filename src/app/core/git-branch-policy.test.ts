import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  buildTaskGraphsGitFromProject,
  coerceProjectWorkingBranch,
  currentWorkingBranchProject,
  currentWorkingBranchTask,
  defaultWorkingBranchName,
  isProjectRepositoryUrlConfigured,
  isProjectWorkingBranchConfigured,
  isProjectWorkingBranchDistinct,
  isTaskWorkingBranchConfigured,
  mergeImportedTaskGraphsGit,
  mergeProjectGitPolicy,
  preferConfiguredTaskWorkingBranch,
  resolvePersistedProjectWorkingBranch,
  sourceBranch,
  storedProjectWorkingBranchRaw,
  storedTaskWorkingBranchRaw,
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

  it('ignores project_working_branch in doc when it equals Source', () => {
    const legacy = project({
      release_source_ref: 'develop',
      release_version_branch: 'cursor/my-work',
    });
    const policy = mergeProjectGitPolicy(legacy, { project_working_branch: 'develop', source_branch: 'develop' });
    expect(policy.project_working_branch).toBe('cursor/my-work');
  });

  it('coerces working branch away from Source', () => {
    expect(coerceProjectWorkingBranch('develop', 'develop', 'cursor/fallback')).toBe('cursor/fallback');
    expect(isProjectWorkingBranchDistinct('cursor/x', 'develop')).toBe(true);
    expect(isProjectWorkingBranchDistinct('develop', 'develop')).toBe(false);
  });

  it('detects configured project working branch from raw storage', () => {
    const p = project({
      release_source_ref: 'develop',
      release_version_branch: 'cursor/mindmap-task-interactions-3ef6',
    });
    expect(storedProjectWorkingBranchRaw(p)).toBe('cursor/mindmap-task-interactions-3ef6');
    expect(isProjectWorkingBranchConfigured(p)).toBe(true);
    expect(storedProjectWorkingBranchRaw(project({
      release_source_ref: 'develop',
      release_version_branch: 'develop',
    }))).toBeUndefined();
  });

  it('resolvePersistedProjectWorkingBranch keeps configured branch over candidates', () => {
    const p = project({
      release_source_ref: 'develop',
      release_version_branch: 'cursor/agent-branch',
    });
    expect(resolvePersistedProjectWorkingBranch(p, null, 'develop')).toBe('cursor/agent-branch');
  });

  it('detects configured task working branch on brief git', () => {
    const p = project({ release_source_ref: 'develop' });
    const task = {
      task_id: 't1',
      project_id: 'p1',
      title: 'T',
      brief: { git: { working_branch: 'cursor/task-branch' } },
    } as import('./models').ProjectTask;
    expect(storedTaskWorkingBranchRaw(task, p)).toBe('cursor/task-branch');
    expect(isTaskWorkingBranchConfigured(task, p)).toBe(true);
    expect(preferConfiguredTaskWorkingBranch(task, p, 'cursor/wrong-from-run')).toBe('cursor/task-branch');
  });

  it('does not persist Source as project_working_branch in task_graphs git block', () => {
    const p = project({
      release_source_ref: 'develop',
      release_version_branch: 'develop',
    });
    const doc = buildTaskGraphsGitFromProject(p, {
      source_branch: 'develop',
      target_branch: 'main',
      project_working_branch: 'cursor/saved',
    });
    expect(doc.project_working_branch).toBe('cursor/saved');
    expect(resolvePersistedProjectWorkingBranch(p, {
      source_branch: 'develop',
      project_working_branch: 'cursor/saved',
    })).toBe('cursor/saved');
  });

  it('does not replace user-locked repository or working branch when building task_graphs git', () => {
    const p = project({
      release_source_ref: 'develop',
      release_version_branch: 'cursor/agent-branch',
      repo_url: 'https://github.com/coin-catcher/other',
    });
    const existing = {
      repository_url: 'https://github.com/coin-catcher/battleplan',
      source_branch: 'develop',
      target_branch: 'main',
      project_working_branch: 'cursor/mindmap-task-interactions-3ef6',
      user_configured: { repository_url: true, project_working_branch: true },
    };
    const doc = buildTaskGraphsGitFromProject(p, existing);
    expect(doc.repository_url).toBe('https://github.com/coin-catcher/battleplan');
    expect(doc.project_working_branch).toBe('cursor/mindmap-task-interactions-3ef6');
  });

  it('preserves local user-configured git when importing remote task_graphs', () => {
    const p = project({ release_source_ref: 'develop' });
    const local = {
      repository_url: 'https://github.com/coin-catcher/battleplan',
      project_working_branch: 'cursor/mindmap-task-interactions-3ef6',
      user_configured: { repository_url: true, project_working_branch: true },
    };
    const remote = {
      repository_url: 'https://github.com/coin-catcher/wrong',
      source_branch: 'develop',
      project_working_branch: 'cursor/battleplan-app-15ddb36c',
    };
    const merged = mergeImportedTaskGraphsGit(p, local, remote);
    expect(merged?.repository_url).toBe('https://github.com/coin-catcher/battleplan');
    expect(merged?.project_working_branch).toBe('cursor/mindmap-task-interactions-3ef6');
    expect(merged?.user_configured?.repository_url).toBe(true);
  });

  it('marks repository user-configured when user saves repo in project settings', () => {
    const p = project({
      repo_url: 'https://github.com/coin-catcher/battleplan',
      release_source_ref: 'develop',
    });
    const doc = buildTaskGraphsGitFromProject(p, undefined, {
      userConfiguredTouched: { repository_url: true },
    });
    expect(doc.user_configured?.repository_url).toBe(true);
    expect(isProjectRepositoryUrlConfigured(p, doc)).toBe(true);
  });
});