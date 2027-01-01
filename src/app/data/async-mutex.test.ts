import { describe, expect, it } from 'vitest';
import { AsyncMutexMap } from './async-mutex';

describe('AsyncMutexMap', () => {
  it('re-enters on the same key without deadlocking', async () => {
    const mutex = new AsyncMutexMap();
    let concurrent = 0;
    let maxConcurrent = 0;
    await mutex.run('k', async () => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await mutex.run('k', async () => {
        concurrent += 1;
        maxConcurrent = Math.max(maxConcurrent, concurrent);
        concurrent -= 1;
        return 1;
      });
      concurrent -= 1;
      return 2;
    });
    expect(maxConcurrent).toBe(2);
  });

  it('serializes distinct callers on the same key', async () => {
    const mutex = new AsyncMutexMap();
    let inFlight = 0;
    let maxInFlight = 0;
    const work = () => mutex.run('branch', async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
    });
    await Promise.all([work(), work(), work()]);
    expect(maxInFlight).toBe(1);
  });
});