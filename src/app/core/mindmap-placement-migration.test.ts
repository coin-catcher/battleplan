import { describe, expect, it } from 'vitest';
import {
  captureMindmapPlacementLegacySnapshot,
  mindmapNeedsInteractivePlacementMigration,
  mindmapPlacementPendingRevertSnapshot,
  mindmapPlacementRevertPatch,
  mindmapPlacementVersionOnlyPatch,
} from './mindmap-placement-migration';
import { computeMindmapPlacementPatch } from './mindmap-drag-pipeline';
import { MINDMAP_PLACEMENT_VERSION } from './mindmap';
import type { Project, ProjectTask } from './models';
import {
  mindmapBrowserSeedPayloadLegacy,
} from '../../../e2e/seed-indexeddb';

describe('mindmap placement migration', () => {
  it('detects interactive migration for legacy pile projects', () => {
    const seed = mindmapBrowserSeedPayloadLegacy();
    expect(mindmapNeedsInteractivePlacementMigration(seed.project, seed.tasks)).toBe(true);
    expect(mindmapPlacementVersionOnlyPatch(seed.project, seed.tasks)).toBeNull();
  });

  it('captures snapshot and builds revert patch that matches original pins', () => {
    const seed = mindmapBrowserSeedPayloadLegacy();
    const snapshot = captureMindmapPlacementLegacySnapshot(seed.project, seed.tasks);
    const revert = mindmapPlacementRevertPatch(snapshot);
    expect(revert.project.map_x).toBe(seed.project.map_x);
    expect(revert.project.map_y).toBe(seed.project.map_y);
    expect(revert.project.mindmap_placement_version).toBe(seed.project.mindmap_placement_version);
    expect(revert.tasks).toHaveLength(seed.tasks.length);
    for (const task of seed.tasks) {
      const row = revert.tasks.find((item) => item.task_id === task.task_id);
      expect(row?.map_x).toBe(task.map_x);
      expect(row?.map_y).toBe(task.map_y);
    }
  });

  it('applies forward patch then revert patch restores legacy coordinates', () => {
    const seed = mindmapBrowserSeedPayloadLegacy();
    const forward = computeMindmapPlacementPatch(seed.project, seed.tasks)!;
    expect(forward.tasks.length).toBeGreaterThan(0);
    expect(forward.project.mindmap_placement_version).toBe(MINDMAP_PLACEMENT_VERSION);

    const snapshot = captureMindmapPlacementLegacySnapshot(seed.project, seed.tasks);
    const revert = mindmapPlacementRevertPatch(snapshot);
    expect(revert.project.mindmap_placement_version).toBe(3);
    expect(revert.tasks[0].map_x).toBeLessThan(500);
  });

  it('reads a pending revert snapshot from the project when ids match', () => {
    const seed = mindmapBrowserSeedPayloadLegacy();
    const snapshot = captureMindmapPlacementLegacySnapshot(seed.project, seed.tasks);
    const withPending = { ...seed.project, mindmap_placement_pending_revert: snapshot };
    expect(mindmapPlacementPendingRevertSnapshot(withPending)).toEqual(snapshot);
    expect(mindmapPlacementPendingRevertSnapshot({ ...withPending, project_id: 'other' })).toBeNull();
  });

  it('does not require interactive migration when only placement version lags framed pins', () => {
    const center = 6400;
    const project: Project = {
      project_id: 'p',
      title: 'P',
      prompt: '',
      map_x: center,
      map_y: center,
      mindmap_placement_version: 3,
    } as Project;
    const tasks: ProjectTask[] = [{
      task_id: 't1',
      project_id: 'p',
      title: 'T',
      prompt: 'x',
      dependencies: [],
      status: 'TODO',
      output_type: 'code',
      order: 0,
      map_x: center + 200,
      map_y: center + 100,
      created_at: '',
      updated_at: '',
    }];
    expect(mindmapNeedsInteractivePlacementMigration(project, tasks)).toBe(false);
    const versionOnly = mindmapPlacementVersionOnlyPatch(project, tasks);
    expect(versionOnly?.project.mindmap_placement_version).toBe(MINDMAP_PLACEMENT_VERSION);
    expect(versionOnly?.tasks).toHaveLength(0);
  });
});