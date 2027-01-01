import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import {
  eReviewReplyFooter,
  parsePlanningLifecycleTokens,
  planningReviewBranchName,
  PLANNING_TOKEN_REVIEW_REQUIRED,
} from './planning-option-e';

const cliPath = path.join(process.cwd(), 'battleplan/bin/battleplan-cli.mjs');

describe('planning-option-e (6-T)', () => {
  it('names graph and decisions review branches', () => {
    expect(planningReviewBranchName('cursor/feature', 'graph', 1)).toBe(
      'cursor/feature--bp-graph-review-1',
    );
    expect(planningReviewBranchName('cursor/feature', 'decisions', 2)).toBe(
      'cursor/feature--bp-decisions-review-2',
    );
  });

  it('parses review and refresh tokens', () => {
    const text = [
      PLANNING_TOKEN_REVIEW_REQUIRED,
      'REVIEW_BRANCH: cursor/x--bp-graph-review-1',
      'BATTLEPLAN_BRANCH_REFRESH_REQUIRED',
    ].join('\n');
    const parsed = parsePlanningLifecycleTokens(text);
    expect(parsed.review_required).toBe(true);
    expect(parsed.branch_refresh_required).toBe(true);
    expect(parsed.review_branches[0]).toContain('--bp-graph-review-1');
  });

  it('CLI review-branch matches TS helper', () => {
    const result = spawnSync(process.execPath, [cliPath, 'review-branch', 'cursor/a', 'decisions', '3'], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(planningReviewBranchName('cursor/a', 'decisions', 3));
  });

  it('builds E-review footer', () => {
    const footer = eReviewReplyFooter(['cursor/x--bp-graph-review-1'], 'graph hold');
    expect(footer).toContain(PLANNING_TOKEN_REVIEW_REQUIRED);
    expect(footer).toContain('SUMMARY: graph hold');
  });
});