import { normalChildIds, normalParentIds, siblingDependencyIds } from './dependencies';
import type { Project, ProjectTask } from './models';

/** Directed edge: `from` must complete before `to` can run (except cycle break rules). */
export const TASK_EDGE_KINDS = ['tree', 'ordering', 'fork', 'join', 'cycle'] as const;
export type TaskEdgeKind = (typeof TASK_EDGE_KINDS)[number];

export interface TaskGraphEdge {
  edge_id: string;
  from_task_id: string;
  to_task_id: string;
  kind: TaskEdgeKind;
  /** Required for `cycle` edges; optional guard for other kinds (e.g. max_iterations:3). */
  break_condition?: string;
}

export function edgeKey(from: string, to: string, kind: TaskEdgeKind): string {
  return `${kind}:${from}->${to}`;
}

export function rebuildGraphEdgesFromLegacy(tasks: ProjectTask[]): TaskGraphEdge[] {
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const edges: TaskGraphEdge[] = [];
  const seen = new Set<string>();
  for (const task of tasks) {
    for (const childId of normalChildIds(task, byId)) {
      const key = edgeKey(task.task_id, childId, 'tree');
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        edge_id: key,
        from_task_id: task.task_id,
        to_task_id: childId,
        kind: 'tree',
      });
    }
    for (const siblingId of siblingDependencyIds(task)) {
      const key = edgeKey(siblingId, task.task_id, 'ordering');
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        edge_id: key,
        from_task_id: siblingId,
        to_task_id: task.task_id,
        kind: 'ordering',
      });
    }
  }
  return edges;
}

export function applyGraphEdgesToLegacyFields(tasks: ProjectTask[], edges: TaskGraphEdge[]): ProjectTask[] {
  const copy = tasks.map((task) => ({
    ...task,
    dependencies: [] as string[],
    sibling_dependencies: [] as string[],
  }));
  const byId = new Map(copy.map((task) => [task.task_id, task]));
  for (const edge of edges) {
    if (!byId.has(edge.from_task_id) || !byId.has(edge.to_task_id)) continue;
    if (edge.kind === 'tree') {
      const parent = byId.get(edge.from_task_id)!;
      parent.dependencies = [...new Set([...parent.dependencies, edge.to_task_id])];
      continue;
    }
    if (edge.kind === 'ordering') {
      const dependent = byId.get(edge.to_task_id)!;
      if (edge.from_task_id === edge.to_task_id) continue;
      dependent.sibling_dependencies = [
        ...new Set([...(dependent.sibling_dependencies ?? []), edge.from_task_id]),
      ];
    }
  }
  return copy;
}

const FORWARD_TO_CRITIQUE_KINDS = new Set<TaskEdgeKind>(['tree', 'ordering', 'fork', 'join']);

function isCritiqueTask(task: ProjectTask): boolean {
  return task.node_kind === 'critique' || task.graph_type === 'critique';
}

/** Add critique → work cycle back-edges when critique is linked forward but no cycle is stored. */
export function ensureCritiqueBackEdges(tasks: ProjectTask[], edges: TaskGraphEdge[]): TaskGraphEdge[] {
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const critiqueIds = new Set(tasks.filter(isCritiqueTask).map((task) => task.task_id));
  if (critiqueIds.size === 0) return edges;

  const hasCycleBack = (fromId: string, toId: string): boolean =>
    edges.some(
      (edge) => edge.kind === 'cycle' && edge.from_task_id === fromId && edge.to_task_id === toId,
    );

  const next = [...edges];
  const seen = new Set(next.map((edge) => edge.edge_id));

  const addCycle = (critiqueId: string, workId: string): void => {
    const key = edgeKey(critiqueId, workId, 'cycle');
    if (seen.has(key) || hasCycleBack(critiqueId, workId)) return;
    seen.add(key);
    next.push({
      edge_id: key,
      from_task_id: critiqueId,
      to_task_id: workId,
      kind: 'cycle',
      break_condition: 'human:REVIEW',
    });
  };

  for (const edge of edges) {
    if (!critiqueIds.has(edge.to_task_id) || edge.kind === 'cycle') continue;
    if (!FORWARD_TO_CRITIQUE_KINDS.has(edge.kind)) continue;
    if (!byId.has(edge.from_task_id)) continue;
    addCycle(edge.to_task_id, edge.from_task_id);
  }

  for (const critique of tasks.filter(isCritiqueTask)) {
    for (const childId of normalChildIds(critique, byId)) {
      addCycle(critique.task_id, childId);
    }
  }

  return next;
}

export function incomingEdges(taskId: string, edges: TaskGraphEdge[]): TaskGraphEdge[] {
  return edges.filter((edge) => edge.to_task_id === taskId);
}

export function outgoingEdges(taskId: string, edges: TaskGraphEdge[]): TaskGraphEdge[] {
  return edges.filter((edge) => edge.from_task_id === taskId);
}

/** Tree child ids reachable from `rootId` (does not include `rootId`). */
export function treeDescendantIds(rootId: string, edges: TaskGraphEdge[]): Set<string> {
  const children = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.kind !== 'tree') continue;
    const list = children.get(edge.from_task_id) ?? [];
    list.push(edge.to_task_id);
    children.set(edge.from_task_id, list);
  }
  const out = new Set<string>();
  const stack = [...(children.get(rootId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}

export function wouldTreeParentCreateCycle(
  edges: TaskGraphEdge[],
  newParentId: string,
  taskId: string,
): boolean {
  if (newParentId === taskId) return true;
  const treeWithoutIncoming = edges.filter(
    (edge) => edge.kind === 'tree' && edge.to_task_id !== taskId,
  );
  return treeDescendantIds(taskId, treeWithoutIncoming).has(newParentId);
}

export function replaceTaskTreeParent(
  edges: TaskGraphEdge[],
  taskId: string,
  newParentId: string | null,
): TaskGraphEdge[] {
  const next = edges.filter((edge) => !(edge.kind === 'tree' && edge.to_task_id === taskId));
  const parent = newParentId?.trim();
  if (parent && parent !== taskId) {
    const key = edgeKey(parent, taskId, 'tree');
    next.push({
      edge_id: key,
      from_task_id: parent,
      to_task_id: taskId,
      kind: 'tree',
    });
  }
  return next;
}

const ADVANCED_EDGE_KINDS = new Set<TaskEdgeKind>(['fork', 'join', 'cycle']);

/** Re-sync tree/ordering from legacy task fields while keeping fork/join/cycle edges. */
export function mergeLegacyTreeOrderingIntoGraph(
  existing: TaskGraphEdge[] | undefined,
  tasks: ProjectTask[],
): TaskGraphEdge[] {
  const legacy = rebuildGraphEdgesFromLegacy(tasks);
  const legacyKeys = new Set(legacy.map((edge) => edge.edge_id));
  const preserved = (existing ?? []).filter((edge) => {
    if (!ADVANCED_EDGE_KINDS.has(edge.kind)) return false;
    return !legacyKeys.has(edge.edge_id);
  });
  return [...legacy, ...preserved];
}

/**
 * Unified in-memory task graph: legacy tree/order from tasks plus stored fork/join/cycle.
 * Use for UI binding (with optional mindmap overlays), mutations, orchestration, and persistence.
 */
export function canonicalTaskGraphEdges(
  project: Pick<import('./models').Project, 'task_graph_edges'> | null,
  tasks: ProjectTask[],
): TaskGraphEdge[] {
  if (!tasks.length) return [];
  const taskIds = new Set(tasks.map((task) => task.task_id));
  const stored = (project?.task_graph_edges ?? []).filter(
    (edge) => taskIds.has(edge.from_task_id) && taskIds.has(edge.to_task_id),
  );
  return mergeLegacyTreeOrderingIntoGraph(stored, tasks);
}

/** Baseline edge list before applying a graph edit in the UI or engine. */
export function taskGraphEdgesBeforeMutation(
  project: Pick<import('./models').Project, 'task_graph_edges'> | null,
  tasks: ProjectTask[],
): TaskGraphEdge[] {
  return canonicalTaskGraphEdges(project, tasks);
}

export function taskEdgeKindLabel(kind: TaskEdgeKind): string {
  switch (kind) {
    case 'tree':
      return 'Parent → child';
    case 'ordering':
      return 'Order (before)';
    case 'fork':
      return 'Fork (fan-out)';
    case 'join':
      return 'Join (fan-in)';
    case 'cycle':
      return 'Cycle (loop)';
    default:
      return kind;
  }
}

export function prerequisiteTaskIds(
  taskId: string,
  edges: TaskGraphEdge[],
  options?: { excludeCycle?: boolean },
): string[] {
  return [...new Set(
    incomingEdges(taskId, edges)
      .filter((edge) => !options?.excludeCycle || edge.kind !== 'cycle')
      .map((edge) => edge.from_task_id),
  )];
}

export function edgeBlocksExecution(from: ProjectTask, edge: TaskGraphEdge): boolean {
  if (from.status === 'DONE' || from.status === 'ABANDONED') return false;
  if (from.status === 'BLOCKED') return true;
  if (edge.kind === 'cycle' && edge.break_condition?.trim()) {
    if (from.handoff?.completed_at) return false;
    if (from.status === 'REVIEW') return false;
  }
  return true;
}

export function prerequisitesMet(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  options?: { includeTree?: boolean; excludeCycle?: boolean },
): boolean {
  const includeTree = options?.includeTree !== false;
  const excludeCycle = options?.excludeCycle === true;
  const byId = new Map(tasks.map((item) => [item.task_id, item]));
  for (const edge of incomingEdges(task.task_id, edges)) {
    if (!includeTree && edge.kind === 'tree') continue;
    if (excludeCycle && edge.kind === 'cycle') continue;
    const from = byId.get(edge.from_task_id);
    if (!from) continue;
    if (edgeBlocksExecution(from, edge)) return false;
  }
  return true;
}

export function taskGraphValidationOptionsForProject(
  project: Pick<import('./models').Project, 'task_graph_allow_accidental_cycles'> | null | undefined,
): { allowAccidentalDependencyCycles?: boolean } | undefined {
  return project?.task_graph_allow_accidental_cycles
    ? { allowAccidentalDependencyCycles: true }
    : undefined;
}

export function taskGraphValidationIssues(
  edges: TaskGraphEdge[],
  taskIds: Set<string>,
  options?: { allowAccidentalDependencyCycles?: boolean },
): string[] {
  try {
    validateTaskGraphEdges(edges, taskIds, options);
    return [];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [message];
  }
}

export const ACCIDENTAL_DEPENDENCY_CYCLE_MESSAGE =
  'Accidental dependency cycle (tree/ordering/fork/join only). Remove or retime edges so the graph is acyclic, or model rework as kind "cycle" with break_condition.';

export interface AccidentalDependencyCycleReport {
  /** Closed walk of task ids along the cycle (first and last id match). */
  task_ids: string[];
  edges: TaskGraphEdge[];
}

export function accidentalDependencyCycles(edges: TaskGraphEdge[]): AccidentalDependencyCycleReport[] {
  const reports: AccidentalDependencyCycleReport[] = [];
  for (const cycleEdges of directedCycleEdgeSets(edges)) {
    if (cycleEdges.some((edge) => edge.kind === 'cycle')) continue;
    if (!cycleEdges.length) continue;
    const task_ids: string[] = [cycleEdges[0]!.from_task_id];
    for (const edge of cycleEdges) task_ids.push(edge.to_task_id);
    reports.push({ task_ids, edges: cycleEdges });
  }
  return reports;
}

export function accidentalDependencyCycleTitleLines(
  cycles: AccidentalDependencyCycleReport[],
  tasks: ProjectTask[],
): string[] {
  const byId = new Map(tasks.map((task) => [task.task_id, task.title]));
  return cycles.map((cycle, index) => {
    const labels = cycle.task_ids.map((id) => byId.get(id)?.trim() || `Untitled task (${id.slice(0, 8)}…)`);
    return `Cycle ${index + 1}: ${labels.join(' → ')}`;
  });
}

export function validateTaskGraphEdges(
  edges: TaskGraphEdge[],
  taskIds: Set<string>,
  options?: { allowAccidentalDependencyCycles?: boolean },
): void {
  for (const edge of edges) {
    if (!taskIds.has(edge.from_task_id) || !taskIds.has(edge.to_task_id)) {
      throw new Error('Graph edge references an unknown task.');
    }
    if (edge.from_task_id === edge.to_task_id) {
      throw new Error('Graph edge cannot connect a task to itself.');
    }
    if (edge.kind === 'cycle' && !edge.break_condition?.trim()) {
      throw new Error('Cycle edges require a break_condition.');
    }
  }
  const cycles = directedCycleEdgeSets(edges);
  for (const cycleEdges of cycles) {
    const loopEdges = cycleEdges.filter((edge) => edge.kind === 'cycle');
    if (loopEdges.length === 0) {
      if (options?.allowAccidentalDependencyCycles) continue;
      throw new Error(ACCIDENTAL_DEPENDENCY_CYCLE_MESSAGE);
    }
    for (const edge of loopEdges) {
      if (!edge.break_condition?.trim()) {
        throw new Error('Every edge in a dependency cycle must declare a break_condition.');
      }
    }
  }
}

function directedCycleEdgeSets(edges: TaskGraphEdge[]): TaskGraphEdge[][] {
  const adj = new Map<string, TaskGraphEdge[]>();
  for (const edge of edges) {
    const list = adj.get(edge.from_task_id) ?? [];
    list.push(edge);
    adj.set(edge.from_task_id, list);
  }
  const cycles: TaskGraphEdge[][] = [];
  const stack: TaskGraphEdge[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const dfs = (node: string): void => {
    visiting.add(node);
    for (const edge of adj.get(node) ?? []) {
      const next = edge.to_task_id;
      if (visiting.has(next)) {
        const start = stack.findIndex((item) => item.from_task_id === next);
        if (start >= 0) cycles.push(stack.slice(start).concat(edge));
        continue;
      }
      if (visited.has(next)) continue;
      stack.push(edge);
      dfs(next);
      stack.pop();
    }
    visiting.delete(node);
    visited.add(node);
  };

  for (const edge of edges) {
    if (!visited.has(edge.from_task_id)) dfs(edge.from_task_id);
  }
  return cycles;
}

export function ensureProjectTaskGraph(project: Project, tasks: ProjectTask[]): TaskGraphEdge[] {
  return canonicalTaskGraphEdges(project, tasks);
}

export function mnemosyneDefaultRelativePath(projectId: string): string {
  return `mnemosyne/${projectId}`;
}

export function resolveMnemosyneBasePath(project: Project, projectDataDir?: string): string {
  const configured = project.mnemosyne_base_path?.trim();
  if (configured) {
    if (projectDataDir && !configured.startsWith('/') && !/^[A-Za-z]:/.test(configured)) {
      return `${projectDataDir}/${configured}`.replace(/\/+/g, '/');
    }
    return configured;
  }
  const relative = mnemosyneDefaultRelativePath(project.project_id);
  return projectDataDir ? `${projectDataDir}/${relative}`.replace(/\/+/g, '/') : relative;
}

export function seedProjectGraphDefaults(project: Project): boolean {
  let changed = false;
  if (!project.mnemosyne_base_path?.trim()) {
    project.mnemosyne_base_path = mnemosyneDefaultRelativePath(project.project_id);
    changed = true;
  }
  return changed;
}

export function validateAndApplyGraph(project: Project, tasks: ProjectTask[]): ProjectTask[] {
  const edges = project.task_graph_edges?.length
    ? project.task_graph_edges
    : rebuildGraphEdgesFromLegacy(tasks);
  const taskIds = new Set(tasks.map((task) => task.task_id));
  validateTaskGraphEdges(edges, taskIds);
  project.task_graph_edges = edges;
  return applyGraphEdgesToLegacyFields(tasks, edges);
}

export function stripOrphanTaskReferences(
  tasks: ProjectTask[],
  taskIds: Set<string>,
): { tasks: ProjectTask[]; changed: boolean } {
  let changed = false;
  const next = tasks.map((task) => {
    const dependencies = task.dependencies.filter((id) => taskIds.has(id));
    const sibling_dependencies = (task.sibling_dependencies ?? []).filter(
      (id) => taskIds.has(id) && id !== task.task_id,
    );
    if (
      dependencies.length !== task.dependencies.length
      || sibling_dependencies.length !== (task.sibling_dependencies ?? []).length
    ) {
      changed = true;
      return { ...task, dependencies, sibling_dependencies };
    }
    return task;
  });
  return { tasks: next, changed };
}

/** Drop edges to missing tasks and re-sync legacy hierarchy fields from surviving edges. */
export function repairProjectTaskGraph(
  project: Project,
  tasks: ProjectTask[],
  options?: { filterOnly?: boolean; validate?: boolean; inferCritiqueCycles?: boolean },
): { project: Project; tasks: ProjectTask[]; changed: boolean } {
  const taskIds = new Set(tasks.map((task) => task.task_id));
  let changed = false;
  const stripped = stripOrphanTaskReferences(tasks, taskIds);
  if (stripped.changed) changed = true;

  let edges = (project.task_graph_edges ?? []).filter(
    (edge) => taskIds.has(edge.from_task_id) && taskIds.has(edge.to_task_id),
  );
  if (edges.length !== (project.task_graph_edges ?? []).length) changed = true;

  const graphValidateOptions = taskGraphValidationOptionsForProject(project);
  if (!options?.filterOnly) {
    let merged = mergeLegacyTreeOrderingIntoGraph(edges, stripped.tasks);
    const safeForCritique = taskGraphValidationIssues(merged, taskIds, graphValidateOptions).length === 0;
    if (options?.inferCritiqueCycles !== false && safeForCritique) {
      const withCritiqueCycles = ensureCritiqueBackEdges(stripped.tasks, merged);
      if (JSON.stringify(withCritiqueCycles) !== JSON.stringify(merged)) changed = true;
      merged = withCritiqueCycles;
    }
    if (JSON.stringify(merged) !== JSON.stringify(edges)) changed = true;
    edges = merged;
    if (options?.validate) validateTaskGraphEdges(edges, taskIds, graphValidateOptions);
  }

  const synced = applyGraphEdgesToLegacyFields(stripped.tasks, edges);
  const issues = taskGraphValidationIssues(edges, taskIds, graphValidateOptions);
  const projectNext: Project = {
    ...project,
    task_graph_edges: edges,
    ...(issues[0] && !project.task_graph_allow_accidental_cycles
      ? { task_graph_validation_issue: issues[0] }
      : {}),
  };
  if ((!issues[0] || project.task_graph_allow_accidental_cycles) && project.task_graph_validation_issue) {
    delete projectNext.task_graph_validation_issue;
  }
  return { project: projectNext, tasks: synced, changed };
}
