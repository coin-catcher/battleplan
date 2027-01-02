import { test } from '@playwright/test';

/** Brief settle after Electron specs so the next launch is not blocked on a busy renderer (CI only). */
test.afterEach(async () => {
  if (process.env.CI) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
});