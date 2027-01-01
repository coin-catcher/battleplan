export type AgentLivePhase = 'idle' | 'running' | 'thinking' | 'tool_call' | 'finished' | 'error';

export type CursorAgentSseEventKind =
  | 'status'
  | 'assistant'
  | 'thinking'
  | 'tool_call'
  | 'heartbeat'
  | 'error'
  | 'unknown';

export interface CursorAgentSseEvent {
  id?: string;
  kind: CursorAgentSseEventKind;
  data: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** Parse one SSE `data:` JSON payload from the persistent agent stream. */
export function parseCursorAgentSseDataLine(line: string): CursorAgentSseEvent | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const json = trimmed.slice(5).trim();
  if (!json || json === '[DONE]') return null;
  try {
    const data = asRecord(JSON.parse(json));
    const type = String(data['type'] ?? data['event'] ?? data['kind'] ?? '').toLowerCase();
    let kind: CursorAgentSseEventKind = 'unknown';
    if (type.includes('status')) kind = 'status';
    else if (type.includes('assistant')) kind = 'assistant';
    else if (type.includes('thinking')) kind = 'thinking';
    else if (type.includes('tool')) kind = 'tool_call';
    else if (type.includes('heartbeat')) kind = 'heartbeat';
    else if (type.includes('error')) kind = 'error';
    return { kind, data };
  } catch {
    return null;
  }
}

export function agentLivePhaseFromSseEvent(event: CursorAgentSseEvent): AgentLivePhase | undefined {
  if (event.kind === 'heartbeat') return undefined;
  if (event.kind === 'thinking') return 'thinking';
  if (event.kind === 'tool_call') return 'tool_call';
  if (event.kind === 'assistant') return 'running';
  if (event.kind === 'error') return 'error';
  if (event.kind === 'status') {
    const status = String(event.data['status'] ?? event.data['agentStatus'] ?? '').toUpperCase();
    if (status === 'FINISHED') return 'finished';
    if (status === 'ERROR' || status === 'FAILED' || status === 'EXPIRED') return 'error';
    if (status === 'RUNNING' || status === 'CREATING') return 'running';
  }
  return undefined;
}