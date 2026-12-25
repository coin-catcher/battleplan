import type { Project, ProjectTask } from './models';

export type CursorRunMode = 'agent' | 'plan';

export function cursorRunModeFromUsePlanFlag(usePlan?: boolean): CursorRunMode | undefined {
  if (usePlan === undefined) return undefined;
  return usePlan ? 'plan' : 'agent';
}

export function usePlanModeFromRunMode(mode?: CursorRunMode): boolean | undefined {
  if (mode === 'plan') return true;
  if (mode === 'agent') return false;
  return undefined;
}

export function parseCursorRunMode(value: unknown): CursorRunMode | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'plan') return 'plan';
  if (normalized === 'agent') return 'agent';
  return undefined;
}

/** Parse mode from GET /v1/agents/{id} payloads (tolerant of field names). */
export function parseCursorAgentPayloadMode(record: Record<string, unknown>): CursorRunMode | undefined {
  const direct = parseCursorRunMode(record['mode']);
  if (direct) return direct;
  const defaultMode = parseCursorRunMode(record['defaultMode']);
  if (defaultMode) return defaultMode;
  const settings = record['settings'] && typeof record['settings'] === 'object'
    ? record['settings'] as Record<string, unknown>
    : undefined;
  if (settings) {
    const nested = parseCursorRunMode(settings['mode']);
    if (nested) return nested;
  }
  return undefined;
}

export function inferCursorRunModeFromRuns(
  runs: { mode?: CursorRunMode }[],
): CursorRunMode | undefined {
  for (const run of runs) {
    if (run.mode) return run.mode;
  }
  return undefined;
}

export function resolveProjectCursorRunMode(project: Project): CursorRunMode {
  const fromFlag = cursorRunModeFromUsePlanFlag(project.cursor_use_plan_mode);
  if (fromFlag) return fromFlag;
  return 'plan';
}

export function resolveTaskCursorRunMode(
  task: ProjectTask,
  project: Project,
  libraryDefaultMode: CursorRunMode,
): CursorRunMode {
  const taskFlag = cursorRunModeFromUsePlanFlag(task.cursor_use_plan_mode);
  if (taskFlag) return taskFlag;
  if (!task.cursor_agent_id) {
    const projectFlag = cursorRunModeFromUsePlanFlag(project.cursor_use_plan_mode);
    if (projectFlag) return projectFlag;
  }
  return libraryDefaultMode;
}

export function resolveCursorUsePlanModeForUi(
  stored: boolean | undefined,
  inferred: boolean | undefined,
): boolean {
  if (stored !== undefined) return stored;
  if (inferred !== undefined) return inferred;
  return false;
}