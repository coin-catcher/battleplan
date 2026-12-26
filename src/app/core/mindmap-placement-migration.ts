import type { Project, ProjectTask } from './models';
import { computeMindmapPlacementPatch, type MindmapPlacementPatch } from './mindmap-drag-pipeline';
import { MINDMAP_PLACEMENT_VERSION, mindmapUsesFramedCoordinates } from './mindmap';

/** Coordinates captured before a one-time legacy → framed world migration (for revert). */
export interface MindmapPlacementLegacySnapshot {
  project_id: string;
  project: {
    map_x?: number;
    map_y?: number;
    mindmap_placement_version?: number;
  };
  tasks: Pick<ProjectTask, 'task_id' | 'map_x' | 'map_y'>[];
}

export function captureMindmapPlacementLegacySnapshot(
  project: Project,
  tasks: ProjectTask[],
): MindmapPlacementLegacySnapshot {
  return {
    project_id: project.project_id,
    project: {
      map_x: project.map_x,
      map_y: project.map_y,
      mindmap_placement_version: project.mindmap_placement_version,
    },
    tasks: tasks.map((task) => ({
      task_id: task.task_id,
      map_x: task.map_x,
      map_y: task.map_y,
    })),
  };
}

/** True when stored pins must be rewritten (legacy pile, sentinels, collisions, mixed spaces). */
export function mindmapNeedsInteractivePlacementMigration(
  project: Project,
  tasks: ProjectTask[],
): boolean {
  if (mindmapUsesFramedCoordinates(project.mindmap_placement_version)) {
    const patch = computeMindmapPlacementPatch(project, tasks);
    return patch !== null && patch.tasks.length > 0;
  }
  const patch = computeMindmapPlacementPatch(project, tasks);
  return patch !== null && patch.tasks.length > 0;
}

/** Version bump only (pins already framed) — safe to apply without user review. */
export function mindmapPlacementVersionOnlyPatch(
  project: Project,
  tasks: ProjectTask[],
): MindmapPlacementPatch | null {
  const patch = computeMindmapPlacementPatch(project, tasks);
  if (!patch || patch.tasks.length > 0) return null;
  return patch;
}

export function mindmapPlacementRevertPatch(
  snapshot: MindmapPlacementLegacySnapshot,
): MindmapPlacementPatch {
  return {
    project: {
      project_id: snapshot.project_id,
      map_x: snapshot.project.map_x,
      map_y: snapshot.project.map_y,
      mindmap_placement_version: snapshot.project.mindmap_placement_version ?? 0,
    },
    tasks: snapshot.tasks.map((task) => ({
      task_id: task.task_id,
      map_x: task.map_x,
      map_y: task.map_y,
    })),
  };
}

export const MINDMAP_PLACEMENT_MIGRATE_OFFER_TITLE = 'Convert mindmap coordinates';
export const MINDMAP_PLACEMENT_MIGRATE_OFFER_BODY =
  'This project’s mindmap still uses the legacy coordinate format (small top-left pins). '
  + 'Battleplan can lay out nodes on the large world canvas once so drags and saves stick. '
  + 'You can review the new layout and revert to the legacy coordinates if you prefer.';
export const MINDMAP_PLACEMENT_MIGRATE_REVIEW_TITLE = 'Review converted mindmap layout';
export const MINDMAP_PLACEMENT_MIGRATE_REVIEW_BODY =
  'Nodes now use the new world-coordinate format. Pan the mindmap behind this dialog to inspect positions. '
  + 'Accept to keep this layout, or Revert to restore the original legacy coordinates.';

export function mindmapPlacementPendingRevertSnapshot(
  project: Pick<Project, 'project_id' | 'mindmap_placement_pending_revert'> | null | undefined,
): MindmapPlacementLegacySnapshot | null {
  const snapshot = project?.mindmap_placement_pending_revert;
  if (!snapshot || snapshot.project_id !== project?.project_id) return null;
  return snapshot;
}