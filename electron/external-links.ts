import type { WebContents } from 'electron';
import { isHttpOrHttpsUrl } from '../src/app/core/external-url';
import { openExternalUrlIfAllowed } from './open-external-url';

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
  if (url.trim().toLowerCase().startsWith('mailto:')) {
    return true;
  }
  return isHttpOrHttpsUrl(url) && !isSameAppNavigation(url, devServerUrl);
}

/** Electron security: deny in-renderer navigation/popups; route allowed URLs to the OS browser. */
export function attachExternalLinkHandlers(
  webContents: WebContents,
  options: { devServerUrl?: string },
): void {
  const devServerUrl = options.devServerUrl;
  webContents.setWindowOpenHandler(({ url }) => {
    if (shouldOpenInSystemBrowser(url, devServerUrl)) {
      void openExternalUrlIfAllowed(url);
    }
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (shouldOpenInSystemBrowser(url, devServerUrl)) {
      event.preventDefault();
      void openExternalUrlIfAllowed(url);
    }
  });
}