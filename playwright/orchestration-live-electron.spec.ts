import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import {
  electronUserDataDir,
  seedElectronUserDataProjects,
} from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';

test.describe('Orchestration live workspace updates (Electron)', () => {
  test('structural proposal updates badge and mindmap without reload', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project } = await seedElectronUserDataProjects(projectsRoot);
    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);

    const at = new Date().toISOString();
    const mutated = {
      ...project,
      updated_at: at,
      graph_orchestration: {
        run_id: 'run-live-e2e',
        root_task_id: 'code-a',
        status: 'paused',
        started_at: at,
        updated_at: at,
        active_task_ids: [],
        paused_task_ids: [],
        approved_external_prereq_ids: [],
        last_agent_runs: [],
        transitions: [{ kind: 'start', at, detail: 'e2e' }],
        gap_audit: {
          auto_gap_audit_enabled: true,
          auto_gap_audit_cadence_completions: 1,
          auto_gap_audit_max_amendments_per_run: 25,
          auto_gap_audit_max_runs_per_orchestration: 200,
          auto_gap_audit_max_new_tasks_per_audit: 10,
          auto_gap_audit_notify: 'notice',
          completions_since_last_audit: 0,
          audits_started: 0,
          amendment_log: [],
          pending_structural: {
            proposal_id: 'prop-live',
            audit_id: 'audit-live',
            created_at: at,
            status: 'pending',
            proposal: {
              proposal_id: 'prop-live',
              source: 'runtime_proposal',
              created_at: at,
              ops: [
                {
                  op: 'add_node',
                  temp_id: 'temp-new',
                  draft: {
                    title: 'Live orchestration task',
                    prompt: 'Added by gap-audit e2e',
                    output_type: 'research',
                  },
                },
                {
                  op: 'add_edge',
                  from: 'code-a',
                  to: 'temp-new',
                  edge_kind: 'tree',
                },
              ],
            },
          },
        },
      },
    };

    await repo.saveProject(mutated);

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 90_000 });

      const badge = window.getByTestId('needs-attention-badge');
      await expect(badge).toHaveClass(/has-items/, { timeout: 30_000 });
      await badge.click();
      await expect(window.getByTestId('approval-row-structural')).toBeVisible({ timeout: 30_000 });
      await window.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-needs-attention-structural.png',
      });

      const approveBtn = window.getByTestId('approval-approve');
      await expect(approveBtn).toBeVisible({ timeout: 15_000 });
      await approveBtn.click();
      await expect(window.getByTestId('needs-attention-drawer')).toBeHidden({ timeout: 1_000 });
      await expect(window.getByTestId('structural-apply-progress')).toBeVisible({ timeout: 5_000 });
      await expect(window.getByTestId('structural-apply-progress')).toBeHidden({ timeout: 60_000 });
      await expect(window.locator('.banner.error')).toHaveCount(0, { timeout: 5_000 });
      await expect(
        window.locator('.map-stage .map-node').filter({ hasText: 'Live orchestration task' }),
      ).toBeVisible({ timeout: 60_000 });
      await window.locator('.map-frame').screenshot({
        path: 'docs/reports/screenshots/electron-mindmap-new-node.png',
      });
      await clickMindmapNode(window, 'project');
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  test('twenty-node placement stays within perf budget', async () => {
    const started = Date.now();
    const tasks = Array.from({ length: 20 }, (_, index) => ({
      task_id: `bulk-${index}`,
      project_id: 'p1',
      title: `Bulk ${index}`,
      prompt: 'x',
      dependencies: index === 0 ? [] : [`bulk-${index - 1}`],
      status: 'TODO' as const,
      output_type: 'research' as const,
      order: index,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    const { layoutMindmap } = await import('../src/app/core/mindmap');
    layoutMindmap('Bulk', tasks, { x: 400, y: 400 }, 'active', []);
    expect(Date.now() - started).toBeLessThan(2500);
  });
});