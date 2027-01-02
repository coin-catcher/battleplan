import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { expandCollapsibleSection } from './helpers/mindmap-click';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import type { GraphOrchestrationRunState } from '../src/app/core/graph-orchestration';
import { defaultOrchestrationGapAuditState } from '../src/app/core/orchestration-gap-audit';
import { emptyTaskBrief } from '../src/app/core/task-brief';

test.describe('Project Analysis tab (Electron)', () => {
  test('shows audit history, amendments, and revert control', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-analysis-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project, tasks } = await seedElectronUserDataProjects(projectsRoot);
    const host = tasks.find((t) => t.task_id === 'brain-a');
    expect(host).toBeTruthy();

    const at = '2026-01-02T14:00:00.000Z';
    const auditId = 'audit-e2e-analysis';
    const graphKey = host!.graph_id?.trim() || 'g-playwright';
    const briefBefore = { ...emptyTaskBrief(), scope: 'Original scope before audit' };
    const briefAfter = { ...briefBefore, scope: 'E2E amended scope' };

    const gap = defaultOrchestrationGapAuditState();
    gap.amendment_log = [{
      audit_id: auditId,
      at,
      trigger_task_ids: [host!.task_id],
      proposal_id: 'proposal-e2e',
      patches: [{
        task_id: host!.task_id,
        title: host!.title,
        fields_changed: ['scope'],
        before: briefBefore,
        after: briefAfter,
        blast_radius_tier: 'low',
        deterministic_score: 0.2,
      }],
    }];
    const run: GraphOrchestrationRunState = {
      run_id: 'run-analysis-e2e',
      root_task_id: host!.task_id,
      status: 'paused',
      started_at: at,
      updated_at: at,
      paused_task_ids: [],
      active_task_ids: [],
      approved_external_prereq_ids: [],
      last_agent_runs: [],
      transitions: [],
      gap_audit: gap,
    };

    const historyEntry = {
      audit_id: auditId,
      at,
      trigger_task_ids: [host!.task_id],
      auto_patch_count: 1,
      structural_op_count: 0,
      analyze_phase: true,
      outcome: 'auto_done' as const,
      graph_key: graphKey,
    };

    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);
    await repo.saveTask({ ...host!, brief: briefAfter, updated_at: at });
    await repo.saveProject({
      ...project,
      task_graphs_format_version: 1,
      graph_orchestration: run,
      gap_audit_history: [historyEntry],
      gap_audit_history_by_graph: { [graphKey]: [historyEntry] },
      updated_at: at,
    });
    const roundTrip = await repo.getProject(project.project_id);
    expect(roundTrip?.graph_orchestration?.gap_audit?.amendment_log?.length).toBe(1);

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 900 });
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 120_000 });
      await expect(window.getByRole('tablist', { name: 'Project sections' })).toBeVisible({ timeout: 60_000 });
      const placementDismiss = window.getByRole('button', { name: 'Not now', exact: true });
      if (await placementDismiss.isVisible().catch(() => false)) {
        await placementDismiss.click();
      }
      await window.getByRole('tab', { name: 'Analysis' }).click();
      await expect(window.getByTestId('project-analysis-tab')).toBeVisible({ timeout: 15_000 });
      await expandCollapsibleSection(window, 'project-analysis:history');

      const historyEntryRow = window.locator(
        `[data-testid="analysis-history-entry"][data-audit-id="${auditId}"]`,
      );
      await expect(historyEntryRow).toBeVisible({ timeout: 30_000 });
      await historyEntryRow.scrollIntoViewIfNeeded();
      if ((await window.getByTestId('analysis-audit-detail').count()) === 0) {
        await historyEntryRow.getByTestId('analysis-history-details').click();
      }
      await expect(window.getByTestId('analysis-audit-detail')).toBeVisible({ timeout: 30_000 });
      await expect(window.getByTestId('analysis-amendments')).toBeVisible();
      await expect(window.getByTestId('revert-gap-audit-amendment')).toBeVisible();

      await window.locator('[data-testid="project-analysis-tab"]').screenshot({
        path: 'docs/reports/screenshots/electron-project-analysis-tab.png',
      });
      const revertBtn = window.getByTestId('revert-gap-audit-amendment');
      await expect(revertBtn).toBeEnabled({ timeout: 30_000 });
      await revertBtn.scrollIntoViewIfNeeded();
      await revertBtn.click();
      await expect(window.locator('.banner.error')).toHaveCount(0, { timeout: 30_000 });
      await expect.poll(async () => {
        return window.evaluate(
          async ({ pid, tid, aid, expectedScope }) => {
            const bridge = (window as unknown as {
              battleplan?: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> };
            }).battleplan;
            if (!bridge) throw new Error('battleplan preload bridge missing');
            const task = await bridge.invoke('repo:getTask', tid) as { brief?: { scope?: string } };
            const projectRow = await bridge.invoke('repo:getProject', pid) as {
              graph_orchestration?: {
                gap_audit?: { amendment_log?: Array<{ audit_id: string; reverted_at?: string }> };
              };
            };
            const revertedAt = projectRow?.graph_orchestration?.gap_audit?.amendment_log
              ?.find((row) => row.audit_id === aid)?.reverted_at;
            return task?.brief?.scope === expectedScope && Boolean(revertedAt);
          },
          {
            pid: project.project_id,
            tid: host!.task_id,
            aid: auditId,
            expectedScope: briefBefore.scope,
          },
        );
      }, { timeout: 30_000 }).toBe(true);
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});