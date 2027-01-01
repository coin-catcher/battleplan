/** IPC responsiveness budgets (H6–H9). Tunable per NFR-1 / GAPS plan. */
export const IPC_PAYLOAD_WARN_BYTES = 256 * 1024;
export const IPC_PAYLOAD_FAIL_BYTES = 1024 * 1024;

/** Channels that must not run on mindmap pin / tab / drawer click paths (H7). */
export const CLICK_PATH_FORBIDDEN_CHANNELS = new Set([
  'repo:saveProject',
  'repo:saveTasks',
  'repo:writeTaskGraphsDocument',
  'repo:writeDecisionLedgerDocument',
]);

/** Max IPC invokes per instrumented user action (H9). */
export const MAX_IPC_CALLS_PER_USER_ACTION = 6;

export function serializedPayloadBytes(payload: unknown): number {
  return new TextEncoder().encode(JSON.stringify(payload ?? null)).length;
}

export function assertPayloadBudget(channel: string, payload: unknown): void {
  const bytes = serializedPayloadBytes(payload);
  if (bytes > IPC_PAYLOAD_FAIL_BYTES) {
    throw new Error(`IPC payload for ${channel} exceeds ${IPC_PAYLOAD_FAIL_BYTES} bytes (${bytes})`);
  }
}