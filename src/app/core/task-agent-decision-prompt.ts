import type { DecisionLedgerEntry } from './decision-ledger';
import {
  DECISION_LEDGER_AGENT_CONTRACT,
  formatDecisionsAlreadyMadeBlock,
} from './decision-propagate';
import { ledgerEntriesForTaskAnalyze } from './decision-ledger-ui';
import type { Project, ProjectTask } from './models';
import { joinDarSections } from './dar';

/** Applicable shared-ledger rows for any task-scoped agent message (graph + project via applicable-rules). */
export function taskAgentDecisionExtras(
  entries: DecisionLedgerEntry[],
  task: ProjectTask,
  project: Project,
): { block: string; ids: string[]; entries: DecisionLedgerEntry[] } {
  const applicable = ledgerEntriesForTaskAnalyze(entries, task, project);
  return {
    entries: applicable,
    block: formatDecisionsAlreadyMadeBlock(applicable),
    ids: applicable.map((entry) => entry.decision_id),
  };
}

/** Prepend decisions block + agent contract before the user/agent body sent to Cursor. */
export function composeTaskAgentMessageBody(
  body: string,
  extras: { block: string },
  options?: { includeContract?: boolean },
): string {
  const includeContract = options?.includeContract !== false;
  return joinDarSections([
    extras.block,
    includeContract ? DECISION_LEDGER_AGENT_CONTRACT : '',
    body,
  ].filter(Boolean));
}