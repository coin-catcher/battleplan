import { appendFile } from 'node:fs/promises';
import { shell } from 'electron';
import { isAllowedExternalUrl } from '../src/app/core/external-url';

/** Opens allowed external URLs in the OS default handler; never opens forbidden schemes. */
export async function openExternalUrlIfAllowed(url: string): Promise<boolean> {
  const target = url.trim();
  if (!isAllowedExternalUrl(target)) return false;
  const logPath = process.env['BATTLEPLAN_TEST_OPEN_EXTERNAL_LOG'];
  if (logPath) {
    await appendFile(logPath, `${target}\n`, 'utf8');
    return true;
  }
  await shell.openExternal(target);
  return true;
}