# Agent status monitor (Electron main) + authoritative completion

Chris 3:17 PM ET — premature `DOING → REVIEW` fixes.

## Cursor API

- **Persistent stream:** `GET /v1/agents/{agentId}/stream` (SSE across all runs; survives individual run end).
- **Authoritative run text:** `GET /v1/agents/{agentId}/runs/{runId}` after `status: FINISHED`.
- Per-run `/runs/{runId}/stream` `result` events are **not** used for workflow completion when the persistent agent stream is available.

## Electron main (`electron/agent-status-monitor.ts`)

- One stream per active task agent (`DOING` / `REVIEW` / merge-recovery `syncing`).
- Reconnect with exponential backoff + `Last-Event-ID`.
- Rate limits: max **8** concurrent streams, ~1.1s between new opens (60/min guidance).
- Fallback poll heartbeat every **45s** when stream is connected.
- Pushes `battleplan:agent-live` IPC payloads to the renderer.

## Completion rules (`agent-authoritative-completion.ts`)

`DOING → REVIEW` only when:

1. `latest_run_id` matches the finishing run and `run_dispatch_in_flight` is false.
2. `GET run` reports `FINISHED`.
3. Substantive terminal assistant text (`isWorkflowTerminalAgentReply`).
4. After **3s settle** (`AUTHORITATIVE_RUN_SETTLE_MS`, `BATTLEPLAN_TEST_SETTLE_MS` in tests).
5. No newer non-terminal run on the agent (`listRuns`).

Non-terminal runs **never** complete from transcript heuristics (`agent-run-completion.ts`).

## Errors

- Transient send/network errors (`transient-operation-errors.ts`) do **not** move tasks to `REVIEW`.
- Terminal `ERROR` / `EXPIRED` runs set `agent_run_error` + `REVIEW` with banner + Dismiss.

## UI

- Task chat header shows `data-testid="task-agent-live-status"` (Running / Thinking / Tool call / Finished / Error).
- `data-testid="task-agent-run-error"` for terminal failures.

Tests: `local-engine.agent-premature-review.test.ts`, `agent-authoritative-completion.test.ts`, `cursor-agent-sse.test.ts`.