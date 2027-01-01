import { describe, expect, it } from 'vitest';
import { evaluatePlanningImpactGate, impactReviewBranchName } from './planning-impact-analysis';

describe('planning-impact-analysis (Gap 1)', () => {
  it('fires gate on high-scope brief edits', () => {
    const result = evaluatePlanningImpactGate({
      before: 'goal: ship auth',
      after: 'goal: ship auth and Google SSO OAuth database migration for all users in production release',
      mandatory_review: true,
    });
    expect(result.needs_impact_analysis).toBe(true);
    expect(result.deterministic_tier).not.toBe('low');
  });

  it('names E-review sub-branches off working branch', () => {
    expect(impactReviewBranchName('cursor/feature-61b3', 2)).toContain('--bp-planning-review-2');
  });
});