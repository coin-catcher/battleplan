import { describe, expect, it } from 'vitest';
import { isSameAppNavigation, shouldOpenInSystemBrowser } from './external-links';

describe('external link routing', () => {
  it('opens external https in the system browser', () => {
    expect(shouldOpenInSystemBrowser('https://cursor.com/agents/x', 'http://localhost:4200')).toBe(true);
  });

  it('keeps dev-server navigation in-app', () => {
    const dev = 'http://localhost:4200/';
    expect(isSameAppNavigation('http://localhost:4200/tasks', dev)).toBe(true);
    expect(shouldOpenInSystemBrowser('http://localhost:4200/tasks', dev)).toBe(false);
  });

  it('rejects non-http schemes', () => {
    expect(shouldOpenInSystemBrowser('javascript:alert(1)')).toBe(false);
    expect(shouldOpenInSystemBrowser('file:///etc/passwd')).toBe(false);
  });

  it('opens mailto externally', () => {
    expect(shouldOpenInSystemBrowser('mailto:team@example.com')).toBe(true);
  });
});