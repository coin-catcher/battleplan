import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';

test.describe('Electron perf (H16 / D24 xvfb)', () => {
  test('packaged main window loads within budget', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const started = Date.now();
    const app = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      },
    });
    try {
      const window = await app.firstWindow();
      await window.waitForLoadState('domcontentloaded', { timeout: 90_000 });
      const elapsed = Date.now() - started;
      expect(elapsed).toBeLessThan(90_000);
    } finally {
      await app.close();
    }
  });
});