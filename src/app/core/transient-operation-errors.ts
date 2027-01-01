/** True when a failure is likely transient (network, rate limit, busy) — do not flip workflow status. */
export function isTransientOperationError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (!message) return false;
  if (/agent_busy|429|too many requests|rate limit|etimedout|econnreset|enotfound|network|fetch failed|socket hang up|temporarily unavailable|503|502|504/.test(message)) {
    return true;
  }
  if (error instanceof TypeError && message.includes('fetch')) return true;
  return false;
}