import { describe, expect, it } from 'vitest';
import { applyTaskBriefDefaults } from './task-lifecycle';
import { agentCreateEditorDirty, agentEditorDirty, projectEditorDirty, taskEditorDirty } from './editor-dirty';
import { mergeTaskBriefWithDefaults, taskEditorBriefBaseline, taskEditorRepoPathBaseline } from './task-brief';
import { defaultOptionValues } from './agent-types';
import { emptyTaskBrief } from './task-brief';
import { taskEditorKindFromTask } from './task-editor-kind';
import type { Project, ProjectAgent, ProjectTask } from './models';

const baseProject = (): Project => ({
  project_id: 'p1',
  title: 'Alpha',
  initial_prompt: 'Plan',
  cursor_chat_link: 'https://cursor.com',
  repo_url: 'https://github.com/org/repo',
  starting_ref: 'main',
  dar: 'Rules',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const baseTask = (): ProjectTask => ({
  task_id: 't1',
  project_id: 'p1',
  title: 'Task',
  prompt: 'Legacy',
  dar: 'Rules',
  initial_prompt: 'Go',
  output_type: 'code',
  status: 'TODO',
  dependencies: ['t0'],
  order: 0,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('projectEditorDirty', () => {
  it('is false when the form matches the project', () => {
    const project = baseProject();
    expect(projectEditorDirty({
      title: 'Alpha',
      repo_url: 'https://github.com/org/repo',
      starting_ref: 'main',
      github_pat: '',
      dar: 'Rules',
    }, project)).toBe(false);
  });

  it('detects title, branch, dar, and initial prompt changes', () => {
    const project = baseProject();
    expect(projectEditorDirty({
      title: 'Beta',
      repo_url: 'https://github.com/org/repo',
      starting_ref: 'main',
      github_pat: '',
      dar: 'Rules',
    }, project)).toBe(true);
    expect(projectEditorDirty({
      title: 'Alpha',
      repo_url: 'https://github.com/org/repo',
      starting_ref: 'develop',
      github_pat: '',
      dar: 'Rules',
    }, project)).toBe(true);
    expect(projectEditorDirty({
      title: 'Alpha',
      repo_url: 'https://github.com/org/repo',
      starting_ref: 'main',
      github_pat: '',
      dar: 'New rules',
    }, project)).toBe(true);
    expect(projectEditorDirty({
      title: 'Alpha',
      repo_url: 'https://github.com/org/repo',
      starting_ref: 'main',
      github_pat: '',
      dar: 'Rules',
      initial_prompt: 'Updated',
    }, project)).toBe(true);
  });
});

describe('taskEditorDirty', () => {
  const brief = () => ({ ...emptyTaskBrief(), context: 'Rules' });

  const boundTaskForm = (task: ProjectTask, project: Project) => ({
    title: task.title,
    brief: taskEditorBriefBaseline(task, project),
    initial_prompt: task.initial_prompt ?? '',
    output_type: task.output_type,
    editor_kind: taskEditorKindFromTask(task),
    dependencies: [...task.dependencies],
    sibling_dependencies: [...(task.sibling_dependencies ?? [])],
    repo_path: taskEditorRepoPathBaseline(task),
  });

  it('detects brief, initial prompt, and dependency changes', () => {
    const project = baseProject();
    const task = { ...baseTask(), brief: brief() };
    expect(taskEditorDirty(boundTaskForm(task, project), task, project)).toBe(false);
    expect(taskEditorDirty({
      title: 'Task',
      brief: { ...brief(), context: 'Updated' },
      initial_prompt: 'Go',
      output_type: 'code',
      editor_kind: 'code',
      dependencies: ['t0'],
      sibling_dependencies: [],
    }, task, baseProject())).toBe(true);
    expect(taskEditorDirty({
      title: 'Task',
      brief: brief(),
      initial_prompt: 'Updated',
      output_type: 'code',
      editor_kind: 'code',
      dependencies: ['t0'],
      sibling_dependencies: [],
    }, task, baseProject())).toBe(true);
    expect(taskEditorDirty({
      title: 'Task',
      brief: brief(),
      initial_prompt: 'Go',
      output_type: 'code',
      editor_kind: 'code',
      dependencies: [],
      sibling_dependencies: [],
    }, task, baseProject())).toBe(true);
  });

  it('is not dirty when stored brief is empty but the bound editor brief is merged', () => {
    const project = baseProject();
    const task = { ...baseTask(), brief: undefined, dependencies: [] };
    expect(taskEditorDirty(boundTaskForm(task, project), task, project)).toBe(false);
  });

  it('is clean when editor brief matches persisted brief after bind merge', () => {
    const task = { ...baseTask(), brief: brief() };
    const formBrief = mergeTaskBriefWithDefaults(
      task.brief,
      applyTaskBriefDefaults({
        title: task.title,
        initialPrompt: task.initial_prompt ?? '',
        dar: task.dar ?? '',
        outputType: task.output_type,
      }, {}),
    );
    const saved = { ...task, brief: formBrief };
    expect(taskEditorDirty({
      title: saved.title,
      brief: formBrief,
      initial_prompt: saved.initial_prompt ?? '',
      output_type: saved.output_type,
      editor_kind: 'code',
      dependencies: [...saved.dependencies],
      sibling_dependencies: [...(saved.sibling_dependencies ?? [])],
    }, saved, baseProject())).toBe(false);
  });

  it('detects workflow kind changes when output_type stays research', () => {
    const task = { ...baseTask(), output_type: 'research' as const, brief: brief() };
    expect(taskEditorDirty({
      title: 'Task',
      brief: brief(),
      initial_prompt: '',
      output_type: 'research',
      editor_kind: 'brainstorming',
      dependencies: [],
      sibling_dependencies: [],
    }, task, baseProject())).toBe(true);
  });

  it('detects research to code kind changes', () => {
    const task = { ...baseTask(), output_type: 'research' as const, brief: brief() };
    expect(taskEditorDirty({
      title: 'Task',
      brief: brief(),
      initial_prompt: '',
      output_type: 'code',
      editor_kind: 'code',
      dependencies: [],
      sibling_dependencies: [],
    }, task, baseProject())).toBe(true);
  });

  it('ignores initial prompt after the agent has started', () => {
    const project = baseProject();
    const task = { ...baseTask(), brief: brief(), cursor_agent_id: 'agent-1' };
    const form = { ...boundTaskForm(task, project), initial_prompt: 'Changed' };
    expect(taskEditorDirty(form, task, project)).toBe(false);
  });
});

describe('agentEditorDirty', () => {
  const savedAgent = (): ProjectAgent => ({
    agent_id: 'a1',
    kind: 'research',
    type: 'OpenAI',
    name: 'OpenAI Research',
    url: 'https://api.openai.com/v1',
    api_key: 'secret',
    options: defaultOptionValues('OpenAI'),
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  });

  it('is false when the form matches the saved agent and the key is masked', () => {
    const agent = savedAgent();
    expect(agentEditorDirty({
      type: 'OpenAI',
      name: 'OpenAI Research',
      url: 'https://api.openai.com/v1',
      api_key: '',
      admin_api_key: '',
      options: defaultOptionValues('OpenAI'),
      apiKeyEdited: false,
      adminApiKeyEdited: false,
    }, agent)).toBe(false);
  });

  it('detects option value edits', () => {
    const agent = savedAgent();
    const options = { ...defaultOptionValues('OpenAI'), temperature: 0.5 };
    expect(agentEditorDirty({
      type: 'OpenAI',
      name: 'OpenAI Research',
      url: 'https://api.openai.com/v1',
      api_key: '',
      admin_api_key: '',
      options,
      apiKeyEdited: false,
      adminApiKeyEdited: false,
    }, agent)).toBe(true);
  });

  it('detects name and api key edits', () => {
    const agent = savedAgent();
    expect(agentEditorDirty({
      type: 'OpenAI',
      name: 'Renamed',
      url: 'https://api.openai.com/v1',
      api_key: '',
      admin_api_key: '',
      options: defaultOptionValues('OpenAI'),
      apiKeyEdited: false,
      adminApiKeyEdited: false,
    }, agent)).toBe(true);
    expect(agentEditorDirty({
      type: 'OpenAI',
      name: 'OpenAI Research',
      url: 'https://api.openai.com/v1',
      api_key: 'new-secret',
      admin_api_key: '',
      options: defaultOptionValues('OpenAI'),
      apiKeyEdited: true,
      adminApiKeyEdited: false,
    }, agent)).toBe(true);
  });
});

describe('agentCreateEditorDirty', () => {
  it('is false for pristine research defaults', () => {
    expect(agentCreateEditorDirty({
      type: 'OpenAI',
      name: 'OpenAI Research',
      url: 'https://api.openai.com/v1',
      api_key: '',
      admin_api_key: '',
      options: defaultOptionValues('OpenAI'),
      apiKeyEdited: false,
      adminApiKeyEdited: false,
    }, 'research')).toBe(false);
  });
});
