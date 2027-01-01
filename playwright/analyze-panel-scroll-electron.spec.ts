import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';

test.describe('Analyze tab scroll (Electron)', () => {
  test('project decisions reachable at 720px height with collapsible sections', async () => {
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

      await clickMindmapNode(window, 'brain-a');
      await expect(window.getByRole('tab', { name: 'Analyze' })).toBeVisible({ timeout: 20_000 });
      await window.getByRole('tab', { name: 'Analyze' }).click();
      await expect(window.getByTestId('task-analyze-panel')).toBeVisible({ timeout: 15_000 });

      const workflowHeader = window.getByTestId('collapsible-section-task-analyze:gap-workflow')
        .locator('.collapsible-section-header');
      await workflowHeader.click();

      const decisionsSection = window.getByTestId('collapsible-section-task-analyze:project-decisions');
      await decisionsSection.scrollIntoViewIfNeeded();
      await expect(window.getByTestId('analyze-decision-entry')).toBeVisible({ timeout: 10_000 });

      const decisionsHeader = decisionsSection.locator('.collapsible-section-header');
      await expect(decisionsHeader).toHaveAttribute('aria-expanded', 'true');
      await decisionsHeader.click();
      await expect(decisionsHeader).toHaveAttribute('aria-expanded', 'false');
      await decisionsHeader.click();
      await expect(decisionsHeader).toHaveAttribute('aria-expanded', 'true');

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