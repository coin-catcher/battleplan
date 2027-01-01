import type { Project, ProjectTask } from './models';
import { canShowTaskGraphGapAudit } from './task-generate-eligibility';
import { orchestrationScopeForRun, type GraphOrchestrationRunState } from './graph-orchestration';
import {
  collectSubtreeTaskIds,
  isGapAuditPartitionSelectable,
  summarizeTaskGraphPartitions,
  type TaskGraphPartitionSummary,
} from './task-graphs-document';

export function resolveGapAuditHostTask(
  project: Project,
  tasks: ProjectTask[],
  run: GraphOrchestrationRunState,
): ProjectTask | null {
  if (run.root_task_id) {
    const root = tasks.find((t) => t.task_id === run.root_task_id);
    if (root && canShowTaskGraphGapAudit(root)) return root;
  }
  const brainstorm = tasks.find((t) => t.node_kind === 'brainstorm');
  if (brainstorm && canShowTaskGraphGapAudit(brainstorm)) return brainstorm;
  const discovery = tasks.find((t) => canShowTaskGraphGapAudit(t));
  if (discovery) return discovery;
  return null;
}

function partitionIntersectsScope(
  row: TaskGraphPartitionSummary,
  tasks: ProjectTask[],
  scope: Set<string>,
): boolean {
  if (row.graph_id === '__full_graph__') return true;
  if (row.derived_from_child_root && row.root_task_id) {
    return [...collectSubtreeTaskIds(row.root_task_id, tasks)].some((id) => scope.has(id));
  }
  const graphKey = row.graph_id === '__ungrouped__' ? '' : row.graph_id;
  return tasks.some((task) => {
    const gid = task.graph_id?.trim() || '__ungrouped__';
    const matches = graphKey ? gid === graphKey : gid === '__ungrouped__';
    return matches && scope.has(task.task_id);
  });
}

export function gapAuditPartitionsForOrchestration(
  project: Project,
  tasks: ProjectTask[],
  run: GraphOrchestrationRunState,
  host: ProjectTask,
): { searchGraphIds: string[]; amendGraphIds: string[] } {
  const scope = orchestrationScopeForRun(run, tasks);
  const partitions = summarizeTaskGraphPartitions(project, tasks, { brainstormRootTaskId: host.task_id });
  const selectable = partitions.filter((row) => isGapAuditPartitionSelectable(row.graph_id));
  const inScope = selectable.filter((row) => partitionIntersectsScope(row, tasks, scope));
  const searchGraphIds = inScope.map((row) => row.graph_id);
  let amendGraphIds = inScope
    .filter((row) => row.done_count < row.task_count)
    .map((row) => row.graph_id);
  if (searchGraphIds.length === 0) {
    return { searchGraphIds: ['__full_graph__'], amendGraphIds: ['__full_graph__'] };
  }
  if (amendGraphIds.length === 0) amendGraphIds = [...searchGraphIds];
  return { searchGraphIds, amendGraphIds };
}