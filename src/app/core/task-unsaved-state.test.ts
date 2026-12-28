import { describe, expect, it } from 'vitest';
import type { Project, ProjectTask } from './models';
import {
  completeTaskBriefForPersist,
  normalizeTaskRepoPath,
  taskEditorBriefBaseline,
  taskEditorRepoPathBaseline,
} from './task-brief';
import { taskEditorDirty } from './editor-dirty';
import { buildTaskEditorSavePatch } from './task-editor-save';
import { emptyTaskBrief } from './task-brief';

const project = (): Project => ({
  project_id: 'p1',
  title: 'Alpha',
  initial_prompt: 'Plan',
  cursor_chat_link: 'https://cursor.com',
  repo_url: 'https://github.com/org/repo',
  starting_ref: 'main',
  dar: 'Project rules',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const baseTask = (): ProjectTask => ({
  task_id: 't1',
  project_id: 'p1',
  title: 'Implement feature',
  prompt: 'Legacy',
  dar: 'Task rules',
  initial_prompt: 'Build it',
  output_type: 'code',
  status: 'TODO',
  dependencies: [],
  order: 0,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

function editorFormFromBoundTask(task: ProjectTask, proj: Project) {
  const brief = taskEditorBriefBaseline(task, proj);
  return {
    title: task.title,
    brief,
    initial_prompt: task.initial_prompt ?? '',
    output_type: task.output_type,
    editor_kind: 'code' as const,
    dependencies: [...task.dependencies],
    sibling_dependencies: [...(task.sibling_dependencies ?? [])],
    repo_path: taskEditorRepoPathBaseline(task),
  };
}

describe('task unsaved state parity', () => {
  it('is not dirty after binding when stored brief is partial', () => {
    const proj = project();
    const task = {
      ...baseTask(),
      brief: { ...emptyTaskBrief(), goal: 'From storage' },
    };
    const form = editorFormFromBoundTask(task, proj);
    expect(taskEditorDirty(form, task, proj)).toBe(false);
  });

  it('stays clean after simulated save that canonicalizes brief', () => {
    const proj = project();
    const task = { ...baseTask(), brief: undefined };
    const form = editorFormFromBoundTask(task, proj);
    const patch = buildTaskEditorSavePatch(task, {
      title: form.title,
      initial_prompt: form.initial_prompt,
      editor_kind: 'code',
      dependencies: form.dependencies,
      sibling_dependencies: form.sibling_dependencies,
      research_agent_id: '',
      code_agent_id: '',
      repo_path: form.repo_path ?? '',
      brief: form.brief,
    });
    const saved = {
      ...task,
      ...patch,
      brief: completeTaskBriefForPersist({ ...task, ...patch }, proj, patch.brief),
      repo_path: normalizeTaskRepoPath(patch.repo_path),
    };
    const rebound = editorFormFromBoundTask(saved, proj);
    expect(taskEditorDirty(rebound, saved, proj)).toBe(false);
  });

  it('treats repo path with or without trailing slash as clean', () => {
    const proj = project();
    const storedPath = 'battleplan/projects/p1/tasks/t1/outputs/';
    const task = { ...baseTask(), repo_path: storedPath };
    const form = {
      ...editorFormFromBoundTask(task, proj),
      repo_path: storedPath.replace(/\/$/, ''),
    };
    expect(taskEditorDirty(form, task, proj)).toBe(false);
  });

  it('remains dirty when the user edits a brief field', () => {
    const proj = project();
    const task = { ...baseTask(), brief: { ...emptyTaskBrief(), context: 'Saved' } };
    const form = editorFormFromBoundTask(task, proj);
    form.brief = { ...form.brief, context: 'User changed' };
    expect(taskEditorDirty(form, task, proj)).toBe(true);
  });

  it('detects execute_config changes for execute tasks', () => {
    const proj = project();
    const task = {
      ...baseTask(),
      output_type: 'execute' as const,
      execute_config: { mode: 'script' as const, script: 'echo hi' },
    };
    const form = {
      ...editorFormFromBoundTask(task, proj),
      editor_kind: 'execute' as const,
      execute_config: { mode: 'script' as const, script: 'echo changed' },
    };
    expect(taskEditorDirty(form, task, proj)).toBe(true);
  });
});