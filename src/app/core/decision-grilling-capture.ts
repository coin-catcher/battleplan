import type { GrillingQuestion } from './agent-interaction-prompt';
import {
  defaultGraphScopeForTask,
  decisionDedupeKey,
  type DecisionLedgerEntry,
} from './decision-ledger';
import type { ProjectTask } from './models';

export function decisionsFromGrillingAnswers(
  task: ProjectTask,
  questions: GrillingQuestion[],
  userMessage: string,
  options?: { decided_at?: string; source_message_id?: string },
): DecisionLedgerEntry[] {
  const at = options?.decided_at ?? new Date().toISOString();
  const scope = defaultGraphScopeForTask(task);
  const lines = userMessage.split('\n').map((line) => line.trim()).filter(Boolean);
  const entries: DecisionLedgerEntry[] = [];

  const acceptAllRecommended = /approved.*recommended/i.test(userMessage) && questions.length > 0;
  questions.forEach((question, index) => {
    let chosen = question.recommendedAnswer?.trim() || '';
    const lineMatch = lines.find((line) => (
      line.startsWith(`Q${index + 1}`) || line.includes(question.title)
    ));
    if (lineMatch) {
      const colon = lineMatch.indexOf(':');
      if (colon >= 0) chosen = lineMatch.slice(colon + 1).trim() || chosen;
    } else if (!acceptAllRecommended && lines.length === 1 && questions.length === 1) {
      chosen = lines[0]!;
    }
    if (!chosen && acceptAllRecommended) {
      chosen = question.recommendedAnswer?.trim() || 'Yes (recommended)';
    }
    if (!chosen) return;
    const questionText = `${question.title}\n${question.body}`.trim();
    const decision_id = question.id.match(/^[a-zA-Z]\d+$/) ? question.id : `dec-${task.task_id}-${question.id}`;
    entries.push({
      decision_id,
      question: questionText,
      chosen_option: chosen,
      decided_by: 'human',
      decided_at: at,
      source_task_id: task.task_id,
      source_message_id: options?.source_message_id,
      scope,
      status: 'active',
      dedupe_key: decisionDedupeKey(scope, questionText),
    });
  });
  return entries;
}