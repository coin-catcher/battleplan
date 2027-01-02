import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode, zoomOutMindmapStage } from './helpers/mindmap-click';
import { stabilizeMindmapProjectForE2E } from '../src/app/core/e2e-mindmap-project-stable';
import { computeMindmapPlacementPatch } from '../src/app/core/mindmap-drag-pipeline';
import { MINDMAP_PLACEMENT_VERSION } from '../src/app/core/mindmap';

test.describe('Parallel orchestration (Electron)', () => {
  test('mindmap shows multiple DOING nodes at once', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-parallel-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project, tasks } = await seedElectronUserDataProjects(projectsRoot);
    const { FileRepository } = await import('../electron/file-repository');
    const repo = new FileRepository(projectsRoot);
    const parallelIds = ['code-a', 'code-b', 'brain-a', 'brain-b', 'arch-a'];
    for (const taskId of parallelIds) {
      const row = tasks.find((t) => t.task_id === taskId);
      if (!row) continue;
      row.status = 'DOING';
      row.cursor_agent_id = `agent-${taskId}`;
      await repo.saveTask(row);
    }
    const allTasks = await repo.listTasks(project.project_id);
    let stableProject = stabilizeMindmapProjectForE2E({
      ...project,
      mindmap_placement_version: MINDMAP_PLACEMENT_VERSION,
    });
    const placementPatch = computeMindmapPlacementPatch(stableProject, allTasks);
    if (placementPatch) {
      for (const row of placementPatch.tasks) {
        const task = allTasks.find((item) => item.task_id === row.task_id);
        if (task) await repo.saveTask({ ...task, map_x: row.map_x, map_y: row.map_y });
      }
      stableProject = {
        ...stableProject,
        ...placementPatch.project,
        mindmap_placement_version: MINDMAP_PLACEMENT_VERSION,
      };
    }
    await repo.saveProject(stableProject);

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 90_000 });
      await clickMindmapNode(window, 'project');
      const doingNodes = window.locator('.map-node[data-status="DOING"]');
      await expect(doingNodes).toHaveCount(parallelIds.length, { timeout: 30_000 });
      await zoomOutMindmapStage(window, 8);
      await window.waitForTimeout(300);
      await window.locator('.map-stage').screenshot({
        path: 'docs/reports/screenshots/electron-orchestration-parallel-doing.png',
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});