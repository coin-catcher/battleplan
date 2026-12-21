import { describe, expect, it, vi } from 'vitest';
import { BRANCH_SYNC_AGENT_SENTINEL, BranchNotSyncedError } from './github-client';
import {
  ensureSourceMergedIntoWorkingForApprove,
  preflightWorkingBranchForApprove,
} from './merge-preflight';

describe('ensureSourceMergedIntoWorkingForApprove', () => {
  it('POSTs merges when working is behind source', async () => {
    const merges: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 0, behind_by: 8, status: 'behind' }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        merges.push('ok');
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    }));
    const result = await ensureSourceMergedIntoWorkingForApprove({
      owner: 'org',
      repo: 'repo',
      working: 'cursor/work',
      source: 'develop',
      token: 't',
    });
    expect(result).toBe('synced');
    expect(merges.length).toBe(1);
    vi.unstubAllGlobals();
  });
});

describe('preflightWorkingBranchForApprove', () => {
  it('dispatches agent when ahead 0 and behind 8 (row C)', async () => {
    let compareCalls = 0;
    let onBehindCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/')) {
        compareCalls += 1;
        if (compareCalls === 1) {
          return new Response(JSON.stringify({ ahead_by: 0, behind_by: 8, status: 'behind' }), { status: 200 });
        }
        return new Response(JSON.stringify({ ahead_by: 0, behind_by: 8, status: 'behind' }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ message: 'Conflicts' }), { status: 409 });
      }
      return new Response('{}', { status: 404 });
    }));
    try {
      await preflightWorkingBranchForApprove({
        owner: 'coin-catcher',
        repo: 'battleplan',
        base: 'develop',
        head: 'cursor/mindmap-task-interactions-3ef6',
        headLabel: 'cursor/mindmap-task-interactions-3ef6',
        token: 't',
        onBehind: async () => {
          onBehindCalls += 1;
        },
      });
      expect.fail('expected preflight to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(BranchNotSyncedError);
      expect(String(error)).toContain(BRANCH_SYNC_AGENT_SENTINEL);
    }
    expect(onBehindCalls).toBe(1);
    vi.unstubAllGlobals();
  });

  it('allows merge when ahead > 0 and behind 0 (row A)', async () => {
    vi.stubGlobal('fetch', vi.fn(async (target: string) => {
      if (target.includes('/compare/')) {
        return new Response(JSON.stringify({ ahead_by: 2, behind_by: 0, status: 'ahead' }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }));
    await expect(preflightWorkingBranchForApprove({
      owner: 'org',
      repo: 'repo',
      base: 'develop',
      head: 'cursor/work',
      headLabel: 'cursor/work',
      token: 't',
      onBehind: async () => undefined,
    })).resolves.toBe('ready');
    vi.unstubAllGlobals();
  });

  it('pre-syncs on GitHub when behind then allows approve (row B)', async () => {
    let compareCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (target: string, init?: RequestInit) => {
      if (target.includes('/compare/')) {
        compareCalls += 1;
        if (compareCalls === 1) {
          return new Response(JSON.stringify({ ahead_by: 1, behind_by: 3, status: 'diverged' }), { status: 200 });
        }
        return new Response(JSON.stringify({ ahead_by: 2, behind_by: 0, status: 'ahead' }), { status: 200 });
      }
      if (target.endsWith('/merges') && init?.method === 'POST') {
        return new Response(JSON.stringify({ merged: true }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    }));
    await expect(preflightWorkingBranchForApprove({
      owner: 'org',
      repo: 'repo',
      base: 'develop',
      head: 'cursor/work',
      headLabel: 'cursor/work',
      token: 't',
      onBehind: async () => undefined,
    })).resolves.toBe('ready');
    expect(compareCalls).toBeGreaterThanOrEqual(2);
    vi.unstubAllGlobals();
  });
});