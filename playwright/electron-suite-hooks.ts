import { test } from '@playwright/test';

/** Let Electron main/renderer IPC and xvfb settle between specs (shared ng serve worker). */
test.afterEach(async () => {
  if (process.env.CI) {
    await new Promise((resolve) => setTimeout(resolve, 2_500));
  }
});