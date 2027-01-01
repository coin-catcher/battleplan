import { describe, expect, it } from 'vitest';
import {
  agentBranchPolicyLines,
  branchNamesFromRun,
  extendedSourceBranchSyncPolicyLines,
  globalAgentSessionPolicyLines,
  mergeConflictRecoveryPrompt,
  pickTaskAgentBranch,
  wrapAgentRunPrompt,
} from './agent-branch';
import type { CursorRun } from '../data/cursor-browser';

describe('branchNamesFromRun', () => {
  it('deduplicates branch names from git metadata', () => {
    const run: CursorRun = {
      id: 'r1',
      agentId: 'a1',
      status: 'FINISHED',
      git: {
        branches: [
          { repoUrl: 'https://github.com/org/repo', branch: 'cursor/a' },
          { repoUrl: 'https://github.com/org/repo', branch: 'cursor/b' },
          { repoUrl: 'https://github.com/org/repo', branch: 'cursor/a' },
        ],
      },
    };
    expect(branchNamesFromRun(run)).toEqual(['cursor/a', 'cursor/b']);
  });
});

describe('pickTaskAgentBranch', () => {
  it('re-checks the preferred branch when cached compare scores are zero', async () => {
    let compareCalls = 0;
    const fetchImpl = async (input: RequestInfo): Promise<Response> => {
      const url = decodeURIComponent(String(input));
      compareCalls += 1;
      if (url.includes('cursor/mindmap-965c')) {
        const ahead = compareCalls === 1 ? 0 : 2;
        return new Response(JSON.stringify({ ahead_by: ahead, commits: ahead ? [{ sha: 'abc', commit: { message: 'x' } }] : [] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };
    const original = globalThis.fetch;
    globalThis.fetch = fetchImpl as typeof fetch;
    try {
      const picked = await pickTaskAgentBranch({
        branchNames: ['cursor/mindmap-965c'],
        preferred: 'cursor/mindmap-965c',
        owner: 'org',
        repo: 'repo',
        base: 'develop',
        token: 'pat',
      });
      expect(picked?.branch).toBe('cursor/mindmap-965c');
      expect(picked?.aheadBy).toBe(2);
      expect(compareCalls).toBeGreaterThanOrEqual(2);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('prefers the branch with commits when a stale branch has none', async () => {
    const fetchImpl = async (input: RequestInfo): Promise<Response> => {
      const url = decodeURIComponent(String(input));
      if (url.includes('cursor/stale')) {
        return new Response(JSON.stringify({ ahead_by: 0, commits: [] }), { status: 200 });
      }
      if (url.includes('cursor/active')) {
        return new Response(JSON.stringify({ ahead_by: 3, commits: [{ sha: 'abc', commit: { message: 'x' } }] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };
    const original = globalThis.fetch;
    globalThis.fetch = fetchImpl as typeof fetch;
    try {
      const picked = await pickTaskAgentBranch({
        branchNames: ['cursor/stale', 'cursor/active'],
        preferred: 'cursor/stale',
        owner: 'org',
        repo: 'repo',
        base: 'develop',
        token: 'pat',
      });
      expect(picked?.branch).toBe('cursor/active');
      expect(picked?.aheadBy).toBe(3);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('agentBranchPolicyLines', () => {
  it('forbids agent-created pull requests', () => {
    const lines = agentBranchPolicyLines({ baseBranch: 'develop', agentBranch: 'cursor/task-1' });
    expect(lines.join('\n')).toContain('Do not create, update, or merge pull requests');
    expect(lines.join('\n')).toContain('cursor/task-1');
  });
});

describe('globalAgentSessionPolicyLines', () => {
  it('requires visual inspection of images in chat replies', () => {
    const text = globalAgentSessionPolicyLines().join('\n');
    expect(text).toContain('visual inspection');
    expect(text.toLowerCase()).toContain('image');
  });

  it('requires build, tests, and coverage before commit', () => {
    const text = globalAgentSessionPolicyLines().join('\n');
    expect(text).toContain('build:electron');
    expect(text).toContain('test:coverage');
    expect(text).toContain('npm run verify');
  });
});

describe('wrapAgentRunPrompt', () => {
  it('prepends git policy and global image policy', () => {
    const wrapped = wrapAgentRunPrompt('Do the task.', { baseBranch: 'develop', agentBranch: 'cursor/x' });
    expect(wrapped).toContain('Git workflow (required)');
    expect(wrapped).toContain('Extended source-branch sync (required)');
    expect(wrapped).toContain('Artifacts and images (required)');
    expect(wrapped.endsWith('Do the task.')).toBe(true);
  });
});

describe('extendedSourceBranchSyncPolicyLines', () => {
  it('mentions score/rules/applicable CLI sync', () => {
    const lines = extendedSourceBranchSyncPolicyLines().join('\n');
    expect(lines).toContain('battleplan-cli.mjs');
    expect(lines).toContain('BATTLEPLAN_BRANCH_REFRESH_REQUIRED');
  });
});

describe('mergeConflictRecoveryPrompt', () => {
  it('instructs the agent to merge develop and resolve conflicts', () => {
    const text = mergeConflictRecoveryPrompt({ baseBranch: 'develop', agentBranch: 'cursor/task-1' });
    expect(text).toContain('merge conflicts');
    expect(text).toContain('develop');
    expect(text).toContain('cursor/task-1');
    expect(text).toContain('summarize which files conflicted');
  });
});
