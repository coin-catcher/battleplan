import {
  compareBranches,
  deleteGithubBranch,
  fetchBranchHeadSha,
  isGithubMergeConflictError,
  mergeRemoteBranchIntoBase,
  requireProjectGithubPat,
  repoSlugFromProject,
} from './github-client';
import { currentWorkingBranchProject, sourceBranch } from './git-branch-policy';
import { branchRefreshSteerMessage } from './planning-option-e';
import type { PlanningReviewQueueItem } from './planning-review-queue';
import type { Project } from './models';

export interface PlanningReviewMergeResult {
  merged: boolean;
  stale: boolean;
  conflict: boolean;
  steer_message?: string;
}

function workingBranchForProject(project: Project): string {
  return (currentWorkingBranchProject(project)?.trim() || `cursor/battleplan-${project.project_id}`).replace(/^refs\/heads\//, '');
}

export async function detectPlanningReviewStale(
  project: Project,
  item: PlanningReviewQueueItem,
  token: string,
): Promise<boolean> {
  const slug = repoSlugFromProject(project);
  const working = item.working_branch.trim() || workingBranchForProject(project);
  const review = item.review_branch.trim();
  if (!review) return false;
  const stored = item.base_sha_at_propose?.trim();
  if (!stored) return false;
  const currentWorking = await fetchBranchHeadSha(slug.owner, slug.repo, working, token);
  return Boolean(currentWorking && currentWorking !== stored);
}

export async function mergePlanningReviewBranch(
  project: Project,
  item: PlanningReviewQueueItem,
): Promise<PlanningReviewMergeResult> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  const working = item.working_branch.trim() || workingBranchForProject(project);
  const review = item.review_branch.trim();
  if (!review) throw new Error('Review branch is missing.');

  if (await detectPlanningReviewStale(project, item, token)) {
    return { merged: false, stale: true, conflict: false };
  }

  try {
    await mergeRemoteBranchIntoBase({
      owner: slug.owner,
      repo: slug.repo,
      base: working,
      head: review,
      token,
      commit_message: `Battleplan: merge ${review} into ${working} (E-review approve)\n\nBattleplan-Planning-Merge: review-branch`,
    });
  } catch (error) {
    if (isGithubMergeConflictError(error)) {
      return { merged: false, stale: false, conflict: true };
    }
    throw error;
  }

  return {
    merged: true,
    stale: false,
    conflict: false,
    steer_message: branchRefreshSteerMessage(),
  };
}

export async function compareReviewBranchDiffSummary(
  project: Project,
  reviewBranch: string,
): Promise<{ ahead_by: number; behind_by: number; commits: Array<{ sha: string; message: string }> }> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  const working = workingBranchForProject(project);
  const base = sourceBranch(project) || 'develop';
  const head = reviewBranch.trim();
  const vsWorking = await compareBranches(slug.owner, slug.repo, working, head, token);
  if (vsWorking.ahead_by > 0) {
    return {
      ahead_by: vsWorking.ahead_by,
      behind_by: vsWorking.behind_by,
      commits: vsWorking.commits.slice(0, 20),
    };
  }
  const vsSource = await compareBranches(slug.owner, slug.repo, base, head, token);
  return {
    ahead_by: vsSource.ahead_by,
    behind_by: vsSource.behind_by,
    commits: vsSource.commits.slice(0, 20),
  };
}

export async function deletePlanningReviewBranch(project: Project, reviewBranch: string): Promise<void> {
  const token = requireProjectGithubPat(project);
  const slug = repoSlugFromProject(project);
  await deleteGithubBranch(slug.owner, slug.repo, reviewBranch.trim(), token);
}

export function workingBranchAtQueueTime(project: Project): string {
  return workingBranchForProject(project);
}