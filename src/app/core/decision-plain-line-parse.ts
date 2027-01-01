import type { DecisionDecidedBy, DecisionLedgerEntry, DecisionScope } from './decision-ledger';
import { decisionDedupeKey, defaultGraphScopeForTask } from './decision-ledger';
import type { ProjectTask } from './models';

export interface PlainLineParseContext {
  task: ProjectTask;
  decided_by?: DecisionDecidedBy;
  at?: string;
  source_message_id?: string;
}

export interface DecisionConfirmRequest {
  rule: string;
  rule_type: string;
  scope: string;
  effective_from?: string;
  effective_until?: string;
}

export interface BattleplanRuleConflictReport {
  review_branch: string;
  conflicts: Array<{ id_a: string; id_b: string; reason: string }>;
}

function parseKeyValueLines(lines: string[], startIndex: number): { fields: Record<string, string>; nextIndex: number } {
  const fields: Record<string, string> = {};
  let index = startIndex;
  for (; index < lines.length; index++) {
    const raw = lines[index] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) break;
    if (/^BATTLEPLAN_[A-Z0-9_]+$/.test(trimmed)) break;
    const colon = raw.indexOf(':');
    if (colon === -1) continue;
    const key = raw.slice(0, colon).trim();
    const value = raw.slice(colon + 1).trim();
    if (key) fields[key] = value;
  }
  return { fields, nextIndex: index };
}

function findTokenBlock(content: string, token: string): Record<string, string> | null {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.trim() !== token) continue;
    return parseKeyValueLines(lines, i + 1).fields;
  }
  return null;
}

function parsePlainScope(raw: string, task: ProjectTask): DecisionScope {
  const value = raw.trim();
  if (value === 'project') return { kind: 'project' };
  if (value === 'cross_graph') return { kind: 'cross_graph' };
  if (value.startsWith('graph:')) return { kind: 'graph', graph_id: value.slice('graph:'.length).trim() };
  if (value.startsWith('subtree:')) return { kind: 'subtree', root_task_id: value.slice('subtree:'.length).trim() };
  if (value.startsWith('task:')) return { kind: 'subtree', root_task_id: value.slice('task:'.length).trim() };
  return defaultGraphScopeForTask(task);
}

function buildDecisionEntry(
  fields: Record<string, string>,
  context: PlainLineParseContext,
): DecisionLedgerEntry | null {
  const question = fields['QUESTION']?.trim() ?? '';
  const chosen = fields['CHOSEN_OPTION']?.trim() ?? '';
  if (!question || !chosen) return null;
  const scopeRaw = fields['SCOPE']?.trim() ?? '';
  const decidedByRaw = fields['DECIDED_BY']?.trim() ?? context.decided_by ?? 'agent';
  const decided_by: DecisionDecidedBy =
    decidedByRaw === 'human' || decidedByRaw === 'system' || decidedByRaw === 'agent' ? decidedByRaw : 'agent';
  const decision_id = fields['DECISION_ID']?.trim() || `dec-${crypto.randomUUID()}`;
  const scope = scopeRaw ? parsePlainScope(scopeRaw, context.task) : defaultGraphScopeForTask(context.task);
  const decided_at = context.at ?? new Date().toISOString();
  const entry: DecisionLedgerEntry = {
    decision_id,
    question,
    chosen_option: chosen,
    rationale: fields['RATIONALE']?.trim() || undefined,
    decided_by,
    decided_at,
    source_task_id: context.task.task_id,
    source_message_id: context.source_message_id,
    scope,
    status: 'active',
    dedupe_key: decisionDedupeKey(scope, question),
  };
  return entry;
}

export function tryParseBattleplanDecisionFromAssistant(
  content: string,
  context: PlainLineParseContext,
): DecisionLedgerEntry[] {
  const fields = findTokenBlock(content, 'BATTLEPLAN_DECISION');
  if (!fields) return [];
  const entry = buildDecisionEntry(fields, context);
  return entry ? [entry] : [];
}

export function tryParseBattleplanDecisionConfirmRequestFromAssistant(content: string): DecisionConfirmRequest | null {
  const fields = findTokenBlock(content, 'BATTLEPLAN_DECISION_CONFIRM_REQUEST');
  if (!fields) return null;
  const rule = fields['RULE']?.trim() ?? '';
  const rule_type = fields['RULE_TYPE']?.trim() ?? '';
  const scope = fields['SCOPE']?.trim() ?? '';
  if (!rule || !rule_type || !scope) return null;
  return {
    rule,
    rule_type,
    scope,
    effective_from: fields['EFFECTIVE_FROM']?.trim() || undefined,
    effective_until: fields['EFFECTIVE_UNTIL']?.trim() || undefined,
  };
}

function parseConflictLine(line: string): { id_a: string; id_b: string; reason: string } | null {
  const body = line.trim();
  const match = /^CONFLICT:\s*(.+?)\s+vs\s+(.+?)\s+[—-]\s+(.+)$/.exec(body);
  if (!match) return null;
  const id_a = match[1].trim();
  const id_b = match[2].trim();
  const reason = match[3].trim();
  if (!id_a || !id_b || !reason) return null;
  return { id_a, id_b, reason };
}

export function tryParseBattleplanRuleConflictFromAssistant(content: string): BattleplanRuleConflictReport | null {
  const lines = content.split(/\r?\n/);
  let review_branch = '';
  const conflicts: Array<{ id_a: string; id_b: string; reason: string }> = [];
  let inBlock = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BATTLEPLAN_RULE_CONFLICT') {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    if (/^BATTLEPLAN_[A-Z0-9_]+$/.test(trimmed)) break;
    if (trimmed.startsWith('REVIEW_BRANCH:')) {
      review_branch = trimmed.slice('REVIEW_BRANCH:'.length).trim();
      continue;
    }
    const conflict = parseConflictLine(trimmed.startsWith('CONFLICT:') ? trimmed : `CONFLICT: ${trimmed}`);
    if (conflict) conflicts.push(conflict);
  }
  if (!review_branch || !conflicts.length) return null;
  return { review_branch, conflicts };
}

/** @deprecated D3 — use {@link tryParseBattleplanDecisionFromAssistant} */
export function tryParseDecisionBlocksFromAssistant(
  content: string,
  context?: PlainLineParseContext,
): DecisionLedgerEntry[] {
  if (!context) return [];
  return tryParseBattleplanDecisionFromAssistant(content, context);
}