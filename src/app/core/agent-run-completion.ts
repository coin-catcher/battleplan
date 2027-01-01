import {
  isSubstantiveAgentResponse,
  isTerminalAgentRunStatus,
  isWorkflowTerminalAgentReply,
  type AgentRunTextSource,
} from './agent-run-response';
import type { ChatMessage } from './models';

export function normalizeAgentRunStatus(status?: string): string {
  return (status ?? '').trim().toUpperCase();
}

/**
 * Whether this agent turn is complete enough to leave DOING (advance workflow).
 *
 * Authoritative policy (Chris 3:17 PM ET):
 * - **FINISHED** run + substantive terminal reply only.
 * - **Non-terminal** runs never complete from transcript heuristics (avoids premature DOING→REVIEW).
 * - Other terminal statuses use substantive content (error path).
 */
export function agentTurnMayCompleteWorkflow(
  content: string,
  run?: AgentRunTextSource,
): boolean {
  const status = normalizeAgentRunStatus(run?.status);
  const normalizedRun = run ? { ...run, status } : undefined;

  if (status === 'FINISHED') {
    return isWorkflowTerminalAgentReply(content, normalizedRun);
  }
  if (isTerminalAgentRunStatus(status)) {
    return isSubstantiveAgentResponse(content, normalizedRun);
  }
  return false;
}

export function taskTurnAwaitingCompletion(
  messages: ChatMessage[],
  taskId: string,
  latestRunId: string | undefined,
  latestRun?: AgentRunTextSource,
): boolean {
  if (!latestRunId) return false;
  const scoped = messages.filter((message) => message.scope === 'task' && message.task_id === taskId);
  const userSent = scoped.some((message) => message.role === 'user' && message.run_id === latestRunId);
  if (!userSent) return false;
  const assistant = scoped.find((message) => message.role === 'assistant' && message.run_id === latestRunId);
  if (!assistant) return true;
  return !agentTurnMayCompleteWorkflow(assistant.content, latestRun);
}