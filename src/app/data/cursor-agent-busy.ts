import type { ChatMessage } from '../core/models';

/**
 * Thrown when Cursor returns 409 agent_busy and a steer retry also failed.
 * LocalEngine normally retries the same prompt with delivery `steer` first.
 */
export class CursorAgentBusyError extends Error {
  readonly agentId: string;
  readonly queuedUserMessage?: ChatMessage;

  constructor(agentId: string, message = 'Cursor agent is busy with another run.', queuedUserMessage?: ChatMessage) {
    super(message);
    this.name = 'CursorAgentBusyError';
    this.agentId = agentId;
    this.queuedUserMessage = queuedUserMessage;
  }
}

export function isCursorAgentBusyError(error: unknown): error is CursorAgentBusyError {
  return error instanceof CursorAgentBusyError;
}

export function isCursorAgentBusyMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('409') || lower.includes('agent_busy') || lower.includes('agent busy');
}