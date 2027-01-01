export interface InteractionPerfEntry {
  action_id: string;
  started_at: number;
  feedback_at?: number;
  duration_ms?: number;
}

export interface BattleplanPerfLog {
  entries: InteractionPerfEntry[];
  max_entries: number;
}

declare global {
  interface Window {
    __BATTLEPLAN_PERF_LOG__?: InteractionTracer;
  }
}

export class InteractionTracer {
  private readonly entries: InteractionPerfEntry[] = [];
  private readonly pending = new Map<string, InteractionPerfEntry>();

  constructor(private readonly maxEntries = 200) {}

  startAction(actionId: string): void {
    const entry: InteractionPerfEntry = { action_id: actionId, started_at: performance.now() };
    this.pending.set(actionId, entry);
  }

  markFeedback(actionId: string): void {
    const entry = this.pending.get(actionId);
    if (!entry) return;
    entry.feedback_at = performance.now();
    entry.duration_ms = Math.round(entry.feedback_at - entry.started_at);
    this.pending.delete(actionId);
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
  }

  exportLog(): BattleplanPerfLog {
    return {
      entries: [...this.entries],
      max_entries: this.maxEntries,
    };
  }

  clear(): void {
    this.entries.length = 0;
    this.pending.clear();
  }
}

export function installInteractionTracer(): InteractionTracer {
  const tracer = new InteractionTracer();
  if (typeof window !== 'undefined') {
    window.__BATTLEPLAN_PERF_LOG__ = tracer;
  }
  return tracer;
}

export function perfOverlayEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('perfOverlay') === '1';
}