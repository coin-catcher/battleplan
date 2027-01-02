import { expect, type Page } from '@playwright/test';

export async function zoomOutMindmapStage(page: Page, wheelSteps = 5): Promise<void> {
  const stage = page.locator('.map-stage');
  await stage.waitFor({ state: 'visible', timeout: 90_000 });
  const box = await stage.boundingBox();
  if (!box) return;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.keyboard.down('Control');
  for (let i = 0; i < wheelSteps; i++) {
    await page.mouse.wheel(0, 240);
  }
  await page.keyboard.up('Control');
  await page.waitForTimeout(200);
}

/** Dismiss a blocking unsaved-changes prompt so navigation can finish (E2E only). */
export async function dismissUnsavedModalIfOpen(
  page: Page,
  choice: 'no' | 'yes' = 'no',
): Promise<void> {
  const modal = page.getByTestId('unsaved-changes-modal');
  const visible = await modal.waitFor({ state: 'visible', timeout: 800 }).then(() => true).catch(() => false);
  if (!visible) return;
  const label = choice === 'no' ? 'No' : 'Yes';
  await modal.getByRole('button', { name: label, exact: true }).click();
  await expect(modal).toBeHidden({ timeout: 5_000 });
}

async function waitForEditorReady(page: Page): Promise<void> {
  await expect(page.locator('.editor-loading')).toHaveCount(0, { timeout: 90_000 });
}

export async function expandCollapsibleSection(page: Page, prefsKey: string): Promise<void> {
  const header = page.getByTestId(`collapsible-section-${prefsKey}`).locator('.collapsible-section-header');
  if ((await header.getAttribute('aria-expanded')) !== 'true') {
    await header.click();
  }
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

type LiveOrchestrationWorkspacePatch = {
  status?: string;
  updatedAt?: string;
  pendingStructural?: unknown;
};

/** Persist project via production `repo:saveProject` IPC (main emits battleplan:workspace-changed). */
export async function notifyWorkspaceChanged(
  page: Page,
  projectId: string,
  patch?: { orchestration?: LiveOrchestrationWorkspacePatch },
): Promise<void> {
  await page.evaluate(async ({ pid, patch: livePatch }) => {
    const bridge = (window as unknown as {
      battleplan?: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> };
    }).battleplan;
    if (!bridge) throw new Error('battleplan preload bridge missing');
    const project = await bridge.invoke('repo:getProject', pid) as {
      updated_at?: string;
      graph_orchestration?: Record<string, unknown> & { gap_audit?: Record<string, unknown> };
    };
    if (!project) throw new Error(`project missing: ${pid}`);
    const orchPatch = livePatch?.orchestration;
    if (orchPatch?.pendingStructural && project.graph_orchestration) {
      const at = orchPatch.updatedAt ?? new Date().toISOString();
      project.updated_at = at;
      project.graph_orchestration = {
        ...project.graph_orchestration,
        ...(orchPatch.status ? { status: orchPatch.status } : {}),
        updated_at: at,
        gap_audit: {
          ...(project.graph_orchestration.gap_audit ?? {}),
          pending_structural: orchPatch.pendingStructural,
        },
      };
    }
    await bridge.invoke('repo:saveProject', project);
  }, { pid: projectId, patch });
}

export async function mockCursorAgentApi(page: Page): Promise<void> {
  await page.route('https://api.cursor.com/**', async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() === 'POST' && url.endsWith('/v1/agents')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          agent: {
            id: 'e2e-mock-agent',
            name: 'E2E mock',
            status: 'IDLE',
            url: 'https://cursor.com/agents/e2e-mock-agent',
          },
          run: { id: 'e2e-mock-run', agentId: 'e2e-mock-agent', status: 'RUNNING' },
        }),
      });
      return;
    }
    if (url.includes('/runs/') && url.endsWith('/stream')) {
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      return;
    }
    if (url.includes('/runs')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ run: { id: 'e2e-mock-run', agentId: 'e2e-mock-agent', status: 'FINISHED' } }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'e2e-mock-agent',
        name: 'E2E mock',
        status: 'IDLE',
        url: 'https://cursor.com/agents/e2e-mock-agent',
      }),
    });
  });
}

export async function waitForTaskPanelStatus(page: Page, status: string): Promise<void> {
  const select = page.locator('.task-page .task-meta-field:has(span:text-is("Status")) select');
  await expect(select).toBeVisible({ timeout: 30_000 });
  await expect(select).toHaveValue(status, { timeout: 30_000 });
}

async function waitForSelectionPanel(page: Page, nodeId: string): Promise<void> {
  await expect(page.locator(`.map-node.active[data-node-id="${nodeId}"]`)).toBeVisible({ timeout: 20_000 });
  if (nodeId === 'project') {
    await expect(page.locator('.project-page, .panel.chat-layout')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('tablist', { name: 'Project sections' })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.locator('.task-page')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('tablist', { name: 'Task sections' })).toBeVisible({ timeout: 20_000 });
  }
}

export type ClickMindmapNodeOptions = {
  /** When true, leave an unsaved modal open (expect caller to interact with it). */
  expectUnsavedPrompt?: boolean;
};

/** Real pointer click on a mindmap task/project node (verifies elementFromPoint when possible). */
export async function clickMindmapNode(
  page: Page,
  nodeId: string,
  options?: ClickMindmapNodeOptions,
): Promise<void> {
  await waitForEditorReady(page);
  const node = page.locator(`[data-node-id="${nodeId}"]`);
  await node.waitFor({ state: 'visible', timeout: 90_000 });
  await zoomOutMindmapStage(page);
  await node.scrollIntoViewIfNeeded();
  const box = await node.boundingBox();
  if (!box) throw new Error(`Mindmap node ${nodeId} has no bounding box`);

  const offsets = [
    { x: 0.5, y: 0.5 },
    { x: 0.35, y: 0.45 },
    { x: 0.65, y: 0.45 },
    { x: 0.5, y: 0.35 },
    { x: 0.5, y: 0.65 },
  ];

  let clicked = false;
  for (const offset of offsets) {
    const screenX = box.x + box.width * offset.x;
    const screenY = box.y + box.height * offset.y;
    const hitId = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return el?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null;
    }, { x: screenX, y: screenY });
    if (hitId === nodeId) {
      await page.mouse.move(screenX, screenY);
      await page.mouse.down();
      await page.mouse.up();
      clicked = true;
      break;
    }
  }

  if (!clicked) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }

  if (!options?.expectUnsavedPrompt) {
    await dismissUnsavedModalIfOpen(page, 'no');
    await waitForSelectionPanel(page, nodeId);
    return;
  }

  const modal = page.getByTestId('unsaved-changes-modal');
  await expect(modal).toBeVisible({ timeout: 15_000 });
}