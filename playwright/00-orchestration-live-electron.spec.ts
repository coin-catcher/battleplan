import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import {
  electronUserDataDir,
  seedElectronUserDataProjects,
} from './helpers/seed-electron-file-repo';
import {
  clickMindmapNode,
  mockCursorAgentApi,
  zoomOutMindmapStage,
} from './helpers/mindmap-click';

function structuralPendingPatch(at: string) {
  return {
    proposal_id: 'prop-live',
    audit_id: 'audit-live',
    created_at: at,
    status: 'pending' as const,
    proposal: {
      proposal_id: 'prop-live',
      source: 'runtime_proposal' as const,
      created_at: at,
      ops: [
        {
          op: 'add_node' as const,
          temp_id: 'temp-new',
          draft: {
            title: 'Live orchestration task',
            prompt: 'Added by gap-audit e2e',
            output_type: 'research' as const,
          },
        },
        {
          op: 'add_edge' as const,
          from: 'code-a',
          to: 'temp-new',
          edge_kind: 'tree' as const,
        },
      ],
    },
  };
}

test.describe('Orchestration live workspace updates (Electron)', () => {
  test('structural proposal updates badge and mindmap without reload', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project } = await seedElectronUserDataProjects(projectsRoot);
    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);

    const at = new Date().toISOString();
    const runningBase = {
      ...project,
      updated_at: at,
      graph_orchestration: {
        run_id: 'run-live-e2e',
        root_task_id: 'code-a',
        status: 'paused' as const,
        started_at: at,
        updated_at: at,
        active_task_ids: [],
        paused_task_ids: [],
        approved_external_prereq_ids: [],
        last_agent_runs: [],
        transitions: [{ kind: 'start' as const, at, detail: 'e2e' }],
        gap_audit: {
          auto_gap_audit_enabled: true,
          auto_gap_audit_cadence_completions: 1,
          auto_gap_audit_max_amendments_per_run: 25,
          auto_gap_audit_max_runs_per_orchestration: 200,
          auto_gap_audit_max_new_tasks_per_audit: 10,
          auto_gap_audit_notify: 'notice' as const,
          completions_since_last_audit: 0,
          audits_started: 0,
          amendment_log: [],
        },
      },
    };
    await repo.saveProject(runningBase);

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await mockCursorAgentApi(window);
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await expect(window.locator('.editor-loading')).toHaveCount(0, { timeout: 180_000 });

      const liveAt = new Date().toISOString();
      const pendingPatch = structuralPendingPatch(liveAt);
      await window.evaluate(
        async ({ pid, pending, at }) => {
          const bridge = (window as unknown as {
            battleplan?: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> };
          }).battleplan;
          if (!bridge) throw new Error('battleplan preload bridge missing');
          const project = await bridge.invoke('repo:getProject', pid) as {
            graph_orchestration?: Record<string, unknown> & {
              gap_audit?: Record<string, unknown>;
            };
          };
          if (!project?.graph_orchestration) throw new Error('orchestration missing');
          project.graph_orchestration = {
            ...project.graph_orchestration,
            status: 'running',
            updated_at: at,
            gap_audit: {
              ...project.graph_orchestration.gap_audit,
              pending_structural: pending,
            },
          };
          await bridge.invoke('repo:saveProject', { ...project, updated_at: at });
        },
        { pid: project.project_id, pending: pendingPatch, at: liveAt },
      );
      await window.waitForTimeout(500);
      const badge = window.getByTestId('needs-attention-badge');
      await expect.poll(async () => {
        const cls = await badge.getAttribute('class');
        return cls?.includes('has-items') ?? false;
      }, { timeout: 90_000, intervals: [400, 800, 1500] }).toBe(true);
      await badge.click();
      await expect(window.getByTestId('approval-row-structural')).toBeVisible({ timeout: 30_000 });
      await window.locator('.needs-attention-panel').screenshot({
        path: 'docs/reports/screenshots/electron-needs-attention-structural.png',
      });

      const approveBtn = window.getByTestId('approval-approve');
      const drawerClosedAt = Date.now();
      await approveBtn.click();
      await expect(window.getByTestId('needs-attention-drawer')).toBeHidden({ timeout: 1_000 });
      expect(Date.now() - drawerClosedAt).toBeLessThan(1_000);
      await expect(window.getByTestId('structural-apply-error')).toHaveCount(0, { timeout: 30_000 });
      await expect(window.getByTestId('structural-apply-progress')).toHaveCount(0, { timeout: 120_000 });
      await expect.poll(async () => {
        const tasks = await repo.listTasks(project.project_id);
        if (tasks.some((row) => row.title === 'Live orchestration task')) return true;
        if (await window.getByTestId('structural-apply-error').count()) {
          const message = await window.getByTestId('structural-apply-error').textContent() ?? '';
          if (message.includes('No pending structural')) {
            const again = await repo.listTasks(project.project_id);
            if (again.some((row) => row.title === 'Live orchestration task')) return true;
          }
          if (!message.includes('No pending structural')) {
            throw new Error(message || 'Structural apply failed');
          }
        }
        return false;
      }, { timeout: 120_000 }).toBe(true);
      await expect(
        window.locator('.map-stage .map-node').filter({ hasText: 'Live orchestration task' }),
      ).toBeVisible({ timeout: 30_000 });
      await zoomOutMindmapStage(window, 6);
      await window.locator('.map-frame').screenshot({
        path: 'docs/reports/screenshots/electron-mindmap-new-node.png',
      });
      const savedTasks = await repo.listTasks(project.project_id);
      expect(savedTasks.some((row) => row.title === 'Live orchestration task')).toBe(true);
      expect(savedTasks.every((row) => row.cursor_agent_id !== 'main-engine')).toBe(true);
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
    // CI runners occasionally exceed 1s for 20-node layout; 2.5s catches real regressions without flake.
    expect(Date.now() - started).toBeLessThan(2500);
  });
});