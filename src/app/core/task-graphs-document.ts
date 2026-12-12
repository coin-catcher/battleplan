import type { GraphDiscoveryIndexEntry } from './graph-discovery';
import type { LifecyclePhase, OutputType, Project, ProjectTask, TaskStatus } from './models';
import type { TaskBrief } from './task-brief';
import type { TaskGraphEdge } from './task-graph';
import { applyGraphEdgesToLegacyFields } from './task-graph';
import type { TaskNodeKind } from './task-node-kind';
import { battleplanProjectTaskGraphsPath } from './battleplan-storage';

export const TASK_GRAPHS_LOCAL_FILE = 'task_graphs.json';
export const TASK_GRAPHS_DOCUMENT_VERSION = 1;

/** Git-syncable task graph state (no secrets, no chat). */
export interface TaskGraphsDocument {
  version: number;
  project_id: string;
  updated_at: string;
  mindmap: {
    project_map_x?: number;
    project_map_y?: number;
    mindmap_theme?: string;
    mindmap_placement_version?: number;
  };
  task_graph_edges: TaskGraphEdge[];
  graph_discovery_index?: GraphDiscoveryIndexEntry[];
  task_graph_excluded_task_ids?: string[];
  nodes: TaskGraphsNodeRecord[];
}

export interface TaskGraphsNodeRecord {
  task_id: string;
  title: string;
  status: TaskStatus;
  output_type: OutputType;
  order: number;
  node_kind?: TaskNodeKind;
  lifecycle_phase?: LifecyclePhase;
  graph_id?: string;
  map_x?: number;
  map_y?: number;
  dependencies: string[];
  sibling_dependencies?: string[];
  discovery_task_slug?: string;
  repo_path?: string;
  brief?: TaskBrief;
  initial_prompt?: string;
  brainstorming_abandoned?: boolean;
}

const PROJECT_GRAPH_FIELDS = [
  'task_graph_edges',
  'graph_discovery_index',
  'task_graph_excluded_task_ids',
] as const;

export function battleplanTaskGraphsGitRelativePath(projectId: string): string {
  return battleplanProjectTaskGraphsPath(projectId);
}

export function buildTaskGraphsDocument(project: Project, tasks: ProjectTask[]): TaskGraphsDocument {
  const timestamp = new Date().toISOString();
  return {
    version: TASK_GRAPHS_DOCUMENT_VERSION,
    project_id: project.project_id,
    updated_at: timestamp,
    mindmap: {
      project_map_x: project.map_x,
      project_map_y: project.map_y,
      mindmap_theme: project.mindmap_theme,
      mindmap_placement_version: project.mindmap_placement_version,
    },
    task_graph_edges: [...(project.task_graph_edges ?? [])],
    graph_discovery_index: project.graph_discovery_index
      ? project.graph_discovery_index.map((entry) => ({ ...entry }))
      : undefined,
    task_graph_excluded_task_ids: project.task_graph_excluded_task_ids?.length
      ? [...project.task_graph_excluded_task_ids]
      : undefined,
    nodes: tasks
      .slice()
      .sort((left, right) => left.order - right.order || left.created_at.localeCompare(right.created_at))
      .map(taskGraphsNodeFromTask),
  };
}

function taskGraphsNodeFromTask(task: ProjectTask): TaskGraphsNodeRecord {
  return {
    task_id: task.task_id,
    title: task.title,
    status: task.status,
    output_type: task.output_type,
    order: task.order,
    node_kind: task.node_kind,
    lifecycle_phase: task.lifecycle_phase,
    graph_id: task.graph_id,
    map_x: task.map_x,
    map_y: task.map_y,
    dependencies: [...task.dependencies],
    sibling_dependencies: task.sibling_dependencies?.length ? [...task.sibling_dependencies] : undefined,
    discovery_task_slug: task.discovery_task_slug,
    repo_path: task.repo_path,
    brief: task.brief ? { ...task.brief } : undefined,
    initial_prompt: task.initial_prompt,
    brainstorming_abandoned: task.brainstorming_abandoned,
  };
}

/** Remove graph payload from the object stored in project_config.json. */
export function stripGraphFieldsFromProject(project: Project): Project {
  const next = { ...project };
  for (const key of PROJECT_GRAPH_FIELDS) {
    delete next[key];
  }
  delete next.map_x;
  delete next.map_y;
  delete next.mindmap_placement_version;
  return next;
}

export function hydrateProjectFromTaskGraphs(project: Project, doc: TaskGraphsDocument | null): Project {
  if (!doc || doc.project_id !== project.project_id) return project;
  return {
    ...project,
    map_x: doc.mindmap.project_map_x ?? project.map_x,
    map_y: doc.mindmap.project_map_y ?? project.map_y,
    mindmap_theme: (doc.mindmap.mindmap_theme as Project['mindmap_theme']) ?? project.mindmap_theme,
    mindmap_placement_version: doc.mindmap.mindmap_placement_version ?? project.mindmap_placement_version,
    task_graph_edges: doc.task_graph_edges.length ? doc.task_graph_edges : project.task_graph_edges,
    graph_discovery_index: doc.graph_discovery_index ?? project.graph_discovery_index,
    task_graph_excluded_task_ids: doc.task_graph_excluded_task_ids ?? project.task_graph_excluded_task_ids,
  };
}

export function applyTaskGraphsNodeOverlay(task: ProjectTask, node: TaskGraphsNodeRecord | undefined): ProjectTask {
  if (!node || node.task_id !== task.task_id) return task;
  const next: ProjectTask = {
    ...task,
    title: node.title,
    status: node.status,
    output_type: node.output_type,
    order: node.order,
    node_kind: node.node_kind,
    lifecycle_phase: node.lifecycle_phase,
    graph_id: node.graph_id,
    map_x: node.map_x,
    map_y: node.map_y,
    dependencies: [...node.dependencies],
    sibling_dependencies: node.sibling_dependencies ? [...node.sibling_dependencies] : undefined,
    discovery_task_slug: node.discovery_task_slug,
    repo_path: node.repo_path,
    brief: node.brief ? { ...node.brief } : task.brief,
    initial_prompt: node.initial_prompt ?? task.initial_prompt,
    brainstorming_abandoned: node.brainstorming_abandoned,
  };
  return next;
}

export function applyTaskGraphsDocument(
  project: Project,
  tasks: ProjectTask[],
  doc: TaskGraphsDocument,
): { project: Project; tasks: ProjectTask[] } {
  const hydratedProject = hydrateProjectFromTaskGraphs(project, doc);
  const nodeById = new Map(doc.nodes.map((node) => [node.task_id, node]));
  const nextTasks = tasks.map((task) => applyTaskGraphsNodeOverlay(task, nodeById.get(task.task_id)));
  return {
    project: hydratedProject,
    tasks: applyGraphEdgesToLegacyFields(nextTasks, doc.task_graph_edges),
  };
}

export function parseTaskGraphsDocument(raw: unknown): TaskGraphsDocument {
  if (!raw || typeof raw !== 'object') throw new Error('task_graphs.json must be an object.');
  const record = raw as Record<string, unknown>;
  const projectId = typeof record['project_id'] === 'string' ? record['project_id'].trim() : '';
  if (!projectId) throw new Error('task_graphs.json project_id is required.');
  const edges = Array.isArray(record['task_graph_edges']) ? record['task_graph_edges'] as TaskGraphEdge[] : [];
  const nodes = Array.isArray(record['nodes'])
    ? (record['nodes'] as TaskGraphsNodeRecord[])
    : [];
  return {
    version: typeof record['version'] === 'number' ? record['version'] : TASK_GRAPHS_DOCUMENT_VERSION,
    project_id: projectId,
    updated_at: typeof record['updated_at'] === 'string' ? record['updated_at'] : new Date().toISOString(),
    mindmap: typeof record['mindmap'] === 'object' && record['mindmap'] !== null
      ? record['mindmap'] as TaskGraphsDocument['mindmap']
      : {},
    task_graph_edges: edges,
    graph_discovery_index: Array.isArray(record['graph_discovery_index'])
      ? record['graph_discovery_index'] as GraphDiscoveryIndexEntry[]
      : undefined,
    task_graph_excluded_task_ids: Array.isArray(record['task_graph_excluded_task_ids'])
      ? record['task_graph_excluded_task_ids'] as string[]
      : undefined,
    nodes,
  };
}

/** Synthetic partition id when tasks have no per-partition graph_id (legacy graphs). */
export const FULL_GRAPH_PARTITION_ID = '__full_graph__';

export type TaskGraphPartitionSummary = {
  graph_id: string;
  task_count: number;
  done_count: number;
  sample_titles: string[];
  final_goal?: string;
  legacy_full_graph?: boolean;
};

/** Summarize discovery partitions for scoped gap audits. */
export function summarizeTaskGraphPartitions(
  project: Project,
  tasks: ProjectTask[],
): TaskGraphPartitionSummary[] {
  const byGraph = new Map<string, ProjectTask[]>();
  for (const task of tasks) {
    const id = task.graph_id?.trim() || '__ungrouped__';
    const list = byGraph.get(id) ?? [];
    list.push(task);
    byGraph.set(id, list);
  }
  const index = new Map((project.graph_discovery_index ?? []).map((entry) => [entry.graph_id, entry]));
  const rows: TaskGraphPartitionSummary[] = [...byGraph.entries()].map(([graphId, members]) => ({
    graph_id: graphId,
    task_count: members.length,
    done_count: members.filter((task) => task.status === 'DONE').length,
    sample_titles: members.slice(0, 3).map((task) => task.title),
    ...(index.has(graphId) ? { final_goal: index.get(graphId)!.final_goal } : {}),
  }));
  for (const entry of project.graph_discovery_index ?? []) {
    if (!rows.some((row) => row.graph_id === entry.graph_id)) {
      rows.push({
        graph_id: entry.graph_id,
        task_count: 0,
        done_count: 0,
        sample_titles: [],
        final_goal: entry.final_goal,
      });
    }
  }
  let result = rows.filter((row) => row.graph_id !== '__ungrouped__' || row.task_count > 0);
  const hasNamedPartition = result.some((row) => row.graph_id !== '__ungrouped__' && row.graph_id !== FULL_GRAPH_PARTITION_ID);
  const ungrouped = rows.find((row) => row.graph_id === '__ungrouped__');
  if (!hasNamedPartition && ungrouped && ungrouped.task_count > 0) {
    result = result.filter((row) => row.graph_id !== '__ungrouped__');
    result.unshift({
      graph_id: FULL_GRAPH_PARTITION_ID,
      task_count: ungrouped.task_count,
      done_count: ungrouped.done_count,
      sample_titles: ungrouped.sample_titles,
      final_goal: 'Entire project task graph (tasks without graph_id)',
      legacy_full_graph: true,
    });
  } else {
    result = result.filter((row) => row.graph_id !== '__ungrouped__');
  }
  return result.sort((left, right) => left.graph_id.localeCompare(right.graph_id));
}

export function isGapAuditPartitionSelectable(graphId: string): boolean {
  return Boolean(graphId && graphId !== '__ungrouped__');
}

export function graphGapAuditPartitionLabel(row: TaskGraphPartitionSummary): string {
  if (row.graph_id === FULL_GRAPH_PARTITION_ID || row.legacy_full_graph) {
    return 'Full task graph';
  }
  return row.graph_id;
}

export function tasksInGraphScope(tasks: ProjectTask[], includeGraphIds: string[], excludeComplete = true): ProjectTask[] {
  const include = new Set(includeGraphIds.filter((id) => id && id !== '__ungrouped__'));
  if (include.size === 0) return tasks;
  const includeFullGraph = include.has(FULL_GRAPH_PARTITION_ID);
  return tasks.filter((task) => {
    const graphId = task.graph_id?.trim();
    const inScope = includeFullGraph
      ? !graphId || include.has(graphId)
      : Boolean(graphId && include.has(graphId));
    if (!inScope) return false;
    if (!excludeComplete) return true;
    return task.status !== 'DONE';
  });
}