import { describe, expect, it } from 'vitest';
import type { Project } from './models';
import { buildProjectAnalysisHistoryRows, gapAuditOutcomeLabel } from './project-analysis-view';

describe('project-analysis-view', () => {
  it('sorts history newest first and labels outcomes', () => {
    const project = {
      project_id: 'p1',
      gap_audit_history: [
        {
          audit_id: 'old',
          at: '2026-01-01T10:00:00.000Z',
          trigger_task_ids: ['a'],
          auto_patch_count: 0,
          structural_op_count: 0,
          outcome: 'auto_done',
        },
        {
          audit_id: 'new',
          at: '2026-01-02T10:00:00.000Z',
          trigger_task_ids: ['b'],
          auto_patch_count: 2,
          structural_op_count: 1,
          outcome: 'awaiting_approval',
          analyze_phase: true,
          graph_key: 'g1',
        },
      ],
    } as Project;
    const rows = buildProjectAnalysisHistoryRows(project, [], 'all');
    expect(rows[0]?.audit_id).toBe('new');
    expect(gapAuditOutcomeLabel(rows[0]?.outcome)).toBe('Awaiting approval');
  });
});