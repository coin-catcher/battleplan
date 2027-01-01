import { describe, expect, it } from 'vitest';
import { DEFERRED_STARTUP_DELAY_MS } from './startup-schedule';

describe('startup schedule (H16)', () => {
  it('defers work at least one second after ready', () => {
    expect(DEFERRED_STARTUP_DELAY_MS).toBeGreaterThanOrEqual(1_000);
  });
});