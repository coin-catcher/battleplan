import type { ChatMessage } from './models';
import type { ProjectTask } from './models';
import {
  decisionDedupeKey,
  type DecisionLedgerEntry,
} from './decision-ledger';
import { extractDecisionsFromTranscript, inferDecisionFromGrillingPair } from './decision-ledger-extract';

/** Recover decisions that were only left in task chat (no BATTLEPLAN_DECISION yet) and promote to the ledger. */
export function collectPromotableDecisionsFromMessages(
  messages: ChatMessage[],
  task: ProjectTask,
  options?: { at?: string; maxPairScans?: number },
): DecisionLedgerEntry[] {
  const at = options?.at ?? new Date().toISOString();
  const fromTokens = extractDecisionsFromTranscript(messages, task, { at });
  const fromPairs: DecisionLedgerEntry[] = [];
  const maxPairScans = options?.maxPairScans ?? 8;
  const scoped = messages.filter((m) => m.scope === 'task' && m.task_id === task.task_id);
  let pairs = 0;
  for (let i = Math.max(0, scoped.length - maxPairScans * 2); i < scoped.length - 1 && pairs < maxPairScans; i++) {
    const assistant = scoped[i];
    const user = scoped[i + 1];
    if (assistant?.role !== 'assistant' || user?.role !== 'user') continue;
    pairs++;
    const inferred = inferDecisionFromGrillingPair(assistant.content, user.content, task, at);
    if (inferred) fromPairs.push(inferred);
  }
  return dedupePromotedEntries([...fromTokens, ...fromPairs]);
}

export function dedupePromotedEntries(entries: DecisionLedgerEntry[]): DecisionLedgerEntry[] {
  const byKey = new Map<string, DecisionLedgerEntry>();
  for (const entry of entries) {
    const key = entry.dedupe_key ?? decisionDedupeKey(entry.scope, entry.question);
    byKey.set(key, { ...entry, dedupe_key: key });
  }
  return [...byKey.values()];
}

export function filterNewLedgerEntries(
  incoming: DecisionLedgerEntry[],
  existing: DecisionLedgerEntry[],
): DecisionLedgerEntry[] {
  const keys = new Set(
    existing.map((e) => e.dedupe_key ?? decisionDedupeKey(e.scope, e.question)),
  );
  return incoming.filter((e) => {
    const key = e.dedupe_key ?? decisionDedupeKey(e.scope, e.question);
    return !keys.has(key);
  });
}