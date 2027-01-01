import { descendantTaskIds } from './execute-children';
import { collectUpstreamTaskIds } from './input-documents';
import type { ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';

export const DECISION_LEDGER_STATUSES = ['active', 'superseded', 'revoked'] as const;
export type DecisionLedgerEntryStatus = (typeof DECISION_LEDGER_STATUSES)[number];

export const DECISION_DECIDED_BY = ['human', 'agent', 'system'] as const;
export type DecisionDecidedBy = (typeof DECISION_DECIDED_BY)[number];

export type DecisionScope =
  | { kind: 'graph'; graph_id: string }
  | { kind: 'project' }
  | { kind: 'cross_graph' }
  | { kind: 'subtree'; root_task_id: string };

export interface DecisionLedgerEntry {
  decision_id: string;
  question: string;
  chosen_option: string;
  rationale?: string;
  decided_by: DecisionDecidedBy;
  decided_at: string;
  source_task_id: string;
  source_message_id?: string;
  source_run_id?: string;
  scope: DecisionScope;
  status: DecisionLedgerEntryStatus;
  superseded_by?: string;
  supersedes?: string;
  affects_task_ids?: string[];
  affects_brief_fields?: string[];
  tags?: string[];
  dedupe_key?: string;
}

export function normalizeDecisionQuestion(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function decisionDedupeKey(scope: DecisionScope, question: string): string {
  const scopeKey = scope.kind === 'graph'
    ? `graph:${scope.graph_id}`
    : scope.kind === 'subtree'
      ? `subtree:${scope.root_task_id}`
      : scope.kind;
  return `${scopeKey}|${normalizeDecisionQuestion(question)}`;
}

export function defaultGraphScopeForTask(task: ProjectTask): DecisionScope {
  const graphId = task.graph_id?.trim();
  return graphId ? { kind: 'graph', graph_id: graphId } : { kind: 'project' };
}

export function decisionScopeMatchesTask(entry: DecisionLedgerEntry, task: ProjectTask): boolean {
  if (entry.status !== 'active') return false;
  const scope = entry.scope;
  if (scope.kind === 'project' || scope.kind === 'cross_graph') return true;
  if (scope.kind === 'graph') {
    const gid = task.graph_id?.trim();
    return Boolean(gid && gid === scope.graph_id);
  }
  if (scope.kind === 'subtree') {
    return entry.affects_task_ids?.includes(task.task_id) ?? entry.source_task_id === task.task_id;
  }
  return false;
}

export function decisionsForTask(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[] | undefined,
  entries: DecisionLedgerEntry[],
): DecisionLedgerEntry[] {
  const upstream = new Set(collectUpstreamTaskIds(task, tasks, edges));
  const active = entries.filter((entry) => entry.status === 'active');
  const matched = active.filter((entry) => {
    if (entry.affects_task_ids?.includes(task.task_id)) return true;
    if (upstream.has(entry.source_task_id)) return decisionScopeMatchesTask(entry, task);
    if (entry.scope.kind === 'subtree') {
      const members = new Set(descendantTaskIds(entry.scope.root_task_id, tasks));
      members.add(entry.scope.root_task_id);
      if (members.has(task.task_id)) return true;
    }
    if (entry.scope.kind === 'graph' && decisionScopeMatchesTask(entry, task)) {
      return true;
    }
    if (entry.scope.kind === 'project' || entry.scope.kind === 'cross_graph') {
      return true;
    }
    return decisionScopeMatchesTask(entry, task) && (
      upstream.has(entry.source_task_id) || entry.source_task_id === task.task_id
    );
  });
  const byId = new Map<string, DecisionLedgerEntry>();
  for (const entry of matched) {
    byId.set(entry.decision_id, entry);
  }
  return [...byId.values()].sort((a, b) => {
    const projectFirst = (e: DecisionLedgerEntry) => (
      e.scope.kind === 'project' || e.scope.kind === 'cross_graph' ? 0 : 1
    );
    const pf = projectFirst(a) - projectFirst(b);
    if (pf !== 0) return pf;
    return a.decided_at.localeCompare(b.decided_at) || a.decision_id.localeCompare(b.decision_id);
  });
}

export function upsertDecisionEntry(
  entries: DecisionLedgerEntry[],
  incoming: DecisionLedgerEntry,
  options?: { supersedeSameDedupe?: boolean },
): DecisionLedgerEntry[] {
  const dedupe = incoming.dedupe_key ?? decisionDedupeKey(incoming.scope, incoming.question);
  const next = { ...incoming, dedupe_key: dedupe };
  let list = [...entries];
  if (options?.supersedeSameDedupe !== false) {
    list = list.map((entry) => {
      if (entry.status !== 'active') return entry;
      const entryDedupe = entry.dedupe_key ?? decisionDedupeKey(entry.scope, entry.question);
      if (entryDedupe !== dedupe) return entry;
      return {
        ...entry,
        status: 'superseded' as const,
        superseded_by: next.decision_id,
      };
    });
  }
  const index = list.findIndex((e) => e.decision_id === next.decision_id);
  if (index >= 0) list[index] = next;
  else list.push(next);
  return list;
}

export function revokeDecision(entries: DecisionLedgerEntry[], decisionId: string, at: string): DecisionLedgerEntry[] {
  return entries.map((entry) => (
    entry.decision_id === decisionId
      ? { ...entry, status: 'revoked' as const, decided_at: at }
      : entry
  ));
}

export function supersedeDecisionWithEntry(
  entries: DecisionLedgerEntry[],
  targetDecisionId: string,
  replacement: DecisionLedgerEntry,
): DecisionLedgerEntry[] {
  const marked = entries.map((entry) => (
    entry.decision_id === targetDecisionId
      ? { ...entry, status: 'superseded' as const, superseded_by: replacement.decision_id }
      : entry
  ));
  const withLink = { ...replacement, supersedes: targetDecisionId };
  return upsertDecisionEntry(marked, withLink, { supersedeSameDedupe: false });
}