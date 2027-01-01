import type { DecisionLedgerEntry } from './decision-ledger';
import { ledgerEntryProvenanceLabel } from './decision-ledger-ui';

export const DECISION_LEDGER_AGENT_CONTRACT = [
  'Before asking the human any grilling question, read the **Decisions already made** section below and the task brief context.',
  'If a decision already answers your question, apply it and cite its decision_id — do not re-ask the human.',
  'To record a binding decision you MUST emit `BATTLEPLAN_DECISION` plain-line tokens (D3); they are ingested into the shared project ledger (`decision_ledger.json`), default scope graph for this task. Do NOT store decisions only in task briefs, task_config, or repo task collateral — the ledger is the single source of truth.',
  'To surface a policy clash emit `BATTLEPLAN_RULE_CONFLICT` with REVIEW_BRANCH and CONFLICT lines.',
].join(' ');

export function formatDecisionsAlreadyMadeBlock(entries: DecisionLedgerEntry[]): string {
  if (entries.length === 0) return '';
  const lines = [
    '## Decisions already made — do not re-ask',
    '',
    'The following decisions are binding for this task. Before asking the human, check this list.',
    'If you need a different answer, emit `BATTLEPLAN_RULE_CONFLICT` — do not repeat the question.',
    '',
  ];
  for (const entry of entries) {
    lines.push(
      `- **${entry.decision_id}** (${ledgerEntryProvenanceLabel(entry)}): ${entry.chosen_option}`,
      `  Q: ${entry.question}`,
    );
    if (entry.rationale?.trim()) lines.push(`  Rationale: ${entry.rationale.trim()}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}