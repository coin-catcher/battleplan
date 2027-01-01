import { upsertGithubRepositoryFile } from './task-graphs-github';
import { requireProjectGithubPat, repoSlugFromProject } from './github-client';
import { resolveProjectSourceBranch } from './task-graphs-github';
import type { Project } from './models';

export interface PlanningPushInput {
  decisionLedgerUtf8?: string;
  taskGraphsUtf8?: string;
  versionLineUtf8?: string;
  scoringConfigUtf8?: string;
}

async function pushWithRetry(fn: () => Promise<unknown>, retries = 3): Promise<void> {
  let delay = 400;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await fn();
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('409') || attempt === retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

export async function pushPlanningFilesToBranch(
  project: Project,
  branch: string,
  files: PlanningPushInput,
  message: string,
  trailers?: string[],
): Promise<{ paths: string[] }> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  const resolvedBranch = branch.trim() || resolveProjectSourceBranch(project);
  const trailerSuffix = trailers?.length ? `\n\n${trailers.join('\n')}` : '';
  const paths: string[] = [];

  const pushOne = async (path: string, contentUtf8: string, label: string): Promise<void> => {
    await pushWithRetry(async () => {
      await upsertGithubRepositoryFile({
        token,
        owner: slug.owner,
        repo: slug.repo,
        path,
        branch: resolvedBranch,
        message: `${message} (${label})${trailerSuffix}`,
        contentUtf8,
      });
    });
    paths.push(path);
  };

  if (files.decisionLedgerUtf8) {
    const path = `battleplan/projects/${project.project_id}/decision_ledger.json`;
    await pushOne(path, files.decisionLedgerUtf8, 'decision');
  }
  if (files.taskGraphsUtf8) {
    const path = `battleplan/projects/${project.project_id}/task_graphs.json`;
    await pushOne(path, files.taskGraphsUtf8, 'battleplan');
  }
  if (files.versionLineUtf8) {
    const path = `battleplan/projects/${project.project_id}/version_line.json`;
    await pushOne(path, files.versionLineUtf8, 'version_line');
  }
  if (files.scoringConfigUtf8) {
    const path = `battleplan/projects/${project.project_id}/scoring_config.json`;
    await pushOne(path, files.scoringConfigUtf8, 'battleplan');
  }

  return { paths };
}