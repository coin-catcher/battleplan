import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode, expandCollapsibleSection } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';
import type { DecisionLedgerEntry } from '../src/app/core/decision-ledger';

test.describe('UI completion surfaces (Electron xvfb)', () => {
  test('Decisions tab and drawer tabs with seeded data', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-ui-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const { project } = await seedElectronUserDataProjects(path.join(userData, 'projects'));
    const at = '2026-01-01T12:00:00.000Z';

    const ledgerEntry: DecisionLedgerEntry = {
      decision_id: 'G-e2e',
      question: 'Ship?',
      chosen_option: 'Yes',
      decided_by: 'human',
      decided_at: at,
      source_task_id: project.project_id,
      scope: { kind: 'project' },
      status: 'active',
    };

    const repo = new (await import('../electron/file-repository')).FileRepository(path.join(userData, 'projects'));
    await repo.writeDecisionLedgerDocument(project.project_id, {
      ...emptyDecisionLedgerDocument(project.project_id, at),
      entries: [ledgerEntry],
    });
    await repo.saveProject({
      ...project,
      updated_at: at,
      decision_conflicts_pending: [{
        kind: 'rule_conflict',
        conflict_id: 'c1',
        review_branch: 'cursor/working--bp-decisions-review-1',
        conflict_pairs: [{ id_a: 'a', id_b: 'b', reason: 'test' }],
        source_task_id: project.project_id,
        created_at: at,
        status: 'pending',
      }],
      decision_confirms_pending: [{
        confirm_id: 'cf1',
        request: { rule: 'No Google SSO', rule_type: 'project', scope: 'project' },
        source_task_id: project.project_id,
        created_at: at,
        status: 'pending',
      }],
      develop_ci_attention: {
        status: 'red',
        checked_at: at,
        workflow_run_url: 'https://github.com/example/example/actions/runs/1',
        workflow_name: 'Test develop',
        conclusion: 'failure',
      },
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
      await expect(window.getByText('Ship?')).toBeVisible({ timeout: 15_000 });
      await expandCollapsibleSection(window, 'project-decisions:ledger');
      await expect(window.getByText('Ship?')).toBeVisible({ timeout: 15_000 });
      await expect(window.getByText('G-e2e')).toBeVisible();
      await window.locator('.project-decisions').screenshot({
        path: 'docs/reports/screenshots/electron-decisions-tab.png',
      });

      await window.locator('button.needs-attention-badge').click();
      const drawer = window.getByTestId('needs-attention-drawer');
      await expect(drawer).toBeVisible();
      await window.getByTestId('needs-attention-tab-conflicts').click();
      await expect(window.getByTestId('conflict-row')).toBeVisible();
      await expect(window.getByText('test')).toBeVisible();
      await drawer.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-drawer-conflicts.png',
      });
      await window.getByTestId('needs-attention-tab-pending').click();
      await expect(window.getByTestId('pending-confirm-cf1')).toBeVisible();
      await expect(window.getByText('No Google SSO')).toBeVisible();
      await drawer.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-drawer-pending.png',
      });
      await window.getByTestId('needs-attention-tab-approvals').click();
      await expect(window.getByTestId('develop-ci-red-row')).toBeVisible();
      await drawer.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-drawer-develop-red.png',
      });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});