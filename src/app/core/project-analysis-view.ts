import type {
  GapAuditAmendmentLogEntry,
  GapAuditHistoryEntry,
  PendingStructuralProposal,
} from './orchestration-gap-audit';
import type { Project, ProjectTask } from './models';
import {
  graphGapAuditPartitionLabel,
  summarizeTaskGraphPartitions,
  type TaskGraphPartitionSummary,
} from './task-graphs-document';

export interface ProjectAnalysisHistoryRow {
  audit_id: string;
  at: string;
  graph_key: string;
  graph_label: string;
  trigger_task_ids: string[];
  trigger_titles: string[];
  auto_patch_count: number;
  structural_op_count: number;
  outcome: GapAuditHistoryEntry['outcome'];
  analyze_phase: boolean;
}

export function gapAuditOutcomeLabel(outcome: GapAuditHistoryEntry['outcome'] | undefined): string {
  switch (outcome) {
    case 'in_flight': return 'In flight';
    case 'auto_done': return 'Auto-DONE';
    case 'awaiting_approval': return 'Awaiting approval';
    case 'rejected': return 'Rejected';
    default: return 'Completed';
  }
}

function graphLabel(graphKey: string): string {
  if (graphKey === '__ungrouped__') return 'Ungrouped';
  if (graphKey === 'project') return 'Project';
  return graphKey;
}

export function analysisGraphFilterOptions(project: Project | null | undefined): string[] {
  if (!project) return [];
  const keys = new Set<string>();
  for (const entry of project.gap_audit_history ?? []) {
    if (entry.graph_key?.trim()) keys.add(entry.graph_key.trim());
  }
  for (const key of Object.keys(project.gap_audit_history_by_graph ?? {})) {
    if (key.trim()) keys.add(key.trim());
  }
  return [...keys].sort((a, b) => a.localeCompare(b));
}

export function buildProjectAnalysisHistoryRows(
  project: Project | null | undefined,
  tasks: ProjectTask[],
  graphFilter: string | 'all',
): ProjectAnalysisHistoryRow[] {
  if (!project) return [];
  const byId = new Map(tasks.map((t) => [t.task_id, t]));
  const merged: GapAuditHistoryEntry[] = graphFilter === 'all'
    ? [...(project.gap_audit_history ?? [])]
    : [...(project.gap_audit_history_by_graph?.[graphFilter] ?? [])];
  return [...merged]
    .sort((a, b) => b.at.localeCompare(a.at) || b.audit_id.localeCompare(a.audit_id))
    .map((entry) => {
      const graphKey = entry.graph_key?.trim()
        ?? (graphFilter === 'all' ? 'project' : graphFilter);
      return {
        audit_id: entry.audit_id,
        at: entry.at,
        graph_key: graphKey,
        graph_label: graphLabel(graphKey),
        trigger_task_ids: entry.trigger_task_ids,
        trigger_titles: entry.trigger_task_ids.map((id) => byId.get(id)?.title ?? id),
        auto_patch_count: entry.auto_patch_count,
        structural_op_count: entry.structural_op_count,
        outcome: entry.outcome,
        analyze_phase: entry.analyze_phase === true,
      };
    });
}

export function analysisGraphPartitionRows(
  project: Project,
  tasks: ProjectTask[],
  brainstormRootTaskId?: string,
): TaskGraphPartitionSummary[] {
  return summarizeTaskGraphPartitions(project, tasks, { brainstormRootTaskId });
}

export function partitionLabel(row: TaskGraphPartitionSummary): string {
  return graphGapAuditPartitionLabel(row);
}

export function pendingStructuralForAudit(
  pending: PendingStructuralProposal | null | undefined,
  auditId: string,
): PendingStructuralProposal | null {
  if (!pending || pending.audit_id !== auditId) return null;
  return pending.status === 'pending' ? pending : null;
}

export function amendmentLogEntryForAudit(
  log: GapAuditAmendmentLogEntry[],
  auditId: string,
): GapAuditAmendmentLogEntry | undefined {
  return log.find((row) => row.audit_id === auditId);
}