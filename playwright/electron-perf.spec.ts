import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { _electron as electron } from 'playwright';
import { battleplanElectronLaunchArgs } from './helpers/launch-electron';
import { electronUserDataDir } from './helpers/seed-electron-file-repo';

test.describe('Electron perf (H16 / D24 xvfb)', () => {
  test('packaged main window loads within budget', async () => {
    const mainPath = path.join(process.cwd(), 'dist-electron/electron/main.js');
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'bp-perf-'));
    const userData = electronUserDataDir(tempRoot);
    const started = Date.now();
    const app = await electron.launch({
      args: battleplanElectronLaunchArgs(mainPath, userData),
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