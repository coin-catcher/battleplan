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

Subproject tasks follow the **parent task** row; subproject **project** chat drives the parent via `applySubprojectParentRun`.

Root **project** nodes use the same status enum on `Project.status` (shimmed through `applyProjectStatusTransition`).

## Cursor API → Battleplan mapping

Cursor run `status` values are normalized to uppercase (`cursor-browser.mapRun`, `normalizeAgentRunStatus`).

| Cursor run `status` | `getRun` / `listRuns` | Battleplan workflow effect |
| --- | --- | --- |
| `RUNNING`, `CREATING`, … (non-terminal) | In progress | Task stays **`DOING`** (or **`TODO` → `DOING`** on reconcile only). Does **not** pull **`REVIEW`** / **`DONE`** backward. |
| `FINISHED` | Run complete | If `latest_run_id` matches and reply is **substantive** (result or transcript) → **`DOING` → `REVIEW`** via `applyTaskRun`. |
| `FINISHED` (no substantive text yet) | Stub / placeholder only | Stay **`DOING`** until transcript or `run.result` is substantive. |
| `ERROR`, `FAILED`, `CANCELLED`, … | Terminal error | Treated as terminal for completion policy; substantive error text can complete the turn (see `agentTurnMayCompleteWorkflow`). |

**Completion policy:** `agentTurnMayCompleteWorkflow` in `agent-run-completion.ts` — **run status first**, transcript heuristics only while non-terminal.

**Reconcile policy:** `planTaskWorkflowReconcile` in `agent-workflow-reconcile.ts` — used by `reconcileTaskStatusWithLatestAgentRun` on every `listTaskMessages` sync. It is **monotonic**: sync must not move **`REVIEW` → `DOING`** or **`DONE` → `DOING`**.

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
- **Approve:** `prepareApprove` → `DOING` + `pending_action: merge`; merge → `DONE`.
- **Manual status:** `applyStatus` with `manual` trigger (reconcile disabled on that read via `reconcileStatus: false` where applicable).