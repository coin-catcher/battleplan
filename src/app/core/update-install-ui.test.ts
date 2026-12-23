import { describe, expect, it } from 'vitest';
import { updateInstallStepStatus } from './update-install-ui';

describe('updateInstallStepStatus', () => {
  it('marks download active during preparing and downloading', () => {
    expect(updateInstallStepStatus('download', 'preparing')).toBe('active');
    expect(updateInstallStepStatus('download', 'downloading')).toBe('active');
    expect(updateInstallStepStatus('launch', 'preparing')).toBe('pending');
  });

  it('marks download done once saving starts', () => {
    expect(updateInstallStepStatus('download', 'saving')).toBe('done');
    expect(updateInstallStepStatus('launch', 'saving')).toBe('active');
  });

  it('marks launch active and quit pending during launching', () => {
    expect(updateInstallStepStatus('launch', 'launching')).toBe('active');
    expect(updateInstallStepStatus('quit', 'launching')).toBe('pending');
    expect(updateInstallStepStatus('download', 'launching')).toBe('done');
  });

  it('marks quit active during quitting', () => {
    expect(updateInstallStepStatus('quit', 'quitting')).toBe('active');
    expect(updateInstallStepStatus('launch', 'quitting')).toBe('done');
  });

  it('treats null phase as preparing (download active)', () => {
    expect(updateInstallStepStatus('download', null)).toBe('active');
    expect(updateInstallStepStatus('launch', null)).toBe('pending');
  });
});