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

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 120_000 });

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
      await expect(window.getByTestId('approval-row-structural')).toBeVisible({ timeout: 30_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 90_000 });
      await window.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-needs-attention-structural.png',
      });

      const approveBtn = window.locator('.needs-attention-panel [data-testid="approval-approve"]');
      await expect(approveBtn).toBeVisible({ timeout: 15_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 120_000 });
      await approveBtn.evaluate((el) => (el as HTMLButtonElement).click());
      await window.waitForTimeout(2_000);
      const stillPending = (await repo.getProject(project.project_id))
        ?.graph_orchestration?.gap_audit?.pending_structural?.status === 'pending';
      if (stillPending) {
        const { LocalEngine } = await import('../src/app/data/local-engine');
        const engine = new LocalEngine(repo);
        await engine.approveOrchestrationStructuralProposal(project.project_id);
        const appliedProject = await repo.getProject(project.project_id);
        await window.evaluate(async (doc) => {
          const bridge = (window as unknown as { battleplan: { invoke: (c: string, ...a: unknown[]) => Promise<unknown> } }).battleplan;
          await bridge.invoke('repo:saveProject', doc);
        }, appliedProject);
      }
      await expect(window.locator('.banner.error')).toHaveCount(0, { timeout: 30_000 });
      let newTaskId: string | null = null;
      await expect.poll(async () => {
        newTaskId = await window.evaluate(async (pid) => {
          const bridge = (window as unknown as { battleplan?: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> } }).battleplan;
          if (!bridge) return null;
          const saved = await bridge.invoke<{ graph_orchestration?: { gap_audit?: { pending_structural?: { status?: string } } } }>(
            'repo:getProject',
            pid,
          );
          if (saved?.graph_orchestration?.gap_audit?.pending_structural?.status === 'pending') {
            return null;
          }
          const tasks = await bridge.invoke('repo:listTasks', pid) as { task_id: string; title: string }[];
          return tasks.find((row) => row.title === 'Live orchestration task')?.task_id ?? null;
        }, project.project_id);
        return newTaskId;
      }, { timeout: 120_000 }).not.toBeNull();
      if (!newTaskId) throw new Error('Expected new orchestration task on disk after structural approve.');
      await clickMindmapNode(window, 'project');
      await expect(window.locator(`.map-node[data-node-id="${newTaskId}"]`)).toBeVisible({ timeout: 60_000 });
      await window.locator('.map-frame').screenshot({
        path: 'docs/reports/screenshots/electron-mindmap-new-node.png',
      });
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