import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';

const EXTERNAL_URL = 'https://example.test/battleplan-e2e-external-link';

test.describe('External links (Electron)', () => {
  test('chat link does not open a new BrowserWindow and logs openExternal', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-links-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project } = await seedElectronUserDataProjects(projectsRoot);
    const logPath = path.join(tempRoot, 'open-external.log');
    await fs.writeFile(logPath, '', 'utf8');

    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);
    await repo.saveMessage({
      message_id: 'msg-e2e-link',
      scope: 'project',
      project_id: project.project_id,
      role: 'assistant',
      content: `See [workflow run](${EXTERNAL_URL}) for details.`,
      created_at: '2026-01-01T18:00:00.000Z',
    });

    const app = await launchBattleplanElectron({
      mainPath,
      userDataDir: userData,
      env: { BATTLEPLAN_TEST_OPEN_EXTERNAL_LOG: logPath },
    });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      await clickMindmapNode(window, 'project');
      await expect(window.getByRole('tab', { name: 'Chat' })).toBeVisible({ timeout: 20_000 });
      await window.getByRole('tab', { name: 'Chat' }).click();
      await expect(window.locator('.chat-transcript-scroll')).toContainText('workflow run', { timeout: 30_000 });
      const link = window.locator('.chat-transcript-scroll a[href]').filter({ hasText: 'workflow run' });
      await expect(link).toBeVisible({ timeout: 15_000 });
      await expect(link).toHaveAttribute('title', EXTERNAL_URL);

      const beforeWindows = app.windows().length;
      await link.click({ noWaitAfter: true });
      await window.waitForTimeout(400);
      expect(app.windows().length).toBe(beforeWindows);

      const log = await fs.readFile(logPath, 'utf8');
      expect(log).toContain(EXTERNAL_URL);

      await link.click({ button: 'right' });
      const copyMenu = window.locator('.bp-link-context-menu');
      await expect(copyMenu).toBeVisible({ timeout: 5_000 });
      await expect(copyMenu.getByRole('button', { name: 'Copy link' })).toBeVisible();
      const menuBox = await copyMenu.boundingBox();
      expect(menuBox).toBeTruthy();
      await window.screenshot({
        path: 'docs/reports/screenshots/electron-chat-external-link-tooltip.png',
        clip: {
          x: Math.max(0, menuBox!.x - 12),
          y: Math.max(0, menuBox!.y - 12),
          width: menuBox!.width + 24,
          height: menuBox!.height + 24,
        },
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});