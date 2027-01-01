import { test, expect } from '@playwright/test';

test.describe('Perf overlay (NFR-1)', () => {
  test('shows tracer overlay when ?perfOverlay=1', async ({ page }) => {
    await page.goto('/?perfOverlay=1');
    await page.evaluate(() => {
      window.__BATTLEPLAN_PERF_LOG__?.startAction('smoke');
      window.__BATTLEPLAN_PERF_LOG__?.markFeedback('smoke');
    });
    const overlay = page.getByTestId('perf-overlay');
    await expect(overlay).toBeVisible({ timeout: 15_000 });
    await expect(overlay).toContainText('smoke:');
  });
});