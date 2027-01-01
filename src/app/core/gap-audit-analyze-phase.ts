import { descendantTaskIds } from './execute-children';
import {
  orchestrationScopeForRun,
  type GraphOrchestrationRunState,
} from './graph-orchestration';
import type { Project, ProjectTask } from './models';
import { resolveGapAuditHostTask } from './gap-audit-host';
import type { TaskGraphEdge } from './task-graph';
import { outgoingEdges } from './task-graph';
import type { AnalyzePhaseGapAuditScopePersisted } from './orchestration-gap-audit';

export interface AnalyzePhaseGapAuditScope {
  host: ProjectTask;
  graphRoot: ProjectTask;
  triggerTaskId: string;
  searchTaskIds: string[];
  amendTaskIds: string[];
  completedTaskIds: string[];
  downstreamOfTriggerIds: Set<string>;
}

export function resolveAnalyzePhaseGapAuditHost(
  project: Project,
  tasks: ProjectTask[],
  run: GraphOrchestrationRunState,
): ProjectTask | null {
  if (run.root_task_id) {
    const root = tasks.find((t) => t.task_id === run.root_task_id);
    if (root) return root;
  }
  return resolveGapAuditHostTask(project, tasks, run);
}

export function downstreamTaskIdsFromTrigger(
  triggerTaskId: string,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope: Set<string>,
): Set<string> {
  const downstream = new Set<string>();
  const queue = [triggerTaskId];
  const visited = new Set<string>([triggerTaskId]);
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const edge of outgoingEdges(id, edges)) {
      if (edge.kind === 'cycle') continue;
      const to = edge.to_task_id;
      if (!scope.has(to) || visited.has(to)) continue;
      visited.add(to);
      downstream.add(to);
      queue.push(to);
    }
  }
  for (const childId of descendantTaskIds(triggerTaskId, tasks)) {
    if (scope.has(childId)) downstream.add(childId);
  }
  return downstream;
}

export function analyzePhaseGraphTaskIds(
  tasks: ProjectTask[],
  run: GraphOrchestrationRunState,
  graphRoot: ProjectTask,
): string[] {
  const scope = orchestrationScopeForRun(run, tasks);
  if (run.root_task_id) {
    const ids = new Set(descendantTaskIds(run.root_task_id, tasks));
    if (!run.descendants_only) ids.add(run.root_task_id);
    return [...ids].filter((id) => scope.has(id));
  }
  const graphKey = graphRoot.graph_id?.trim();
  if (graphKey) {
    return tasks
      .filter((t) => scope.has(t.task_id) && (t.graph_id?.trim() || '') === graphKey)
      .map((t) => t.task_id);
  }
  return tasks.filter((t) => scope.has(t.task_id)).map((t) => t.task_id);
}

export function taskStatusAllowsGapAmend(status: ProjectTask['status']): boolean {
  return status !== 'DONE' && status !== 'ABANDONED';
}

export function buildAnalyzePhaseGapAuditScope(
  project: Project,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
  triggerTaskId: string,
): AnalyzePhaseGapAuditScope | null {
  const host = resolveAnalyzePhaseGapAuditHost(project, tasks, run);
  if (!host) return null;
  const graphRoot = run.root_task_id
    ? tasks.find((t) => t.task_id === run.root_task_id) ?? host
    : host;
  const scopeSet = orchestrationScopeForRun(run, tasks);
  const searchTaskIds = analyzePhaseGraphTaskIds(tasks, run, graphRoot);
  const downstreamOfTriggerIds = downstreamTaskIdsFromTrigger(triggerTaskId, tasks, edges, scopeSet);
  const amendTaskIds: string[] = [];
  const completedTaskIds: string[] = [];
  for (const taskId of searchTaskIds) {
    const task = tasks.find((t) => t.task_id === taskId);
    if (!task) continue;
    if (taskStatusAllowsGapAmend(task.status)) amendTaskIds.push(taskId);
    else completedTaskIds.push(taskId);
  }
  return {
    host,
    graphRoot,
    triggerTaskId,
    searchTaskIds,
    amendTaskIds,
    completedTaskIds,
    downstreamOfTriggerIds,
  };
}

export function persistAnalyzePhaseGapAuditScope(
  scope: AnalyzePhaseGapAuditScope,
): AnalyzePhaseGapAuditScopePersisted {
  return {
    graph_root_task_id: scope.graphRoot.task_id,
    trigger_task_id: scope.triggerTaskId,
    search_task_ids: scope.searchTaskIds,
    amend_task_ids: scope.amendTaskIds,
    completed_task_ids: scope.completedTaskIds,
  };
}

export function formatAnalyzePhaseTaskAuditLine(
  task: ProjectTask,
  options?: { downstreamOfTrigger?: boolean; amendEligible?: boolean },
): string {
  const tags: string[] = [];
  if (options?.downstreamOfTrigger) tags.push('downstream-of-trigger');
  if (options?.amendEligible) tags.push('amend-eligible');
  else if (task.status === 'DONE' || task.status === 'ABANDONED') tags.push('fix-forward-only');
  const tagSuffix = tags.length ? ` · ${tags.join(', ')}` : '';
  return `- ${task.task_id} | ${task.title} | ${task.status} | graph ${task.graph_id?.trim() || '—'}${tagSuffix}`;
}