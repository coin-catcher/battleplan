import { normalizeAgentRunStatus } from './agent-run-completion';
import {
  isSubstantiveAgentResponse,
  isTerminalAgentRunStatus,
  isWorkflowTerminalAgentReply,
  type AgentRunTextSource,
} from './agent-run-response';

export const AUTHORITATIVE_RUN_SETTLE_MS = 3000;

/**
 * DOING→REVIEW may run only when the Cursor run is terminal FINISHED with substantive
 * output. Non-terminal runs never complete from transcript text alone.
 */
export function authoritativeWorkflowMayComplete(
  assistantText: string,
  run?: AgentRunTextSource,
  options?: { agentHasNewerNonTerminalRun?: boolean },
): boolean {
  if (options?.agentHasNewerNonTerminalRun) return false;
  const status = normalizeAgentRunStatus(run?.status);
  if (status !== 'FINISHED') {
    return false;
  }
  return isWorkflowTerminalAgentReply(assistantText, run);
}

/** Terminal agent failure (ERROR / EXPIRED / …) — show error UI, not a successful REVIEW completion. */
export function authoritativeAgentRunFailed(run?: AgentRunTextSource): boolean {
  const status = normalizeAgentRunStatus(run?.status);
  return isTerminalAgentRunStatus(status) && status !== 'FINISHED';
}

export function substantiveTerminalErrorReply(assistantText: string, run?: AgentRunTextSource): boolean {
  if (!authoritativeAgentRunFailed(run)) return false;
  return isSubstantiveAgentResponse(assistantText, run);
}