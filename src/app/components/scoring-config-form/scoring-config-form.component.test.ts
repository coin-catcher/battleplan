import { describe, expect, it } from 'vitest';
import { defaultScoringConfig, validateScoringConfig } from '../../core/scoring-config';

describe('scoring-config-form validation', () => {
  it('blocks invalid gap audit max', () => {
    const config = defaultScoringConfig();
    config.gap_audit.gap_audit_max_new_tasks_per_audit = 0;
    expect(validateScoringConfig(config).length).toBeGreaterThan(0);
  });
});