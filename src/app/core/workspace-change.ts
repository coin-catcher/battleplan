/** Coarse-grained workspace mutation hints for live UI refresh (orchestration, mindmap). */
export type WorkspaceChangeArea =
  | 'project'
  | 'tasks'
  | 'orchestration'
  | 'ledger'
  | 'needs_attention'
  | 'messages';

export interface WorkspaceChangeEvent {
  project_id: string;
  areas: WorkspaceChangeArea[];
  at: string;
  /** Monotonic per-project sequence for coalescing. */
  seq: number;
}

export type WorkspaceChangeListener = (event: WorkspaceChangeEvent) => void;

export class WorkspaceChangeBus {
  private seqByProject = new Map<string, number>();
  private listeners = new Set<WorkspaceChangeListener>();

  subscribe(listener: WorkspaceChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(projectId: string, areas: WorkspaceChangeArea[], at: string): void {
    const next = (this.seqByProject.get(projectId) ?? 0) + 1;
    this.seqByProject.set(projectId, next);
    const event: WorkspaceChangeEvent = { project_id: projectId, areas, at, seq: next };
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // UI listeners must not break engine paths.
      }
    }
  }
}

export function mergeWorkspaceAreas(
  current: WorkspaceChangeArea[],
  incoming: WorkspaceChangeArea[],
): WorkspaceChangeArea[] {
  return [...new Set([...current, ...incoming])];
}