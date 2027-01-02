import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode, expandCollapsibleSection } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';

test.describe('Decision ledger project tab (Electron)', () => {
  test('Decisions tab shows graph-scoped and project ledger rows (shared ledger)', async () => {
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

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 900 });
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      await clickMindmapNode(window, 'project');
      await window.getByRole('tab', { name: 'Decisions' }).click();
      await expect(window.getByTestId('project-decisions-tab')).toBeVisible({ timeout: 15_000 });

      await expect(window.getByTestId('ledger-row-G-cross-task')).toBeVisible();
      await expect(window.getByTestId('ledger-row-P-wide')).toBeVisible();
      await expect(window.getByText('Use Redis for sessions?')).toBeVisible();
      await expect(window.getByText('Mono repo?')).toBeVisible();
      await expandCollapsibleSection(window, 'project-decisions:ledger');
      await expect(window.getByTestId('ledger-row-G-cross-task')).toBeVisible();
      await window.locator('[data-testid="collapsible-section-project-decisions:ledger"]').screenshot({
        path: 'docs/reports/screenshots/electron-decisions-tab-graph-scope.png',
      });
    } finally {
      await app.close();
    }
  });
});