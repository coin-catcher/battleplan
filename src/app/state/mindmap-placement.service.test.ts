import { describe, expect, it, vi } from 'vitest';
import { MindmapPlacementService } from './mindmap-placement.service';
import type { BattleplanApi } from '../api/battleplan-api.service';
import type { Project, ProjectTask } from '../core/models';
import { MINDMAP_PLACEMENT_VERSION } from '../core/mindmap';

function task(): ProjectTask {
  return {
    task_id: 't1',
    project_id: 'p1',
    title: 'T',
    prompt: 'x',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    map_x: 6400,
    map_y: 6400,
    created_at: '',
    updated_at: '',
  };
}

function serviceWithApi(api: Partial<BattleplanApi>): MindmapPlacementService {
  const service = Object.create(MindmapPlacementService.prototype) as MindmapPlacementService;
  (service as unknown as { api: BattleplanApi }).api = api as BattleplanApi;
  return service;
}

describe('MindmapPlacementService', () => {
  it('persists task pins only through updateTask', async () => {
    const updateTask = vi.fn(async () => ({ ...task(), map_x: 6500, map_y: 6600 }));
    const service = serviceWithApi({ updateTask });

    const result = await service.persistTaskPin('p1', task(), 6500, 6600);
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith('p1', 't1', { map_x: 6500, map_y: 6600 });
    expect(result.map_x).toBe(6500);
  });

  it('uses framed coordinates for v4 projects even with legacy-looking tasks', () => {
    const service = serviceWithApi({});
    const project = {
      mindmap_placement_version: MINDMAP_PLACEMENT_VERSION,
      map_x: 6400,
      map_y: 6400,
    } as Project;
    const { useFramedCoordinates } = service.layoutOptions(project, [{ map_x: 120, map_y: 140 } as ProjectTask], false);
    expect(useFramedCoordinates).toBe(true);
  });
});