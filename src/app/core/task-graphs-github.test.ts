import { afterEach, describe, expect, it, vi } from 'vitest';
import { upsertGithubRepositoryFile } from './task-graphs-github';

describe('upsertGithubRepositoryFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('PUTs new file when GET returns 404', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Response(JSON.stringify({ commit: { sha: 'abc' } }), { status: 201 });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await upsertGithubRepositoryFile({
      token: 'tok',
      owner: 'o',
      repo: 'r',
      branch: 'develop',
      path: 'battleplan/task_graphs.json',
      message: 'add graphs',
      contentUtf8: '{"version":1}',
    });

    expect(result.commitSha).toBe('abc');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('requires a branch name', async () => {
    await expect(
      upsertGithubRepositoryFile({
        token: 't',
        owner: 'o',
        repo: 'r',
        branch: '  ',
        path: 'a.json',
        message: 'm',
        contentUtf8: '{}',
      }),
    ).rejects.toThrow(/branch/i);
  });
});