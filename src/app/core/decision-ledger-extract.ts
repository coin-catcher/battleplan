import type { DecisionDecidedBy, DecisionLedgerEntry } from './decision-ledger';
import { decisionDedupeKey, defaultGraphScopeForTask } from './decision-ledger';
import type { ChatMessage } from './models';
import type { ProjectTask } from './models';
import { tryParseBattleplanDecisionFromAssistant } from './decision-plain-line-parse';
import { scoreDecisionBlastRadius } from './decision-blast-radius';

const DEFAULT_SCAN_TURNS = 12;

export function extractDecisionsFromTranscript(
  messages: ChatMessage[],
  task: ProjectTask,
  options?: { maxTurns?: number; at?: string },
): DecisionLedgerEntry[] {
  const maxTurns = options?.maxTurns ?? DEFAULT_SCAN_TURNS;
  const assistant = messages.filter((m) => m.role === 'assistant').slice(-maxTurns);
  const results: DecisionLedgerEntry[] = [];
  for (const message of assistant) {
    const parsed = tryParseBattleplanDecisionFromAssistant(message.content, {
      task,
      at: options?.at,
      source_message_id: message.message_id,
    });
    for (const entry of parsed) {
      results.push(applySystemScoring(entry, entry.decided_by));
    }
  }
  return dedupeEntries(results);
}

function applySystemScoring(entry: DecisionLedgerEntry, decidedBy: DecisionDecidedBy): DecisionLedgerEntry {
  if (decidedBy === 'human' || decidedBy === 'agent') return entry;
  const score = scoreDecisionBlastRadius(entry);
  if (score.outcome === 'pending_confirm') {
    return {
      ...entry,
      decided_by: 'system',
      tags: [...(entry.tags ?? []), `blast_radius:${score.tier}`, 'pending_confirm'],
    };
  }
  if (score.outcome === 'active_notice') {
    return {
      ...entry,
      decided_by: 'system',
      tags: [...(entry.tags ?? []), `blast_radius:${score.tier}`, 'notice'],
    };
  }
  return { ...entry, decided_by: 'system' };
}

function dedupeEntries(entries: DecisionLedgerEntry[]): DecisionLedgerEntry[] {
  const byKey = new Map<string, DecisionLedgerEntry>();
  for (const entry of entries) {
    const key = entry.dedupe_key ?? decisionDedupeKey(entry.scope, entry.question);
    byKey.set(key, { ...entry, dedupe_key: key });
  }
  return [...byKey.values()];
}

export function inferDecisionFromGrillingPair(
  assistantContent: string,
  userContent: string,
  task: ProjectTask,
  at: string,
): DecisionLedgerEntry | null {
  const question = assistantContent.trim().split('\n').find((line) => line.includes('?'))?.trim();
  const answer = userContent.trim();
  if (!question || answer.length < 2) return null;
  const scope = defaultGraphScopeForTask(task);
  const entry: DecisionLedgerEntry = {
    decision_id: `dec-${crypto.randomUUID()}`,
    question,
    chosen_option: answer,
    decided_by: 'system',
    decided_at: at,
    source_task_id: task.task_id,
    scope,
    status: 'active',
    dedupe_key: decisionDedupeKey(scope, question),
  };
  return applySystemScoring(entry, 'system');
}