import type { OutputType, Project, ProjectTask } from './models';
import { applyCodeTaskDefinitionOfDone } from './code-task-dod';
import type { TaskNodeKind } from './task-node-kind';
import { taskDar, taskInitialPrompt } from './task-fields';
import { applyTaskBriefDefaults } from './task-lifecycle';

/** pstack-style task brief fields (Graph of Agents canonical task schema). */
export const TASK_BRIEF_FIELDS = [
  'goal',
  'scope',
  'context',
  'acceptance',
  'verify',
  'timebox',
  'forbidden',
  'report',
  'standing',
] as const;

export type TaskBriefField = (typeof TASK_BRIEF_FIELDS)[number];

/** Git-synced branch config on task-brief.json (not part of brief release validation). */
export interface TaskBriefGit {
  working_branch?: string;
}

export interface TaskBrief {
  goal: string;
  scope: string;
  context: string;
  acceptance: string;
  verify: string;
  timebox: string;
  forbidden: string;
  report: string;
  standing: string;
  git?: TaskBriefGit;
}

export interface TaskBriefValidationIssue {
  field: TaskBriefField;
  message: string;
}

export function emptyTaskBrief(): TaskBrief {
  return {
    goal: '',
    scope: '',
    context: '',
    acceptance: '',
    verify: '',
    timebox: '',
    forbidden: '',
    report: '',
    standing: '',
  };
}

function normalizeTaskBriefGit(raw: unknown): TaskBriefGit | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const working = typeof record['working_branch'] === 'string' ? record['working_branch'].trim() : '';
  if (!working) return undefined;
  return { working_branch: working };
}

export function normalizeTaskBrief(raw: unknown): TaskBrief | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const brief = emptyTaskBrief();
  let any = false;
  for (const field of TASK_BRIEF_FIELDS) {
    const value = record[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') {
      throw new Error(`brief.${field} must be a string.`);
    }
    brief[field] = value.trim();
    if (brief[field]) any = true;
  }
  const git = normalizeTaskBriefGit(record['git']);
  if (git) {
    brief.git = git;
    any = true;
  }
  return any ? brief : undefined;
}

export function validateTaskBrief(brief: TaskBrief): TaskBriefValidationIssue[] {
  const issues: TaskBriefValidationIssue[] = [];
  for (const field of TASK_BRIEF_FIELDS) {
    if (!brief[field]?.trim()) {
      issues.push({ field, message: `${field} is required before release.` });
    }
  }
  return issues;
}

export function assertTaskBriefReadyForRelease(brief: TaskBrief | undefined): void {
  if (!brief) {
    throw new Error('Task brief is required. Regenerate defaults from the task editor.');
  }
  const issues = validateTaskBrief(brief);
  if (issues.length === 0) return;
  const fields = issues.map((item) => item.field).join(', ');
  throw new Error(`Task brief is incomplete (${fields}). Fill all brief fields or regenerate defaults.`);
}

export interface TaskBriefBuildInput {
  title: string;
  initialPrompt: string;
  dar: string;
  outputType: OutputType;
  nodeKind?: TaskNodeKind;
  projectDar?: string;
  repoUrl?: string;
  lifecyclePhase?: import('./models').LifecyclePhase;
}

const DEFAULT_STANDING = [
  'Follow project Data and Rules and Battleplan agent branch policy.',
  'Push work to the agent branch; do not create or merge pull requests unless the human approves in Battleplan.',
  'When creating or updating images or other visuals, include them in the agent reply so the human can inspect them visually.',
].join(' ');

/** Generates a complete brief from task metadata (Graph of Agents default). */
export function buildDefaultTaskBrief(input: TaskBriefBuildInput): TaskBrief {
  const title = input.title.trim() || 'Untitled task';
  const prompt = input.initialPrompt.trim();
  const dar = input.dar.trim();
  const projectDar = input.projectDar?.trim() ?? '';
  const kind = input.nodeKind ?? 'work';
  const output = input.outputType;

  const goal = prompt
    ? prompt.split('\n').find((line) => line.trim())?.trim() ?? title
    : title;

  let scope = `Deliver a ${output} outcome for "${title}".`;
  if (kind === 'decision' || kind === 'critique') {
    scope = `Review outputs for "${title}", score against acceptance, and decide rework vs proceed.`;
  }
  if (kind === 'gate') scope = `Human gate: confirm prerequisites before downstream tasks proceed.`;
  if (kind === 'fog' || kind === 'brainstorm') scope = `Brainstorm and clarify how "${title}" should be accomplished (Q&A with the human).`;
  if (kind === 'architect') scope = `Review commits across related tasks and consolidate design patterns for "${title}".`;

  const contextParts = [
    prompt ? `Initial prompt:\n${prompt}` : '',
    dar ? `Task Data and Rules:\n${dar}` : '',
    projectDar ? `Project standing context:\n${projectDar.slice(0, 1200)}` : '',
    input.repoUrl ? `Repository: ${input.repoUrl}` : '',
  ].filter(Boolean);
  const context = contextParts.join('\n\n') || `Task "${title}" in Battleplan project.`;

  let acceptance = 'Meets the goal above; artifacts and status updated in Battleplan.';
  let verify = 'Human review in Battleplan; automated checks as applicable to the repo.';
  let forbidden = 'Do not abandon sibling-dependent work; do not merge to develop/main without approval.';
  let report = 'Post summary, links, and branch name in the task thread when finished.';

  if (output === 'code') {
    acceptance = 'Code implemented on the agent branch, committed, and pushed; summary provided.';
    verify = 'Unit/integration tests pass locally where applicable; no unrelated scope.';
    forbidden = 'Do not create or update pull requests; do not push to develop/main directly.';
    report = 'Summarize code changes, tests run, and branch pushed.';
  } else if (output === 'research') {
    acceptance = 'Research artifacts written under research/{project_id}/{task_id}/ in the repo.';
    verify = 'Findings cite sources; TASKS.md or equivalent lists follow-on work if needed.';
    forbidden = 'Do not modify application source code.';
    report = 'List files created and key conclusions.';
  } else if (output === 'subproject') {
    acceptance = 'Nested battleplan opened; child tasks defined as agreed.';
    verify = 'Subproject mindmap reflects agreed scope.';
  }

  const brief: TaskBrief = {
    goal,
    scope,
    context,
    acceptance,
    verify,
    timebox: 'Complete when acceptance criteria are met (no separate calendar timebox).',
    forbidden,
    report,
    standing: projectDar ? `${DEFAULT_STANDING}\n\n${projectDar.slice(0, 800)}` : DEFAULT_STANDING,
  };
  if (output === 'code') {
    return applyCodeTaskDefinitionOfDone(brief);
  }
  return brief;
}

/** Fills missing brief fields from defaults; preserves user-edited non-empty values. */
/** Stable compare for change messages (ignores empty vs missing git). */
export function taskBriefsEqual(left: TaskBrief | undefined, right: TaskBrief | undefined): boolean {
  const normalize = (brief: TaskBrief | undefined): TaskBrief => {
    const base = emptyTaskBrief();
    if (!brief) return base;
    for (const field of TASK_BRIEF_FIELDS) {
      base[field] = brief[field]?.trim() ?? '';
    }
    const branch = brief.git?.working_branch?.trim();
    if (branch) base.git = { working_branch: branch };
    return base;
  };
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

export function mergeTaskBriefWithDefaults(existing: TaskBrief | undefined, defaults: TaskBrief): TaskBrief {
  const base = emptyTaskBrief();
  for (const field of TASK_BRIEF_FIELDS) {
    const saved = existing?.[field]?.trim();
    base[field] = saved || defaults[field];
  }
  if (existing?.git?.working_branch?.trim()) {
    base.git = { working_branch: existing.git.working_branch.trim() };
  }
  return base;
}

export function completeTaskBrief(
  existing: TaskBrief | undefined,
  input: TaskBriefBuildInput,
): TaskBrief {
  return mergeTaskBriefWithDefaults(existing, buildDefaultTaskBrief(input));
}

/** Matches LocalEngine task.brief persistence (merge defaults + code DoD). */
export function completeTaskBriefForPersist(
  task: ProjectTask,
  project: Pick<Project, 'dar' | 'repo_url'>,
  existing?: TaskBrief,
): TaskBrief {
  const input: TaskBriefBuildInput = {
    title: task.title,
    initialPrompt: taskInitialPrompt(task),
    dar: taskDar(task),
    outputType: task.output_type,
    nodeKind: task.node_kind,
    projectDar: project.dar,
    repoUrl: project.repo_url,
    lifecyclePhase: task.lifecycle_phase,
  };
  const defaults = applyTaskBriefDefaults(input, {
    lifecyclePhase: task.lifecycle_phase,
    nodeKind: task.node_kind,
  });
  let brief = mergeTaskBriefWithDefaults(existing, defaults);
  if (task.output_type === 'code') {
    brief = applyCodeTaskDefinitionOfDone(brief);
  }
  return brief;
}

/** Brief state shown in the task editor after binding from storage. */
export function taskEditorBriefBaseline(
  task: ProjectTask,
  project: Pick<Project, 'dar' | 'repo_url'> | null | undefined,
): TaskBrief {
  if (!project) {
    return mergeTaskBriefWithDefaults(task.brief, emptyTaskBrief());
  }
  const input: TaskBriefBuildInput = {
    title: task.title,
    initialPrompt: taskInitialPrompt(task),
    dar: taskDar(task),
    outputType: task.output_type,
    nodeKind: task.node_kind,
    projectDar: project.dar,
    repoUrl: project.repo_url,
    lifecyclePhase: task.lifecycle_phase,
  };
  return mergeTaskBriefWithDefaults(
    task.brief,
    applyTaskBriefDefaults(input, {
      lifecyclePhase: task.lifecycle_phase,
      nodeKind: task.node_kind,
    }),
  );
}

export function normalizeTaskRepoPath(path: string | undefined): string {
  const trimmed = (path ?? '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/?$/, '/');
}

export function taskEditorRepoPathBaseline(task: ProjectTask): string {
  return task.repo_path ?? `battleplan/projects/${task.project_id}/tasks/${task.task_id}/outputs/`;
}

export function taskBriefFromDraftRecord(record: Record<string, unknown>): TaskBrief | undefined {
  if (record['brief'] !== undefined) {
    return normalizeTaskBrief(record['brief']);
  }
  const nested: Record<string, unknown> = {};
  let any = false;
  for (const field of TASK_BRIEF_FIELDS) {
    const key = `brief_${field}`;
    if (record[key] !== undefined) {
      nested[field] = record[key];
      any = true;
    }
  }
  return any ? normalizeTaskBrief(nested) : undefined;
}

/** Context + forbidden from the task brief, with legacy `dar` / `prompt` fallback. */
export function inheritedTaskPromptContext(task: ProjectTask): string {
  const brief = task.brief;
  const parts: string[] = [];
  if (brief?.context?.trim()) parts.push(brief.context.trim());
  if (brief?.forbidden?.trim()) parts.push(`Forbidden:\n${brief.forbidden.trim()}`);
  const combined = parts.join('\n\n');
  if (combined) return combined;
  const legacy = (task.dar ?? task.prompt ?? '').trim();
  return legacy;
}

export function formatTaskBriefMarkdown(brief: TaskBrief): string {
  return [
    '## GOAL',
    brief.goal,
    '',
    '## SCOPE',
    brief.scope,
    '',
    '## CONTEXT',
    brief.context,
    '',
    '## ACCEPTANCE',
    brief.acceptance,
    '',
    '## VERIFY',
    brief.verify,
    '',
    '## TIMEBOX',
    brief.timebox,
    '',
    '## FORBIDDEN',
    brief.forbidden,
    '',
    '## REPORT',
    brief.report,
    '',
    '## STANDING',
    brief.standing,
  ].join('\n');
}
