import { describe, expect, it } from 'vitest';
import { scoreChangeSet } from '../../../packages/battleplan-cli/score-lib.mjs';
import { defaultScoringConfig } from './scoring-config';
import { scorePlanningChange, scorePlanningChangeSet } from './planning-score';

describe('planning-score', () => {
  it('matches CLI score-lib for brief heuristic changes', () => {
    const changes = [
      {
        change_id: 'c1',
        kind: 'brief_field' as const,
        before: 'goal: ship auth',
        after: 'goal: ship auth and Google SSO OAuth database migration for production release',
        mandatory_review: true,
      },
    ];
    const ts = scorePlanningChangeSet(changes, defaultScoringConfig());
    const cli = scoreChangeSet(changes, defaultScoringConfig());
    expect(ts[0].needs_impact_analysis).toBe(cli[0].needs_impact_analysis);
    expect(ts[0].tier).toBe(cli[0].tier);
    expect(ts[0].scorer_version).toBe(cli[0].scorer_version);
  });

  it('flags decision security keywords', () => {
    const result = scorePlanningChange({
      change_id: 'd1',
      kind: 'decision',
      before: 'How do we authenticate?',
      after: 'Use OAuth SSO for all users',
      decision: {
        question: 'How do we authenticate?',
        chosen_option: 'Use OAuth SSO for all users',
        rationale: 'Security binding for production',
      },
    });
    expect(result.fired_signals).toContain('auth_security');
  });
});