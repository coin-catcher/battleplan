import type { GraphDiscoveryIndexEntry } from './graph-discovery';
import { normalChildIds, pickPrimaryParentId } from './dependencies';
import type { LifecyclePhase, OutputType, Project, ProjectTask, TaskStatus } from './models';
import type { TaskBrief } from './task-brief';
import type { TaskGraphEdge } from './task-graph';
import { applyGraphEdgesToLegacyFields } from './task-graph';
import type { TaskNodeKind } from './task-node-kind';
import { emptyTaskBrief } from './task-brief';
import {
  buildTaskGraphsGitFromProject,
  defaultWorkingBranchName,
  ensureTaskBriefWorkingBranch,
  hydrateProjectGitFields,
  isProjectWorkingBranchConfigured,
  mergeImportedTaskGraphsGit,
  storedProjectWorkingBranchRaw,
} from './git-branch-policy';
import type { BattleplanPromptValues } from './battleplan-prompt-config';
import { mergeTaskMapPinFromTaskGraphsOverlay } from './mindmap-pin-coords';
import { buildTaskGraphsPromptsBlock, applyTaskGraphsPromptsToProject } from './battleplan-prompt-config';
import { battleplanProjectTaskGraphsPath } from './battleplan-storage';

export const TASK_GRAPHS_LOCAL_FILE = 'task_graphs.json';
export const TASK_GRAPHS_DOCUMENT_VERSION = 1;
/** Document version when `git` block and brief.git are canonical for branch policy. */
export const TASK_GRAPHS_GIT_POLICY_VERSION = 2;

/** Fields the user set in Project settings; Battleplan must not overwrite them automatically. */
export interface TaskGraphsGitUserConfigured {
  repository_url?: boolean;
  project_working_branch?: boolean;
}

/** Project-level git config in task_graphs.json (no PAT). */
export interface TaskGraphsProjectGit {
  repository_url?: string;
  source_branch?: string;
  target_branch?: string;
  /** Root project Cursor agent working branch. */
  project_working_branch?: string;
  user_configured?: TaskGraphsGitUserConfigured;
}

/** Git-syncable task graph state (no secrets, no chat). */
export interface TaskGraphsDocument {
  version: number;
  project_id: string;
  updated_at: string;
  git?: TaskGraphsProjectGit;
  /** Process and session prompts (no secrets). */
  prompts?: BattleplanPromptValues;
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
  cursor_use_plan_mode?: boolean;
}

const PROJECT_GRAPH_FIELDS = [
  'task_graph_edges',
  'graph_discovery_index',
  'task_graph_excluded_task_ids',
] as const;

export function battleplanTaskGraphsGitRelativePath(projectId: string): string {
  return battleplanProjectTaskGraphsPath(projectId);
}

export function buildTaskGraphsDocument(
  project: Project,
  tasks: ProjectTask[],
  options?: {
    existingGit?: TaskGraphsProjectGit;
    gitUserConfiguredTouched?: TaskGraphsGitUserConfigured;
  },
): TaskGraphsDocument {
  const timestamp = new Date().toISOString();
  const version = project.task_graphs_format_version && project.task_graphs_format_version >= TASK_GRAPHS_GIT_POLICY_VERSION
    ? TASK_GRAPHS_GIT_POLICY_VERSION
    : TASK_GRAPHS_DOCUMENT_VERSION;
  const prompts = buildTaskGraphsPromptsBlock(project);
  return {
    version,
    project_id: project.project_id,
    updated_at: timestamp,
    git: buildTaskGraphsGitFromProject(project, options?.existingGit, {
      userConfiguredTouched: options?.gitUserConfiguredTouched,
    }),
    prompts: Object.keys(prompts).length > 0 ? prompts : undefined,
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
    brief: task.brief
      ? {
        ...task.brief,
        git: task.brief.git ? { ...task.brief.git } : undefined,
      }
      : undefined,
    initial_prompt: task.initial_prompt,
    brainstorming_abandoned: task.brainstorming_abandoned,
    cursor_use_plan_mode: task.cursor_use_plan_mode,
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
  if ((project.task_graphs_format_version ?? 0) >= TASK_GRAPHS_GIT_POLICY_VERSION) {
    delete next.repo_url;
    delete next.starting_ref;
    delete next.release_source_ref;
    delete next.release_target_ref;
    delete next.release_version_branch;
  }
  return next;
}

export function migrateTaskGraphsDocumentGitPolicy(
  project: Project,
  tasks: ProjectTask[],
  doc: TaskGraphsDocument,
  options?: { codeOutputBranchByTaskId?: Record<string, string | undefined> },
): TaskGraphsDocument {
  const nodeByTask = new Map(doc.nodes.map((node) => [node.task_id, node]));
  const nodes = tasks.map((task) => {
    const existing = nodeByTask.get(task.task_id);
    const withWorking = ensureTaskBriefWorkingBranch(task, project);
    let brief = existing?.brief
      ? {
        ...existing.brief,
        ...withWorking.brief,
        git: withWorking.brief?.git ?? existing.brief.git,
      }
      : withWorking.brief;
    const legacyBranch = options?.codeOutputBranchByTaskId?.[task.task_id]?.trim();
    if (legacyBranch && !brief?.git?.working_branch?.trim()) {
      const base = brief ?? emptyTaskBrief();
      brief = { ...base, git: { working_branch: legacyBranch } };
    }
    return taskGraphsNodeFromTask({ ...task, brief: brief ?? task.brief });
  });
  const docGit = doc.git ?? null;
  const withProjectWorking = isProjectWorkingBranchConfigured(project, docGit)
    ? (storedProjectWorkingBranchRaw(project, docGit) ?? docGit?.project_working_branch?.trim())
    : (project.release_version_branch?.trim()
      || docGit?.project_working_branch?.trim()
      || defaultWorkingBranchName({ kind: 'project', project }));
  const projectForGit: Project = withProjectWorking
    ? { ...project, release_version_branch: withProjectWorking }
    : project;
  return {
    ...doc,
    version: TASK_GRAPHS_GIT_POLICY_VERSION,
    git: buildTaskGraphsGitFromProject(projectForGit, doc.git),
    nodes,
    updated_at: new Date().toISOString(),
  };
}

export function hydrateProjectFromTaskGraphs(project: Project, doc: TaskGraphsDocument | null): Project {
  if (!doc || doc.project_id !== project.project_id) return project;
  const withGit = hydrateProjectGitFields(project, doc.git);
  const withPrompts = applyTaskGraphsPromptsToProject(withGit, doc.prompts);
  return {
    ...withPrompts,
    map_x: doc.mindmap.project_map_x ?? project.map_x,
    map_y: doc.mindmap.project_map_y ?? project.map_y,
    mindmap_theme: (doc.mindmap.mindmap_theme as Project['mindmap_theme']) ?? project.mindmap_theme,
    mindmap_placement_version: doc.mindmap.mindmap_placement_version ?? project.mindmap_placement_version,
    task_graph_edges: doc.task_graph_edges.length ? doc.task_graph_edges : project.task_graph_edges,
    graph_discovery_index: doc.graph_discovery_index ?? project.graph_discovery_index,
    task_graph_excluded_task_ids: doc.task_graph_excluded_task_ids ?? project.task_graph_excluded_task_ids,
  };
}

export function applyTaskGraphsNodeOverlay(
  task: ProjectTask,
  node: TaskGraphsNodeRecord | undefined,
  project?: Pick<import('./models').Project, 'mindmap_placement_version'>,
): ProjectTask {
  if (!node || node.task_id !== task.task_id) return task;
  const mapPin = project
    ? mergeTaskMapPinFromTaskGraphsOverlay(task, node, project)
    : { map_x: node.map_x ?? task.map_x, map_y: node.map_y ?? task.map_y };
  // Workflow status lives on the task document (state machine / agent runs). Nodes in
  // task_graphs.json are updated on save but must not downgrade live status on read.
  const next: ProjectTask = {
    ...task,
    title: node.title,
    output_type: node.output_type,
    order: node.order,
    node_kind: node.node_kind,
    lifecycle_phase: node.lifecycle_phase,
    graph_id: node.graph_id ?? task.graph_id,
    map_x: mapPin.map_x,
    map_y: mapPin.map_y,
    dependencies: [...node.dependencies],
    sibling_dependencies: node.sibling_dependencies ? [...node.sibling_dependencies] : undefined,
    discovery_task_slug: node.discovery_task_slug,
    repo_path: node.repo_path,
    brief: node.brief
      ? {
        ...node.brief,
        git: node.brief.git ? { ...node.brief.git } : undefined,
      }
      : task.brief,
    initial_prompt: node.initial_prompt ?? task.initial_prompt,
    brainstorming_abandoned: node.brainstorming_abandoned,
    cursor_use_plan_mode: node.cursor_use_plan_mode ?? task.cursor_use_plan_mode,
  };
  return next;
}

export function applyTaskGraphsDocument(
  project: Project,
  tasks: ProjectTask[],
  doc: TaskGraphsDocument,
  options?: { localGit?: TaskGraphsProjectGit | null },
): { project: Project; tasks: ProjectTask[] } {
  const mergedGit = mergeImportedTaskGraphsGit(project, options?.localGit, doc.git);
  const docForApply = mergedGit !== doc.git ? { ...doc, git: mergedGit } : doc;
  const hydratedProject = hydrateProjectFromTaskGraphs(project, docForApply);
  const nodeById = new Map(doc.nodes.map((node) => [node.task_id, node]));
  const nextTasks = tasks.map((task) => applyTaskGraphsNodeOverlay(task, nodeById.get(task.task_id), hydratedProject));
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
  const gitRaw = record['git'];
  let git: TaskGraphsProjectGit | undefined;
  if (gitRaw && typeof gitRaw === 'object' && !Array.isArray(gitRaw)) {
    const g = gitRaw as Record<string, unknown>;
    git = {
      repository_url: typeof g['repository_url'] === 'string' ? g['repository_url'].trim() : undefined,
      source_branch: typeof g['source_branch'] === 'string' ? g['source_branch'].trim() : undefined,
      target_branch: typeof g['target_branch'] === 'string' ? g['target_branch'].trim() : undefined,
      project_working_branch: typeof g['project_working_branch'] === 'string'
        ? g['project_working_branch'].trim()
        : undefined,
    };
    const userRaw = g['user_configured'];
    if (userRaw && typeof userRaw === 'object' && !Array.isArray(userRaw)) {
      const u = userRaw as Record<string, unknown>;
      const userConfigured: TaskGraphsGitUserConfigured = {};
      if (u['repository_url'] === true) userConfigured.repository_url = true;
      if (u['project_working_branch'] === true) userConfigured.project_working_branch = true;
      if (Object.keys(userConfigured).length > 0) git.user_configured = userConfigured;
    }
    const empty = !git.repository_url && !git.source_branch && !git.target_branch && !git.project_working_branch;
    if (empty && !git.user_configured) git = undefined;
  }
  const promptsRaw = record['prompts'];
  let prompts: BattleplanPromptValues | undefined;
  if (promptsRaw && typeof promptsRaw === 'object' && !Array.isArray(promptsRaw)) {
    prompts = { ...(promptsRaw as BattleplanPromptValues) };
    if (Object.keys(prompts).length === 0) prompts = undefined;
  }
  return {
    version: typeof record['version'] === 'number' ? record['version'] : TASK_GRAPHS_DOCUMENT_VERSION,
    project_id: projectId,
    updated_at: typeof record['updated_at'] === 'string' ? record['updated_at'] : new Date().toISOString(),
    git,
    prompts,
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

/** Prefix for partitions inferred from a brainstorm child subtree (`child-root:{task_id}`). */
export const CHILD_ROOT_GRAPH_PREFIX = 'child-root:';

export function childRootGraphId(rootTaskId: string): string {
  return `${CHILD_ROOT_GRAPH_PREFIX}${rootTaskId}`;
}

export function isChildRootGraphId(graphId: string): boolean {
  return graphId.startsWith(CHILD_ROOT_GRAPH_PREFIX);
}

export function taskIdFromChildRootGraphId(graphId: string): string | null {
  if (!isChildRootGraphId(graphId)) return null;
  const id = graphId.slice(CHILD_ROOT_GRAPH_PREFIX.length).trim();
  return id || null;
}

export type TaskGraphPartitionSummary = {
  graph_id: string;
  task_count: number;
  done_count: number;
  sample_titles: string[];
  final_goal?: string;
  legacy_full_graph?: boolean;
  derived_from_child_root?: boolean;
  root_task_id?: string;
};

/** All tasks in the normal parent→child subtree rooted at `rootTaskId` (includes root). */
export function collectSubtreeTaskIds(rootTaskId: string, tasks: ProjectTask[]): Set<string> {
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const visited = new Set<string>();
  const queue = [rootTaskId];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    const current = byId.get(currentId);
    if (!current) continue;
    for (const childId of normalChildIds(current, byId)) {
      if (!visited.has(childId)) queue.push(childId);
    }
  }
  return visited;
}

function summarizePartitionsFromBrainstormChildren(
  project: Project,
  tasks: ProjectTask[],
  brainstormRootTaskId: string,
): TaskGraphPartitionSummary[] | null {
  const directChildren = tasks
    .filter((task) => pickPrimaryParentId(task.task_id, tasks) === brainstormRootTaskId)
    .sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
  if (directChildren.length === 0) return null;

  const scopedIds = new Set<string>();
  for (const child of directChildren) {
    for (const id of collectSubtreeTaskIds(child.task_id, tasks)) scopedIds.add(id);
  }
  for (const taskId of scopedIds) {
    const task = tasks.find((item) => item.task_id === taskId);
    if (task?.graph_id?.trim()) return null;
  }

  const index = project.graph_discovery_index ?? [];
  return directChildren.map((child) => {
    const memberIds = collectSubtreeTaskIds(child.task_id, tasks);
    const members = tasks.filter((task) => memberIds.has(task.task_id));
    const indexEntry = index.find((entry) => entry.root_task_id === child.task_id);
    return {
      graph_id: childRootGraphId(child.task_id),
      root_task_id: child.task_id,
      derived_from_child_root: true,
      task_count: members.length,
      done_count: members.filter((task) => task.status === 'DONE').length,
      sample_titles: members.slice(0, 3).map((task) => task.title),
      final_goal: indexEntry?.final_goal ?? child.title,
    };
  });
}

export interface SummarizeTaskGraphPartitionsOptions {
  /** When set, infer partitions from this brainstorm task’s direct children if they lack graph_id. */
  brainstormRootTaskId?: string;
}

/** Summarize discovery partitions for scoped gap audits. */
export function summarizeTaskGraphPartitions(
  project: Project,
  tasks: ProjectTask[],
  options?: SummarizeTaskGraphPartitionsOptions,
): TaskGraphPartitionSummary[] {
  const derived = options?.brainstormRootTaskId
    ? summarizePartitionsFromBrainstormChildren(project, tasks, options.brainstormRootTaskId)
    : null;
  if (derived?.length) return derived;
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
  if (row.derived_from_child_root) {
    return row.final_goal ?? row.sample_titles[0] ?? 'Task graph';
  }
  if (row.graph_id === FULL_GRAPH_PARTITION_ID || row.legacy_full_graph) {
    return 'Full task graph';
  }
  return row.graph_id;
}

export function taskMatchesGraphScope(
  task: ProjectTask,
  includeGraphIds: string[],
  subtreeByChildRoot: Map<string, Set<string>>,
): boolean {
  const include = new Set(includeGraphIds.filter((id) => id && id !== '__ungrouped__'));
  if (include.size === 0) return true;
  if (include.has(FULL_GRAPH_PARTITION_ID) && !task.graph_id?.trim()) return true;
  const graphId = task.graph_id?.trim();
  if (graphId && include.has(graphId)) return true;
  for (const [childRootGraphId, memberIds] of subtreeByChildRoot) {
    if (include.has(childRootGraphId) && memberIds.has(task.task_id)) return true;
  }
  return false;
}

export function tasksInGraphScope(tasks: ProjectTask[], includeGraphIds: string[], excludeComplete = true): ProjectTask[] {
  const include = new Set(includeGraphIds.filter((id) => id && id !== '__ungrouped__'));
  if (include.size === 0) return tasks;
  const subtreeByChildRoot = new Map<string, Set<string>>();
  for (const graphId of include) {
    const rootId = taskIdFromChildRootGraphId(graphId);
    if (rootId) subtreeByChildRoot.set(graphId, collectSubtreeTaskIds(rootId, tasks));
  }
  return tasks.filter((task) => {
    if (!taskMatchesGraphScope(task, includeGraphIds, subtreeByChildRoot)) return false;
    if (!excludeComplete) return true;
    return task.status !== 'DONE';
  });
}