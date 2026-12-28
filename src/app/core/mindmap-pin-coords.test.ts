import { describe, expect, it } from 'vitest';
import {
  isFramedWorldMapPin,
  mergeTaskMapPinFromTaskGraphsOverlay,
} from './mindmap-pin-coords';
import { MINDMAP_PLACEMENT_VERSION } from './mindmap';
import type { Project, ProjectTask } from './models';

function task(partial: Partial<ProjectTask> & Pick<ProjectTask, 'task_id'>): ProjectTask {
  return {
    project_id: 'p',
    title: 'T',
    prompt: 'x',
    dependencies: [],
    status: 'TODO',
    output_type: 'code',
    order: 0,
    created_at: '',
    updated_at: '',
    ...partial,
  };
}

describe('mindmap pin coords', () => {
  it('detects framed world pins', () => {
    expect(isFramedWorldMapPin(120, 140)).toBe(false);
    expect(isFramedWorldMapPin(6400, 6500)).toBe(true);
  });

  it('keeps local framed pins when git overlay has legacy pins', () => {
    const project = { mindmap_placement_version: MINDMAP_PLACEMENT_VERSION } as Project;
    const local = task({ task_id: 't1', map_x: 6200, map_y: 6300 });
    const merged = mergeTaskMapPinFromTaskGraphsOverlay(
      local,
      { task_id: 't1', title: 'T', status: 'TODO', output_type: 'code', order: 0, map_x: 120, map_y: 140, dependencies: [] },
      project,
    );
    expect(merged.map_x).toBe(6200);
    expect(merged.map_y).toBe(6300);
  });

  it('applies framed git pins when local pins are missing', () => {
    const project = { mindmap_placement_version: MINDMAP_PLACEMENT_VERSION } as Project;
    const local = task({ task_id: 't1' });
    const merged = mergeTaskMapPinFromTaskGraphsOverlay(
      local,
      { task_id: 't1', title: 'T', status: 'TODO', output_type: 'code', order: 0, map_x: 7000, map_y: 7100, dependencies: [] },
      project,
    );
    expect(merged.map_x).toBe(7000);
    expect(merged.map_y).toBe(7100);
  });

  it('legacy projects still overlay git node pins when present', () => {
    const project = { mindmap_placement_version: 2 } as Project;
    const local = task({ task_id: 't1', map_x: 200, map_y: 210 });
    const merged = mergeTaskMapPinFromTaskGraphsOverlay(
      local,
      { task_id: 't1', title: 'T', status: 'TODO', output_type: 'code', order: 0, map_x: 120, map_y: 140, dependencies: [] },
      project,
    );
    expect(merged.map_x).toBe(120);
    expect(merged.map_y).toBe(140);
  });
});