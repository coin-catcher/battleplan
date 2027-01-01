export const PLANNING_TOKEN_DECISIONS_UPDATED = 'BATTLEPLAN_DECISIONS_UPDATED';
export const PLANNING_TOKEN_GRAPH_UPDATED = 'BATTLEPLAN_GRAPH_UPDATED';
export const PLANNING_TOKEN_REVIEW_REQUIRED = 'BATTLEPLAN_REVIEW_REQUIRED';
export const PLANNING_TOKEN_BRANCH_REFRESH_REQUIRED = 'BATTLEPLAN_BRANCH_REFRESH_REQUIRED';

export type PlanningReviewBranchKind = 'graph' | 'decisions';

export function planningReviewBranchName(
  workingBranch: string,
  kind: PlanningReviewBranchKind,
  sequence: number,
): string {
  const base = (workingBranch.trim() || 'cursor/working').replace(/\/+$/, '');
  const slug = kind === 'decisions' ? 'bp-decisions-review' : 'bp-graph-review';
  const n = Math.max(1, Math.floor(sequence));
  return `${base}--${slug}-${n}`;
}

export interface ParsedPlanningReviewToken {
  review_required: boolean;
  review_branches: string[];
  decisions_updated: boolean;
  graph_updated: boolean;
  branch_refresh_required: boolean;
}

export function parsePlanningLifecycleTokens(text: string): ParsedPlanningReviewToken {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const reviewBranches: string[] = [];
  let reviewRequired = false;
  let decisionsUpdated = false;
  let graphUpdated = false;
  let branchRefreshRequired = false;
  for (const line of lines) {
    if (line === PLANNING_TOKEN_REVIEW_REQUIRED) reviewRequired = true;
    if (line === PLANNING_TOKEN_DECISIONS_UPDATED) decisionsUpdated = true;
    if (line === PLANNING_TOKEN_GRAPH_UPDATED) graphUpdated = true;
    if (line === PLANNING_TOKEN_BRANCH_REFRESH_REQUIRED) branchRefreshRequired = true;
  }
  const branchLine = /^(?:REVIEW_BRANCH|review_branch):\s*(.+)$/i;
  for (const line of lines) {
    const match = line.match(branchLine);
    if (match?.[1]) reviewBranches.push(match[1].trim());
    if (/--bp-(?:graph|decisions)-review-\d+/.test(line)) reviewBranches.push(line);
  }
  return {
    review_required: reviewRequired,
    review_branches: [...new Set(reviewBranches)],
    decisions_updated: decisionsUpdated,
    graph_updated: graphUpdated,
    branch_refresh_required: branchRefreshRequired,
  };
}

export function branchRefreshSteerMessage(): string {
  return [
    PLANNING_TOKEN_BRANCH_REFRESH_REQUIRED,
    'Merge the project Source branch into your working branch before score/rules/applicable or any planning commit.',
  ].join('\n');
}

export function eReviewReplyFooter(branches: string[], summary?: string): string {
  const lines = [PLANNING_TOKEN_REVIEW_REQUIRED, ...branches.map((b) => `REVIEW_BRANCH: ${b}`)];
  if (summary?.trim()) lines.push(`SUMMARY: ${summary.trim()}`);
  return lines.join('\n');
}