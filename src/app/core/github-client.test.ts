import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendPendingChangeRows } from './pending-changes';
import {
  BRANCH_SYNC_AGENT_SENTINEL,
  createPullRequest,
  ensureSourceSyncedWithTargetForRelease,
  fetchCommitsAheadOfBase,
  mergeRemoteBranchIntoBase,
  formatBranchNotSyncedError,
  isBranchNotSyncedError,
  isGithubMergeConflictError,
  measureBranchAhead,
  mergePullRequest,
  mergePullRequestWhenReady,
  refreshRemoteBranchesForMerge,
  formatGithubMergeRefsForDiagnostics,
  formatPullRequestHeadRef,
  isGithubNotFoundError,
  repoSlugForTaskMerge,
  resolveApprovePullRequestRepo,
  resolveMergeRepositories,
  resolveTaskMergeBase,
} from './github-client';

describe('appendPendingChangeRows', () => {
  it('merges rows by change_id', () => {
    const current = [{
      change_id: 'a',
      task_id: 't1',
      task_title: 'One',
      summary: 'First',
      merged_to_develop_at: '2026-01-02T00:00:00.000Z',
    }];
    const rows = [{
      change_id: 'b',
      task_id: 't2',
      task_title: 'Two',
      summary: 'Second',
      merged_to_develop_at: '2026-01-03T00:00:00.000Z',
    }];
    const merged = appendPendingChangeRows(current, rows);
    expect(merged.map((item) => item.change_id).sort()).toEqual(['a', 'b']);
  });
});

describe('github-client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a pull request when none is open', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 2, behind_by: 0, commits: [] }), { status: 200 });
      }
      if (url.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (url.includes('/pulls?state=open')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith('/pulls') && !url.includes('commits')) {
        return new Response(JSON.stringify({ number: 7, html_url: 'https://github.com/o/r/pull/7' }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const pull = await createPullRequest({
      owner: 'o',
      repo: 'r',
      head: 'cursor/feature',
      base: 'develop',
      title: 'Feature',
      token: 'ghp_test',
    });
    expect(pull.number).toBe(7);
  });

  it('rejects createPullRequest when head is behind base', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 2, behind_by: 3, status: 'diverged', commits: [] }), {
          status: 200,
        });
      }
      if (url.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(createPullRequest({
      owner: 'o',
      repo: 'r',
      head: 'cursor/feature',
      base: 'develop',
      title: 'Feature',
      token: 'ghp_test',
    })).rejects.toSatisfy((error: unknown) => isBranchNotSyncedError(error));
  });

  it('allows createPullRequest releasePromotion when source is behind target but ahead', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 2, behind_by: 65, status: 'diverged', commits: [] }), {
          status: 200,
        });
      }
      if (url.includes('/branches/')) {
        return new Response(JSON.stringify({ commit: { sha: 'sha' } }), { status: 200 });
      }
      if (url.includes('/pulls?state=open')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith('/pulls') && init?.method === 'POST') {
        return new Response(JSON.stringify({ number: 8, html_url: 'https://github.com/o/r/pull/8' }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const pull = await createPullRequest({
      owner: 'o',
      repo: 'r',
      head: 'develop',
      base: 'main',
      title: 'Release',
      token: 'ghp_test',
      readiness: 'releasePromotion',
    });
    expect(pull.number).toBe(8);
  });

  it('mergeRemoteBranchIntoBase posts merges API', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ merged: true, sha: 'abc' }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await mergeRemoteBranchIntoBase({
      owner: 'o',
      repo: 'r',
      base: 'develop',
      head: 'main',
      token: 'ghp_test',
    });
    expect(fetchMock).toHaveBeenCalled();
    const call = fetchMock.mock.calls.find((row) => String(row[0]).includes('/merges'));
    expect(call?.[1]?.method).toBe('POST');
  });

  it('ensureSourceSyncedWithTargetForRelease merges when source is behind target', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/compare/')) {
        return new Response(JSON.stringify({
          ahead_by: 2,
          behind_by: 65,
          status: 'diverged',
          commits: [],
        }), { status: 200 });
      }
      if (url.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await ensureSourceSyncedWithTargetForRelease({
      owner: 'o',
      repo: 'r',
      source: 'develop',
      target: 'main',
      token: 'ghp_test',
    });
    expect(result).toBe('synced');
  });

  it('formatBranchNotSyncedError uses release context copy', () => {
    const release = formatBranchNotSyncedError({
      headLabel: 'develop',
      base: 'main',
      owner: 'o',
      repo: 'r',
      behindBy: 3,
      context: 'release',
    });
    expect(release).toContain('Release Changes');
    expect(release).not.toContain('Approve and merge');
  });

  it('formatBranchNotSyncedError omits agent sentinel unless dispatched', () => {
    const without = formatBranchNotSyncedError({
      headLabel: 'develop',
      base: 'main',
      owner: 'o',
      repo: 'r',
      behindBy: 3,
    });
    expect(without).not.toContain(BRANCH_SYNC_AGENT_SENTINEL);
    const withAgent = formatBranchNotSyncedError({
      headLabel: 'develop',
      base: 'main',
      owner: 'o',
      repo: 'r',
      behindBy: 3,
      agentDispatched: true,
    });
    expect(withAgent).toContain(BRANCH_SYNC_AGENT_SENTINEL);
  });

  it('update-branch runs before merge when ready', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('/update-branch')) {
        return new Response(JSON.stringify({ message: 'Updating' }), { status: 202 });
      }
      if (url.match(/\/pulls\/7$/)) {
        return new Response(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }), { status: 200 });
      }
      if (url.includes('/merge')) {
        return new Response(JSON.stringify({ merged: true }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    await mergePullRequestWhenReady('o', 'r', 7, 'ghp_test');
    expect(calls.some((line) => line.includes('update-branch'))).toBe(true);
    expect(calls.some((line) => line.includes('/merge'))).toBe(true);
  });

  it('detects merge conflict API failures', () => {
    const error = new Error('GitHub API 405: Pull Request has merge conflicts');
    error.name = 'GithubMergeConflictError';
    expect(isGithubMergeConflictError(error)).toBe(true);
    expect(isGithubMergeConflictError(new Error('GitHub API 404: Not Found'))).toBe(false);
  });

  it('detects GitHub not-found errors and formats merge ref diagnostics', () => {
    expect(isGithubNotFoundError(new Error('GitHub API 404: Not Found'))).toBe(true);
    expect(isGithubNotFoundError(new Error('GitHub API 403: Forbidden'))).toBe(false);
    expect(formatGithubMergeRefsForDiagnostics('o', 'r', 'develop', 'cursor/foo')).toContain('develop');
    expect(formatGithubMergeRefsForDiagnostics('o', 'r', 'develop', 'cursor/foo')).toContain('cursor/foo');
  });

  it('merges an existing pull request', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ merged: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await mergePullRequest('o', 'r', 7, 'ghp_test');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('fetches commits ahead of base on a public repo without auth', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBeNull();
      if (url.includes('/compare/main...develop')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          total_commits: 1,
          commits: [{ sha: 'abc', commit: { message: 'feat: test' } }],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const commits = await fetchCommitsAheadOfBase('o', 'r', 'main', 'develop');
    expect(commits).toHaveLength(1);
  });

  it('counts ahead commits when compare ahead_by is zero but commits are present', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/compare/develop...cursor/fix')) {
        return new Response(JSON.stringify({
          ahead_by: 0,
          total_commits: 2,
          commits: [
            { sha: 'a', commit: { message: 'one' } },
            { sha: 'b', commit: { message: 'two' } },
          ],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const measured = await measureBranchAhead('o', 'r', 'develop', 'cursor/fix', 'ghp_test');
    expect(measured.aheadBy).toBe(2);
  });

  it('refreshes remote branch tips before merge', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/branches/develop')) {
        return new Response(JSON.stringify({ commit: { sha: 'base-sha' } }), { status: 200 });
      }
      if (url.includes('/branches/cursor/fix')) {
        return new Response(JSON.stringify({ commit: { sha: 'head-sha' } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const tips = await refreshRemoteBranchesForMerge('o', 'r', ['develop', 'cursor/fix'], 'ghp_test');
    expect(tips).toEqual({ develop: 'base-sha', 'cursor/fix': 'head-sha' });
  });

  it('prefers the task output repo URL when resolving merge slug', () => {
    const slug = repoSlugForTaskMerge(
      { repo_url: 'https://github.com/org/wrong' },
      { repo: 'https://github.com/org/actual' },
    );
    expect(slug).toEqual({ owner: 'org', repo: 'actual' });
  });

  it('opens approve PRs on the task output repository when set', () => {
    const { prRepo } = resolveApprovePullRequestRepo(
      { repo_url: 'https://github.com/org/wrong' },
      { repo: 'https://github.com/org/actual' },
    );
    expect(prRepo).toEqual({ owner: 'org', repo: 'actual' });
  });

  it('uses task merge base when set on output', () => {
    expect(resolveTaskMergeBase(
      { starting_ref: 'develop' },
      { merge_base_ref: 'switch_to_supabase' },
    )).toBe('switch_to_supabase');
    expect(resolveTaskMergeBase({ starting_ref: 'develop' }, {})).toBe('develop');
  });

  it('compares fork heads on the project repository using owner:branch', () => {
    const { baseRepo, headRepo } = resolveMergeRepositories(
      { repo_url: 'https://github.com/upstream/app' },
      { repo: 'https://github.com/contributor/app' },
    );
    expect(baseRepo).toEqual({ owner: 'upstream', repo: 'app' });
    expect(headRepo).toEqual({ owner: 'contributor', repo: 'app' });
    expect(formatPullRequestHeadRef('cursor/task-1', headRepo, baseRepo)).toBe('contributor:cursor/task-1');
    expect(formatPullRequestHeadRef('cursor/task-1', baseRepo, baseRepo)).toBe('cursor/task-1');
  });

  it('fetches commits ahead of base with GitHub auth', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer ghp_test');
      if (url.includes('/compare/main...develop')) {
        return new Response(JSON.stringify({
          ahead_by: 1,
          total_commits: 1,
          commits: [{
            sha: 'abc',
            commit: { message: 'feat: test' },
          }],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const commits = await fetchCommitsAheadOfBase('o', 'r', 'main', 'develop', 'ghp_test');
    expect(commits).toHaveLength(1);
    expect(commits[0]?.sha).toBe('abc');
  });
});
