import type { CursorGitBranch, CursorRun } from '../data/cursor-browser';
import { CODE_TASK_BUILD_COMMAND } from './code-task-dod';
import {
  coerceProjectWorkingBranch,
  currentWorkingBranchProject,
  defaultWorkingBranchName,
  sourceBranch,
  storedProjectWorkingBranchRaw,
} from './git-branch-policy';
import { measureBranchAhead } from './github-client';
import { projectRepoSlug } from './pending-changes';
import type { Project } from './models';
import type { TaskGraphsProjectGit } from './task-graphs-document';
import { parseReleaseVersionBranch } from './release-version';

export const REPOSITORY_VERIFY_COMMAND = 'npm run verify';

/** Run before any commit/push that changes the battleplan repository. */
export function repositoryChangeVerificationPolicyLines(): string[] {
  return [
    'Repository verification (required before commit and push):',
    `- After any change to application source or config, run \`${REPOSITORY_VERIFY_COMMAND}\` (or \`${CODE_TASK_BUILD_COMMAND}\`, \`npm run test:local\`, and \`npm run test:coverage\` separately).`,
    '- Do not commit or push if build or tests fail; fix failures first.',
    '- In your final reply, state whether verification passed (build, unit tests, coverage).',
  ];
}

export function branchNamesFromRun(run: CursorRun | undefined): string[] {
  const names: string[] = [];
  for (const entry of run?.git?.branches ?? []) {
    if (entry.branch?.trim()) names.push(entry.branch.trim());
  }
  return [...new Set(names)];
}

export async function pickTaskAgentBranch(input: {
  branchNames: string[];
  preferred?: string;
  owner: string;
  repo: string;
  base: string;
  token?: string;
  /** GitHub compare head ref (e.g. fork `owner:branch`). Defaults to the branch name. */
  compareHead?: (branch: string) => string;
}): Promise<{ branch: string; aheadBy: number } | null> {
  const candidates = [...new Set(input.branchNames.map((name) => name.trim()).filter(Boolean))];
  if (candidates.length === 0) return null;

  const preferred = input.preferred?.trim();
  if (!input.token?.trim()) {
    const branch = preferred && candidates.includes(preferred)
      ? preferred
      : candidates[candidates.length - 1];
    return { branch, aheadBy: 1 };
  }

  const token = input.token.trim();
  const scored: Array<{ branch: string; aheadBy: number }> = [];
  for (const branch of candidates) {
    try {
      const headRef = input.compareHead?.(branch) ?? branch;
      const measured = await measureBranchAhead(input.owner, input.repo, input.base, headRef, token);
      scored.push({ branch, aheadBy: measured.aheadBy });
    } catch {
      scored.push({ branch, aheadBy: -1 });
    }
  }

  const withCommits = scored.filter((item) => item.aheadBy > 0);
  if (withCommits.length === 0) {
    const fallback = preferred && candidates.includes(preferred) ? preferred : candidates[candidates.length - 1];
    const match = scored.find((item) => item.branch === fallback);
    if (fallback && (match?.aheadBy ?? 0) <= 0 && input.token?.trim()) {
      try {
        const headRef = input.compareHead?.(fallback) ?? fallback;
        const measured = await measureBranchAhead(input.owner, input.repo, input.base, headRef, input.token.trim());
        if (measured.aheadBy > 0) {
          return { branch: fallback, aheadBy: measured.aheadBy };
        }
      } catch {
        // fall through to zero-ahead result below
      }
    }
    return { branch: fallback, aheadBy: match?.aheadBy ?? 0 };
  }

  withCommits.sort((left, right) => {
    if (right.aheadBy !== left.aheadBy) return right.aheadBy - left.aheadBy;
    if (preferred) {
      if (left.branch === preferred) return -1;
      if (right.branch === preferred) return 1;
    }
    return 0;
  });
  return withCommits[0];
}

/** Session-wide instructions prepended to every Cursor agent run launched from Battleplan. */
export function extendedSourceBranchSyncPolicyLines(): string[] {
  return [
    'Extended source-branch sync (required):',
    '- At run start, merge the latest project Source branch (usually `develop`) into your working branch before any code or planning work.',
    '- Before each `battleplan-cli.mjs` `score`, `rules`, or `applicable` invocation, sync with Source again.',
    '- Before any planning commit (ledger, task graphs, scoring_config), sync with Source.',
    '- When Battleplan emits `BATTLEPLAN_BRANCH_REFRESH_REQUIRED`, stop and merge Source before continuing.',
  ];
}

export function globalAgentSessionPolicyLines(): string[] {
  return [
  ...repositoryChangeVerificationPolicyLines(),
    ...extendedSourceBranchSyncPolicyLines(),
    '',
    'Artifacts and images (required):',
    'When the user asks you to create or update images, diagrams, mockups, icons, or other visual assets, show the results in your chat reply for visual inspection (inline images or markdown image links). Do not only write files to disk or describe visuals in prose — the user must be able to see them in the response.',
  ];
}

export function agentBranchPolicyLines(input: {
  baseBranch: string;
  agentBranch?: string;
}): string[] {
  const base = input.baseBranch.trim() || 'develop';
  const lines = [
    'Git workflow (required):',
    `- Use exactly one branch for this Cursor agent for all work${input.agentBranch ? `: \`${input.agentBranch}\`` : ''}.`,
    '- Do not create additional branches or fork new agent branches.',
    `- Before writing or committing code, merge the latest \`${base}\` branch into your working branch if your branch is behind.`,
    '- Commit and push all changes to that single branch only.',
    '- Do not create, update, or merge pull requests (no `gh pr`, no ManagePullRequest, no GitHub PR tools). Battleplan opens and merges PRs after human review.',
    '- In your final reply, state which branch contains your commits.',
  ];
  return lines;
}

export function mergeConflictRecoveryPrompt(input: {
  baseBranch: string;
  agentBranch: string;
}): string {
  const base = input.baseBranch.trim() || 'develop';
  const branch = input.agentBranch.trim();
  return [
    `Battleplan could not merge your pull request into \`${base}\` because GitHub reported merge conflicts (the base branch may have moved forward).`,
    `Merge the latest \`${base}\` branch into your working branch${branch ? ` (\`${branch}\`)` : ''}.`,
    'Resolve all merge conflicts, commit the merge, and push to your working branch.',
    'In your reply, summarize which files conflicted and how you resolved them.',
    'Do not open or merge pull requests; Battleplan will run Approve and merge again after your push.',
  ].join('\n\n');
}

export function wrapAgentRunPrompt(
  body: string,
  policy: { baseBranch: string; agentBranch?: string },
): string {
  const trimmed = body.trim();
  const header = [
    ...agentBranchPolicyLines(policy),
    '',
    ...globalAgentSessionPolicyLines(),
  ].join('\n');
  return `${header}\n\n${trimmed}`;
}

export function pickBranchInfoFromRun(
  branches: CursorGitBranch[] | undefined,
  preferredBranch?: string,
): CursorGitBranch | undefined {
  const list = branches ?? [];
  if (list.length === 0) return undefined;
  if (preferredBranch) {
    const match = list.find((item) => item.branch?.trim() === preferredBranch.trim());
    if (match) return match;
  }
  return list[list.length - 1];
}

/** After a post-release version bump run, pick a branch name safe to persist (never Source). */
export async function resolveProjectWorkingBranchAfterVersionBump(input: {
  project: Project;
  docGit?: TaskGraphsProjectGit | null;
  replyText: string;
  run: CursorRun;
}): Promise<string> {
  const base = sourceBranch(input.project, input.docGit);
  const configured = storedProjectWorkingBranchRaw(input.project, input.docGit);
  if (configured) return configured;
  const previous = currentWorkingBranchProject(input.project, input.docGit);
  const parsed = parseReleaseVersionBranch(input.replyText);
  const runBranches = branchNamesFromRun(input.run);
  const names = new Set<string>();
  if (previous.trim() && previous !== base) names.add(previous);
  if (parsed?.trim() && parsed.trim() !== base) names.add(parsed.trim());
  for (const branch of runBranches) {
    const trimmed = branch.trim();
    if (trimmed && trimmed !== base) names.add(trimmed);
  }

  const slug = projectRepoSlug(input.project);
  const token = input.project.github_pat?.trim();
  if (slug && token && names.size > 0) {
    const preferred = parsed?.trim() && parsed.trim() !== base
      ? parsed.trim()
      : (previous !== base ? previous : undefined);
    const picked = await pickTaskAgentBranch({
      branchNames: [...names],
      preferred,
      owner: slug.owner,
      repo: slug.repo,
      base,
      token,
    });
    if (picked?.branch && picked.branch !== base) return picked.branch;
  }

  if (previous.trim() && previous !== base) return previous;
  const fallback = [...names][0]
    ?? defaultWorkingBranchName({ kind: 'project', project: input.project });
  return coerceProjectWorkingBranch(undefined, base, fallback);
}

/** Candidate heads for project Approve and merge (excludes Source branch). */
export function projectMergeBranchCandidates(
  project: Project,
  docGit?: TaskGraphsProjectGit | null,
  extra?: string[],
): string[] {
  const base = sourceBranch(project, docGit);
  const candidates = new Set<string>();
  const configured = currentWorkingBranchProject(project, docGit);
  if (configured.trim() && configured !== base) candidates.add(configured);
  const legacy = project.release_version_branch?.trim();
  if (legacy && legacy !== base) candidates.add(legacy);
  for (const branch of extra ?? []) {
    const trimmed = branch.trim();
    if (trimmed && trimmed !== base) candidates.add(trimmed);
  }
  return [...candidates];
}

export async function resolveProjectMergeBranch(input: {
  project: Project;
  docGit?: TaskGraphsProjectGit | null;
  token: string;
  extraBranches?: string[];
}): Promise<string> {
  const slug = projectRepoSlug(input.project);
  if (!slug) {
    throw new Error('Repository URL is required for Approve and merge.');
  }
  const base = sourceBranch(input.project, input.docGit);
  const candidates = projectMergeBranchCandidates(input.project, input.docGit, input.extraBranches);
  const preferred = currentWorkingBranchProject(input.project, input.docGit);
  if (candidates.length === 0) {
    throw new Error(
      `Project working branch is set to Source branch \`${base}\`. `
      + 'Set a dedicated project working branch (for example cursor/…) that contains the version bump commits.',
    );
  }
  const picked = await pickTaskAgentBranch({
    branchNames: candidates,
    preferred: preferred !== base ? preferred : undefined,
    owner: slug.owner,
    repo: slug.repo,
    base,
    token: input.token,
  });
  if (picked?.branch && picked.branch !== base && picked.aheadBy > 0) {
    return picked.branch;
  }
  if (preferred !== base) {
    const measured = await measureBranchAhead(slug.owner, slug.repo, base, preferred, input.token);
    if (measured.aheadBy > 0) return preferred;
  }
  if (picked?.branch && picked.branch !== base) return picked.branch;
  throw new Error(
    `No project working branch has commits to merge into \`${base}\`. `
    + 'Confirm the version bump was pushed to the project working branch on GitHub.',
  );
}
