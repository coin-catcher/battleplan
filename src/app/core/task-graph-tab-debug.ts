import type { Project, ProjectTask } from './models';
import { normalParentIds, pickPrimaryParentId, rootTaskIds } from './dependencies';
import {
  canonicalTaskGraphEdges,
  incomingEdges,
  rebuildGraphEdgesFromLegacy,
  type TaskGraphEdge,
} from './task-graph';

export const GRAPH_TAB_LOG_PREFIX = '[battleplan:graph-tab]';

export type GraphTabTraceLayer = 'ui' | 'store' | 'engine';

function shortId(id: string | undefined): string {
  if (!id) return '';
  return id.length <= 10 ? id : `${id.slice(0, 8)}…`;
}

export function summarizeTaskGraphEdges(edges: TaskGraphEdge[]): {
  total: number;
  tree: number;
  ordering: number;
  fork: number;
  join: number;
  cycle: number;
  edge_ids_sample: string[];
} {
  const counts = { tree: 0, ordering: 0, fork: 0, join: 0, cycle: 0 };
  for (const edge of edges) {
    if (edge.kind in counts) {
      counts[edge.kind as keyof typeof counts] += 1;
    }
  }
  return {
    total: edges.length,
    ...counts,
    edge_ids_sample: edges.slice(0, 12).map((edge) => edge.edge_id),
  };
}

export interface TaskGraphDispositionSummary {
  project_id: string;
  stored_edge_summary: ReturnType<typeof summarizeTaskGraphEdges>;
  canonical_edge_summary: ReturnType<typeof summarizeTaskGraphEdges>;
  legacy_edge_summary: ReturnType<typeof summarizeTaskGraphEdges>;
  stored_vs_canonical_same: boolean;
  legacy_vs_canonical_same: boolean;
  task_count: number;
  root_task_ids: string[];
  graph_recovery_active: boolean;
  graph_recovery_mode?: string;
  graph_recovery_confirmed_edges?: number;
  task_graph_validation_issue?: string;
  task_graph_allow_accidental_cycles?: boolean;
  task_graphs_format_version?: number;
  focus_task_id?: string;
  focus?: {
    is_project_root: boolean;
    legacy_primary_parent_id: string | null;
    graph_tree_parent_ids: string[];
    dependencies: string[];
    sibling_dependencies: string[];
    legacy_parent_ids: string[];
  };
  hierarchy_mismatches: Array<{
    task_id: string;
    legacy_parents: string[];
    graph_tree_parents: string[];
  }>;
}

export function summarizeTaskGraphDisposition(
  project: Project | null,
  tasks: ProjectTask[],
  options?: { focusTaskId?: string },
): TaskGraphDispositionSummary {
  const stored = project?.task_graph_edges ?? [];
  const canonical = canonicalTaskGraphEdges(project, tasks);
  const legacy = rebuildGraphEdgesFromLegacy(tasks);
  const storedKey = JSON.stringify(stored.map((edge) => edge.edge_id).sort());
  const canonicalKey = JSON.stringify(canonical.map((edge) => edge.edge_id).sort());
  const legacyKey = JSON.stringify(legacy.map((edge) => edge.edge_id).sort());
  const roots = new Set(rootTaskIds(tasks));
  const hierarchy_mismatches: TaskGraphDispositionSummary['hierarchy_mismatches'] = [];
  for (const task of tasks) {
    const graphParents = incomingEdges(task.task_id, canonical)
      .filter((edge) => edge.kind === 'tree')
      .map((edge) => edge.from_task_id);
    const legacyParents = normalParentIds(task.task_id, tasks);
    const graphSet = [...new Set(graphParents)].sort().join('|');
    const legacySet = [...new Set(legacyParents)].sort().join('|');
    if (graphSet !== legacySet) {
      hierarchy_mismatches.push({
        task_id: task.task_id,
        legacy_parents: legacyParents,
        graph_tree_parents: graphParents,
      });
    }
  }
  const session = project?.graph_recovery_session;
  const focusTaskId = options?.focusTaskId;
  let focus: TaskGraphDispositionSummary['focus'];
  if (focusTaskId) {
    const task = tasks.find((row) => row.task_id === focusTaskId);
    if (task) {
      focus = {
        is_project_root: roots.has(focusTaskId),
        legacy_primary_parent_id: pickPrimaryParentId(focusTaskId, tasks),
        graph_tree_parent_ids: incomingEdges(focusTaskId, canonical)
          .filter((edge) => edge.kind === 'tree')
          .map((edge) => edge.from_task_id),
        dependencies: [...task.dependencies],
        sibling_dependencies: [...(task.sibling_dependencies ?? [])],
        legacy_parent_ids: normalParentIds(focusTaskId, tasks),
      };
    }
  }
  return {
    project_id: project?.project_id ?? '',
    stored_edge_summary: summarizeTaskGraphEdges(stored),
    canonical_edge_summary: summarizeTaskGraphEdges(canonical),
    legacy_edge_summary: summarizeTaskGraphEdges(legacy),
    stored_vs_canonical_same: storedKey === canonicalKey,
    legacy_vs_canonical_same: legacyKey === canonicalKey,
    task_count: tasks.length,
    root_task_ids: [...roots],
    graph_recovery_active: Boolean(session?.active),
    graph_recovery_mode: session?.mode,
    graph_recovery_confirmed_edges: session?.confirmed_edges?.length,
    task_graph_validation_issue: project?.task_graph_validation_issue,
    task_graph_allow_accidental_cycles: project?.task_graph_allow_accidental_cycles,
    task_graphs_format_version: project?.task_graphs_format_version,
    focus_task_id: focusTaskId,
    focus,
    hierarchy_mismatches: hierarchy_mismatches.slice(0, 20),
  };
}

/** Structured Graph tab trace written to the browser / Electron console. */
export function logGraphTabTrace(
  layer: GraphTabTraceLayer,
  step: string,
  detail: Record<string, unknown> = {},
): void {
  const stamp = new Date().toISOString();
  const payload = { layer, step, at: stamp, ...detail };
  console.log(GRAPH_TAB_LOG_PREFIX, payload);
}

export function logGraphTabDisposition(
  layer: GraphTabTraceLayer,
  step: string,
  project: Project | null,
  tasks: ProjectTask[],
  focusTaskId?: string,
  extra: Record<string, unknown> = {},
): void {
  logGraphTabTrace(layer, step, {
    disposition: summarizeTaskGraphDisposition(project, tasks, { focusTaskId }),
    ...extra,
  });
}

export function logGraphTabError(
  layer: GraphTabTraceLayer,
  step: string,
  error: unknown,
  detail: Record<string, unknown> = {},
): void {
  logGraphTabTrace(layer, `${step}:error`, {
    message: error instanceof Error ? error.message : String(error),
    ...detail,
  });
}

export function taskIdRefs(ids: string[]): string[] {
  return ids.map((id) => shortId(id));
}