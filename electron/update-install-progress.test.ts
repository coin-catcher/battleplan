import { describe, expect, it } from 'vitest';
import {
  downloadProgressMessage,
  downloadProgressPercent,
  formatDownloadBytes,
} from './update-install-progress';

describe('update-install-progress', () => {
  it('formats byte sizes', () => {
    expect(formatDownloadBytes(512)).toBe('512 B');
    expect(formatDownloadBytes(2048)).toBe('2.0 KB');
    expect(formatDownloadBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('builds download messages with percent when total is known', () => {
    expect(downloadProgressMessage(50, 100)).toContain('50%');
    expect(downloadProgressPercent(50, 100)).toBe(50);
  });

  it('omits percent without content-length', () => {
    expect(downloadProgressMessage(1024)).toContain('received');
    expect(downloadProgressPercent(1024)).toBeUndefined();
  });
});