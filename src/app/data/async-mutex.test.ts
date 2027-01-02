import { describe, expect, it } from 'vitest';
import { AsyncMutexMap } from './async-mutex';

describe('AsyncMutexMap', () => {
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

  it('queues a caller that arrives while the lock is held', async () => {
    const mutex = new AsyncMutexMap();
    let inFlight = 0;
    let maxInFlight = 0;
    let releaseFirst!: () => void;
    const firstEntered = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = mutex.run('k', async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await firstEntered;
      inFlight -= 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = mutex.run('k', async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      inFlight -= 1;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(maxInFlight).toBe(1);
    releaseFirst();
    await Promise.all([first, second]);
    expect(maxInFlight).toBe(1);
  });
});