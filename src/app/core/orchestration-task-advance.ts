import { agentDeclaresNoHumanReviewNeeded } from './agent-run-response';
import type { ChatMessage } from './models';

/** Best assistant turn to drive orchestration auto-merge for a task. */
export function orchestrationAutoApproveAssistant(
  messages: ChatMessage[],
  taskId: string,
  latestRunId?: string,
): ChatMessage | undefined {
  const scoped = messages.filter(
    (message) => message.scope === 'task'
      && message.task_id === taskId
      && message.role === 'assistant',
  );
  if (latestRunId) {
    const forRun = scoped.find((message) => message.run_id === latestRunId);
    if (forRun && agentDeclaresNoHumanReviewNeeded(forRun.content)) return forRun;
  }
  return [...scoped].reverse().find(
    (message) => agentDeclaresNoHumanReviewNeeded(message.content),
  );
}