import { repoSlugFromProject } from './github-client';
import type { Project } from './models';
import type { DevelopCiAttentionState } from './develop-ci-status';
import { DEFAULT_DEVELOP_CI_WORKFLOW_NAME } from './develop-ci-status';

type WorkflowListItem = { id: number; name: string; path: string };

type WorkflowRun = {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
};

async function githubGet<T>(token: string, url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'battleplan-desktop',
    },
  });
  const text = await response.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { message: text };
  }
  if (!response.ok) {
    const message = typeof body === 'object' && body && 'message' in body
      ? String((body as { message?: string }).message)
      : text;
    throw new Error(`GitHub API ${response.status}: ${message}`);
  }
  return body as T;
}

async function resolveDevelopWorkflowId(
  owner: string,
  repo: string,
  token: string,
  workflowName: string,
): Promise<number | null> {
  const data = await githubGet<{ workflows?: WorkflowListItem[] }>(
    token,
    `https://api.github.com/repos/${owner}/${repo}/actions/workflows?per_page=100`,
  );
  const workflows = data.workflows ?? [];
  const exact = workflows.find((row) => row.name === workflowName);
  if (exact?.id) return exact.id;
  const fuzzy = workflows.find((row) => /test.*develop/i.test(row.name) || /test-develop/i.test(row.path));
  return fuzzy?.id ?? null;
}

/** Poll latest workflow run on develop (default branch: project Source). */
export async function fetchDevelopCiAttention(
  project: Project,
  token: string,
  workflowName = DEFAULT_DEVELOP_CI_WORKFLOW_NAME,
): Promise<DevelopCiAttentionState> {
  const slug = repoSlugFromProject(project);
  const checked_at = new Date().toISOString();
  const workflowId = await resolveDevelopWorkflowId(slug.owner, slug.repo, token, workflowName);
  if (!workflowId) {
    return { status: 'unknown', checked_at, workflow_name: workflowName };
  }
  const branch = (project.starting_ref?.trim() || 'develop').replace(/^refs\/heads\//, '');
  const runs = await githubGet<{ workflow_runs?: WorkflowRun[] }>(
    token,
    `https://api.github.com/repos/${slug.owner}/${slug.repo}/actions/workflows/${workflowId}/runs?branch=${encodeURIComponent(branch)}&per_page=1`,
  );
  const run = runs.workflow_runs?.[0];
  if (!run) {
    return { status: 'unknown', checked_at, workflow_name: workflowName };
  }
  const inProgress = run.status === 'queued' || run.status === 'in_progress' || run.status === 'waiting';
  if (inProgress) {
    return {
      status: 'pending',
      checked_at,
      workflow_run_id: run.id,
      workflow_run_url: run.html_url,
      workflow_name: workflowName,
      conclusion: run.conclusion ?? undefined,
    };
  }
  const failed = run.conclusion === 'failure' || run.conclusion === 'cancelled' || run.conclusion === 'timed_out';
  return {
    status: failed ? 'red' : 'green',
    checked_at,
    workflow_run_id: run.id,
    workflow_run_url: run.html_url,
    workflow_name: workflowName,
    conclusion: run.conclusion ?? undefined,
  };
}