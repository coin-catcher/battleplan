import type { GraphOrchestrationRunState } from './graph-orchestration';
import { orchestrationScopeForRun } from './graph-orchestration';
import type { ProjectTask } from './models';
import type { TaskGraphEdge, TaskEdgeKind } from './task-graph';
import { edgeBlocksExecution, incomingEdges, taskEdgeKindLabel } from './task-graph';

export type OrchestrationDependencyBlockKind = 'parent_child' | 'ordering' | 'cross_graph';

export interface OrchestrationUnmetDependency {
  edge_id: string;
  edge_kind: TaskEdgeKind;
  edge_kind_label: string;
  from_task_id: string;
  from_title: string;
  from_status: ProjectTask['status'];
  to_task_id: string;
  block_kind: OrchestrationDependencyBlockKind;
  /** User may approve cross-graph prerequisites for this run. */
  needs_approval: boolean;
}

export interface OrchestrationTaskDispatchDiagnostics {
  task_id: string;
  title: string;
  task_status: ProjectTask['status'];
  unmet_dependencies: OrchestrationUnmetDependency[];
  /** Cross-graph deps still blocking until approved. */
  pending_cross_graph_approvals: OrchestrationUnmetDependency[];
}

export function isOrchestrationReturnPathEdge(edge: TaskGraphEdge): boolean {
  return edge.kind === 'cycle';
}

export function isOrchestrationCrossGraphPrerequisite(
  edge: TaskGraphEdge,
  from: ProjectTask,
  to: ProjectTask,
  scope: Set<string>,
  run: GraphOrchestrationRunState,
): boolean {
  if (run.root_task_id && !scope.has(edge.from_task_id)) return true;
  const fromGraph = from.graph_id?.trim();
  const toGraph = to.graph_id?.trim();
  if (fromGraph && toGraph && fromGraph !== toGraph && edge.kind === 'ordering') return true;
  return false;
}

export function orchestrationDependencyBlockKind(
  edge: TaskGraphEdge,
  from: ProjectTask,
  to: ProjectTask,
  scope: Set<string>,
  run: GraphOrchestrationRunState,
): OrchestrationDependencyBlockKind {
  if (isOrchestrationCrossGraphPrerequisite(edge, from, to, scope, run)) return 'cross_graph';
  if (edge.kind === 'tree') return 'parent_child';
  return 'ordering';
}

export function orchestrationExternalPrereqApproved(
  run: GraphOrchestrationRunState,
  fromTaskId: string,
): boolean {
  return (run.approved_external_prereq_ids ?? []).includes(fromTaskId);
}

export function orchestrationUnmetDependencies(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): OrchestrationUnmetDependency[] {
  const scope = orchestrationScopeForRun(run, tasks);
  const byId = new Map(tasks.map((item) => [item.task_id, item]));
  const unmet: OrchestrationUnmetDependency[] = [];

  for (const edge of incomingEdges(task.task_id, edges)) {
    if (run.descendants_only && run.root_task_id
      && edge.kind === 'tree' && edge.from_task_id === run.root_task_id) {
      continue;
    }
    if (isOrchestrationReturnPathEdge(edge)) continue;

    const from = byId.get(edge.from_task_id);
    if (!from) continue;
    if (!edgeBlocksExecution(from, edge)) continue;

    const blockKind = orchestrationDependencyBlockKind(edge, from, task, scope, run);
    const needsApproval = blockKind === 'cross_graph'
      && !orchestrationExternalPrereqApproved(run, from.task_id);

    if (blockKind === 'cross_graph' && orchestrationExternalPrereqApproved(run, from.task_id)) {
      continue;
    }

    unmet.push({
      edge_id: edge.edge_id,
      edge_kind: edge.kind,
      edge_kind_label: taskEdgeKindLabel(edge.kind),
      from_task_id: from.task_id,
      from_title: from.title,
      from_status: from.status,
      to_task_id: task.task_id,
      block_kind: blockKind,
      needs_approval: needsApproval,
    });
  }

  return unmet;
}

export function orchestrationPlanDependenciesSatisfied(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): boolean {
  return orchestrationUnmetDependencies(task, tasks, edges, run).length === 0;
}

export function orchestrationTaskDispatchDiagnostics(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): OrchestrationTaskDispatchDiagnostics {
  const unmet = orchestrationUnmetDependencies(task, tasks, edges, run);
  return {
    task_id: task.task_id,
    title: task.title,
    task_status: task.status,
    unmet_dependencies: unmet,
    pending_cross_graph_approvals: unmet.filter((row) => row.needs_approval),
  };
}

/** Scoped tasks that are not DONE, with dependency blockers for orchestration UX. */
export function orchestrationDispatchDiagnosticsForRun(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): OrchestrationTaskDispatchDiagnostics[] {
  const scope = orchestrationScopeForRun(run, tasks);
  return tasks
    .filter((task) => scope.has(task.task_id) && task.status !== 'DONE' && task.status !== 'ABANDONED')
    .map((task) => orchestrationTaskDispatchDiagnostics(task, tasks, edges, run))
    .filter((row) => row.unmet_dependencies.length > 0);
}

export function formatOrchestrationUnmetDependency(dep: OrchestrationUnmetDependency): string {
  const statusNote = dep.from_status === 'DONE' ? '' : ` (status ${dep.from_status})`;
  const kindNote = dep.block_kind === 'cross_graph'
    ? 'cross-graph — approve or complete upstream'
    : dep.block_kind === 'parent_child'
      ? 'parent/child'
      : 'plan order';
  return `${dep.from_title}${statusNote} via ${dep.edge_kind_label} [${kindNote}]`;
}

export function summarizeOrchestrationDispatchBlockers(
  diagnostics: OrchestrationTaskDispatchDiagnostics[],
): string | undefined {
  if (diagnostics.length === 0) return undefined;
  const lines: string[] = [];
  for (const row of diagnostics.slice(0, 6)) {
    const deps = row.unmet_dependencies.map(formatOrchestrationUnmetDependency).join('; ');
    lines.push(`${row.title}: ${deps}`);
  }
  if (diagnostics.length > 6) {
    lines.push(`…and ${diagnostics.length - 6} more scoped tasks waiting on dependencies.`);
  }
  return lines.join('\n');
}

/** Prefer the in-flight scoped task (REVIEW/DOING) over downstream dependency noise in UI notices. */
export function summarizeOrchestrationWaitingNotice(input: {
  inFlightTasks: Array<{ title: string; status: ProjectTask['status'] }>;
  dependencyDiagnostics: OrchestrationTaskDispatchDiagnostics[];
}): string | undefined {
  if (input.inFlightTasks.length > 0) {
    const primary = input.inFlightTasks[0]!;
    const more = input.inFlightTasks.length > 1
      ? ` (+${input.inFlightTasks.length - 1} more in flight)`
      : '';
    return `${primary.title} is ${primary.status} — finish merge/approve (or Continue graph) before the next task dispatches${more}.`;
  }
  return summarizeOrchestrationDispatchBlockers(input.dependencyDiagnostics);
}