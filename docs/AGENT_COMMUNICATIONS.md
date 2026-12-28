# AgentService (session communications)

Battleplan separates **UI state** (`BattleplanStore`) from **external agent session polling** (**AgentService**, implemented as `AgentCommunicationsService`).

## Naming

| Name in docs / product | TypeScript | Purpose |
| --- | --- | --- |
| **AgentService** | `AgentCommunicationsService` (`export type AgentService = …`) | Async coordinator: pending replies, background polls, broadcasts to the store. |
| *(not AgentService)* | `AgentConnectionService` | Agent editor credentials / connectivity — unrelated to task chat polling. |
| *(not AgentService)* | `AgentStatisticsService` | Usage stats UI — unrelated to session coordination. |

There is **one** session-coordination service today; connectors and the engine handle transport/persistence. Use **AgentService** in specs and UX copy unless a second coordination category appears (e.g. a separate notification bus).

## Responsibilities

| Layer | Role |
| --- | --- |
| **AgentService** | Project-wide async coordinator: tracks pending agent replies, polls sessions in the background, and **broadcasts** conversation + task updates through the store bridge (and optional per-task observers) whether or not the task panel is focused. |
| `BattleplanStore` | Owns selection, cached task panels, mindmap task rows, and chat transcript signals. Applies persistence results from the engine; does not embed polling loops. |
| `LocalEngine` | Persists chat; workflow completion uses `agentTurnMayCompleteWorkflow` (run status first, transcript heuristics while in-flight). |

## Provider kinds

Today most runs use the Cursor adapter. AgentService reports `AgentSessionRef.kind` as:

- `cursor` — Cursor cloud agents (code, subproject, default tasks)
- `research` — library OpenAI / Gemini / etc. via research adapter
- Future orchestration may add `openai` and `hermes` with the same watch API (`ensureTaskWatch`).

## Orchestrator integration (graph execution)

When the task-graph orchestrator dispatches work:

1. Start the agent through the existing engine APIs (`executeTask`, `sendTaskMessage`, …).
2. Rely on **`syncTaskWatches`** after `reloadTasks` when status is `DOING` (and `ensureTaskWatch` for active orchestration rows). **Do not** call `registerPendingReply` from orchestration — only **user-initiated** Send / Execute / Approve register pending replies.
3. Do **not** poll agent backends from orchestration code; read task status and chat from the store after the bridge applies engine results.
4. Treat workflow completion when task status leaves `DOING` or when `activeTaskSessions` no longer lists the task id.

See also **[TASK_STATUS_TRANSITIONS.md](./TASK_STATUS_TRANSITIONS.md)** for the full mindmap state map and Cursor API triggers.

## When is an agent reply “final”?

Battleplan uses **backend run status as source of truth**, not chat length alone:

1. While a Cursor run is **non-terminal** (`RUNNING`, …), short acknowledgments in chat do not move the task to `REVIEW`.
2. When `getRun` reports **`FINISHED`** and the transcript/result is substantive (not the sync placeholder), the turn is complete → `DOING` → `REVIEW`.
3. `listTaskMessages` returns `latestAgentRun` so `AgentCommunicationsService` and the store can apply the same rule without re-fetching.
5. Foreground “Waiting for Cursor…” in the open panel still uses store foreground watch; background watches continue when the user changes mindmap focus.

## Pending replies and observers

- After **Send**, **Execute**, or **Approve merge start**, the store calls `registerPendingReply(taskId)` so polling continues if the user selects another node.
- **Graph orchestration** and **project release** do not use `registerPendingReply`; they use DOING-based watches (`syncTaskWatches` / root project watch).
- `syncTaskWatches` also keeps watches for tasks whose cached chat still awaits a **workflow-terminal** assistant reply (`taskNeedsAgentSessionWatch`).
- Each poll calls `onTaskConversation`, which persists task JSON + chat cache and updates the mindmap (`replaceTask`) even when the panel is closed.
- Open panels can subscribe with `observeTask(taskId, cb)` to refresh live transcript signals when background polls land.

## UX decisions (product)

- **Mindmap:** No per-node spinners required; **correct status when the reply lands** is sufficient.
- **Reopen task panel:** **Cache-first** transcript is fine; **`chatAgentSyncing`** disables Send and shows a spinner beside it until background sync finishes.

## Manual status vs agent-driven status

- **Human** status dropdown (task or root project): immediate local persist + optimistic mindmap; chat reload uses `syncAgent: false` and (for tasks) `reconcileStatus: false` so the edit is not blocked on Cursor.
- **Agent** updates: when AgentService polls with full sync, the engine may **reconcile** workflow status from the latest run (`reconcileTaskStatusWithLatestAgentRun`) so the task reflects the agent’s true state. The human can override again via the dropdown.

## UI focus switching

- Opening a task uses local/cache transcript first, then background `syncAgent` import.
- While `chatAgentSyncing` is true, Send is disabled and a spinner appears beside the button.
- `coalesceCachedTaskStatus` merges chat cache with the live `tasks()` row using monotonic workflow status (DONE is not downgraded to TODO). While a background poll is active it keeps DOING over stale terminal cache rows until the run completes.
- `BattleplanStore.upsertTask` / `applyTasksList` are the only write paths into the `tasks` signal after persistence. UI reads `store.tasks()` and `store.selectedTask()` (Angular signals); `AppComponent` effects re-bind the task editor when `updated_at` or `status` changes. Background agent polls call `onTaskConversation` → `upsertTask` so mindmap and task panel stay aligned.