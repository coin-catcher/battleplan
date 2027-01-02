import { _electron as electron, type ElectronApplication } from 'playwright';
import '../electron-suite-hooks';

/** CI containers need Chromium sandbox disabled; Playwright tests also rely on `--user-data-dir`. */
export function battleplanElectronLaunchArgs(mainPath: string, userDataDir: string): string[] {
  return [
    mainPath,
    `--user-data-dir=${userDataDir}`,
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
  ];
}

export async function launchBattleplanElectron(options: {
  mainPath: string;
  userDataDir: string;
  env?: NodeJS.ProcessEnv;
}): Promise<ElectronApplication> {
  return electron.launch({
    args: battleplanElectronLaunchArgs(options.mainPath, options.userDataDir),
    env: {
      ...process.env,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
      ...options.env,
    },
  });
}