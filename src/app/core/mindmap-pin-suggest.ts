import {
  layoutMindmap,
  positionConnectedNode,
  resolvePersistedMindmapPin,
  type MindmapNode,
} from './mindmap';
import type { Project, ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';

function hasPersistedPin(task: ProjectTask): boolean {
  return Number.isFinite(task.map_x) && Number.isFinite(task.map_y);
}

function parentTaskIdForNewTask(task: ProjectTask, edges: TaskGraphEdge[]): string | undefined {
  const treeParent = task.dependencies?.[0];
  if (treeParent) return treeParent;
  const edge = edges.find((row) => row.to_task_id === task.task_id && (row.kind === 'tree' || row.kind === 'ordering'));
  return edge?.from_task_id;
}

/** Initial pin for a new task near its parent without moving existing pinned tasks. */
export function suggestMindmapPinForNewTask(input: {
  project: Project;
  task: ProjectTask;
  tasks: ProjectTask[];
  edges: TaskGraphEdge[];
}): { x: number; y: number } | null {
  if (hasPersistedPin(input.task)) return null;
  const parentId = parentTaskIdForNewTask(input.task, input.edges);
  const layout = layoutMindmap(
    input.project.title,
    input.tasks.filter((row) => hasPersistedPin(row) || row.task_id === input.task.task_id),
    resolvePersistedMindmapPin(input.project.map_x, input.project.map_y),
    input.project.status,
    input.edges,
    { useFramedCoordinates: true },
  );
  const nodes: MindmapNode[] = layout.nodes;
  const parentNode = parentId ? nodes.find((node) => node.id === parentId) : nodes.find((node) => node.id === 'project');
  if (!parentNode) return null;
  const point = positionConnectedNode(parentNode, 'east', 96, input.task.output_type === 'code' ? 'code' : 'research');
  return { x: Math.round(point.x), y: Math.round(point.y) };
}