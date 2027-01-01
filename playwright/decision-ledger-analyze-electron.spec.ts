import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';

test.describe('Decision ledger Analyze tab (Electron)', () => {
  test('Analyze shows graph-scoped ledger rows for the task graph (shared ledger)', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-ledger-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project, tasks } = await seedElectronUserDataProjects(projectsRoot);
    const taskA = tasks.find((t) => t.task_id === 'brain-a');
    expect(taskA).toBeTruthy();

    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);
    const graphShared = 'g-playwright-shared';
    const updatedAt = new Date().toISOString();
    await repo.saveTask({ ...taskA!, graph_id: graphShared, updated_at: updatedAt });

    await repo.writeDecisionLedgerDocument(project.project_id, {
      ...emptyDecisionLedgerDocument(project.project_id, '2026-01-01T18:00:00.000Z'),
      entries: [
        {
          decision_id: 'G-cross-task',
          question: 'Use Redis for sessions?',
          chosen_option: 'Yes',
          decided_by: 'human',
          decided_at: '2026-01-01T18:00:00.000Z',
          source_task_id: taskA!.task_id,
          scope: { kind: 'graph', graph_id: graphShared },
          status: 'active',
        },
        {
          decision_id: 'P-wide',
          question: 'Mono repo?',
          chosen_option: 'Yes',
          decided_by: 'human',
          decided_at: '2026-01-01T18:01:00.000Z',
          source_task_id: taskA!.task_id,
          scope: { kind: 'project' },
          status: 'active',
        },
      ],
    });

    const app = await electron.launch({
      args: [mainPath, `--user-data-dir=${userData}`],
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
    });

    try {
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 900 });
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      await clickMindmapNode(window, 'brain-a');
      await expect(window.getByRole('tab', { name: 'Analyze' })).toBeVisible({ timeout: 20_000 });
      await window.getByRole('tab', { name: 'Analyze' }).click();
      await expect(window.getByTestId('task-analyze-panel')).toBeVisible({ timeout: 15_000 });

      const list = window.getByTestId('analyze-decision-ledger-list');
      await expect(list.getByTestId('analyze-decision-entry').filter({ hasText: 'G-cross-task' })).toBeVisible();
      await expect(list.getByTestId('analyze-decision-entry').filter({ hasText: 'P-wide' })).toBeVisible();
      await expect(list.getByText('Graph decision · from task')).toBeVisible();
    } finally {
      await app.close();
    }
  });
});