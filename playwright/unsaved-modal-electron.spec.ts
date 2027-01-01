import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';

test.describe('Unsaved changes modal (NFR-1 Electron)', () => {
  test('Yes dismisses modal within 1s while pending refresh is delayed 10s', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-unsaved-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const { project } = await seedElectronUserDataProjects(path.join(userData, 'projects'));
    const repo = new (await import('../electron/file-repository')).FileRepository(path.join(userData, 'projects'));
    await repo.saveProject({
      ...project,
      repo_url: 'https://github.com/example/example',
      github_pat: 'test-token',
    });

    const app = await electron.launch({
      args: [mainPath, `--user-data-dir=${userData}`],
      env: {
        ...process.env,
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
        BATTLEPLAN_TEST_RECOMPUTE_PENDING_DELAY_MS: '10000',
      },
    });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      await clickMindmapNode(window, 'code-a');
      const titleField = window.getByRole('textbox', { name: 'Title' });
      await expect(titleField).toBeVisible({ timeout: 30_000 });
      await titleField.fill('Renamed task for unsaved modal');

      await clickMindmapNode(window, 'project', { expectUnsavedPrompt: true });
      const modal = window.getByTestId('unsaved-changes-modal');
      await expect(modal).toBeVisible({ timeout: 15_000 });

      const clickAt = Date.now();
      await modal.getByRole('button', { name: 'Yes', exact: true }).click();
      await expect(modal).toBeHidden({ timeout: 1_000 });
      expect(Date.now() - clickAt).toBeLessThan(1_200);

      await expect(window.getByTestId('pending-changes-status')).toContainText(/Saving|Refreshing/, {
        timeout: 5_000,
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});