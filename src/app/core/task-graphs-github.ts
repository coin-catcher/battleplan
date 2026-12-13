import { fetchGithubRepositoryFile } from './discovery-git-import';
import { sourceBranch } from './git-branch-policy';
import { requireProjectGithubPat, repoSlugFromProject } from './github-client';
import { battleplanTaskGraphsGitRelativePath } from './task-graphs-document';
import type { Project } from './models';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function githubContentsPath(owner: string, repo: string, filePath: string): string {
  const path = filePath.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
}

async function fetchGithubFileSha(input: {
  token: string;
  owner: string;
  repo: string;
  path: string;
  ref: string;
}): Promise<string | null> {
  const url = `${githubContentsPath(input.owner, input.repo, input.path)}?ref=${encodeURIComponent(input.ref)}`;
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${input.token.trim()}`,
      'User-Agent': 'battleplan-desktop',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) return null;
  const data = await response.json() as { sha?: string };
  return typeof data.sha === 'string' ? data.sha : null;
}

/** Create or update a single file on a branch (GitHub Contents API). */
export async function upsertGithubRepositoryFile(input: {
  token: string;
  owner: string;
  repo: string;
  path: string;
  branch: string;
  message: string;
  contentUtf8: string;
}): Promise<{ commitSha?: string }> {
  const branch = input.branch.trim();
  if (!branch) throw new Error('A git branch is required to commit task graphs.');
  const sha = await fetchGithubFileSha({
    token: input.token,
    owner: input.owner,
    repo: input.repo,
    path: input.path,
    ref: branch,
  });
  const url = githubContentsPath(input.owner, input.repo, input.path);
  const body: Record<string, string> = {
    message: input.message,
    content: utf8ToBase64(input.contentUtf8),
    branch,
  };
  if (sha) body['sha'] = sha;
  const response = await fetch(url, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${input.token.trim()}`,
      'User-Agent': 'battleplan-desktop',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text || response.statusText;
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch {
      // use raw text
    }
    throw new Error(`GitHub commit failed (${response.status}): ${message}`);
  }
  try {
    const parsed = JSON.parse(text) as { commit?: { sha?: string } };
    return { commitSha: parsed.commit?.sha };
  } catch {
    return {};
  }
}

export function resolveProjectSourceBranch(project: Project, fallback = 'develop'): string {
  const resolved = sourceBranch(project);
  return resolved || fallback;
}

export async function pushTaskGraphsDocumentToSourceBranch(
  project: Project,
  contentUtf8: string,
): Promise<{ branch: string; path: string }> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  const branch = resolveProjectSourceBranch(project);
  const path = battleplanTaskGraphsGitRelativePath(project.project_id);
  await upsertGithubRepositoryFile({
    token,
    owner: slug.owner,
    repo: slug.repo,
    path,
    branch,
    message: `Battleplan: update ${path}`,
    contentUtf8,
  });
  return { branch, path };
}

export async function pullTaskGraphsUtf8FromSourceBranch(project: Project): Promise<string | null> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  const branch = resolveProjectSourceBranch(project);
  const path = battleplanTaskGraphsGitRelativePath(project.project_id);
  return fetchGithubRepositoryFile({
    token,
    owner: slug.owner,
    repo: slug.repo,
    path,
    ref: branch,
  });
}