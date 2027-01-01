import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';

async function launchMindmapForSeed(userData: string) {
  const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
  const app = await electron.launch({
    args: [mainPath, `--user-data-dir=${userData}`],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
  });
  const window = await app.firstWindow();
  await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
  return { app, window };
}

test.describe('ANALYZE task status (Electron)', () => {
  test('mindmap node is red in ANALYZE', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analyze-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    await seedElectronUserDataProjects(projectsRoot);
    const { FileRepository } = await import('../electron/file-repository');
    const repo = new FileRepository(projectsRoot);
    const task = await repo.getTask('code-a');
    if (!task) throw new Error('Seed task code-a missing');
    task.status = 'ANALYZE';
    task.analyze_state = { started_at: new Date().toISOString(), phase: 'awaiting_structural' };
    await repo.saveTask(task);

    const { app, window } = await launchMindmapForSeed(userData);
    try {
      const analyzeNode = window.locator('.map-node[data-node-id="code-a"]');
      await analyzeNode.waitFor({ timeout: 90_000 });
      await expect(analyzeNode).toHaveAttribute('data-status', 'ANALYZE');
      const analyzeBg = await analyzeNode.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(analyzeBg).toBe('rgb(214, 69, 69)');
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-task-analyze-red.png', fullPage: true });
    } finally {
      await app.close();
    }
  });

  test('mindmap node is green after ANALYZE completes to DONE', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analyze-done-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    await seedElectronUserDataProjects(projectsRoot);
    const { FileRepository } = await import('../electron/file-repository');
    const repo = new FileRepository(projectsRoot);
    const task = await repo.getTask('code-a');
    if (!task) throw new Error('Seed task code-a missing');
    task.status = 'DONE';
    task.analyze_state = undefined;
    await repo.saveTask(task);

    const { app, window } = await launchMindmapForSeed(userData);
    try {
      const doneNode = window.locator('.map-node[data-node-id="code-a"]');
      await doneNode.waitFor({ timeout: 90_000 });
      await expect(doneNode).toHaveAttribute('data-status', 'DONE');
      const doneBg = await doneNode.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(doneBg).toBe('rgb(47, 143, 91)');
      await clickMindmapNode(window, 'code-a');
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-task-analyze-done.png', fullPage: true });
    } finally {
      await app.close();
    }
  });
});