import { describe, expect, it } from 'vitest';
import { isHttpOrHttpsUrl } from './external-url';

describe('isHttpOrHttpsUrl', () => {
  it('accepts http and https', () => {
    expect(isHttpOrHttpsUrl('https://example.test/a')).toBe(true);
    expect(isHttpOrHttpsUrl('http://127.0.0.1:1/')).toBe(true);
  });

  it('rejects other schemes', () => {
    expect(isHttpOrHttpsUrl('mailto:a@b.test')).toBe(false);
    expect(isHttpOrHttpsUrl('not-a-url')).toBe(false);
  });
});