/** Git-relative Battleplan storage layout (v2). Local BATTLEPLAN_ROOT mirrors these paths under each project workspace. */

export const BATTLEPLAN_STORAGE_VERSION = 3;

export function battleplanProjectsRoot(): string {
  return 'battleplan/projects';
}

export function battleplanProjectDir(projectId: string): string {
  return `${battleplanProjectsRoot()}/${projectId}`;
}

/** Git-syncable task graph document (edges, mindmap coords, task briefs for graph nodes). */
export function battleplanProjectTaskGraphsPath(projectId: string): string {
  return `${battleplanProjectDir(projectId)}/task_graphs.json`;
}

/** Git-syncable decision ledger for a project (graph-scoped decisions by default). */
export function battleplanProjectDecisionLedgerPath(projectId: string): string {
  return `${battleplanProjectDir(projectId)}/decision_ledger.json`;
}

export function battleplanProjectJsonPath(projectId: string): string {
  return `${battleplanProjectDir(projectId)}/project.json`;
}

export function battleplanTaskDir(projectId: string, taskId: string): string {
  return `${battleplanProjectDir(projectId)}/tasks/${taskId}`;
}

export function battleplanTaskInputsDir(projectId: string, taskId: string): string {
  return `${battleplanTaskDir(projectId, taskId)}/inputs`;
}

export function battleplanTaskOutputsDir(projectId: string, taskId: string): string {
  return `${battleplanTaskDir(projectId, taskId)}/outputs`;
}

export function battleplanTaskRepoPath(projectId: string, taskId: string): string {
  return `${battleplanTaskOutputsDir(projectId, taskId)}/`;
}

export function battleplanSubprojectTasksDir(projectId: string, subprojectId: string): string {
  return `${battleplanProjectDir(projectId)}/subprojects/${subprojectId}/tasks`;
}

export function battleplanWorkflowsDir(projectId: string): string {
  return `${battleplanProjectDir(projectId)}/workflows`;
}

export function battleplanTaskTemplatesDir(projectId: string): string {
  return `${battleplanProjectDir(projectId)}/task_templates`;
}

/** Legacy research folder under repo root (v1). */
export function legacyResearchTaskPath(projectId: string, taskId: string): string {
  return `research/${projectId}/${taskId}/`;
}

export function isLegacyResearchRepoPath(path: string): boolean {
  return /^research\/[^/]+\/[^/]+\/?$/.test(path.replace(/\\/g, '/'));
}

export interface TaskOutputManifestEntry {
  path: string;
  description?: string;
  from_task_id?: string;
  edge_kind?: string;
  created_at?: string;
  mime?: string;
}

export interface TaskOutputManifest {
  entries: TaskOutputManifestEntry[];
  updated_at: string;
}
