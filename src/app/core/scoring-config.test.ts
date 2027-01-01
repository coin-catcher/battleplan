import { describe, expect, it } from 'vitest';
import {
  defaultScoringConfig,
  mergeScoringConfig,
  parseScoringConfigJson,
  validateScoringConfig,
} from './scoring-config';

describe('scoring-config', () => {
  it('defaults include gap audit cap 10', () => {
    expect(defaultScoringConfig().gap_audit.gap_audit_max_new_tasks_per_audit).toBe(10);
  });

  it('defaults include max parallel orchestration tasks', () => {
    expect(defaultScoringConfig().orchestration.max_parallel_tasks).toBe(5);
  });

  it('rejects lower cutoff >= upper cutoff', () => {
    const base = defaultScoringConfig();
    const bad = mergeScoringConfig(base, {
      brief_blast_radius: { ...base.brief_blast_radius, lower_cutoff: 0.7, upper_cutoff: 0.6 },
    });
    const errors = validateScoringConfig(bad);
    expect(errors.some((e) => e.field.includes('cutoffs'))).toBe(true);
  });

  it('parses stored json', () => {
    const raw = JSON.stringify({ gap_audit: { gap_audit_max_new_tasks_per_audit: 12 } });
    expect(parseScoringConfigJson(raw).gap_audit.gap_audit_max_new_tasks_per_audit).toBe(12);
  });
});