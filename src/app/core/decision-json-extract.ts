import type { DecisionLedgerEntry } from './decision-ledger';
import { defaultGraphScopeForTask, decisionDedupeKey } from './decision-ledger';
import { parseDecisionLedgerEntry } from './decision-ledger-document';
import type { ProjectTask } from './models';
function extractDecisionFencedBlocks(content: string): string[] {
  const blocks: string[] = [];
  const pattern = /```(?:json|decision)?\s*([\s\S]*?)```/gi;
  let match = pattern.exec(content);
  while (match) {
    const body = match[1]?.trim();
    if (body) blocks.push(body);
    match = pattern.exec(content);
  }
  return blocks;
}

export interface DecisionConflictProposal {
  decision_id: string;
  proposed_option: string;
  reason: string;
}

export function tryParseDecisionBlocksFromAssistant(
  content: string,
  context?: { task: ProjectTask; decided_by?: DecisionLedgerEntry['decided_by']; at?: string },
): DecisionLedgerEntry[] {
  const results: DecisionLedgerEntry[] = [];
  for (const block of extractDecisionFencedBlocks(content)) {
    try {
      const parsed = JSON.parse(block) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const entry = coerceDecisionEntry(item, context);
          if (entry) results.push(entry);
        }
        continue;
      }
      const entry = coerceDecisionEntry(parsed, context);
      if (entry) results.push(entry);
    } catch {
      continue;
    }
  }
  return results;
}

function coerceDecisionEntry(
  parsed: unknown,
  context?: { task: ProjectTask; decided_by?: DecisionLedgerEntry['decided_by']; at?: string },
): DecisionLedgerEntry | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  const wrapped = record['decision'] ?? record;
  let entry = parseDecisionLedgerEntry(wrapped);
  if (!entry && context?.task) {
    const question = typeof record['question'] === 'string' ? record['question'] : '';
    const chosen = typeof record['chosen_option'] === 'string'
      ? record['chosen_option']
      : typeof record['answer'] === 'string'
        ? record['answer']
        : '';
    const id = typeof record['decision_id'] === 'string' ? record['decision_id'] : `dec-${crypto.randomUUID()}`;
    if (question && chosen) {
      entry = {
        decision_id: id,
        question: question.trim(),
        chosen_option: chosen.trim(),
        rationale: typeof record['rationale'] === 'string' ? record['rationale'].trim() : undefined,
        decided_by: context.decided_by ?? 'agent',
        decided_at: context.at ?? new Date().toISOString(),
        source_task_id: context.task.task_id,
        scope: defaultGraphScopeForTask(context.task),
        status: 'active',
      };
    }
  }
  if (!entry) return null;
  return {
    ...entry,
    dedupe_key: entry.dedupe_key ?? decisionDedupeKey(entry.scope, entry.question),
  };
}

export function tryParseDecisionConflictsFromAssistant(content: string): DecisionConflictProposal[] {
  const conflicts: DecisionConflictProposal[] = [];
  for (const block of extractDecisionFencedBlocks(content)) {
    try {
      const parsed = JSON.parse(block) as unknown;
      if (!parsed || typeof parsed !== 'object') continue;
      const record = parsed as Record<string, unknown>;
      if (record['decision_conflict']) {
        const inner = record['decision_conflict'];
        if (inner && typeof inner === 'object') pushConflict(inner as Record<string, unknown>, conflicts);
      } else if (record['decision_id'] && record['proposed_option']) {
        pushConflict(record, conflicts);
      }
    } catch {
      continue;
    }
  }
  return conflicts;
}

function pushConflict(record: Record<string, unknown>, conflicts: DecisionConflictProposal[]): void {
  const decision_id = typeof record['decision_id'] === 'string' ? record['decision_id'].trim() : '';
  const proposed_option = typeof record['proposed_option'] === 'string' ? record['proposed_option'].trim() : '';
  const reason = typeof record['reason'] === 'string' ? record['reason'].trim() : '';
  if (decision_id && proposed_option && reason) {
    conflicts.push({ decision_id, proposed_option, reason });
  }
}