import {
  LEGACY_MINDMAP_PIN_MAX,
  mindmapUsesFramedCoordinates,
  resolvePersistedMindmapPin,
} from './mindmap';
import type { Project, ProjectTask } from './models';
import type { TaskGraphsNodeRecord } from './task-graphs-document';

/** World-canvas pin (v4+), not legacy top-left cluster coordinates. */
export function isFramedWorldMapPin(mapX?: number, mapY?: number): boolean {
  const pin = resolvePersistedMindmapPin(mapX, mapY);
  return pin !== undefined && pin.x > LEGACY_MINDMAP_PIN_MAX + 400;
}

/**
 * Resolve task map pins when merging task_graphs.json nodes into local tasks.
 * Framed projects never downgrade local framed pins to legacy git pins.
 */
export function mergeTaskMapPinFromTaskGraphsOverlay(
  local: ProjectTask,
  node: TaskGraphsNodeRecord | undefined,
  project: Pick<Project, 'mindmap_placement_version'>,
): Pick<ProjectTask, 'map_x' | 'map_y'> {
  if (mindmapUsesFramedCoordinates(project.mindmap_placement_version)) {
    if (isFramedWorldMapPin(local.map_x, local.map_y)) {
      return { map_x: local.map_x, map_y: local.map_y };
    }
    if (node && isFramedWorldMapPin(node.map_x, node.map_y)) {
      return { map_x: node.map_x, map_y: node.map_y };
    }
    return { map_x: local.map_x, map_y: local.map_y };
  }
  return {
    map_x: node?.map_x ?? local.map_x,
    map_y: node?.map_y ?? local.map_y,
  };
}