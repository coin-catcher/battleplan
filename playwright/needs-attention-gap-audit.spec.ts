import { test, expect } from '@playwright/test';
import { mindmapBrowserSeedPayloadMigrated } from '../e2e/seed-indexeddb';
import { seedBattleplanInBrowser } from './helpers/seed-mindmap';

test.describe('Needs attention / gap audit (24-B)', () => {
  test('opens drawer Approvals tab when structural hold is present', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    const payload = mindmapBrowserSeedPayloadMigrated();
    const at = '2026-01-01T00:00:00.000Z';
    payload.project.graph_orchestration = {
      run_id: 'run-test',
      status: 'running',
      started_at: at,
      updated_at: at,
      active_task_ids: [],
      paused_task_ids: [],
      approved_external_prereq_ids: [],
      last_agent_runs: [],
      transitions: [{ kind: 'start', at, detail: 'e2e seed' }],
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
          proposal_id: 'prop-1',
          audit_id: 'audit-1',
          created_at: at,
          status: 'pending',
          proposal: {
            proposal_id: 'prop-1',
            source: 'runtime_proposal',
            created_at: at,
            ops: [{ op: 'add_edge', from: 'code-a', to: 'code-b', kind: 'ordering' }],
          },
        },
      },
    };
    await seedBattleplanInBrowser(page, payload);
    await page.locator('.map-stage .map-node').first().waitFor({ timeout: 60_000 });
    const needsAttention = page.locator('button.needs-attention-badge');
    await needsAttention.waitFor({ state: 'visible', timeout: 30_000 });
    await needsAttention.evaluate((el) => (el as HTMLButtonElement).click());
    const drawer = page.getByTestId('needs-attention-drawer');
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('approval-row-structural')).toBeVisible();
    await page.getByTestId('approval-reject').click();
    await expect(drawer).toBeHidden({ timeout: 15_000 });
  });
});