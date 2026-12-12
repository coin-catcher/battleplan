import { describe, expect, it } from 'vitest';
import type { ProjectTask } from './models';
import { canShowTaskGraphGapAudit } from './task-generate-eligibility';

const base = (): ProjectTask => ({
  task_id: 't1',
  project_id: 'p1',
  title: 'Root',
  prompt: '',
  dependencies: [],
  status: 'TODO',
  output_type: 'code',
  order: 0,
  created_at: '',
  updated_at: '',
});

describe('canShowTaskGraphGapAudit', () => {
  it('shows for brainstorm node even when output_type is code', () => {
    expect(canShowTaskGraphGapAudit({ ...base(), node_kind: 'brainstorm' })).toBe(true);
  });

  it('hides for execute tasks', () => {
    expect(canShowTaskGraphGapAudit({ ...base(), output_type: 'execute' })).toBe(false);
  });
});