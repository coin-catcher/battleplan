/** Shared throttle for Cursor `get_agent_run` to stay under API rate limits. */

const MIN_SPACING_MS = 220;
const RATE_LIMIT_BACKOFF_MS = 60_000;

let nextAllowedAt = 0;
let rateLimitedUntil = 0;
const inflight = new Map<string, Promise<unknown>>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isCursorRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('rate_limit') || message.includes('rate limit');
}

export async function scheduleCursorGetRun<T>(key: string, load: () => Promise<T>): Promise<T> {
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = (async (): Promise<T> => {
    const now = Date.now();
    const waitMs = Math.max(0, Math.max(nextAllowedAt, rateLimitedUntil) - now);
    if (waitMs > 0) await sleep(waitMs);
    nextAllowedAt = Date.now() + MIN_SPACING_MS;
    try {
      return await load();
    } catch (error) {
      if (isCursorRateLimitError(error)) {
        rateLimitedUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
      }
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}

/** Test hook — reset scheduler state between cases. */
export function resetCursorGetRunSchedulerForTests(): void {
  nextAllowedAt = 0;
  rateLimitedUntil = 0;
  inflight.clear();
}