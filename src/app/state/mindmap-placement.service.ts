import { Injectable, inject } from '@angular/core';
import { BattleplanApi } from '../api/battleplan-api.service';
import {
  layoutMindmapOptionsForProject,
  placeTaskOnMindmapForTask,
  resolvePersistedMindmapPin,
} from '../core/mindmap';
import { shouldApplyFramedMindmapLayout } from '../core/mindmap-drag-pipeline';
import type { LayoutMindmapOptions } from '../core/mindmap';
import type { Project, ProjectTask } from '../core/models';

/**
 * Single Angular entry point for reading layout options and persisting mindmap pins.
 * All task/project map_x/map_y writes from the UI should go through this service.
 */
@Injectable({ providedIn: 'root' })
export class MindmapPlacementService {
  private readonly api = inject(BattleplanApi);

  layoutOptions(
    project: Pick<Project, 'mindmap_placement_version' | 'map_x' | 'map_y'> | null | undefined,
    tasks: Pick<ProjectTask, 'map_x' | 'map_y'>[],
    draggingMindmap: boolean,
  ): { layoutOptions: LayoutMindmapOptions; useFramedCoordinates: boolean } {
    const layoutOptions = layoutMindmapOptionsForProject(project, tasks);
    const useFramedCoordinates = shouldApplyFramedMindmapLayout(project, tasks, layoutOptions, draggingMindmap);
    return { layoutOptions, useFramedCoordinates };
  }

  projectPin(
    project: Pick<Project, 'map_x' | 'map_y'> | null | undefined,
    dragPin?: { x: number; y: number },
  ): { x: number; y: number } | undefined {
    if (dragPin) return dragPin;
    return project ? resolvePersistedMindmapPin(project.map_x, project.map_y) : undefined;
  }

  taskWithDragPin(
    task: ProjectTask,
    dragPin?: { x: number; y: number },
  ): ProjectTask {
    return dragPin ? { ...task, map_x: dragPin.x, map_y: dragPin.y } : task;
  }

  clampTaskCenter(
    x: number,
    y: number,
    task: Pick<ProjectTask, 'output_type' | 'node_kind'>,
  ): { x: number; y: number } {
    return placeTaskOnMindmapForTask(x, y, task);
  }

  async persistProjectPin(project: Project, x: number, y: number): Promise<Project> {
    return this.api.updateProject(project.project_id, {
      map_x: Math.round(x),
      map_y: Math.round(y),
    });
  }

  async persistTaskPin(
    projectId: string,
    task: ProjectTask,
    x: number,
    y: number,
  ): Promise<ProjectTask> {
    const placed = placeTaskOnMindmapForTask(x, y, task);
    return this.api.updateTask(projectId, task.task_id, {
      map_x: placed.x,
      map_y: placed.y,
    });
  }
}