import {
  agentBranchPolicyLines,
  globalAgentSessionPolicyLines,
  mergeConflictRecoveryPrompt,
  repositoryChangeVerificationPolicyLines,
} from './agent-branch';
import { codeTaskFeedbackFollowUpPolicy } from './code-task-dod';
import { grillingFormatContractBlock } from './grilling-format-contract';
import type { Project } from './models';
import {
  displayReleasePostMergePrompt,
  normalizeReleasePostMergePromptForSave,
  VERSION_BUMP_AGENT_MESSAGE,
} from './release-version';

/** Keys stored under `prompts` in task_graphs.json (git-syncable). */
export type BattleplanPromptId =
  | 'project_standing_context'
  | 'release_post_merge'
  | 'repository_change_verification'
  | 'artifacts_and_images_policy'
  | 'agent_git_workflow_policy'
  | 'code_task_feedback_follow_up'
  | 'generic_task_feedback_follow_up'
  | 'merge_conflict_recovery';

export type BattleplanPromptValues = Partial<Record<BattleplanPromptId, string>>;

export interface BattleplanPromptDefinition {
  id: BattleplanPromptId;
  label: string;
  description: string;
  rows: number;
}

const ARTIFACTS_POLICY_LINES = [
  'Artifacts and images (required):',
  'When the user asks you to create or update images, diagrams, mockups, icons, or other visual assets, show the results in your chat reply for visual inspection (inline images or markdown image links). Do not only write files to disk or describe visuals in prose — the user must be able to see them in the response.',
];

function defaultAgentGitWorkflowPolicyTemplate(): string {
  return [
    'Git workflow (required):',
    '- Use exactly one branch for this Cursor agent for all work{{AGENT_BRANCH_LINE}}.',
    '- Do not create additional branches or fork new agent branches.',
    '- Before writing or committing code, merge the latest `{{BASE_BRANCH}}` branch into your working branch if your branch is behind.',
    '- Commit and push all changes to that single branch only.',
    '- Do not create, update, or merge pull requests (no `gh pr`, no ManagePullRequest, no GitHub PR tools). Battleplan opens and merges PRs after human review.',
    '- In your final reply, state which branch contains your commits.',
  ].join('\n');
}

const GENERIC_TASK_FEEDBACK_DEFAULT = [
  'Incorporate the user feedback on the existing agent branch, commit, and push.',
  'Do not create or update pull requests.',
].join(' ');

export const BATTLEPLAN_PROMPT_DEFINITIONS: BattleplanPromptDefinition[] = [
  {
    id: 'project_standing_context',
    label: 'Project standing context (Data and Rules)',
    description: 'Prefixed to agent runs as project-level context. Stored in task_graphs.json; mirrored locally for chat.',
    rows: 6,
  },
  {
    id: 'release_post_merge',
    label: 'Post–Release Changes agent message',
    description: 'Sent to the project Cursor agent after Release Changes. Empty disables the follow-up run.',
    rows: 5,
  },
  {
    id: 'repository_change_verification',
    label: 'Repository verification policy (session prefix)',
    description: 'Prepended to every Cursor agent run launched from Battleplan.',
    rows: 6,
  },
  {
    id: 'artifacts_and_images_policy',
    label: 'Artifacts and images policy (session prefix)',
    description: 'Prepended to every Cursor agent run after repository verification.',
    rows: 4,
  },
  {
    id: 'agent_git_workflow_policy',
    label: 'Agent git workflow policy template',
    description: 'Use {{BASE_BRANCH}} and optional {{AGENT_BRANCH_LINE}} (replaced with “: `branch`” when known).',
    rows: 8,
  },
  {
    id: 'code_task_feedback_follow_up',
    label: 'Code task feedback follow-up',
    description: 'Wrapped around user chat on code tasks after the agent has started.',
    rows: 4,
  },
  {
    id: 'generic_task_feedback_follow_up',
    label: 'Generic task feedback follow-up',
    description: 'Wrapped around user chat on non-code tasks after the agent has started.',
    rows: 3,
  },
  {
    id: 'merge_conflict_recovery',
    label: 'Merge conflict recovery message template',
    description: 'Sent when Approve and merge fails due to conflicts. Uses {{BASE_BRANCH}} and {{AGENT_BRANCH}}.',
    rows: 5,
  },
];

export function defaultBattleplanPromptValues(): Record<BattleplanPromptId, string> {
  return {
    project_standing_context: '',
    release_post_merge: VERSION_BUMP_AGENT_MESSAGE,
    repository_change_verification: repositoryChangeVerificationPolicyLines().join('\n'),
    artifacts_and_images_policy: ARTIFACTS_POLICY_LINES.join('\n'),
    agent_git_workflow_policy: defaultAgentGitWorkflowPolicyTemplate(),
    code_task_feedback_follow_up: codeTaskFeedbackFollowUpPolicy(),
    generic_task_feedback_follow_up: GENERIC_TASK_FEEDBACK_DEFAULT,
    merge_conflict_recovery: mergeConflictRecoveryPrompt({ baseBranch: '{{BASE_BRANCH}}', agentBranch: '{{AGENT_BRANCH}}' }),
  };
}

export function effectiveBattleplanPromptValues(
  project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null,
): Record<BattleplanPromptId, string> {
  const defaults = defaultBattleplanPromptValues();
  const overrides = project?.prompts ?? {};
  const standing = project?.dar?.trim() ?? overrides.project_standing_context?.trim() ?? '';
  const release = project
    ? displayReleasePostMergePrompt(project)
    : (overrides.release_post_merge ?? defaults.release_post_merge);
  return {
    ...defaults,
    ...overrides,
    project_standing_context: standing,
    release_post_merge: release,
  };
}

/** Editor form map (all keys present). */
export function battleplanPromptFormFromProject(project: Project | null): Record<BattleplanPromptId, string> {
  return effectiveBattleplanPromptValues(project);
}

export function normalizePromptOverridesForSave(
  form: Record<BattleplanPromptId, string>,
): BattleplanPromptValues {
  const defaults = defaultBattleplanPromptValues();
  const out: BattleplanPromptValues = {};
  for (const def of BATTLEPLAN_PROMPT_DEFINITIONS) {
    const value = form[def.id].trim();
    if (def.id === 'release_post_merge') {
      const normalized = normalizeReleasePostMergePromptForSave(value);
      if (normalized === '') out.release_post_merge = '';
      else if (normalized !== undefined && normalized !== defaults.release_post_merge) {
        out.release_post_merge = normalized;
      } else if (normalized === undefined) {
        // same as built-in default — omit
      }
      continue;
    }
    if (def.id === 'project_standing_context') {
      if (value) out.project_standing_context = value;
      continue;
    }
    if (value && value !== defaults[def.id]) {
      out[def.id] = value;
    }
  }
  return out;
}

export function battleplanPromptsDirty(
  form: Record<BattleplanPromptId, string>,
  project: Project | null,
): boolean {
  if (!project) return false;
  const saved = battleplanPromptFormFromProject(project);
  for (const def of BATTLEPLAN_PROMPT_DEFINITIONS) {
    if (form[def.id].trim() !== saved[def.id].trim()) return true;
  }
  return false;
}

export function buildTaskGraphsPromptsBlock(
  project: Project,
): BattleplanPromptValues {
  const form = battleplanPromptFormFromProject(project);
  return normalizePromptOverridesForSave(form);
}

export function applyTaskGraphsPromptsToProject(
  project: Project,
  prompts: BattleplanPromptValues | undefined,
): Project {
  if (!prompts || Object.keys(prompts).length === 0) return project;
  const next: Project = {
    ...project,
    prompts: { ...project.prompts, ...prompts },
  };
  if (prompts.project_standing_context !== undefined) {
    next.dar = prompts.project_standing_context.trim() || undefined;
  }
  if (prompts.release_post_merge !== undefined) {
    next.release_post_merge_prompt = prompts.release_post_merge === ''
      ? ''
      : (prompts.release_post_merge.trim() || undefined);
  }
  return next;
}

export function sessionPolicyLinesFromProject(project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null): string[] {
  const values = effectiveBattleplanPromptValues(project);
  const verification = values.repository_change_verification.split('\n').filter((line) => line.trim());
  const artifacts = values.artifacts_and_images_policy.split('\n').filter((line) => line.trim());
  return [...verification, '', ...artifacts];
}

export function wrapAgentRunPromptForProject(
  body: string,
  policy: { baseBranch: string; agentBranch?: string },
  project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null,
): string {
  const values = effectiveBattleplanPromptValues(project);
  const base = policy.baseBranch.trim() || 'develop';
  const branch = policy.agentBranch?.trim();
  const agentBranchLine = branch ? `: \`${branch}\`` : '';
  const gitTemplate = values.agent_git_workflow_policy
    .replace(/\{\{BASE_BRANCH\}\}/g, base)
    .replace(/\{\{AGENT_BRANCH_LINE\}\}/g, agentBranchLine);
  const gitLines = gitTemplate.split('\n');
  const header = [
    ...gitLines,
    '',
    ...sessionPolicyLinesFromProject(project),
    '',
    grillingFormatContractBlock(),
  ].join('\n');
  return `${header}\n\n${body.trim()}`;
}

/** @deprecated Use {@link wrapAgentRunPromptForProject} when a project is available. */
export function legacyWrapAgentRunPrompt(body: string, policy: { baseBranch: string; agentBranch?: string }): string {
  const trimmed = body.trim();
  const header = [
    ...agentBranchPolicyLines(policy),
    '',
    ...globalAgentSessionPolicyLines(),
  ].join('\n');
  return `${header}\n\n${trimmed}`;
}

export function mergeConflictRecoveryForProject(
  project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null,
  input: { baseBranch: string; agentBranch: string },
): string {
  const values = effectiveBattleplanPromptValues(project);
  const base = input.baseBranch.trim() || 'develop';
  const branch = input.agentBranch.trim();
  return values.merge_conflict_recovery
    .replace(/\{\{BASE_BRANCH\}\}/g, base)
    .replace(/\{\{AGENT_BRANCH\}\}/g, branch);
}

export function genericTaskFeedbackFollowUp(project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null): string {
  return effectiveBattleplanPromptValues(project).generic_task_feedback_follow_up;
}

export function codeTaskFeedbackFollowUp(project: Pick<Project, 'dar' | 'release_post_merge_prompt' | 'prompts'> | null): string {
  return effectiveBattleplanPromptValues(project).code_task_feedback_follow_up;
}