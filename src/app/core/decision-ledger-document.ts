import type { TaskGraphsProjectGit } from './task-graphs-document';
import type { DecisionLedgerEntry } from './decision-ledger';
import { DECISION_DECIDED_BY, DECISION_LEDGER_STATUSES } from './decision-ledger';
import { battleplanProjectDecisionLedgerPath } from './battleplan-storage';

export const DECISION_LEDGER_DOCUMENT_VERSION = 1;
export const DECISION_LEDGER_LOCAL_FILE = 'decision_ledger.json';

export interface DecisionLedgerDocument {
  format_version: number;
  project_id: string;
  updated_at: string;
  git?: Pick<TaskGraphsProjectGit, 'source_branch' | 'repository_url'>;
  entries: DecisionLedgerEntry[];
}

export function battleplanDecisionLedgerGitRelativePath(projectId: string): string {
  return battleplanProjectDecisionLedgerPath(projectId);
}

export function emptyDecisionLedgerDocument(projectId: string, at: string): DecisionLedgerDocument {
  return {
    format_version: DECISION_LEDGER_DOCUMENT_VERSION,
    project_id: projectId,
    updated_at: at,
    entries: [],
  };
}

function parseScope(raw: unknown): DecisionLedgerEntry['scope'] | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const kind = record['kind'];
  if (kind === 'project') return { kind: 'project' };
  if (kind === 'cross_graph') return { kind: 'cross_graph' };
  if (kind === 'graph' && typeof record['graph_id'] === 'string') {
    return { kind: 'graph', graph_id: record['graph_id'].trim() };
  }
  if (kind === 'subtree' && typeof record['root_task_id'] === 'string') {
    return { kind: 'subtree', root_task_id: record['root_task_id'].trim() };
  }
  return null;
}

export function parseDecisionLedgerEntry(raw: unknown): DecisionLedgerEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const decision_id = typeof record['decision_id'] === 'string' ? record['decision_id'].trim() : '';
  const question = typeof record['question'] === 'string' ? record['question'].trim() : '';
  const chosen_option = typeof record['chosen_option'] === 'string' ? record['chosen_option'].trim() : '';
  const source_task_id = typeof record['source_task_id'] === 'string' ? record['source_task_id'].trim() : '';
  const decided_at = typeof record['decided_at'] === 'string' ? record['decided_at'] : '';
  const decided_by = record['decided_by'];
  const status = record['status'];
  const scope = parseScope(record['scope']);
  if (!decision_id || !question || !chosen_option || !source_task_id || !decided_at || !scope) return null;
  if (!DECISION_DECIDED_BY.includes(decided_by as DecisionLedgerEntry['decided_by'])) return null;
  if (!DECISION_LEDGER_STATUSES.includes(status as DecisionLedgerEntry['status'])) return null;
  const stringArray = (value: unknown): string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const items = value.filter((item): item is string => typeof item === 'string').map((s) => s.trim()).filter(Boolean);
    return items.length ? items : undefined;
  };
  return {
    decision_id,
    question,
    chosen_option,
    rationale: typeof record['rationale'] === 'string' ? record['rationale'].trim() : undefined,
    decided_by: decided_by as DecisionLedgerEntry['decided_by'],
    decided_at,
    source_task_id,
    source_message_id: typeof record['source_message_id'] === 'string' ? record['source_message_id'] : undefined,
    source_run_id: typeof record['source_run_id'] === 'string' ? record['source_run_id'] : undefined,
    scope,
    status: status as DecisionLedgerEntry['status'],
    superseded_by: typeof record['superseded_by'] === 'string' ? record['superseded_by'] : undefined,
    supersedes: typeof record['supersedes'] === 'string' ? record['supersedes'] : undefined,
    affects_task_ids: stringArray(record['affects_task_ids']),
    affects_brief_fields: stringArray(record['affects_brief_fields']),
    tags: stringArray(record['tags']),
    dedupe_key: typeof record['dedupe_key'] === 'string' ? record['dedupe_key'] : undefined,
  };
}

export function parseDecisionLedgerDocument(raw: unknown): DecisionLedgerDocument {
  if (!raw || typeof raw !== 'object') throw new Error('decision_ledger.json must be an object.');
  const record = raw as Record<string, unknown>;
  const project_id = typeof record['project_id'] === 'string' ? record['project_id'].trim() : '';
  if (!project_id) throw new Error('decision_ledger.json project_id is required.');
  const entriesRaw = Array.isArray(record['entries']) ? record['entries'] : [];
  const entries = entriesRaw
    .map((item) => parseDecisionLedgerEntry(item))
    .filter((item): item is DecisionLedgerEntry => item !== null);
  return {
    format_version: typeof record['format_version'] === 'number'
      ? record['format_version']
      : DECISION_LEDGER_DOCUMENT_VERSION,
    project_id,
    updated_at: typeof record['updated_at'] === 'string' ? record['updated_at'] : new Date().toISOString(),
    git: record['git'] && typeof record['git'] === 'object'
      ? (record['git'] as DecisionLedgerDocument['git'])
      : undefined,
    entries,
  };
}

export function buildDecisionLedgerDocument(
  projectId: string,
  entries: DecisionLedgerEntry[],
  options?: { updatedAt?: string; git?: DecisionLedgerDocument['git'] },
): DecisionLedgerDocument {
  return {
    format_version: DECISION_LEDGER_DOCUMENT_VERSION,
    project_id: projectId,
    updated_at: options?.updatedAt ?? new Date().toISOString(),
    git: options?.git,
    entries,
  };
}