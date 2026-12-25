import { emptyTaskBrief } from './task-brief';
import type { Project, ProjectTask, TaskCodeOutput } from './models';
import { DEFAULT_DEVELOP_BRANCH, DEFAULT_MAIN_BRANCH } from './pending-changes';
import type { TaskGraphsGitUserConfigured, TaskGraphsProjectGit } from './task-graphs-document';

/** Runtime view of project git policy (git-synced via task_graphs.json when available). */
export type ProjectGitPolicyView = {
  repository_url?: string;
  source_branch?: string;
  target_branch?: string;
  project_working_branch?: string;
};

export function projectGitFromDocument(git?: TaskGraphsProjectGit | null): ProjectGitPolicyView {
  if (!git) return {};
  return {
    repository_url: git.repository_url?.trim() || undefined,
    source_branch: git.source_branch?.trim() || undefined,
    target_branch: git.target_branch?.trim() || undefined,
    project_working_branch: git.project_working_branch?.trim() || undefined,
  };
}

export function mergeProjectGitPolicy(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): ProjectGitPolicyView {
  const fromDoc = projectGitFromDocument(docGit);
  const repoUrl = fromDoc.repository_url ?? (project.repo_url?.trim() || undefined);
  const source = fromDoc.source_branch
    ?? (project.release_source_ref?.trim()
      || legacySourceFromStartingRef(project.starting_ref)
      || undefined);
  const target = fromDoc.target_branch ?? (project.release_target_ref?.trim() || undefined);
  let working = fromDoc.project_working_branch ?? (project.release_version_branch?.trim() || undefined);
  const sourceRef = source?.trim();
  if (working && sourceRef && working.trim() === sourceRef) {
    const legacy = project.release_version_branch?.trim();
    working = legacy && legacy !== sourceRef ? legacy : undefined;
  }
  return {
    repository_url: repoUrl,
    source_branch: source,
    target_branch: target,
    project_working_branch: working,
  };
}

function legacySourceFromStartingRef(startingRef?: string): string | undefined {
  const ref = startingRef?.trim();
  if (!ref || ref === DEFAULT_MAIN_BRANCH) return undefined;
  return ref;
}

/** Project `source_branch`: release source, pending compare, agent sync base, task approve PR base. */
export function sourceBranch(project: Project, docGit?: TaskGraphsProjectGit | null): string {
  const policy = mergeProjectGitPolicy(project, docGit);
  return policy.source_branch || DEFAULT_DEVELOP_BRANCH;
}

/** Project `target_branch`: Release Changes merge destination. */
export function targetBranch(project: Project, docGit?: TaskGraphsProjectGit | null): string {
  const policy = mergeProjectGitPolicy(project, docGit);
  return policy.target_branch || DEFAULT_MAIN_BRANCH;
}

/** Git-synced repository URL (PAT stays local). */
export function repositoryUrl(project: Project, docGit?: TaskGraphsProjectGit | null): string {
  const policy = mergeProjectGitPolicy(project, docGit);
  return policy.repository_url ?? project.repo_url?.trim() ?? '';
}

export function agentSyncBaseBranch(project: Project, docGit?: TaskGraphsProjectGit | null): string {
  return sourceBranch(project, docGit);
}

export type DefaultWorkingBranchContext =
  | { kind: 'project'; project: Project }
  | { kind: 'task'; task: ProjectTask; project: Project };

export function slugifyBranchSegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'work';
}

export function defaultWorkingBranchName(ctx: DefaultWorkingBranchContext): string {
  if (ctx.kind === 'task') {
    const slug = ctx.task.discovery_task_slug?.trim()
      || slugifyBranchSegment(ctx.task.title);
    const suffix = ctx.task.task_id.slice(0, 8);
    return `cursor/${slug}-${suffix}`;
  }
  const slug = slugifyBranchSegment(ctx.project.title);
  const suffix = ctx.project.project_id.slice(0, 8);
  return `cursor/${slug}-${suffix}`;
}

/** Root project Cursor agent `current_working_branch`. */
export function currentWorkingBranchProject(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): string {
  const policy = mergeProjectGitPolicy(project, docGit);
  const stored = policy.project_working_branch?.trim();
  if (stored) return stored;
  return defaultWorkingBranchName({ kind: 'project', project });
}

/** Task node `current_working_branch`. */
export function currentWorkingBranchTask(
  task: ProjectTask,
  project: Project,
  options?: { codeOutput?: Pick<TaskCodeOutput, 'branch'> | null; docGit?: TaskGraphsProjectGit | null },
): string {
  const fromBrief = task.brief?.git?.working_branch?.trim();
  if (fromBrief) return fromBrief;
  const fromOutput = options?.codeOutput?.branch?.trim();
  if (fromOutput) return fromOutput;
  return defaultWorkingBranchName({ kind: 'task', task, project });
}

/** Subproject: canonical branch lives on parent task brief. */
export function currentWorkingBranchSubproject(
  subproject: Project,
  parentTask?: ProjectTask | null,
  docGit?: TaskGraphsProjectGit | null,
): string {
  const fromParent = parentTask?.brief?.git?.working_branch?.trim();
  if (fromParent) return fromParent;
  const policy = mergeProjectGitPolicy(subproject, docGit);
  if (policy.project_working_branch?.trim()) return policy.project_working_branch.trim();
  return defaultWorkingBranchName({ kind: 'project', project: subproject });
}

export function isProjectWorkingBranchDistinct(working: string, source: string): boolean {
  const w = working.trim();
  const s = source.trim();
  return Boolean(w && s && w !== s);
}

function isDistinctWorkingBranchName(branch: string | undefined, source: string): boolean {
  return isProjectWorkingBranchDistinct(branch?.trim() ?? '', source);
}

/** Raw stored project working branch (task_graphs git or legacy field), ignoring policy sanitization. */
export function storedProjectWorkingBranchRaw(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): string | undefined {
  const source = sourceBranch(project, docGit);
  const fromDoc = docGit?.project_working_branch?.trim();
  if (fromDoc && isDistinctWorkingBranchName(fromDoc, source)) return fromDoc;
  const fromLegacy = project.release_version_branch?.trim();
  if (fromLegacy && isDistinctWorkingBranchName(fromLegacy, source)) return fromLegacy;
  return undefined;
}

export function isProjectWorkingBranchConfigured(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): boolean {
  if (docGit?.user_configured?.project_working_branch) {
    const branch = storedProjectWorkingBranchRaw(project, docGit)
      ?? docGit.project_working_branch?.trim();
    return Boolean(branch && isDistinctWorkingBranchName(branch, sourceBranch(project, docGit)));
  }
  return Boolean(storedProjectWorkingBranchRaw(project, docGit));
}

/** Raw repository URL from task_graphs git or legacy project field. */
export function storedProjectRepositoryUrlRaw(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): string | undefined {
  const fromDoc = docGit?.repository_url?.trim();
  if (fromDoc) return fromDoc;
  return project.repo_url?.trim() || undefined;
}

export function isProjectRepositoryUrlConfigured(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): boolean {
  if (docGit?.user_configured?.repository_url) {
    return Boolean(storedProjectRepositoryUrlRaw(project, docGit));
  }
  return Boolean(storedProjectRepositoryUrlRaw(project, docGit));
}

/** Keep user-locked git fields from local storage when merging task_graphs from Source. */
export function mergeImportedTaskGraphsGit(
  project: Project,
  localGit?: TaskGraphsProjectGit | null,
  remoteGit?: TaskGraphsProjectGit | null,
): TaskGraphsProjectGit | undefined {
  if (!remoteGit && !localGit) return undefined;
  const merged: TaskGraphsProjectGit = { ...(remoteGit ?? {}) };
  const userConfigured: TaskGraphsGitUserConfigured = {
    ...(remoteGit?.user_configured ?? {}),
    ...(localGit?.user_configured ?? {}),
  };
  if (localGit && (localGit.user_configured?.repository_url
    || isProjectRepositoryUrlConfigured(project, localGit))) {
    const url = storedProjectRepositoryUrlRaw(project, localGit);
    if (url) {
      merged.repository_url = url;
      userConfigured.repository_url = true;
    }
  }
  if (localGit && (localGit.user_configured?.project_working_branch
    || isProjectWorkingBranchConfigured(project, localGit))) {
    const source = sourceBranch(project, localGit);
    const branch = storedProjectWorkingBranchRaw(project, localGit)
      ?? localGit.project_working_branch?.trim();
    if (branch && isProjectWorkingBranchDistinct(branch, source)) {
      merged.project_working_branch = branch;
      userConfigured.project_working_branch = true;
    }
  }
  if (Object.keys(userConfigured).length > 0) merged.user_configured = userConfigured;
  const empty = !merged.repository_url && !merged.source_branch && !merged.target_branch
    && !merged.project_working_branch;
  if (empty && !merged.user_configured) return undefined;
  return merged;
}

/** Task working branch from brief when set and distinct from Source. */
export function storedTaskWorkingBranchRaw(
  task: ProjectTask,
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): string | undefined {
  const source = sourceBranch(project, docGit);
  const fromBrief = task.brief?.git?.working_branch?.trim();
  if (fromBrief && isDistinctWorkingBranchName(fromBrief, source)) return fromBrief;
  return undefined;
}

export function isTaskWorkingBranchConfigured(
  task: ProjectTask,
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): boolean {
  return Boolean(storedTaskWorkingBranchRaw(task, project, docGit));
}

/** Task brief working branch overrides Cursor run metadata for merge/output. */
export function preferConfiguredTaskWorkingBranch(
  task: ProjectTask,
  project: Project,
  outputBranch?: string,
  docGit?: TaskGraphsProjectGit | null,
): string | undefined {
  const configured = storedTaskWorkingBranchRaw(task, project, docGit)?.trim();
  if (configured) return configured;
  const trimmed = outputBranch?.trim();
  return trimmed || undefined;
}

export function applyProjectWorkingBranchIfUnset(
  project: Project,
  candidate: string,
  docGit?: TaskGraphsProjectGit | null,
): Project {
  if (isProjectWorkingBranchConfigured(project, docGit)) return project;
  const source = sourceBranch(project, docGit);
  const trimmed = candidate.trim();
  if (!isDistinctWorkingBranchName(trimmed, source)) return project;
  return { ...project, release_version_branch: trimmed };
}

export const PROJECT_WORKING_BRANCH_SAME_AS_SOURCE_ERROR =
  'Project working branch cannot be the same as the Source branch. Use a dedicated Cursor agent branch (for example cursor/…) for semver bumps and Approve and merge.';

/** Prefer a working branch name that is safe to merge into Source via PR. */
export function coerceProjectWorkingBranch(
  candidate: string | undefined,
  source: string,
  fallback: string,
): string {
  const s = source.trim() || DEFAULT_DEVELOP_BRANCH;
  const c = candidate?.trim();
  if (c && c !== s) return c;
  const f = fallback.trim();
  if (f && f !== s) return f;
  return f || c || '';
}

/** Value written to task_graphs.json git.project_working_branch and release_version_branch. */
export function resolvePersistedProjectWorkingBranch(
  project: Project,
  existing?: TaskGraphsProjectGit | null,
  candidateOverride?: string,
): string {
  const source = sourceBranch(project, existing);
  if (isProjectWorkingBranchConfigured(project, existing)) {
    const configured = storedProjectWorkingBranchRaw(project, existing);
    if (configured) return configured;
    const locked = existing?.project_working_branch?.trim();
    if (locked && isProjectWorkingBranchDistinct(locked, source)) return locked;
  }
  const configured = storedProjectWorkingBranchRaw(project, existing);
  if (configured) return configured;
  const policy = mergeProjectGitPolicy(project, existing);
  const previousDoc = existing?.project_working_branch?.trim();
  const candidate = candidateOverride?.trim() || policy.project_working_branch?.trim();
  const defaultName = defaultWorkingBranchName({ kind: 'project', project });
  const fallback = previousDoc && previousDoc !== source
    ? previousDoc
    : (project.release_version_branch?.trim() && project.release_version_branch.trim() !== source
      ? project.release_version_branch.trim()
      : defaultName);
  return coerceProjectWorkingBranch(candidate, source, fallback);
}

export function buildTaskGraphsGitFromProject(
  project: Project,
  existing?: TaskGraphsProjectGit,
  options?: { userConfiguredTouched?: TaskGraphsGitUserConfigured },
): TaskGraphsProjectGit {
  const base = { ...(existing ?? {}) };
  const userConfigured: TaskGraphsGitUserConfigured = { ...(existing?.user_configured ?? {}) };
  if (options?.userConfiguredTouched?.repository_url) userConfigured.repository_url = true;
  if (options?.userConfiguredTouched?.project_working_branch) {
    userConfigured.project_working_branch = true;
  }
  const docCtx: TaskGraphsProjectGit = { ...base, user_configured: userConfigured };

  if (isProjectRepositoryUrlConfigured(project, docCtx)) {
    const stored = storedProjectRepositoryUrlRaw(project, base);
    if (stored) base.repository_url = stored;
  } else {
    const repo = repositoryUrl(project, existing);
    if (repo) base.repository_url = repo;
  }
  base.source_branch = sourceBranch(project, existing);
  base.target_branch = targetBranch(project, existing);
  const source = base.source_branch ?? DEFAULT_DEVELOP_BRANCH;

  if (isProjectWorkingBranchConfigured(project, docCtx)) {
    const locked = storedProjectWorkingBranchRaw(project, base)
      ?? base.project_working_branch?.trim();
    if (locked && isProjectWorkingBranchDistinct(locked, source)) {
      base.project_working_branch = locked;
    }
  } else {
    const working = resolvePersistedProjectWorkingBranch(project, existing);
    if (working && isProjectWorkingBranchDistinct(working, source)) {
      base.project_working_branch = working;
    } else if (existing?.project_working_branch?.trim()) {
      const prior = existing.project_working_branch.trim();
      if (isProjectWorkingBranchDistinct(prior, source)) {
        base.project_working_branch = prior;
      }
    }
  }
  if (Object.keys(userConfigured).length > 0) base.user_configured = userConfigured;
  return base;
}

export function hydrateProjectGitFields(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): Project {
  if (!docGit) return project;
  const policy = projectGitFromDocument(docGit);
  const next: Project = { ...project };
  if (policy.repository_url) next.repo_url = policy.repository_url;
  if (policy.source_branch) next.release_source_ref = policy.source_branch;
  if (policy.target_branch) next.release_target_ref = policy.target_branch;
  if (policy.project_working_branch && isProjectWorkingBranchDistinct(
    policy.project_working_branch,
    policy.source_branch ?? sourceBranch(project, docGit),
  )) {
    next.release_version_branch = policy.project_working_branch;
  }
  if (policy.source_branch) next.starting_ref = policy.source_branch;
  return next;
}

export function ensureTaskBriefWorkingBranch(task: ProjectTask, project: Project): ProjectTask {
  const existing = task.brief?.git?.working_branch?.trim();
  if (existing) return task;
  const working = defaultWorkingBranchName({ kind: 'task', task, project });
  const brief = task.brief ?? emptyTaskBrief();
  return {
    ...task,
    brief: {
      ...brief,
      git: { working_branch: working },
    },
  };
}

export function ensureProjectWorkingBranchField(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
): Project {
  if (isProjectWorkingBranchConfigured(project, docGit)) return project;
  if (mergeProjectGitPolicy(project, docGit).project_working_branch?.trim()) return project;
  const working = defaultWorkingBranchName({ kind: 'project', project });
  return { ...project, release_version_branch: working };
}

export function gitPolicyMarkdownBlock(
  project: Project,
  options?: {
    docGit?: TaskGraphsProjectGit | null;
    workingBranch?: string;
    role?: 'project' | 'task';
  },
): string {
  const source = sourceBranch(project, options?.docGit);
  const target = targetBranch(project, options?.docGit);
  const repo = repositoryUrl(project, options?.docGit);
  const working = options?.workingBranch
    ?? (options?.role === 'task' ? undefined : currentWorkingBranchProject(project, options?.docGit));
  const lines = [
    '## Git policy (Battleplan)',
    repo ? `- Repository: \`${repo}\`` : '- Repository: (not configured)',
    `- Source branch: \`${source}\``,
    `- Target branch: \`${target}\``,
    `- Sync before work: merge latest \`${source}\` into your working branch if behind.`,
  ];
  if (working) {
    lines.push(`- Working branch for this node: \`${working}\` (commit and push here only).`);
  }
  lines.push('- Battleplan opens and merges pull requests; do not use GitHub PR tools from the agent.');
  return lines.join('\n');
}