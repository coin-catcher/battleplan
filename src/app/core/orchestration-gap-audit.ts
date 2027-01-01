import { decisionConflictsBlockDispatch } from './decision-conflict-queue';
import type { GraphDeltaProposal } from './graph-delta';
import type { TaskBrief } from './task-brief';
import type { BlastRadiusTier } from './brief-blast-radius';

export const ORCHESTRATION_GAP_AUDIT_TRANSITION_KINDS = [
  'gap_audit_start',
  'gap_audit_complete',
  'gap_audit_apply_structural',
] as const;

export interface OrchestrationGapAuditSettings {
  auto_gap_audit_enabled: boolean;
  auto_gap_audit_cadence_completions: number;
  auto_gap_audit_max_amendments_per_run: number;
  auto_gap_audit_max_runs_per_orchestration: number;
  auto_gap_audit_max_new_tasks_per_audit: number;
  auto_gap_audit_notify: 'notice' | 'silent';
}

export const DEFAULT_ORCHESTRATION_GAP_AUDIT_SETTINGS: OrchestrationGapAuditSettings = {
  auto_gap_audit_enabled: true,
  auto_gap_audit_cadence_completions: 1,
  auto_gap_audit_max_amendments_per_run: 25,
  auto_gap_audit_max_runs_per_orchestration: 200,
  auto_gap_audit_max_new_tasks_per_audit: 10,
  auto_gap_audit_notify: 'notice',
};

export interface GapAuditAmendmentPatchLog {
  task_id: string;
  title: string;
  fields_changed: string[];
  before: TaskBrief;
  after: TaskBrief;
  blast_radius_tier: BlastRadiusTier;
  deterministic_score?: number;
  llm_tier?: BlastRadiusTier;
  dependents_summary?: string;
  rationale?: string;
}

export interface GapAuditAmendmentLogEntry {
  audit_id: string;
  at: string;
  trigger_task_ids: string[];
  proposal_id: string;
  patches: GapAuditAmendmentPatchLog[];
  reverted_at?: string;
  revert_of?: string;
}

export interface PendingStructuralProposal {
  proposal_id: string;
  audit_id: string;
  created_at: string;
  summary_markdown?: string;
  proposal: GraphDeltaProposal;
  status: 'pending' | 'partially_applied' | 'rejected' | 'expired';
}

export interface AnalyzePhaseGapAuditScopePersisted {
  graph_root_task_id: string;
  trigger_task_id: string;
  search_task_ids: string[];
  amend_task_ids: string[];
  completed_task_ids: string[];
}

export interface OrchestrationGapAuditInFlight {
  audit_id: string;
  host_task_id: string;
  started_at: string;
  trigger_task_ids: string[];
  /** Partition key — at most one in-flight audit per graph_key. */
  graph_key?: string;
  /** Set for automatic ANALYZE-phase audits (graph-root scope, tiered critique). */
  analyze_phase?: AnalyzePhaseGapAuditScopePersisted;
}

export interface OrchestrationGapAuditState extends OrchestrationGapAuditSettings {
  completions_since_last_audit: number;
  audits_started: number;
  consecutive_empty_amendments?: number;
  in_flight?: OrchestrationGapAuditInFlight;
  /** One in-flight gap audit per graph partition (serialized per graph). */
  in_flight_by_graph?: Record<string, OrchestrationGapAuditInFlight>;
  /** Per-graph audits waiting while that graph_key already has in_flight. */
  gap_audit_queue?: Array<{ graph_key: string; trigger_task_ids: string[] }>;
  deferred_after_in_flight?: boolean;
  /** Tasks in ANALYZE waiting to run gap audit when `in_flight` or structural queue clears. */
  deferred_analyze_task_ids?: string[];
  pending_structural?: PendingStructuralProposal;
  amendment_log: GapAuditAmendmentLogEntry[];
}

export type GapAuditHistoryOutcome =
  | 'in_flight'
  | 'auto_done'
  | 'awaiting_approval'
  | 'rejected';

export interface GapAuditHistoryEntry {
  audit_id: string;
  at: string;
  trigger_task_ids: string[];
  auto_patch_count: number;
  structural_op_count: number;
  notice?: string;
  /** Set for ANALYZE-phase automatic / on-demand graph audits. */
  analyze_phase?: boolean;
  outcome?: GapAuditHistoryOutcome;
  graph_key?: string;
}

export function defaultOrchestrationGapAuditState(): OrchestrationGapAuditState {
  return {
    ...DEFAULT_ORCHESTRATION_GAP_AUDIT_SETTINGS,
    completions_since_last_audit: 0,
    audits_started: 0,
    amendment_log: [],
  };
}

/** Decision-rule conflicts still halt all orchestration dispatch. */
export function orchestrationGlobalDispatchBlocked(
  project?: import('./models').Project,
): boolean {
  return Boolean(project && decisionConflictsBlockDispatch(project.decision_conflicts_pending));
}

/** @deprecated Use orchestrationGlobalDispatchBlocked + per-task structural checks. */
export function orchestrationGapAuditBlocksDispatch(
  run: import('./graph-orchestration').GraphOrchestrationRunState | undefined,
  project?: import('./models').Project,
): boolean {
  return orchestrationGlobalDispatchBlocked(project);
}

export function gapAuditGraphKeyForHost(host: { graph_id?: string; task_id: string }): string {
  return host.graph_id?.trim() || host.task_id;
}

export function gapAuditInFlightForGraph(
  gap: OrchestrationGapAuditState | undefined,
  graphKey: string,
): OrchestrationGapAuditInFlight | undefined {
  if (!gap) return undefined;
  const keyed = gap.in_flight_by_graph?.[graphKey];
  if (keyed) return keyed;
  if (gap.in_flight?.graph_key === graphKey || (!gap.in_flight?.graph_key && gap.in_flight)) {
    return gap.in_flight;
  }
  return undefined;
}

export function setGapAuditInFlightForGraph(
  gap: OrchestrationGapAuditState,
  graphKey: string,
  entry: OrchestrationGapAuditInFlight,
): OrchestrationGapAuditState {
  const in_flight_by_graph = { ...(gap.in_flight_by_graph ?? {}), [graphKey]: { ...entry, graph_key: graphKey } };
  const first = Object.values(in_flight_by_graph)[0];
  return {
    ...gap,
    in_flight_by_graph,
    in_flight: first,
  };
}

export function clearGapAuditInFlightForGraph(
  gap: OrchestrationGapAuditState,
  graphKey: string,
): OrchestrationGapAuditState {
  const in_flight_by_graph = { ...(gap.in_flight_by_graph ?? {}) };
  delete in_flight_by_graph[graphKey];
  const entries = Object.values(in_flight_by_graph);
  return {
    ...gap,
    in_flight_by_graph: entries.length ? in_flight_by_graph : undefined,
    in_flight: entries[0],
  };
}

const TIER_RANK: Record<BlastRadiusTier, number> = { low: 0, medium: 1, high: 2 };

export function maxBlastRadiusTier(a: BlastRadiusTier, b: BlastRadiusTier): BlastRadiusTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

export function patchGapAuditHistoryOutcome(
  project: import('./models').Project,
  auditId: string,
  outcome: GapAuditHistoryOutcome,
): void {
  const patchList = (entries: GapAuditHistoryEntry[] | undefined): GapAuditHistoryEntry[] =>
    (entries ?? []).map((entry) => (entry.audit_id === auditId ? { ...entry, outcome } : entry));
  project.gap_audit_history = patchList(project.gap_audit_history);
  if (project.gap_audit_history_by_graph) {
    const next: Record<string, GapAuditHistoryEntry[]> = {};
    for (const [key, value] of Object.entries(project.gap_audit_history_by_graph)) {
      next[key] = patchList(value);
    }
    project.gap_audit_history_by_graph = next;
  }
}