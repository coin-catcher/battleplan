import type { BrowserWindow } from 'electron';
import {
  agentLivePhaseFromSseEvent,
  parseCursorAgentSseDataLine,
  type AgentLivePhase,
  type CursorAgentSseEvent,
} from '../src/app/core/cursor-agent-sse';

const MAX_CONCURRENT_STREAMS = 8;
const STREAM_OPEN_INTERVAL_MS = 1100;
const RECONNECT_BASE_MS = 2000;
const RECONNECT_MAX_MS = 60_000;
const FALLBACK_POLL_MS = 45_000;

export interface AgentWatchTarget {
  agentId: string;
  taskId: string;
  projectId: string;
}

export interface AgentLivePushPayload {
  agentId: string;
  taskId: string;
  projectId: string;
  phase: AgentLivePhase;
  assistantDelta?: string;
  runStatus?: string;
  at: string;
}

type StreamState = {
  target: AgentWatchTarget;
  apiKey: string;
  aborted: AbortController;
  lastEventId?: string;
  reconnectAttempt: number;
  fallbackTimer?: ReturnType<typeof setInterval>;
  reader?: ReadableStreamDefaultReader<Uint8Array>;
};

export class AgentStatusMonitor {
  private readonly streams = new Map<string, StreamState>();
  private readonly openQueue: Array<{ key: string; state: StreamState }> = [];
  private drainTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly window: () => BrowserWindow | null,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  syncWatches(targets: AgentWatchTarget[], apiKey: string): void {
    const nextKeys = new Set(targets.map((t) => t.agentId));
    for (const [agentId, state] of this.streams) {
      if (!nextKeys.has(agentId)) {
        this.stopStream(agentId, state);
        this.streams.delete(agentId);
      }
    }
    for (const target of targets) {
      if (!target.agentId?.trim()) continue;
      const existing = this.streams.get(target.agentId);
      if (existing) {
        existing.target = target;
        continue;
      }
      const aborted = new AbortController();
      const state: StreamState = {
        target,
        apiKey,
        aborted,
        reconnectAttempt: 0,
      };
      this.streams.set(target.agentId, state);
      this.enqueueOpen(target.agentId, state);
    }
  }

  dispose(): void {
    for (const [agentId, state] of this.streams) {
      this.stopStream(agentId, state);
    }
    this.streams.clear();
    if (this.drainTimer) clearTimeout(this.drainTimer);
  }

  private enqueueOpen(agentId: string, state: StreamState): void {
    this.openQueue.push({ key: agentId, state });
    if (this.drainTimer) return;
    this.drainTimer = setTimeout(() => this.drainOpenQueue(), 0);
  }

  private drainOpenQueue(): void {
    this.drainTimer = undefined;
    while (this.openQueue.length > 0 && this.countLiveStreams() < MAX_CONCURRENT_STREAMS) {
      const next = this.openQueue.shift();
      if (!next) break;
      void this.openPersistentStream(next.key, next.state);
    }
    if (this.openQueue.length > 0) {
      this.drainTimer = setTimeout(() => this.drainOpenQueue(), STREAM_OPEN_INTERVAL_MS);
    }
  }

  private countLiveStreams(): number {
    let n = 0;
    for (const state of this.streams.values()) {
      if (state.reader) n += 1;
    }
    return n;
  }

  private stopStream(agentId: string, state: StreamState): void {
    state.aborted.abort();
    if (state.fallbackTimer) clearInterval(state.fallbackTimer);
    void state.reader?.cancel().catch(() => undefined);
    state.reader = undefined;
  }

  private push(payload: AgentLivePushPayload): void {
    const win = this.window();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('battleplan:agent-live', payload);
  }

  private async openPersistentStream(agentId: string, state: StreamState): Promise<void> {
    if (state.aborted.signal.aborted) return;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${state.apiKey}`,
      Accept: 'text/event-stream',
    };
    if (state.lastEventId) headers['Last-Event-ID'] = state.lastEventId;

    try {
      const response = await this.fetchImpl(
        `https://api.cursor.com/v1/agents/${encodeURIComponent(agentId)}/stream`,
        { headers, signal: state.aborted.signal },
      );
      if (!response.ok || !response.body) {
        throw new Error(`Agent stream HTTP ${response.status}`);
      }
      state.reconnectAttempt = 0;
      this.startFallbackPoll(agentId, state);
      const reader = response.body.getReader();
      state.reader = reader;
      const decoder = new TextDecoder();
      let buffer = '';
      while (!state.aborted.signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let index = buffer.indexOf('\n\n');
        while (index >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          this.consumeSseBlock(agentId, state, block);
          index = buffer.indexOf('\n\n');
        }
      }
    } catch (error) {
      if (state.aborted.signal.aborted) return;
      state.reconnectAttempt += 1;
      const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** (state.reconnectAttempt - 1));
      this.push({
        agentId,
        taskId: state.target.taskId,
        projectId: state.target.projectId,
        phase: 'idle',
        at: new Date().toISOString(),
        runStatus: error instanceof Error ? error.message : String(error),
      });
      setTimeout(() => this.enqueueOpen(agentId, state), delay);
    } finally {
      state.reader = undefined;
    }
  }

  private consumeSseBlock(agentId: string, state: StreamState, block: string): void {
    let eventId: string | undefined;
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('id:')) eventId = line.slice(3).trim();
      if (line.startsWith('data:')) dataLines.push(line);
    }
    if (eventId) state.lastEventId = eventId;
    for (const dataLine of dataLines) {
      const parsed = parseCursorAgentSseDataLine(dataLine);
      if (!parsed) continue;
      this.handleEvent(agentId, state, parsed);
    }
  }

  private handleEvent(agentId: string, state: StreamState, event: CursorAgentSseEvent): void {
    const phase = agentLivePhaseFromSseEvent(event) ?? 'running';
    const assistantDelta = event.kind === 'assistant'
      ? String(event.data['text'] ?? event.data['delta'] ?? '')
      : undefined;
    const runStatus = event.kind === 'status'
      ? String(event.data['status'] ?? '')
      : undefined;
    this.push({
      agentId,
      taskId: state.target.taskId,
      projectId: state.target.projectId,
      phase,
      assistantDelta: assistantDelta || undefined,
      runStatus,
      at: new Date().toISOString(),
    });
  }

  private startFallbackPoll(agentId: string, state: StreamState): void {
    if (state.fallbackTimer) clearInterval(state.fallbackTimer);
    state.fallbackTimer = setInterval(() => {
      this.push({
        agentId,
        taskId: state.target.taskId,
        projectId: state.target.projectId,
        phase: 'running',
        at: new Date().toISOString(),
        runStatus: 'poll-heartbeat',
      });
    }, FALLBACK_POLL_MS);
  }
}