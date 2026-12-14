import type { WebContents } from 'electron';
import { shell } from 'electron';
import { isHttpOrHttpsUrl } from '../src/app/core/external-url';

export function isSameAppNavigation(url: string, devServerUrl: string | undefined): boolean {
  try {
    const target = new URL(url);
    if (devServerUrl) {
      return target.origin === new URL(devServerUrl).origin;
    }
    return target.protocol === 'file:';
  } catch {
    return false;
  }
}

export function shouldOpenInSystemBrowser(url: string, devServerUrl?: string): boolean {
  return isHttpOrHttpsUrl(url) && !isSameAppNavigation(url, devServerUrl);
}

/** Route http(s) links to the OS default browser instead of a blank Electron window. */
export function attachExternalLinkHandlers(
  webContents: WebContents,
  options: { devServerUrl?: string },
): void {
  const devServerUrl = options.devServerUrl;
  webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenInSystemBrowser(url, devServerUrl)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (shouldOpenInSystemBrowser(url, devServerUrl)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });
}