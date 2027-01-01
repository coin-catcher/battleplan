import type { Project } from './models';

/** E2E/browser seeds: show full task graph (no interactive recovery gate on cycle edges). */
export function stabilizeMindmapProjectForE2E(project: Project): Project {
  return {
    ...project,
    graph_recovery_completed_at: project.graph_recovery_completed_at ?? '2026-01-01T00:00:00.000Z',
    task_graph_allow_accidental_cycles: true,
    task_graph_validation_issue: undefined,
    graph_recovery_session: undefined,
  };
}