/** Defer non-critical startup work after app ready (H16). */
export const DEFERRED_STARTUP_DELAY_MS = 5_000;

export function scheduleDeferredStartupWork(work: () => void | Promise<void>): void {
  setTimeout(() => {
    void Promise.resolve(work()).catch(() => undefined);
  }, DEFERRED_STARTUP_DELAY_MS);
}