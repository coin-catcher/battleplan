# Task and project status transitions (agent-driven)

Battleplan keeps **one workflow status** per task (mindmap/kanban) and per **root project** node. Cursor chat is synced separately; status changes only through the state machine (`task-state-machine.ts`) and `LocalEngine`.

## State machine (tasks)

| From | To | Trigger | Typical cause |
| --- | --- | --- | --- |
| `TODO` | `DOING` | `execute_or_send` | User **Execute** or **Send**; orchestration dispatch; engine reconcile while latest run is **non-terminal** and task was `TODO` |
| `DOING` | `REVIEW` | `agent_finished` | Latest run `FINISHED` + substantive reply (`applyTaskRun`) |
| `REVIEW` | `DOING` | `execute_or_send` / `approve_start` | User **Send** feedback; **Approve and merge** starts |
| `REVIEW` / `DOING` | `ANALYZE` | `approve_merge` / `enter_analyze` | Work accepted: GitHub merge completed (`executeApproveMerge`) or agent `NO_HUMAN_REVIEW_NEEDED` with branch on Source |
| `ANALYZE` | `DONE` | `analyze_complete` | Per-task graph gap audit finished; auto-applied brief amendments; structural proposals approved/rejected in Needs attention |
| any | any | `manual` | User status dropdown on mindmap |

### ANALYZE phase (who triggers what)

| Transition | Triggered by |
| --- | --- |
| → `ANALYZE` | **Battleplan** `LocalEngine` after merge success or no-human-review auto path (`transitionTaskToAnalyzePhase`). Runs decision fallback scan on entry (`afterTaskReachedDone`). |
| Gap audit start | **Battleplan** on `ANALYZE` entry (`beginTaskAnalyzeGapAudit` → `runOrchestrationGapAudit` for that `task_id`). Replaces batch “audit after DONE”. |
| Hold in `ANALYZE` | **Battleplan** when gap audit queues `pending_structural` (Needs attention). |
| → `DONE` | **Battleplan** when audit completes with no pending structural, or after human approve/reject of structural proposal (`completeTaskAnalyzeToDone`). |
| Cursor agent | Does **not** set `ANALYZE` or `DONE`; agent finishes at `REVIEW` (or stays `DOING` until substantive reply). |

**Dependencies:** only `DONE` / `ABANDONED` satisfy edges. `ANALYZE` blocks downstream dispatch (orchestration “Why waiting” shows `gap analysis`).

## Merge recovery FSM (`merge_recovery` + `pending_action: 'merge'`)

Persisted on each `ProjectTask` as `merge_recovery` (restart-safe). There is no separate `pending_merge` workflow status. Parallel orchestration serializes **approve merges per project Source branch** via `mergeBySourceBranchMutex`.

| Phase | Meaning |
| --- | --- |
| `merge_requested` | Approve or `NO_HUMAN_REVIEW_NEEDED` auto-merge has started; `pending_action: 'merge'`. |
| `syncing` | Working branch was behind Source (or PR conflict after sync); Cursor steer dispatched (`mergeSyncSteerPrompt`). |
| `merge_retry` | Branches are ready; engine is re-entering `executeApproveMergeWhilePending` (with backoff, max **3** attempts per task). |
| `needs_attention` | Automatic retries exhausted or non-recoverable error; task returns to **REVIEW**; **Needs attention → Retry merge**. |

### Transitions

1. **Enter `merge_requested`** — `prepareApprove` (manual approve) or `tryAutoApproveAfterAgentRun` (`intent: no_human_review`) sets `merge_recovery` and `pending_action: 'merge'`.
2. **Try merge** — `executeApproveMerge` acquires per-`projectId:sourceBranch` lock, then `executeApproveMergeWhilePending`.
3. **Behind / conflict** → **`syncing`** — `preflightWorkingBranchForApprove` / PR merge may call `handleMergeBehindDuringApprove` (GitHub fast-forward when possible; otherwise agent steer). Task stays **`DOING` + merge** (does **not** fall back to **REVIEW** on deferrable `BranchNotSyncedError`).
4. **(a) Clean sync (GitHub or agent)** — When compare shows working **ahead** of Source and not behind, `continueTaskMergeRecovery` posts chat **`Branches synced — retrying merge automatically`** and enters **`merge_retry`** without a new `NO_HUMAN_REVIEW_NEEDED`.
5. **(b) Sync with conflicts** — Steer: resolve conflicts from syncing **Source** into **working**, run tests, reply **`NO_HUMAN_REVIEW_NEEDED`** → then **`merge_retry`**.
6. **Success** — Merge completes → clear `merge_recovery` → **`ANALYZE`** (`transitionTaskToAnalyzePhase`).
7. **(c) Exhausted / hard failure** → **`needs_attention`** + **REVIEW**; human uses **Retry merge** in Needs attention (`retryTaskMergeRecovery` resets attempts).

**Poll / watch:** `listTaskMessages` / `applyTaskRun` call `continueTaskMergeRecovery` while phase is `syncing` or `merge_retry`. `agent-session-watch` keeps polling while `pending_action === 'merge'`.

Tests: `src/app/data/local-engine.merge-recovery.test.ts`, `src/app/data/local-engine.pending-merge.test.ts`, merge paths in `local-engine.test.ts`.

Subproject tasks follow the **parent task** row; subproject **project** chat drives the parent via `applySubprojectParentRun`.

Root **project** nodes use the same status enum on `Project.status` (shimmed through `applyProjectStatusTransition`).

## Cursor API → Battleplan mapping

Cursor run `status` values are normalized to uppercase (`cursor-browser.mapRun`, `normalizeAgentRunStatus`).

| Cursor run `status` | `getRun` / `listRuns` | Battleplan workflow effect |
| --- | --- | --- |
| `RUNNING`, `CREATING`, … (non-terminal) | In progress | Task stays **`DOING`** (or **`TODO` → `DOING`** on reconcile only). Does **not** pull **`REVIEW`** / **`DONE`** backward. |
| `FINISHED` | Run complete | If `latest_run_id` matches → authoritative completion (`authoritativeWorkflowMayComplete`) after substantive `GET /runs/{id}` and settle window → **`DOING` → `REVIEW`**. |
| `FINISHED` (no substantive result yet) | Stub / placeholder only | Stay **`DOING`** until `run.result` is substantive (no transcript-only completion). |
| `ERROR`, `FAILED`, `CANCELLED`, … | Terminal error | Terminal statuses may complete the turn only with substantive error content (see `agentTurnMayCompleteWorkflow`). |

**Completion policy:** `agentTurnMayCompleteWorkflow` / `authoritativeWorkflowMayComplete` in `agent-run-completion.ts` and `agent-authoritative-completion.ts` — **non-terminal runs never complete the workflow**; **`FINISHED`** on `latest_run_id` plus substantive run payload and settle window required for **`DOING` → `REVIEW`**.

**Reconcile policy:** `planTaskWorkflowReconcile` in `agent-workflow-reconcile.ts` — used by `reconcileTaskStatusWithLatestAgentRun` on every `listTaskMessages` sync. It is **monotonic**: sync must not move **`REVIEW` → `DOING`** or **`DONE` → `DOING`**.

**Authoritative agent completion (Chris 3:17 PM ET):** Non-terminal Cursor runs never complete the workflow from transcript heuristics. `DOING → REVIEW` requires `FINISHED` on `latest_run_id`, substantive `GET /runs/{id}` result, a **3s settle** window, and no newer non-terminal agent run. Electron main holds persistent `GET /v1/agents/{id}/stream` when configured (`docs/AGENT_STATUS_MONITOR.md`). Transient send/network errors do not move tasks to `REVIEW`.

## Layer responsibilities

| Layer | Updates persisted status? | Notes |
| --- | --- | --- |
| `LocalEngine` | **Yes** | Source of truth in repo JSON |
| **AgentService** (`AgentCommunicationsService`) | No | Polls → `listTaskMessages` → store bridge |
| `BattleplanStore` | Optimistic only | `patchTaskStatus` until engine returns; `shouldCoalesceInboundTaskStatus` avoids fighting finished runs |

## Common causes of “random” flipping (fixed)

1. **Reconcile forced `REVIEW` → `DOING`** when run was terminal but transcript still a placeholder — removed; wait for substantive reply.
2. **Reconcile forced any non-`DOING` → `DOING`** on non-terminal runs — now only **`TODO` → `DOING`**.
3. **`importFinishedRuns` applied old terminal runs** — task scope now applies only when `run.id === task.latest_run_id`.
4. **UI coalesce pinned `DOING`** while engine had **`REVIEW` + `FINISHED` run** — coalesce accepts terminal `latestAgentRun` from engine.

## User actions (no Cursor)

- **Execute / Send:** `markTaskDoingOnAgentChat` + optimistic `DOING` in store.
- **Approve:** `prepareApprove` → `DOING` + `pending_action: merge` + `merge_recovery`; merge → **ANALYZE** → **DONE**.
- **Manual status:** `applyStatus` with `manual` trigger (reconcile disabled on that read via `reconcileStatus: false` where applicable).