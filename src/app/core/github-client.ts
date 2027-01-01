import { sourceBranch } from './git-branch-policy';
import { projectRepoSlug } from './pending-changes';

export interface GithubAuth {
  token: string;
}

export interface GithubCompareCommit {
  sha: string;
  message: string;
  html_url?: string;
}

export interface GithubPullRequestRef {
  number: number;
  html_url: string;
}

function authHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'battleplan-desktop',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token?.trim()) headers['Authorization'] = `Bearer ${token.trim()}`;
  return headers;
}

async function githubJson<T>(token: string | undefined, url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { ...authHeaders(token), ...(init?.headers ?? {}) },
  });
  const text = await response.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = { message: text };
    }
  }
  if (!response.ok) {
    const record = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
    const message = typeof record['message'] === 'string' ? record['message'] : text || response.statusText;
    const error = new Error(`GitHub API ${response.status}: ${message}`);
    if (isGithubMergeConflictMessage(response.status, message)) {
      error.name = 'GithubMergeConflictError';
    }
    throw error;
  }
  return parsed as T;
}

export function requireProjectGithubPat(project: { github_pat?: string }): string {
  const token = project.github_pat?.trim();
  if (!token) throw new Error('Add a GitHub personal access token on the project before running GitHub operations.');
  return token;
}

export function isGithubNotFoundError(error: unknown): boolean {
  return error instanceof Error && /GitHub API 404:/i.test(error.message);
}

/** Shown in orchestration traces when compare/PR merge hits GitHub 404. */
export function formatGithubMergeRefsForDiagnostics(
  owner: string,
  repo: string,
  base: string,
  head: string,
): string {
  return (
    `PR base "${base}" ← head "${head}" on ${owner}/${repo}. `
    + 'GitHub "Not Found" usually means the base (project Source branch), the agent branch, or the repo URL is wrong or not pushed yet; '
    + 'private repos without token access also return 404.'
  );
}

export async function listGithubBranches(
  owner: string,
  repo: string,
  token?: string,
): Promise<string[]> {
  const names: string[] = [];
  let page = 1;
  for (;;) {
    const data = await githubJson<Array<{ name: string }>>(
      token,
      `https://api.github.com/repos/${owner}/${repo}/branches?per_page=100&page=${page}`,
    );
    if (data.length === 0) break;
    for (const row of data) {
      if (row.name?.trim()) names.push(row.name.trim());
    }
    if (data.length < 100) break;
    page += 1;
    if (page > 20) break;
  }
  return [...new Set(names)].sort((left, right) => left.localeCompare(right));
}

type GithubComparePayload = {
  ahead_by?: number;
  behind_by?: number;
  status?: string;
  total_commits?: number;
  merge_base_commit?: { sha?: string };
  commits?: Array<{ sha: string; html_url?: string; commit: { message: string } }>;
};

export interface RepoSlug {
  owner: string;
  repo: string;
}

export function formatPullRequestHeadRef(branch: string, headRepo: RepoSlug, baseRepo: RepoSlug): string {
  const name = branch.trim();
  if (!name) return name;
  if (headRepo.owner === baseRepo.owner && headRepo.repo === baseRepo.repo) return name;
  return `${headRepo.owner}:${name}`;
}

export function resolveMergeRepositories(
  project: { repo_url?: string },
  output?: { repo?: string },
): { baseRepo: RepoSlug; headRepo: RepoSlug } {
  const baseRepo = repoSlugFromProject(project);
  const headRepo = repoSlugFromRepoUrl(output?.repo) ?? baseRepo;
  return { baseRepo, headRepo };
}

/** Repository that receives the merge PR (task output repo when set). */
export function resolveApprovePullRequestRepo(
  project: { repo_url?: string },
  output?: { repo?: string },
): { prRepo: RepoSlug; headRepo: RepoSlug } {
  const prRepo = repoSlugForTaskMerge(project, output);
  const headRepo = repoSlugFromRepoUrl(output?.repo) ?? prRepo;
  return { prRepo, headRepo };
}

export function resolveTaskMergeBase(
  project: import('./models').Project,
  output?: { merge_base_ref?: string },
  fallback = 'develop',
): string {
  const taskBase = output?.merge_base_ref?.trim();
  if (taskBase) return taskBase;
  return sourceBranch(project) || fallback;
}

export function parsePullRequestHeadBranch(headRef: string, headRepo: RepoSlug): { repo: RepoSlug; branch: string } {
  const trimmed = headRef.trim();
  if (!trimmed) return { repo: headRepo, branch: '' };
  const colon = trimmed.indexOf(':');
  if (colon > 0) {
    const owner = trimmed.slice(0, colon).trim();
    const branch = trimmed.slice(colon + 1).trim();
    return { repo: { owner, repo: headRepo.repo }, branch };
  }
  return { repo: headRepo, branch: trimmed };
}

function mapGithubCompareCommit(item: { sha: string; html_url?: string; commit: { message: string } }): GithubCompareCommit {
  return {
    sha: item.sha,
    html_url: item.html_url,
    message: item.commit.message,
  };
}

function compareRefSegment(ref: string): string {
  return encodeURIComponent(ref.trim()).replace(/%2F/gi, '/');
}

export async function compareBranches(
  owner: string,
  repo: string,
  base: string,
  head: string,
  token: string,
): Promise<{ ahead_by: number; behind_by: number; status: string; commits: GithubCompareCommit[] }> {
  const data = await githubJson<GithubComparePayload>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/compare/${compareRefSegment(base)}...${compareRefSegment(head)}`,
  );
  return {
    ahead_by: data.ahead_by ?? 0,
    behind_by: data.behind_by ?? 0,
    status: data.status ?? '',
    commits: (data.commits ?? []).map(mapGithubCompareCommit),
  };
}

async function compareBranchesTwoDot(
  owner: string,
  repo: string,
  base: string,
  head: string,
  token: string,
): Promise<{ ahead_by: number; commits: GithubCompareCommit[] }> {
  const data = await githubJson<GithubComparePayload>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/compare/${compareRefSegment(base)}..${compareRefSegment(head)}`,
  );
  return {
    ahead_by: data.ahead_by ?? 0,
    commits: (data.commits ?? []).map(mapGithubCompareCommit),
  };
}

export class BranchNotSyncedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BranchNotSyncedError';
  }
}

export function isBranchNotSyncedError(error: unknown): error is BranchNotSyncedError {
  return error instanceof BranchNotSyncedError;
}

export function formatBranchNotSyncedError(input: {
  headLabel: string;
  base: string;
  owner: string;
  repo: string;
  behindBy: number;
  /** When true, append {@link BRANCH_SYNC_AGENT_SENTINEL} (agent was dispatched). */
  agentDispatched?: boolean;
  context?: 'approve' | 'release';
}): string {
  const lines = [
    `Branch "${input.headLabel}" is ${input.behindBy} commit(s) behind "${input.base}" on ${input.owner}/${input.repo}.`,
  ];
  if (input.context === 'release') {
    lines.push(
      'Merge the Target branch into the Source branch on GitHub before Release Changes, or retry after Battleplan syncs.',
    );
  } else {
    lines.push('Merge the latest base branch into the working branch and push before Approve and merge.');
  }
  if (input.agentDispatched) lines.push(BRANCH_SYNC_AGENT_SENTINEL);
  return lines.join(' ');
}

export type MergeReadinessPolicy = 'strictWorkingBranch' | 'releasePromotion';

export const BRANCH_SYNC_AGENT_SENTINEL =
  'sent the Cursor agent to merge the base branch into the working branch';

export function assessBranchMergeReadiness(measured: {
  aheadBy: number;
  behindBy: number;
}): {
  aheadBy: number;
  behindBy: number;
  diverged: boolean;
  mergeableWithoutSync: boolean;
} {
  return {
    aheadBy: measured.aheadBy,
    behindBy: measured.behindBy,
    diverged: measured.behindBy > 0 && measured.aheadBy > 0,
    mergeableWithoutSync: measured.behindBy === 0 && measured.aheadBy > 0,
  };
}

export function assertHeadReadyForMerge(input: {
  headLabel: string;
  base: string;
  owner: string;
  repo: string;
  aheadBy: number;
  behindBy: number;
  status?: string;
  baseTip?: string;
  headTip?: string;
  readiness?: MergeReadinessPolicy;
}): void {
  if (input.aheadBy <= 0) {
    throw new Error(formatBranchAheadError({
      headLabel: input.headLabel,
      base: input.base,
      owner: input.owner,
      repo: input.repo,
      aheadBy: input.aheadBy,
      behindBy: input.behindBy,
      status: input.status,
      baseTip: input.baseTip,
      headTip: input.headTip,
    }));
  }
  const policy = input.readiness ?? 'strictWorkingBranch';
  if (input.behindBy > 0 && policy === 'strictWorkingBranch') {
    throw new BranchNotSyncedError(formatBranchNotSyncedError({
      headLabel: input.headLabel,
      base: input.base,
      owner: input.owner,
      repo: input.repo,
      behindBy: input.behindBy,
      agentDispatched: false,
    }));
  }
}

export function formatBranchAheadError(input: {
  headLabel: string;
  base: string;
  owner: string;
  repo: string;
  aheadBy: number;
  behindBy?: number;
  status?: string;
  baseTip?: string;
  headTip?: string;
}): string {
  const position = input.status?.trim() || (input.aheadBy > 0 ? 'ahead' : 'behind or identical');
  const lines = [
    `Branch "${input.headLabel}" has no commits to merge into "${input.base}" on ${input.owner}/${input.repo} (GitHub: ${position}; ahead ${input.aheadBy}, behind ${input.behindBy ?? 0}).`,
  ];
  if (input.baseTip && input.headTip && input.baseTip === input.headTip) {
    lines.push('The branch tip matches the base branch — push new commits or pick the correct branch on the task output.');
  } else if (input.status === 'behind' || (input.behindBy ?? 0) > 0) {
    lines.push(`Merge the latest "${input.base}" into your agent branch, push, then try Approve again.`);
  } else {
    lines.push('Confirm the task output repository URL and branch match what you see on GitHub.');
  }
  return lines.join(' ');
}

/** Commits on `head` not in `base`; uses compare ahead_by and commit list, then paginated log walk. */
export async function measureBranchAhead(
  owner: string,
  repo: string,
  base: string,
  head: string,
  token: string,
): Promise<{ aheadBy: number; behindBy: number; status: string; commits: GithubCompareCommit[] }> {
  const trimmedBase = base.trim();
  const trimmedHead = head.trim();
  if (!trimmedBase || !trimmedHead) return { aheadBy: 0, behindBy: 0, status: '', commits: [] };

  const primary = await compareBranches(owner, repo, trimmedBase, trimmedHead, token);
  let aheadBy = primary.ahead_by;
  let commits = primary.commits;
  let behindBy = primary.behind_by;
  let status = primary.status;
  if (aheadBy <= 0 && commits.length > 0) aheadBy = commits.length;

  if (aheadBy <= 0) {
    const listed = await fetchCommitsAheadOfBase(owner, repo, trimmedBase, trimmedHead, token);
    if (listed.length > 0) {
      const retry = await compareBranches(owner, repo, trimmedBase, trimmedHead, token);
      return {
        aheadBy: Math.max(retry.ahead_by, retry.commits.length, listed.length),
        behindBy: retry.behind_by,
        status: retry.status,
        commits: retry.commits.length > 0 ? retry.commits : listed,
      };
    }
    try {
      const twoDot = await compareBranchesTwoDot(owner, repo, trimmedBase, trimmedHead, token);
      if (twoDot.ahead_by > 0 || twoDot.commits.length > 0) {
        aheadBy = Math.max(twoDot.ahead_by, twoDot.commits.length);
        commits = twoDot.commits;
      }
    } catch {
      // two-dot compare unavailable
    }
  }

  return { aheadBy, behindBy: behindBy ?? 0, status: status ?? '', commits };
}

/** Delete a remote branch ref (reject E-review / 9-RC). */
export async function deleteGithubBranch(
  owner: string,
  repo: string,
  branch: string,
  token: string,
): Promise<void> {
  const name = branch.trim();
  if (!name) return;
  try {
    await githubJson(
      token,
      `https://api.github.com/repos/${owner}/${repo}/git/refs/heads/${compareRefSegment(name)}`,
      { method: 'DELETE' },
    );
  } catch (error) {
    if (error instanceof Error && /GitHub API 404:/i.test(error.message)) return;
    throw error;
  }
}

/** Merge `head` into `base` on GitHub (e.g. merge Target into Source before release). */
export async function mergeRemoteBranchIntoBase(input: {
  owner: string;
  repo: string;
  base: string;
  head: string;
  token: string;
  commit_message?: string;
}): Promise<void> {
  const base = input.base.trim();
  const head = input.head.trim();
  if (!base || !head) return;
  try {
    await githubJson<{ merged?: boolean; message?: string }>(
      input.token,
      `https://api.github.com/repos/${input.owner}/${input.repo}/merges`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base,
          head,
          commit_message: input.commit_message
            ?? `Battleplan: merge ${head} into ${base} before Release Changes`,
        }),
      },
    );
  } catch (error) {
    if (error instanceof Error) {
      const normalized = error.message.toLowerCase();
      if (normalized.includes('nothing to merge') || normalized.includes('already up-to-date')) {
        return;
      }
    }
    throw error;
  }
}

/** When Source (PR head) is behind Target (PR base), merge Target into Source on the remote. */
export async function ensureSourceSyncedWithTargetForRelease(input: {
  owner: string;
  repo: string;
  source: string;
  target: string;
  token: string;
}): Promise<'synced' | 'noop'> {
  const source = input.source.trim();
  const target = input.target.trim();
  if (!source || !target || source === target) return 'noop';
  const measured = await measureBranchAhead(
    input.owner,
    input.repo,
    target,
    source,
    input.token,
  );
  if (measured.behindBy <= 0) return 'noop';
  await mergeRemoteBranchIntoBase({
    owner: input.owner,
    repo: input.repo,
    base: source,
    head: target,
    token: input.token,
  });
  return 'synced';
}

/** Commits reachable from `head` but not from `base` (authenticated; paginates past GitHub's 250-commit compare cap). */
export async function fetchCommitsAheadOfBase(
  owner: string,
  repo: string,
  base: string,
  head: string,
  token?: string,
): Promise<GithubCompareCommit[]> {
  const data = await githubJson<GithubComparePayload>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/compare/${compareRefSegment(base)}...${compareRefSegment(head)}`,
  );
  const aheadBy = data.ahead_by ?? 0;
  const inline = (data.commits ?? []).map(mapGithubCompareCommit);
  if (aheadBy === 0 && inline.length === 0) return [];

  const total = data.total_commits ?? Math.max(aheadBy, inline.length);
  if (inline.length >= total || (aheadBy > 0 && inline.length >= aheadBy)) return inline;

  const mergeBaseSha = data.merge_base_commit?.sha;
  if (!mergeBaseSha) return inline;

  const collected: GithubCompareCommit[] = [];
  let page = 1;
  outer: for (;;) {
    const batch = await githubJson<Array<{ sha: string; html_url?: string; commit: { message: string } }>>(
      token,
      `https://api.github.com/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(head)}&per_page=100&page=${page}`,
    );
    if (batch.length === 0) break;
    for (const item of batch) {
      if (item.sha === mergeBaseSha) break outer;
      collected.push(mapGithubCompareCommit(item));
      if (collected.length >= aheadBy) break outer;
    }
    if (batch.length < 100) break;
    page += 1;
    if (page > 50) break;
  }
  return collected.reverse();
}

async function readBranchHeadFromGitRef(
  owner: string,
  repo: string,
  branch: string,
  token: string,
): Promise<string | null> {
  try {
    const data = await githubJson<{ object?: { sha?: string } }>(
      token,
      `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${compareRefSegment(branch)}`,
    );
    return data.object?.sha?.trim() || null;
  } catch {
    return null;
  }
}

/** Latest commit on a branch ref on GitHub (remote tip). */
export async function fetchBranchHeadSha(
  owner: string,
  repo: string,
  branch: string,
  token: string,
): Promise<string | null> {
  const name = branch.trim();
  if (!name) return null;
  try {
    const data = await githubJson<{ commit?: { sha?: string } }>(
      token,
      `https://api.github.com/repos/${owner}/${repo}/branches/${compareRefSegment(name)}`,
    );
    return data.commit?.sha?.trim() || null;
  } catch (error) {
    const gitRef = await readBranchHeadFromGitRef(owner, repo, name, token);
    if (gitRef) return gitRef;
    if (error instanceof Error && /GitHub API (401|403):/i.test(error.message)) return null;
    return null;
  }
}

export function formatBranchLookupError(owner: string, repo: string, branch: string): string {
  return (
    `GitHub branch "${branch}" was not found on ${owner}/${repo}. `
    + 'Check the repository URL, merge base branch, and agent branch on Task Details (Git merge), '
    + 'and confirm your GitHub token can read that repository (private repos often return "not found" without access).'
  );
}

export async function requireBranchHeadSha(
  owner: string,
  repo: string,
  branch: string,
  token: string,
): Promise<string> {
  const sha = await fetchBranchHeadSha(owner, repo, branch, token);
  if (sha) return sha;
  throw new Error(formatBranchLookupError(owner, repo, branch.trim()));
}

/**
 * Resolve current remote tips for merge branches (GitHub API refresh).
 * Battleplan PR merge uses GitHub directly, not a local full-repo clone.
 */
export async function refreshRemoteBranchesForMerge(
  owner: string,
  repo: string,
  branches: string[],
  token: string,
): Promise<Record<string, string>> {
  const tips: Record<string, string> = {};
  for (const branch of [...new Set(branches.map((name) => name.trim()).filter(Boolean))]) {
    tips[branch] = await requireBranchHeadSha(owner, repo, branch, token);
  }
  return tips;
}

/** Refresh PR base (on prRepo) and head (on head repo when forked). */
export async function refreshApproveMergeBranchTips(input: {
  prRepo: RepoSlug;
  headRepo: RepoSlug;
  base: string;
  pullRequestHead: string;
  token: string;
}): Promise<Record<string, string>> {
  const tips: Record<string, string> = {};
  tips[input.base] = await requireBranchHeadSha(
    input.prRepo.owner,
    input.prRepo.repo,
    input.base,
    input.token,
  );
  const { repo: headSlug, branch: headBranch } = parsePullRequestHeadBranch(input.pullRequestHead, input.headRepo);
  if (!headBranch) return tips;
  const headKey = input.pullRequestHead.includes(':') ? input.pullRequestHead : headBranch;
  tips[headKey] = await requireBranchHeadSha(headSlug.owner, headSlug.repo, headBranch, input.token);
  return tips;
}

export async function fetchGithubPullRequest(
  owner: string,
  repo: string,
  number: number,
  token?: string,
): Promise<{ merged: boolean; baseRef: string; title: string; body: string } | null> {
  try {
    const data = await githubJson<{
      merged?: boolean;
      base?: { ref?: string };
      title?: string;
      body?: string | null;
    }>(token, `https://api.github.com/repos/${owner}/${repo}/pulls/${number}`);
    return {
      merged: Boolean(data.merged),
      baseRef: data.base?.ref ?? '',
      title: data.title ?? '',
      body: data.body ?? '',
    };
  } catch {
    return null;
  }
}

export async function listPullCommits(
  owner: string,
  repo: string,
  number: number,
  token: string,
): Promise<GithubCompareCommit[]> {
  const data = await githubJson<Array<{ sha: string; html_url?: string; commit: { message: string } }>>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/pulls/${number}/commits?per_page=100`,
  );
  return data.map((item) => ({
    sha: item.sha,
    html_url: item.html_url,
    message: item.commit.message,
  }));
}

export async function findOpenPullRequest(
  owner: string,
  repo: string,
  headBranch: string,
  baseBranch: string,
  token: string,
): Promise<GithubPullRequestRef | null> {
  const data = await githubJson<Array<{ number: number; html_url: string; head: { ref?: string }; base: { ref?: string }; state?: string }>>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${headBranch}`)}&base=${encodeURIComponent(baseBranch)}&per_page=5`,
  );
  const match = data.find((item) => item.head?.ref === headBranch && item.base?.ref === baseBranch);
  if (!match) return null;
  return { number: match.number, html_url: match.html_url };
}

export async function createPullRequest(input: {
  owner: string;
  repo: string;
  head: string;
  base: string;
  title: string;
  body?: string;
  token: string;
  readiness?: MergeReadinessPolicy;
}): Promise<GithubPullRequestRef> {
  const measured = await measureBranchAhead(input.owner, input.repo, input.base, input.head, input.token);
  let baseTip: string | undefined;
  let headTip: string | undefined;
  try {
    baseTip = (await fetchBranchHeadSha(input.owner, input.repo, input.base, input.token)) ?? undefined;
    const headName = input.head.includes(':') ? input.head.split(':').pop()! : input.head;
    headTip = (await fetchBranchHeadSha(input.owner, input.repo, headName, input.token)) ?? undefined;
  } catch {
    // optional diagnostics
  }
  assertHeadReadyForMerge({
    headLabel: input.head,
    base: input.base,
    owner: input.owner,
    repo: input.repo,
    aheadBy: measured.aheadBy,
    behindBy: measured.behindBy,
    status: measured.status,
    baseTip,
    headTip,
    readiness: input.readiness,
  });
  const existing = await findOpenPullRequest(input.owner, input.repo, input.head, input.base, input.token);
  if (existing) return existing;
  const data = await githubJson<{ number: number; html_url: string }>(
    input.token,
    `https://api.github.com/repos/${input.owner}/${input.repo}/pulls`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        body: input.body ?? '',
        head: input.head,
        base: input.base,
      }),
    },
  );
  return { number: data.number, html_url: data.html_url };
}

export function isGithubMergeConflictError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'GithubMergeConflictError') return true;
  return isGithubMergeConflictMessage(undefined, error.message);
}

function isGithubMergeConflictMessage(status: number | undefined, message: string): boolean {
  const normalized = message.toLowerCase();
  if (!normalized.includes('merge conflict')) return false;
  if (status === 405 || status === 409 || status === 422) return true;
  return normalized.includes('github api 405')
    || normalized.includes('github api 409')
    || normalized.includes('github api 422');
}

export const MERGE_CONFLICT_AGENT_RECOVERY_SENTINEL = 'sent the Cursor agent instructions to merge the base branch';

async function fetchPullMergeableState(
  owner: string,
  repo: string,
  number: number,
  token: string,
): Promise<{ mergeable: boolean | null; mergeable_state?: string }> {
  const data = await githubJson<{ mergeable?: boolean | null; mergeable_state?: string }>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/pulls/${number}`,
  );
  return { mergeable: data.mergeable ?? null, mergeable_state: data.mergeable_state };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Poll until GitHub computes mergeability or timeout. */
export async function waitForPullMergeable(
  owner: string,
  repo: string,
  number: number,
  token: string,
  options?: { attempts?: number; delayMs?: number },
): Promise<{ mergeable: boolean }> {
  const attempts = options?.attempts ?? 12;
  const delayMs = options?.delayMs ?? 500;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const state = await fetchPullMergeableState(owner, repo, number, token);
    if (state.mergeable === true) return { mergeable: true };
    if (state.mergeable === false) {
      const dirty = (state.mergeable_state ?? '').toLowerCase();
      if (dirty === 'dirty' || dirty === 'conflicting' || dirty === 'behind') {
        return { mergeable: false };
      }
    }
    if (attempt < attempts - 1) await sleep(delayMs);
  }
  const finalState = await fetchPullMergeableState(owner, repo, number, token);
  if (finalState.mergeable === true) return { mergeable: true };
  if (finalState.mergeable === false) return { mergeable: false };
  return { mergeable: true };
}

export async function updatePullRequestBranch(
  owner: string,
  repo: string,
  number: number,
  token: string,
): Promise<void> {
  await githubJson(
    token,
    `https://api.github.com/repos/${owner}/${repo}/pulls/${number}/update-branch`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
  );
}

export async function mergePullRequest(
  owner: string,
  repo: string,
  number: number,
  token: string,
): Promise<void> {
  await githubJson(
    token,
    `https://api.github.com/repos/${owner}/${repo}/pulls/${number}/merge`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ merge_method: 'merge' }),
    },
  );
}

export async function mergePullRequestWhenReady(
  owner: string,
  repo: string,
  number: number,
  token: string,
): Promise<void> {
  try {
    await updatePullRequestBranch(owner, repo, number, token);
  } catch {
    // Conflicts or policy may block update-branch; merge attempt still decides.
  }
  const ready = await waitForPullMergeable(owner, repo, number, token);
  if (!ready.mergeable) {
    const error = new Error(
      'Pull request has merge conflicts. Resolve them on GitHub or ask the agent to update the branch.',
    );
    error.name = 'GithubMergeConflictError';
    throw error;
  }
  await mergePullRequest(owner, repo, number, token);
}

export async function createAndMergePullRequest(input: {
  owner: string;
  repo: string;
  head: string;
  base: string;
  title: string;
  body?: string;
  token: string;
  readiness?: MergeReadinessPolicy;
}): Promise<{ pull: GithubPullRequestRef; commits: GithubCompareCommit[] }> {
  const pull = await createPullRequest(input);
  await mergePullRequestWhenReady(input.owner, input.repo, pull.number, input.token);
  const commits = await listPullCommits(input.owner, input.repo, pull.number, input.token);
  return { pull, commits };
}

export function repoSlugFromProject(project: { repo_url?: string }): { owner: string; repo: string } {
  const slug = repoSlugFromRepoUrl(project.repo_url);
  if (!slug) throw new Error('Add a repository URL to the project.');
  return slug;
}

export function repoSlugFromRepoUrl(repoUrl: string | undefined): { owner: string; repo: string } | null {
  const url = repoUrl?.trim();
  if (!url) return null;
  return projectRepoSlug({ repo_url: url } as import('./models').Project);
}

export function repoSlugForTaskMerge(
  project: { repo_url?: string },
  output?: { repo?: string },
): { owner: string; repo: string } {
  const slug = repoSlugFromRepoUrl(output?.repo) ?? repoSlugFromRepoUrl(project.repo_url);
  if (!slug) throw new Error('Add a repository URL on the task output or project before merging.');
  return slug;
}
