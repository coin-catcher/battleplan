import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode, zoomOutMindmapStage } from './helpers/mindmap-click';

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
    await repo.saveProject({
      ...project,
      mindmap_placement_version: 4,
      graph_recovery_completed_at: '2026-01-01T00:00:00.000Z',
    });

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
      await window.locator('.map-frame').screenshot({
        path: 'docs/reports/screenshots/electron-orchestration-parallel-doing.png',
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});