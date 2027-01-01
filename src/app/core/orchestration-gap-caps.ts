import type { GapAuditHistoryEntry } from './orchestration-gap-audit';

export const GAP_AUDIT_HISTORY_PER_GRAPH_CAP = 50;
export const DEFAULT_GAP_AUDIT_MAX_NEW_TASKS_PER_AUDIT = 10;

export function appendGapAuditHistoryForGraph(
  existing: Record<string, GapAuditHistoryEntry[]> | undefined,
  graphKey: string,
  entry: GapAuditHistoryEntry,
  cap = GAP_AUDIT_HISTORY_PER_GRAPH_CAP,
): Record<string, GapAuditHistoryEntry[]> {
  const next = { ...(existing ?? {}) };
  const list = [...(next[graphKey] ?? []), entry];
  next[graphKey] = list.length > cap ? list.slice(-cap) : list;
  return next;
}