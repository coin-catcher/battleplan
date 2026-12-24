import { descendantTaskIds } from './execute-children';
import { independentBatch } from './execute-children';
import type { ProjectTask } from './models';
import type { TaskGraphEdge } from './task-graph';
import {
  orchestrationPlanDependenciesSatisfied,
  orchestrationUnmetDependencies,
} from './orchestration-dispatch-diagnostics';
import { incomingEdges, outgoingEdges, prerequisitesMet } from './task-graph';
import { isDispatchableNodeKind } from './task-node-kind';
import { validateTaskBrief } from './task-brief';
import { effectiveTaskExecutePrompt } from './task-fields';

export const GRAPH_ORCHESTRATION_STATUSES = [
  'idle',
  'running',
  'paused',
  'stopped',
  'completed',
] as const;
export type GraphOrchestrationRunStatus = (typeof GRAPH_ORCHESTRATION_STATUSES)[number];

export const GRAPH_ORCHESTRATION_TRANSITION_KINDS = [
  'start',
  'dispatch',
  'complete',
  'pause_task',
  'resume_task',
  'pause_run',
  'resume_run',
  'stop',
  'recover',
  'finish',
] as const;
export type GraphOrchestrationTransitionKind = (typeof GRAPH_ORCHESTRATION_TRANSITION_KINDS)[number];

export interface GraphOrchestrationAgentRun {
  task_id: string;
  cursor_agent_id?: string;
  backend_run_id?: string;
  dispatched_at: string;
}

export interface GraphOrchestrationTransition {
  transition_id: string;
  from_task_id: string | null;
  to_task_id: string | null;
  at: string;
  kind: GraphOrchestrationTransitionKind;
  detail?: string;
}

/** Persisted on `Project` while a task graph executes under Battleplan control. */
export interface GraphOrchestrationRunState {
  run_id: string;
  /** When set, only this task and its descendants participate in the run. */
  root_task_id?: string;
  /** When true with `root_task_id`, scope is descendants only (root is not dispatched). */
  descendants_only?: boolean;
  status: GraphOrchestrationRunStatus;
  started_at: string;
  updated_at: string;
  /** Tasks excluded from dispatch for this run (orchestrator "pause"). */
  paused_task_ids: string[];
  /** Tasks currently in flight (DOING / REVIEW with an agent run). */
  active_task_ids: string[];
  last_agent_runs: GraphOrchestrationAgentRun[];
  transitions: GraphOrchestrationTransition[];
  /** Upstream tasks outside scope or across graph partitions approved to unblock dispatch. */
  approved_external_prereq_ids?: string[];
}

export function orchestrationScopeTaskIds(
  rootTaskId: string | undefined,
  tasks: ProjectTask[],
  options?: { descendantsOnly?: boolean },
): Set<string> {
  if (!rootTaskId) return new Set(tasks.map((task) => task.task_id));
  const scoped = new Set(descendantTaskIds(rootTaskId, tasks));
  if (!options?.descendantsOnly) scoped.add(rootTaskId);
  return scoped;
}

export function orchestrationScopeForRun(
  run: GraphOrchestrationRunState,
  tasks: ProjectTask[],
): Set<string> {
  return orchestrationScopeTaskIds(run.root_task_id, tasks, {
    descendantsOnly: run.descendants_only,
  });
}

export function tasksInOrchestrationScope(
  tasks: ProjectTask[],
  scope: Set<string>,
): ProjectTask[] {
  return tasks.filter((task) => scope.has(task.task_id));
}

export function isTaskPausedByOrchestration(
  taskId: string,
  run: GraphOrchestrationRunState | undefined,
): boolean {
  return Boolean(run?.paused_task_ids.includes(taskId));
}

export function prerequisitesMetForOrchestration(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): boolean {
  return orchestrationPlanDependenciesSatisfied(task, tasks, edges, run);
}

/** Plan dependencies (task_graph_edges, synced with task brief / links) block dispatch when unsatisfied. */
export function orchestrationPlanDependenciesMet(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): boolean {
  return prerequisitesMetForOrchestration(task, tasks, edges, run);
}

/** Saved brief with missing required fields cannot be auto-dispatched (matches execute gating). */
export function orchestrationTaskBriefAllowsDispatch(task: ProjectTask): boolean {
  if (!task.brief) return true;
  return validateTaskBrief(task.brief).length === 0;
}

export function orchestrationDispatchBlockReason(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): string | undefined {
  if (task.status === 'BLOCKED') return 'status=BLOCKED';
  if (task.status !== 'TODO') return `status=${task.status}`;
  if (task.output_type === 'subproject') return 'output_type=subproject';
  if (!isDispatchableNodeKind(task.node_kind)) return `node_kind=${task.node_kind}`;
  if (!orchestrationPlanDependenciesMet(task, tasks, edges, run)) {
    const unmet = orchestrationUnmetDependencies(task, tasks, edges, run);
    if (unmet.some((row) => row.needs_approval)) return 'cross-graph dependencies need approval';
    return 'plan dependencies not met';
  }
  if (!orchestrationTaskBriefAllowsDispatch(task)) return 'incomplete task brief';
  if (!effectiveTaskExecutePrompt(task)) return 'missing execute prompt';
  if (run.paused_task_ids.includes(task.task_id)) return 'paused by orchestration';
  return undefined;
}

export function isOrchestrationDispatchCandidate(
  task: ProjectTask,
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): boolean {
  return orchestrationDispatchBlockReason(task, tasks, edges, run) === undefined;
}

export function compareOrchestrationDispatchOrder(a: ProjectTask, b: ProjectTask): number {
  return (a.order ?? 0) - (b.order ?? 0)
    || a.title.localeCompare(b.title)
    || a.task_id.localeCompare(b.task_id);
}

/** Scoped tasks that can execute now (dependencies satisfied, not paused, serial sibling rules). */
export function orchestrationExecutableTasks(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): ProjectTask[] {
  const scope = orchestrationScopeForRun(run, tasks);
  const scopedTasks = tasksInOrchestrationScope(tasks, scope);
  if (orchestrationScopeInFlight(scopedTasks, run)) return [];
  const ready = scopedTasks.filter(
    (task) => isOrchestrationDispatchCandidate(task, tasks, edges, run)
      && !run.paused_task_ids.includes(task.task_id),
  );
  return independentBatch(ready, tasks);
}

/** One Cursor agent interaction per advance: lowest `order`, then title. */
export function orchestrationDispatchBatch(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): ProjectTask[] {
  const executable = orchestrationExecutableTasks(tasks, edges, run);
  if (executable.length === 0) return [];
  const sorted = [...executable].sort(compareOrchestrationDispatchOrder);
  return [sorted[0]!];
}

export function terminalTaskIds(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope: Set<string>,
): string[] {
  const terminals: string[] = [];
  for (const taskId of scope) {
    const outgoing = outgoingEdges(taskId, edges).filter((edge) => scope.has(edge.to_task_id));
    if (outgoing.length === 0) terminals.push(taskId);
  }
  return terminals;
}

export function orchestrationScopedInFlightTasks(
  scoped: ProjectTask[],
  run: GraphOrchestrationRunState,
): ProjectTask[] {
  return scoped.filter(
    (task) => (task.status === 'DOING' || task.status === 'REVIEW')
      && !run.paused_task_ids.includes(task.task_id),
  );
}

function orchestrationScopeInFlight(
  scoped: ProjectTask[],
  run: GraphOrchestrationRunState,
): boolean {
  return orchestrationScopedInFlightTasks(scoped, run).length > 0;
}

/** Task ids to sync when orchestration is idle but scoped work is still DOING/REVIEW. */
export function orchestrationIdleNudgeTaskIds(
  run: GraphOrchestrationRunState,
  scoped: ProjectTask[],
): string[] {
  const inFlight = orchestrationScopedInFlightTasks(scoped, run);
  if (inFlight.length === 0) return [];
  const active = new Set(run.active_task_ids);
  const fromActive = run.active_task_ids.filter((id) => inFlight.some((task) => task.task_id === id));
  if (fromActive.length > 0) return fromActive;
  return inFlight.map((task) => task.task_id);
}

export function isOrchestrationRunComplete(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  run: GraphOrchestrationRunState,
): boolean {
  if (run.status === 'stopped') return true;
  const scope = orchestrationScopeForRun(run, tasks);
  const scoped = tasksInOrchestrationScope(tasks, scope);
  const inFlight = orchestrationScopeInFlight(scoped, run);
  if (inFlight) return false;
  if (run.status === 'completed') {
    return scoped.every((task) => {
      if (run.paused_task_ids.includes(task.task_id)) return true;
      return task.status === 'DONE' || task.status === 'ABANDONED';
    });
  }
  return scoped.every((task) => {
    if (run.paused_task_ids.includes(task.task_id)) return true;
    return task.status === 'DONE' || task.status === 'ABANDONED';
  });
}

/** True when stop/pause controls should work (including stale completed runs with agents still in flight). */
export function orchestrationRunAcceptsControl(
  run: GraphOrchestrationRunState | undefined,
  tasks: ProjectTask[],
): run is GraphOrchestrationRunState {
  if (!run) return false;
  if (isOrchestrationRunActive(run)) return true;
  if (run.status === 'completed') {
    const scope = orchestrationScopeForRun(run, tasks);
    const scoped = tasksInOrchestrationScope(tasks, scope);
    return orchestrationScopeInFlight(scoped, run);
  }
  return false;
}

export function healOrchestrationRunForControl(
  run: GraphOrchestrationRunState,
  tasks: ProjectTask[],
): GraphOrchestrationRunState {
  if (isOrchestrationRunActive(run)) return run;
  if (run.status === 'completed' && orchestrationRunAcceptsControl(run, tasks)) {
    return { ...run, status: 'running' };
  }
  return run;
}

/** Topological waves of tasks that could run when all upstream work is DONE (planning preview). */
export function planExecutionWaves(
  tasks: ProjectTask[],
  edges: TaskGraphEdge[],
  scope: Set<string>,
  pausedTaskIds: Set<string>,
): string[][] {
  const scopedIds = [...scope];
  const byId = new Map(tasks.map((task) => [task.task_id, task]));
  const remaining = new Set(
    scopedIds.filter((id) => {
      const task = byId.get(id);
      if (!task) return false;
      if (pausedTaskIds.has(id)) return false;
      return task.status !== 'DONE' && task.status !== 'ABANDONED';
    }),
  );
  const waves: string[][] = [];
  const simulatedDone = new Set(
    scopedIds.filter((id) => {
      const task = byId.get(id);
      return task?.status === 'DONE' || task?.status === 'ABANDONED';
    }),
  );
  let guard = 0;
  while (remaining.size > 0 && guard < scopedIds.length + 2) {
    guard += 1;
    const wave: string[] = [];
    for (const taskId of remaining) {
      const task = byId.get(taskId);
      if (!task) continue;
      const snapshot = tasks.map((item) => (
        simulatedDone.has(item.task_id) ? { ...item, status: 'DONE' as const } : item
      ));
      const simulated = snapshot.find((item) => item.task_id === taskId) ?? task;
      if (!prerequisitesMet(simulated, snapshot, edges, { includeTree: true })) continue;
      wave.push(taskId);
    }
    if (wave.length === 0) break;
    for (const taskId of wave) {
      remaining.delete(taskId);
      simulatedDone.add(taskId);
    }
    waves.push(wave);
  }
  return waves;
}

export function reconcileRunningTasks(
  tasks: ProjectTask[],
  run: GraphOrchestrationRunState,
): GraphOrchestrationRunState {
  const scope = orchestrationScopeForRun(run, tasks);
  const active_task_ids = tasks
    .filter((task) => scope.has(task.task_id)
      && (task.status === 'DOING' || task.status === 'REVIEW')
      && Boolean(task.cursor_agent_id || task.backend_run_id))
    .map((task) => task.task_id);

  const previousByTask = new Map(run.last_agent_runs.map((item) => [item.task_id, item]));
  const last_agent_runs: GraphOrchestrationAgentRun[] = tasks
    .filter((task) => scope.has(task.task_id) && (task.cursor_agent_id || task.backend_run_id))
    .map((task) => ({
      task_id: task.task_id,
      cursor_agent_id: task.cursor_agent_id,
      backend_run_id: task.backend_run_id,
      dispatched_at: previousByTask.get(task.task_id)?.dispatched_at ?? run.updated_at,
    }));

  return {
    ...run,
    active_task_ids,
    last_agent_runs,
  };
}

export function appendOrchestrationTransition(
  run: GraphOrchestrationRunState,
  kind: GraphOrchestrationTransitionKind,
  options?: {
    from_task_id?: string | null;
    to_task_id?: string | null;
    detail?: string;
    transition_id?: string;
    at?: string;
  },
): GraphOrchestrationRunState {
  const at = options?.at ?? new Date().toISOString();
  const transition: GraphOrchestrationTransition = {
    transition_id: options?.transition_id ?? `tr-${run.transitions.length + 1}`,
    from_task_id: options?.from_task_id ?? null,
    to_task_id: options?.to_task_id ?? null,
    at,
    kind,
    detail: options?.detail,
  };
  const transitions = [...run.transitions, transition];
  return {
    ...run,
    transitions: transitions.length > 500 ? transitions.slice(-500) : transitions,
    updated_at: at,
  };
}

export function newGraphOrchestrationRun(
  rootTaskId: string | undefined,
  runId: string,
  at: string,
  options?: { descendantsOnly?: boolean },
): GraphOrchestrationRunState {
  let run: GraphOrchestrationRunState = {
    run_id: runId,
    root_task_id: rootTaskId,
    descendants_only: options?.descendantsOnly,
    status: 'running',
    started_at: at,
    updated_at: at,
    paused_task_ids: [],
    active_task_ids: [],
    approved_external_prereq_ids: [],
    last_agent_runs: [],
    transitions: [],
  };
  run = appendOrchestrationTransition(run, 'start', {
    detail: rootTaskId ? `root ${rootTaskId}` : 'project graph',
    at,
  });
  return run;
}

export function isOrchestrationRunActive(run: GraphOrchestrationRunState | undefined): boolean {
  return run?.status === 'running' || run?.status === 'paused';
}

export function orchestrationRunLabel(run: GraphOrchestrationRunState | undefined): string | null {
  if (!run || run.status === 'idle') return null;
  const scope = run.root_task_id ? `subtree ${run.root_task_id}` : 'project graph';
  return `${run.status} · ${scope}`;
}
