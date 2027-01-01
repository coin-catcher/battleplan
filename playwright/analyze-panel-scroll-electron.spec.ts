import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';

test.describe('Project Analysis tab scroll (Electron)', () => {
  test('Analysis and Decisions reachable at 720px with collapsible sections', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analyze-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project } = await seedElectronUserDataProjects(projectsRoot);

    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);
    await repo.writeDecisionLedgerDocument(project.project_id, {
      ...emptyDecisionLedgerDocument(project.project_id, '2026-01-01T18:00:00.000Z'),
      entries: [{
        decision_id: 'G-e2e-scroll',
        question: 'Ship?',
        chosen_option: 'Yes',
        decided_by: 'human',
        decided_at: '2026-01-01T18:00:00.000Z',
        source_task_id: 'brain-a',
        scope: { kind: 'project' },
        status: 'active',
      }],
    });

    const app = await electron.launch({
      args: [mainPath, `--user-data-dir=${userData}`],
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
    });

    try {
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 720 });
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      await clickMindmapNode(window, 'project');
      await window.getByRole('tab', { name: 'Analysis' }).click();
      await expect(window.getByTestId('project-analysis-tab')).toBeVisible({ timeout: 15_000 });

      const introHeader = window.getByTestId('collapsible-section-project-analysis:intro')
        .locator('.collapsible-section-header');
      await introHeader.click();

      await window.getByRole('tab', { name: 'Decisions' }).click();
      await expect(window.getByTestId('project-decisions-tab')).toBeVisible({ timeout: 15_000 });
      await expect(window.getByTestId('ledger-row-G-e2e-scroll')).toBeVisible({ timeout: 10_000 });

      await window.screenshot({
        path: '/opt/cursor/artifacts/electron-analyze-panel-720px.png',
        fullPage: true,
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});