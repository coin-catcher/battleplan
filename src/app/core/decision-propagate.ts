import type { DecisionLedgerEntry } from './decision-ledger';

export const DECISION_LEDGER_AGENT_CONTRACT = [
  'Before asking the human any grilling question, read the **Decisions already made** section below and the task brief context.',
  'If a decision already answers your question, apply it and cite its decision_id — do not re-ask the human.',
  'To challenge an existing decision, emit a fenced `decision_conflict` JSON block with decision_id, proposed_option, and reason — do not duplicate the question in prose.',
].join(' ');

export function formatDecisionsAlreadyMadeBlock(entries: DecisionLedgerEntry[]): string {
  if (entries.length === 0) return '';
  const lines = [
    '## Decisions already made — do not re-ask',
    '',
    'The following decisions are binding for this task. Before asking the human, check this list.',
    'If you need a different answer, emit a `decision_conflict` block — do not repeat the question.',
    '',
  ];
  for (const entry of entries) {
    const scopeLabel = entry.scope.kind === 'graph'
      ? `graph ${entry.scope.graph_id}`
      : entry.scope.kind;
    lines.push(
      `- **${entry.decision_id}** (source ${entry.source_task_id}, ${scopeLabel}): ${entry.chosen_option}`,
      `  Q: ${entry.question}`,
    );
    if (entry.rationale?.trim()) lines.push(`  Rationale: ${entry.rationale.trim()}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}