import { describe, expect, it } from 'vitest';
import {
  bindingMajorMinorFromVersionLine,
  parseVersionLineDocument,
  resolveBindingMajorMinor,
} from './version-line';

describe('version-line (D11 A′)', () => {
  it('parses major.minor and binds patch to zero', () => {
    const doc = parseVersionLineDocument({ major: 1, minor: 5, label: 'line' });
    expect(doc).toEqual({ major: 1, minor: 5, label: 'line' });
    expect(bindingMajorMinorFromVersionLine(doc!)).toBe('1.5');
  });

  it('falls back when version line missing', () => {
    expect(resolveBindingMajorMinor({ versionLine: null, fallback: '2.3.9' })).toBe('2.3');
    expect(resolveBindingMajorMinor({ versionLine: null })).toBe('1.0');
  });
});