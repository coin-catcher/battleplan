import { applicableRulesFromLedger } from './applicable-rules';
import type { DecisionLedgerEntry } from './decision-ledger';
import { decisionDedupeKey, defaultGraphScopeForTask } from './decision-ledger';
import { withheldDecisionIdsFromConflicts } from './decision-conflict-queue';
import type { GrillingQuestion } from './agent-interaction-prompt';
import type { Project } from './models';
import type { ProjectTask } from './models';

/** Ledger rows to show on a task Analyze panel (binding + upcoming, scope via applicable-rules). */
export function ledgerEntriesForTaskAnalyze(
  entries: DecisionLedgerEntry[],
  task: ProjectTask,
  project: Project,
): DecisionLedgerEntry[] {
  const applicable = applicableRulesFromLedger({
    entries,
    task,
    context: {
      project_id: project.project_id,
      graph_id: task.graph_id,
      task_id: task.task_id,
      withheld_decision_ids: withheldDecisionIdsFromConflicts(project.decision_conflicts_pending),
    },
  });
  const combined = [...applicable.binding_rules, ...applicable.upcoming_rules];
  const byId = new Map<string, DecisionLedgerEntry>();
  for (const entry of combined) {
    byId.set(entry.decision_id, entry);
  }
  return [...byId.values()].sort(
    (a, b) => b.decided_at.localeCompare(a.decided_at) || a.decision_id.localeCompare(b.decision_id),
  );
}

export function ledgerEntryProvenanceLabel(
  entry: DecisionLedgerEntry,
  taskTitleById?: ReadonlyMap<string, string> | Record<string, string>,
): string {
  const titleMap = taskTitleById instanceof Map
    ? taskTitleById
    : taskTitleById
      ? new Map(Object.entries(taskTitleById))
      : undefined;
  const fromTask = titleMap?.get(entry.source_task_id) ?? entry.source_task_id;
  switch (entry.scope.kind) {
    case 'graph':
      return `Graph decision · from task ${fromTask}`;
    case 'project':
      return `Project decision · from task ${fromTask}`;
    case 'cross_graph':
      return `Cross-graph decision · from task ${fromTask}`;
    case 'subtree':
      return `Subtree decision · from task ${fromTask}`;
    default:
      return `Decision · from task ${fromTask}`;
  }
}

export function grillingQuestionText(question: GrillingQuestion): string {
  return `${question.title}\n${question.description?.trim() || question.body}`.trim();
}

/** Active ledger row that already answers this grilling question (repeat-grill prevention). */
export function ledgerEntryForGrillingQuestion(
  entries: DecisionLedgerEntry[],
  task: ProjectTask,
  question: GrillingQuestion,
): DecisionLedgerEntry | undefined {
  const scope = defaultGraphScopeForTask(task);
  const dedupe = decisionDedupeKey(scope, grillingQuestionText(question));
  const byDedupe = entries.find((row) => row.status === 'active' && row.dedupe_key === dedupe);
  if (byDedupe) return byDedupe;
  if (question.id.match(/^[a-zA-Z]\d+$/)) {
    return entries.find((row) => row.status === 'active' && row.decision_id === question.id);
  }
  return undefined;
}

export const ANSWERED_FROM_LEDGER_NOTE = 'Answered from ledger — agents should cite this decision_id and not re-ask.';