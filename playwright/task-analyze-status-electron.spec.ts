import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';

const ANALYZE_FILL = 'rgb(214, 69, 69)';
const DONE_FILL = 'rgb(47, 143, 91)';

async function launchMindmap(userData: string) {
  const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
  const app = await electron.launch({
    args: [mainPath, `--user-data-dir=${userData}`],
    env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
  });
  const window = await app.firstWindow();
  await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
  await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
  return { app, window };
}

async function expectTaskNodeVisual(
  node: Locator,
  expected: { status: string; backgroundColor: string; borderStyle?: string },
): Promise<void> {
  await expect(node).toHaveAttribute('data-status', expected.status);
  await expect(node).toHaveAttribute('data-node-id', 'code-a');
  const styles = await node.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      backgroundColor: cs.backgroundColor,
      borderColor: cs.borderColor,
      borderStyle: cs.borderStyle,
      borderWidth: cs.borderWidth,
    };
  });
  expect(styles.backgroundColor).toBe(expected.backgroundColor);
  expect(parseFloat(styles.borderWidth)).toBeGreaterThan(0);
  expect(styles.borderColor).toMatch(/^rgb/);
  if (expected.borderStyle) {
    expect(styles.borderStyle).toBe(expected.borderStyle);
  }
}

async function focusTaskNode(page: Page, nodeId: string): Promise<Locator> {
  const project = page.locator('.map-node[data-node-id="project"]');
  const task = page.locator(`.map-node.task[data-node-id="${nodeId}"], .map-node[data-node-id="${nodeId}"]:not(.circle)`);
  await task.waitFor({ timeout: 90_000 });
  await expect(project).toBeVisible();
  await clickMindmapNode(page, nodeId);
  return task;
}

test.describe('ANALYZE task status (Electron)', () => {
  test('task node is solid red in ANALYZE with visible label', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analyze-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    await seedElectronUserDataProjects(projectsRoot);
    const { FileRepository } = await import('../electron/file-repository');
    const repo = new FileRepository(projectsRoot);
    const task = await repo.getTask('code-a');
    if (!task) throw new Error('Seed task code-a missing');
    task.status = 'ANALYZE';
    task.title = 'Code task A';
    task.analyze_state = { started_at: new Date().toISOString(), phase: 'awaiting_structural' };
    await repo.saveTask(task);

    const { app, window } = await launchMindmap(userData);
    try {
      await expect(window.getByTestId('graph-recovery-banner')).toHaveCount(0);
      const node = await focusTaskNode(window, 'code-a');
      await expect(node).toContainText('Code task A');
      await expectTaskNodeVisual(node, { status: 'ANALYZE', backgroundColor: ANALYZE_FILL, borderStyle: 'solid' });
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-task-analyze-red.png', fullPage: true });
    } finally {
      await app.close();
    }
  });

  test('same task node is green in DONE after analyze completes', async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analyze-done-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    await seedElectronUserDataProjects(projectsRoot);
    const { FileRepository } = await import('../electron/file-repository');
    const repo = new FileRepository(projectsRoot);
    const task = await repo.getTask('code-a');
    if (!task) throw new Error('Seed task code-a missing');
    task.status = 'DONE';
    task.title = 'Code task A';
    task.analyze_state = undefined;
    await repo.saveTask(task);

    const { app, window } = await launchMindmap(userData);
    try {
      const node = await focusTaskNode(window, 'code-a');
      await expectTaskNodeVisual(node, { status: 'DONE', backgroundColor: DONE_FILL, borderStyle: 'solid' });
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-task-analyze-done.png', fullPage: true });
    } finally {
      await app.close();
    }
  });
});