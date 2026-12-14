import type { ProjectTask } from './models';

export const GRAPH_ORCHESTRATION_TRACE_MAX_ENTRIES = 800;

export type GraphOrchestrationTraceKind =
  | 'enter'
  | 'exit'
  | 'handoff'
  | 'event'
  | 'cursor'
  | 'status'
  | 'error';

export interface GraphOrchestrationTraceEntry {
  at: string;
  kind: GraphOrchestrationTraceKind;
  /** Logical function or subsystem (e.g. advanceGraphOrchestration). */
  fn: string;
  detail?: string;
  task_id?: string;
  orchestration_run_id?: string;
  cursor_agent_id?: string;
  cursor_run_id?: string;
  meta?: Record<string, unknown>;
}

export function truncateTraceText(value: string, max = 240): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}… (${trimmed.length} chars)`;
}

export function summarizeTaskForOrchestrationTrace(task: ProjectTask): Record<string, unknown> {
  return {
    task_id: task.task_id,
    title: task.title,
    status: task.status,
    output_type: task.output_type,
    order: task.order,
    cursor_agent_id: task.cursor_agent_id,
    latest_run_id: task.latest_run_id,
    pending_action: task.pending_action,
    has_brief: Boolean(task.brief),
    initial_prompt_len: (task.initial_prompt ?? '').length,
  };
}

export function formatGraphOrchestrationTrace(entries: GraphOrchestrationTraceEntry[]): string {
  if (entries.length === 0) {
    return '(no task graph orchestration trace entries for this project session)';
  }
  const lines: string[] = [
    'Battleplan Task Graph Orchestration trace',
    `entries: ${entries.length}`,
    '---',
  ];
  for (const entry of entries) {
    const parts = [
      entry.at,
      `[${entry.kind}]`,
      entry.fn,
    ];
    if (entry.orchestration_run_id) parts.push(`orch=${entry.orchestration_run_id}`);
    if (entry.task_id) parts.push(`task=${entry.task_id}`);
    if (entry.cursor_agent_id) parts.push(`agent=${entry.cursor_agent_id}`);
    if (entry.cursor_run_id) parts.push(`run=${entry.cursor_run_id}`);
    if (entry.detail) parts.push(`— ${entry.detail}`);
    let line = parts.join(' ');
    if (entry.meta && Object.keys(entry.meta).length > 0) {
      try {
        line += ` | ${JSON.stringify(entry.meta)}`;
      } catch {
        line += ' | [meta unserializable]';
      }
    }
    lines.push(line);
  }
  return lines.join('\n');
}

export class GraphOrchestrationTraceLog {
  private readonly byProject = new Map<string, GraphOrchestrationTraceEntry[]>();

  append(
    projectId: string,
    partial: Omit<GraphOrchestrationTraceEntry, 'at'> & { at?: string },
    now: () => string,
  ): GraphOrchestrationTraceEntry {
    const entry: GraphOrchestrationTraceEntry = {
      at: partial.at ?? now(),
      kind: partial.kind,
      fn: partial.fn,
      detail: partial.detail,
      task_id: partial.task_id,
      orchestration_run_id: partial.orchestration_run_id,
      cursor_agent_id: partial.cursor_agent_id,
      cursor_run_id: partial.cursor_run_id,
      meta: partial.meta,
    };
    const list = this.byProject.get(projectId) ?? [];
    list.push(entry);
    while (list.length > GRAPH_ORCHESTRATION_TRACE_MAX_ENTRIES) list.shift();
    this.byProject.set(projectId, list);
    return entry;
  }

  list(projectId: string): GraphOrchestrationTraceEntry[] {
    return [...(this.byProject.get(projectId) ?? [])];
  }

  clear(projectId: string): void {
    this.byProject.delete(projectId);
  }

  format(projectId: string): string {
    return formatGraphOrchestrationTrace(this.list(projectId));
  }
}

/** Shared in-memory trace for the desktop LocalEngine process. */
export const graphOrchestrationTraceLog = new GraphOrchestrationTraceLog();