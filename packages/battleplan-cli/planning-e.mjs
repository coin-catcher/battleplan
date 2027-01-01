#!/usr/bin/env node
import fs from 'node:fs';

export function planningReviewBranchName(workingBranch, kind, sequence) {
  const base = (String(workingBranch || 'cursor/working').trim() || 'cursor/working').replace(/\/+$/, '');
  const slug = kind === 'decisions' ? 'bp-decisions-review' : 'bp-graph-review';
  const n = Math.max(1, Math.floor(Number(sequence) || 1));
  return `${base}--${slug}-${n}`;
}

export function parsePlanningLifecycleTokens(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim());
  const reviewBranches = [];
  let reviewRequired = false;
  let decisionsUpdated = false;
  let graphUpdated = false;
  let branchRefreshRequired = false;
  for (const line of lines) {
    if (line === 'BATTLEPLAN_REVIEW_REQUIRED') reviewRequired = true;
    if (line === 'BATTLEPLAN_DECISIONS_UPDATED') decisionsUpdated = true;
    if (line === 'BATTLEPLAN_GRAPH_UPDATED') graphUpdated = true;
    if (line === 'BATTLEPLAN_BRANCH_REFRESH_REQUIRED') branchRefreshRequired = true;
    const m = line.match(/^(?:REVIEW_BRANCH|review_branch):\s*(.+)$/i);
    if (m?.[1]) reviewBranches.push(m[1].trim());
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

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'review-branch') {
    const [working, kind, seq] = rest;
    if (!working || !kind) {
      console.error('Usage: battleplan-cli.mjs review-branch <working> <graph|decisions> [n]');
      process.exit(2);
    }
    process.stdout.write(`${planningReviewBranchName(working, kind, seq ?? 1)}\n`);
    return;
  }
  if (cmd === 'parse-tokens') {
    process.stdout.write(`${JSON.stringify(parsePlanningLifecycleTokens(fs.readFileSync(0, 'utf8')), null, 2)}\n`);
    return;
  }
  console.error('Usage: review-branch | parse-tokens');
  process.exit(2);
}

main();