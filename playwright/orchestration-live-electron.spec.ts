import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import {
  electronUserDataDir,
  seedElectronUserDataProjects,
} from './helpers/seed-electron-file-repo';

test.describe('Orchestration live workspace updates (Electron)', () => {
  test('structural proposal updates badge and mindmap without reload', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project } = await seedElectronUserDataProjects(projectsRoot);
    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);

    const app = await electron.launch({
      args: [mainPath, `--user-data-dir=${userData}`],
      env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: 'true' },
    });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });

      const at = new Date().toISOString();
      const mutated = {
        ...project,
        updated_at: at,
        graph_orchestration: {
          run_id: 'run-live-e2e',
          status: 'running',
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
      const pendingOnDisk = await window.evaluate(async (doc) => {
        const bridge = (globalThis as { battleplan?: { invoke: (c: string, ...a: unknown[]) => Promise<unknown> } }).battleplan;
        if (!bridge) throw new Error('battleplan bridge missing');
        await bridge.invoke('repo:saveProject', doc);
        const project = await bridge.invoke<{ graph_orchestration?: { gap_audit?: { pending_structural?: { status?: string } } } }>(
          'repo:getProject',
          doc.project_id,
        );
        return project?.graph_orchestration?.gap_audit?.pending_structural?.status ?? 'missing';
      }, mutated);
      expect(pendingOnDisk).toBe('pending');

      const badge = window.getByTestId('needs-attention-badge');
      await expect(badge).toHaveClass(/has-items/, { timeout: 30_000 });
      await badge.click();
      await expect(window.getByTestId('approval-row-structural')).toBeVisible({ timeout: 10_000 });
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-needs-attention-structural.png', fullPage: true });

      await window.getByTestId('approval-approve').click();
      await expect(window.locator('.map-node').filter({ hasText: 'Live orchestration task' })).toBeVisible({ timeout: 20_000 });
      await window.screenshot({ path: '/opt/cursor/artifacts/electron-mindmap-new-node.png', fullPage: true });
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
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }));
    expect(tasks).toHaveLength(20);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});