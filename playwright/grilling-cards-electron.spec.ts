import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { launchBattleplanElectron } from './helpers/launch-electron';
import { electronUserDataDir, seedElectronUserDataProjects } from './helpers/seed-electron-file-repo';
import { clickMindmapNode } from './helpers/mindmap-click';
import { emptyDecisionLedgerDocument } from '../src/app/core/decision-ledger-document';

test.describe('Grilling cards (Electron)', () => {
  test('shows full-context card and answered-from-ledger badge', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-grill-e2e-'));
    const userData = electronUserDataDir(tempRoot);
    const projectsRoot = path.join(userData, 'projects');
    const { project, tasks } = await seedElectronUserDataProjects(projectsRoot);
    const brainstorm = tasks.find((t) => t.task_id === 'brain-a');
    expect(brainstorm).toBeTruthy();

    const repo = new (await import('../electron/file-repository')).FileRepository(projectsRoot);
    await repo.writeDecisionLedgerDocument(project.project_id, {
      ...emptyDecisionLedgerDocument(project.project_id, '2026-01-03T12:00:00.000Z'),
      entries: [{
        decision_id: 'q1',
        question: 'Auth approach\nOAuth vs sessions',
        chosen_option: 'OAuth',
        decided_by: 'human',
        decided_at: '2026-01-03T11:00:00.000Z',
        source_task_id: 'brain-a',
        scope: { kind: 'project' },
        status: 'active',
      }],
    });

    const grillingReply = `❓ **Q1** - **Auth approach**: OAuth vs sessions?

**Options**
- OAuth — Pros: standard — Cons: setup
- Sessions — Pros: simple — Cons: state

➡️ OAuth

**Rationale:** Industry standard.`;

    const brain = await repo.getTask('brain-a');
    if (!brain) throw new Error('Seed task brain-a missing');
    brain.status = 'REVIEW';
    await repo.saveTask(brain);

    await repo.saveMessage({
      message_id: 'm-grill-ui',
      scope: 'task',
      project_id: project.project_id,
      task_id: 'brain-a',
      role: 'assistant',
      content: grillingReply,
      created_at: '2026-01-03T12:00:00.000Z',
    });

    const app = await launchBattleplanElectron({ mainPath, userDataDir: userData });

    try {
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 900 });
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      await window.locator('.map-stage .map-node').first().waitFor({ timeout: 90_000 });
      await clickMindmapNode(window, 'brain-a');
      await expect(window.getByTestId('grilling-questions-list')).toBeVisible({ timeout: 20_000 });
      await expect(window.getByTestId('grilling-description')).toBeVisible();
      await expect(window.getByTestId('grilling-answered-from-ledger')).toBeVisible();
      await expect(window.getByTestId('answered-from-ledger-badge')).toBeVisible();
      await expect(window.getByTestId('grilling-answered-from-ledger')).toContainText('q1');
      await expect(window.getByTestId('grilling-answered-from-ledger')).toContainText('OAuth');
      await window.screenshot({ path: 'docs/reports/screenshots/electron-grilling-cards.png', fullPage: true });
    } finally {
      await app.close();
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });
});