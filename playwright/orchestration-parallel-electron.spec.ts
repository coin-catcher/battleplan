import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';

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
    const run = {
      run_id: 'run-parallel-e2e',
      status: 'running' as const,
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      paused_task_ids: [] as string[],
      active_task_ids: parallelIds,
      approved_external_prereq_ids: [] as string[],
      last_agent_runs: [],
      transitions: [],
    };
    await repo.saveProject({ ...project, graph_orchestration: run });

    const app = await electron.launch({
      args: [mainPath, `--user-data-dir=${userData}`],
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
    });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      const doingNodes = window.locator('.map-node[data-status="DOING"]');
      await expect(doingNodes).toHaveCount(parallelIds.length, { timeout: 15_000 });
      await window.screenshot({
        path: '/opt/cursor/artifacts/electron-orchestration-parallel-doing.png',
        fullPage: true,
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});