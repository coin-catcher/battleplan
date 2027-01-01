import { describe, expect, it } from 'vitest';
import { isAllowedExternalUrl, isHttpOrHttpsUrl } from './external-url';

describe('external URL allowlist', () => {
  it('allows http, https, and mailto', () => {
    expect(isAllowedExternalUrl('https://github.com/org/repo/pull/1')).toBe(true);
    expect(isAllowedExternalUrl('http://localhost:4200/')).toBe(true);
    expect(isAllowedExternalUrl('mailto:team@example.com')).toBe(true);
  });

  it('rejects dangerous or in-app custom schemes', () => {
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('cursor://agent/id')).toBe(false);
    expect(isAllowedExternalUrl('')).toBe(false);
    expect(isAllowedExternalUrl('not-a-url')).toBe(false);
  });

  it('isHttpOrHttpsUrl stays http(s) only', () => {
    expect(isHttpOrHttpsUrl('https://cursor.com/agents/x')).toBe(true);
    expect(isHttpOrHttpsUrl('mailto:a@b.co')).toBe(false);
  });
});